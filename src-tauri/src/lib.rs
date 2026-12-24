mod addons;
mod cast;
mod discord_rpc;
mod genius;
mod glagol;
mod hotkey_hud;
mod hotkeys;
mod priority;
mod single_instance;
mod stats_sync;
mod tray;
mod updater;
mod win_media;
mod window_state;

use std::collections::{HashMap, HashSet};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;

use serde::Serialize;
use tauri::{Emitter, Manager};
use tokio::sync::{mpsc, oneshot, RwLock};
use ym_api::auth::{
    extract_token_from_redirect_url, oauth_authorize_url, poll_device_token, request_device_code,
    DeviceCodeResponse, DevicePollResult,
};
use ym_api::models::{
    AccountStatus, AlbumDetailsDto, AlbumSummaryDto, ArtistProfileDto, ArtistRef,
    ArtistTracksPageDto, ForYouFeedDto, LibraryIdsDto, PlaylistDto, RotorFeedbackPayload,
    SearchDto, TrackLyricsDto, TrackSummary, WaveBatchDto, WaveSettingsInput, WaveStationDto,
};
use ym_api::{ClientIdentity, YmClient};
use ym_storage::{ListeningStatsDto, StorageDb, StoragePaths, TokenStore};
use ym_stream::{PreparedTrackStream, StreamProxyConfig, StreamProxyHandle};
use ym_ynison::{
    monotonic_now_ms, StateCallback, YnisonConnectionState, YnisonDeviceDto,
    YnisonLocalStateUpdate, YnisonManager, YnisonRemoteCommand, YnisonSnapshotDto,
};

use crate::cast::CastManager;
use crate::glagol::GlagolManager;
use crate::stats_sync::{
    LyricsOverridesSyncDoc, PinsSyncDoc, StatsSyncResultDto, StatsSyncService, StatsSyncStatusDto,
    SyncPreferencesDto,
};
use crate::updater::{UpdateChannel, UpdateManager, UpdateStateDto};

const TRACK_CACHE_MAX_ENTRIES: usize = 5000;

fn format_os_label(os: &str) -> String {
    match os {
        "android" => "Android".to_string(),
        "windows" => "Windows".to_string(),
        "macos" => "macOS".to_string(),
        "linux" => "Linux".to_string(),
        "ios" => "iOS".to_string(),
        other => {
            let mut chars = other.chars();
            match chars.next() {
                Some(first) => format!("{}{}", first.to_uppercase(), chars.as_str()),
                None => "Device".to_string(),
            }
        }
    }
}

fn build_device_title() -> String {
    let host = std::env::var("COMPUTERNAME")
        .or_else(|_| std::env::var("HOSTNAME"))
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| {
            !s.is_empty() && !(cfg!(target_os = "android") && s.eq_ignore_ascii_case("localhost"))
        });
    match host {
        Some(h) => format!("Genesis · {h}"),
        None => format!("Genesis ({})", format_os_label(std::env::consts::OS)),
    }
}

fn is_cast_or_glagol_id(id: &str) -> bool {
    id.starts_with("dlna:") || id.starts_with("chromecast:") || id.starts_with("glagol:")
}

fn is_same_or_cast_glagol_id(ynison_active_id: &str, active_cast_id: &str) -> bool {
    if ynison_active_id == active_cast_id || is_cast_or_glagol_id(ynison_active_id) {
        return true;
    }
    if let Some(raw_station) = active_cast_id.strip_prefix("glagol:") {
        if raw_station == ynison_active_id {
            return true;
        }
    }
    false
}

#[derive(Debug, Clone, Default)]
pub(crate) struct CastActivationContext {
    pub ynison_active_at_cast_start: Option<String>,
    pub cast_start_snapshot_seq: u64,
    pub activating: bool,
}

async fn yield_ynison_if_local_active_with_vol(ynison: &YnisonManager, vol: f64) {
    let snap = ynison.snapshot().await;
    let self_id = snap.self_device_id.as_str();
    let is_local_active =
        !self_id.is_empty() && snap.active_device_id.as_deref() == Some(self_id);
    if !is_local_active {
        return;
    }
    let (
        track_ids,
        current_index,
        entity_id,
        entity_type,
        progress_ms,
        duration_ms,
        repeat_mode,
    ) = if let Some(ps) = snap.player_state {
        (
            ps.track_ids,
            ps.current_index,
            ps.entity_id,
            ps.entity_type,
            ps.progress_ms,
            ps.duration_ms,
            ps.repeat_mode,
        )
    } else {
        (
            Vec::new(),
            -1,
            String::new(),
            "VARIOUS".to_string(),
            0,
            0,
            "NONE".to_string(),
        )
    };
    let _ = ynison
        .send_command(YnisonRemoteCommand::ReportLocalState(
            YnisonLocalStateUpdate {
                track_ids,
                current_index,
                entity_id,
                entity_type,
                paused: true,
                progress_ms,
                duration_ms,
                volume: vol,
                repeat_mode,
                status_timestamp_ms: 0,
                queue_timestamp_ms: 0,
                volume_timestamp_ms: 0,
                is_currently_active: Some(false),
            },
        ))
        .await;
    let _ = ynison
        .send_command(YnisonRemoteCommand::SetActiveDevice {
            device_id: String::new(),
        })
        .await;
}

async fn begin_cast_or_glagol_activation(
    ynison: &YnisonManager,
    cast_ctx: &RwLock<CastActivationContext>,
) {
    let ynison_snap = ynison.snapshot().await;
    *cast_ctx.write().await = CastActivationContext {
        ynison_active_at_cast_start: ynison_snap.active_device_id.clone(),
        cast_start_snapshot_seq: ynison_snap.snapshot_seq,
        activating: true,
    };
}

async fn finish_cast_or_glagol_activation(
    ynison: &YnisonManager,
    cast_ctx: &RwLock<CastActivationContext>,
    local_vol: f64,
) {
    yield_ynison_if_local_active_with_vol(ynison, local_vol).await;
    let ynison_snap = ynison.snapshot().await;
    let mut guard = cast_ctx.write().await;
    guard.ynison_active_at_cast_start = ynison_snap.active_device_id;
    guard.cast_start_snapshot_seq = ynison_snap.snapshot_seq;
    guard.activating = false;
}

pub(crate) type SnapshotSink = Arc<dyn Fn(YnisonSnapshotDto) + Send + Sync>;

enum EmitterCommand {
    CallbackSnapshot(YnisonSnapshotDto),
    FlushMerged(oneshot::Sender<YnisonSnapshotDto>),
    QueryMerged(oneshot::Sender<YnisonSnapshotDto>),
}

struct SnapshotPipelineInner {
    ynison: Arc<YnisonManager>,
    glagol: Arc<GlagolManager>,
    cast: Arc<CastManager>,
    cast_ctx: Arc<RwLock<CastActivationContext>>,
    activation_lock: tokio::sync::Mutex<()>,
    self_device_id: String,
    device_title: String,
    is_mobile: bool,
    last_raw_ynison_seq: AtomicU64,
    emit_seq: AtomicU64,
    sink: SnapshotSink,
}

pub(crate) struct SnapshotPipeline {
    inner: Arc<SnapshotPipelineInner>,
    tx: mpsc::UnboundedSender<EmitterCommand>,
}

impl SnapshotPipeline {
    pub(crate) fn new(
        ynison: Arc<YnisonManager>,
        glagol: Arc<GlagolManager>,
        cast: Arc<CastManager>,
        cast_ctx: Arc<RwLock<CastActivationContext>>,
        self_device_id: String,
        device_title: String,
        is_mobile: bool,
        sink: SnapshotSink,
    ) -> (Arc<Self>, impl std::future::Future<Output = ()> + Send + 'static) {
        let (tx, rx) = mpsc::unbounded_channel();
        let inner = Arc::new(SnapshotPipelineInner {
            ynison,
            glagol,
            cast,
            cast_ctx,
            activation_lock: tokio::sync::Mutex::new(()),
            self_device_id,
            device_title,
            is_mobile,
            last_raw_ynison_seq: AtomicU64::new(0),
            emit_seq: AtomicU64::new(0),
            sink,
        });
        let actor_inner = Arc::clone(&inner);
        let pipeline = Arc::new(Self { inner, tx });
        let actor_fut = async move {
            actor_inner.run_actor(rx).await;
        };
        (pipeline, actor_fut)
    }

    pub(crate) async fn activate_local_cast_device(&self, device_id: String, local_vol: f64) {
        let _guard = self.inner.activation_lock.lock().await;
        begin_cast_or_glagol_activation(&self.inner.ynison, &self.inner.cast_ctx).await;
        self.inner.glagol.set_active_station(None).await;
        self.inner.cast.set_active_device(Some(device_id)).await;
        finish_cast_or_glagol_activation(&self.inner.ynison, &self.inner.cast_ctx, local_vol)
            .await;
    }

    pub(crate) async fn activate_local_glagol_station(&self, station_id: String, local_vol: f64) {
        let _guard = self.inner.activation_lock.lock().await;
        begin_cast_or_glagol_activation(&self.inner.ynison, &self.inner.cast_ctx).await;
        self.inner.cast.set_active_device(None).await;
        self.inner.glagol.set_active_station(Some(station_id)).await;
        finish_cast_or_glagol_activation(&self.inner.ynison, &self.inner.cast_ctx, local_vol)
            .await;
    }

    pub(crate) async fn deactivate_local_cast_and_glagol(&self) {
        let _guard = self.inner.activation_lock.lock().await;
        self.inner.cast.set_active_device(None).await;
        self.inner.glagol.set_active_station(None).await;
        *self.inner.cast_ctx.write().await = CastActivationContext::default();
    }

    pub(crate) fn callback(&self) -> StateCallback {
        let tx = self.tx.clone();
        Arc::new(move |snapshot| {
            let _ = tx.send(EmitterCommand::CallbackSnapshot(snapshot));
        })
    }

    pub(crate) async fn emit_merged(&self) -> YnisonSnapshotDto {
        let (tx, rx) = oneshot::channel();
        if self.tx.send(EmitterCommand::FlushMerged(tx)).is_ok() {
            if let Ok(snap) = rx.await {
                return snap;
            }
        }
        let raw = self.inner.ynison.snapshot().await;
        let merged = self.inner.prepare_snapshot(raw).await;
        (self.inner.sink)(merged.clone());
        merged
    }

    pub(crate) async fn query_merged(&self) -> YnisonSnapshotDto {
        let (tx, rx) = oneshot::channel();
        if self.tx.send(EmitterCommand::QueryMerged(tx)).is_ok() {
            if let Ok(snap) = rx.await {
                return snap;
            }
        }
        let raw = self.inner.ynison.snapshot().await;
        self.inner.prepare_snapshot(raw).await
    }
}

impl SnapshotPipelineInner {
    async fn run_actor(self: Arc<Self>, mut rx: mpsc::UnboundedReceiver<EmitterCommand>) {
        while let Some(cmd) = rx.recv().await {
            match cmd {
                EmitterCommand::CallbackSnapshot(snap) => {
                    if let Some(merged) = self.try_prepare_callback_snapshot(snap).await {
                        (self.sink)(merged);
                    }
                }
                EmitterCommand::FlushMerged(reply) => {
                    let raw = self.ynison.snapshot().await;
                    let merged = self.prepare_snapshot(raw).await;
                    (self.sink)(merged.clone());
                    let _ = reply.send(merged);
                }
                EmitterCommand::QueryMerged(reply) => {
                    let raw = self.ynison.snapshot().await;
                    let merged = self.prepare_snapshot(raw).await;
                    let _ = reply.send(merged);
                }
            }
        }
    }

    async fn try_prepare_callback_snapshot(
        &self,
        snap: YnisonSnapshotDto,
    ) -> Option<YnisonSnapshotDto> {
        let raw_seq = snap.snapshot_seq;
        let prev = self.last_raw_ynison_seq.fetch_max(raw_seq, Ordering::SeqCst);
        if raw_seq < prev {
            return None;
        }
        Some(self.prepare_snapshot(snap).await)
    }

    async fn prepare_snapshot(&self, mut snap: YnisonSnapshotDto) -> YnisonSnapshotDto {
        self.last_raw_ynison_seq
            .fetch_max(snap.snapshot_seq, Ordering::SeqCst);
        if snap.devices.is_empty() && snap.connection_state == YnisonConnectionState::Disconnected {
            snap.devices = vec![YnisonDeviceDto {
                device_id: self.self_device_id.clone(),
                title: self.device_title.clone(),
                device_type: if self.is_mobile {
                    "mobile".to_string()
                } else {
                    "desktop".to_string()
                },
                app_name: "Genesis".to_string(),
                is_current: true,
                is_active: false,
                can_be_player: true,
                can_be_remote_controller: true,
                volume: 1.0,
                is_offline: false,
                volume_timestamp_ms: 0,
                volume_from_device_id: None,
                raw_device_type: if self.is_mobile {
                    "ANDROID".to_string()
                } else {
                    "DESKTOP".to_string()
                },
            }];
            if snap.self_device_id.is_empty() {
                snap.self_device_id = self.self_device_id.clone();
            }
        } else if snap.self_device_id.is_empty() {
            snap.self_device_id = self.self_device_id.clone();
        }

        self.merge_glagol_and_cast_into_snapshot(&mut snap).await;
        snap.snapshot_seq = self.emit_seq.fetch_add(1, Ordering::SeqCst) + 1;
        snap
    }

    async fn merge_glagol_and_cast_into_snapshot(&self, snap: &mut YnisonSnapshotDto) {
        let raw_ynison_seq = snap.snapshot_seq;

        let cast_active = self.cast.active_device_id().await;
        let glagol_active = self
            .glagol
            .active_station_id()
            .await
            .map(|sid| format!("glagol:{sid}"));
        let current_local_cast = cast_active.or(glagol_active);

        if let Some(ref active_cast_id) = current_local_cast {
            let ctx = self.cast_ctx.read().await.clone();
            if !ctx.activating && raw_ynison_seq > ctx.cast_start_snapshot_seq {
                match snap.active_device_id.as_deref() {
                    None => {
                        let mut ctx_guard = self.cast_ctx.write().await;
                        ctx_guard.ynison_active_at_cast_start = None;
                    }
                    Some(new_ynison_id) => {
                        if !is_same_or_cast_glagol_id(new_ynison_id, active_cast_id)
                            && snap.active_device_id != ctx.ynison_active_at_cast_start
                        {
                            if let Some(prev_cast_id) = self.cast.yield_active_device().await {
                                let cast_bg = Arc::clone(&self.cast);
                                tokio::spawn(async move {
                                    cast_bg.stop_device_if_inactive(&prev_cast_id).await;
                                });
                            }
                            self.glagol.set_active_station(None).await;
                            *self.cast_ctx.write().await = CastActivationContext::default();
                        }
                    }
                }
            }
        }

        let glagol_devices = self.glagol.to_ynison_devices().await;
        for gd in glagol_devices {
            let raw_id = gd.device_id.strip_prefix("glagol:").unwrap_or(&gd.device_id);
            let exists = snap.devices.iter().any(|d| {
                d.device_id == gd.device_id
                    || d.device_id == raw_id
                    || (d.device_type == "speaker" && d.title.eq_ignore_ascii_case(&gd.title))
            });
            if !exists {
                snap.devices.push(gd);
            }
        }

        let cast_devices = self.cast.to_ynison_devices().await;
        for cd in cast_devices {
            if !snap.devices.iter().any(|d| d.device_id == cd.device_id) {
                snap.devices.push(cd);
            }
        }

        if let Some(cid) = self.cast.active_device_id().await {
            snap.active_device_id = Some(cid);
            if let Some(cps) = self.cast.active_player_state().await {
                snap.player_state = Some(cps);
                snap.received_at_monotonic_ms = monotonic_now_ms();
            }
        } else if let Some(sid) = self.glagol.active_station_id().await {
            let gid = format!("glagol:{sid}");
            snap.active_device_id = Some(gid);
            if let Some(gps) = self.glagol.active_player_state().await {
                snap.player_state = Some(gps);
                snap.received_at_monotonic_ms = monotonic_now_ms();
            }
        }

        for dev in &mut snap.devices {
            dev.is_active = snap.active_device_id.as_deref() == Some(dev.device_id.as_str());
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppBootstrapInfo {
    pub version: String,
    pub platform: String,
    pub device_id: String,
    pub client_header: String,
    pub cache_dir: String,
    pub themes_dir: String,
    pub stream_proxy_port: u16,
    pub authenticated: bool,
    pub window_hidden: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "status", rename_all = "snake_case")]
pub enum DevicePollUiResult {
    Pending,
    SlowDown,
    Authorized { account: AccountStatus },
    Expired,
    Denied,
}

pub struct AppState {
    pub client: Arc<RwLock<YmClient>>,
    pub db: Arc<StorageDb>,
    pub storage: StoragePaths,
    pub stream_proxy: StreamProxyHandle,
    pub cached_uid: RwLock<Option<u64>>,
    pub ynison: Arc<YnisonManager>,
    pub glagol: Arc<GlagolManager>,
    pub cast: Arc<CastManager>,
    pub(crate) cast_ctx: Arc<RwLock<CastActivationContext>>,
    pub(crate) snapshot_pipeline: Arc<SnapshotPipeline>,
    pub track_cache: RwLock<HashMap<String, TrackSummary>>,
    pub stats_sync: Arc<StatsSyncService>,
    pub updater: Arc<UpdateManager>,
    pub bg_wake: Arc<tokio::sync::Notify>,
}

impl AppState {
    async fn oauth_token(&self) -> Option<String> {
        self.client
            .read()
            .await
            .token()
            .map(ToString::to_string)
            .filter(|s| !s.trim().is_empty())
    }

    async fn persisted_local_volume(&self) -> f64 {
        let vol = self
            .db
            .get_json::<serde_json::Value>("app_settings")
            .ok()
            .flatten()
            .and_then(|v| v.get("volume").and_then(|x| x.as_f64()))
            .unwrap_or(0.78);
        if vol.is_finite() {
            vol.clamp(0.0, 1.0)
        } else {
            0.78
        }
    }

    fn make_ynison_callback(&self) -> StateCallback {
        self.snapshot_pipeline.callback()
    }

    async fn merged_ynison_snapshot(&self) -> YnisonSnapshotDto {
        self.snapshot_pipeline.query_merged().await
    }

    async fn emit_merged_ynison_snapshot(&self) -> YnisonSnapshotDto {
        self.snapshot_pipeline.emit_merged().await
    }

    async fn yield_ynison_if_local_active(&self) {
        let vol = self.persisted_local_volume().await;
        yield_ynison_if_local_active_with_vol(&self.ynison, vol).await;
    }

    async fn resolve_uid(&self) -> Result<u64, String> {
        if let Some(uid) = *self.cached_uid.read().await {
            return Ok(uid);
        }
        let client = self.client.read().await.clone();
        let status = client.account_status().await.map_err(|e| e.to_string())?;
        let uid = status.account.uid;
        *self.cached_uid.write().await = Some(uid);
        self.stats_sync.set_account_uid(Some(uid)).await;
        let _ = self.db.set_json("account_status", &status);
        Ok(uid)
    }

    async fn apply_and_verify_token(
        &self,
        app: &tauri::AppHandle,
        token: String,
    ) -> Result<AccountStatus, String> {
        let trimmed = token.trim().to_string();
        if trimmed.is_empty() {
            return Err("Токен не может быть пустым".to_string());
        }
        let mut temp_client = self.client.read().await.clone();
        temp_client.set_token(Some(trimmed.clone()));
        let status = temp_client
            .account_status()
            .await
            .map_err(|e| format!("Не удалось проверить токен: {e}"))?;

        TokenStore::save_token(&trimmed).map_err(|e| format!("Ошибка сохранения токена: {e}"))?;
        let device_id = {
            let mut guard = self.client.write().await;
            guard.set_token(Some(trimmed.clone()));
            guard.identity().device_id.clone()
        };
        *self.cached_uid.write().await = Some(status.account.uid);
        self.stats_sync.set_account_uid(Some(status.account.uid)).await;
        let _ = self.db.set_json("account_status", &status);
        let local_vol = self.persisted_local_volume().await;
        self.ynison
            .connect_with_volume(
                trimmed.clone(),
                device_id,
                build_device_title(),
                cfg!(target_os = "android"),
                local_vol,
                Some(self.make_ynison_callback()),
            )
            .await;
        let glagol_bg = Arc::clone(&self.glagol);
        let app_bg = app.clone();
        tauri::async_runtime::spawn(async move {
            if glagol_bg.discover(&trimmed).await.is_ok() {
                if let Some(st) = app_bg.try_state::<AppState>() {
                    let _ = st.emit_merged_ynison_snapshot().await;
                }
            }
        });
        Ok(status)
    }
}

#[tauri::command]
async fn get_bootstrap_info(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
) -> Result<AppBootstrapInfo, String> {
    let client = state.client.read().await;
    let window_hidden = app
        .try_state::<priority::PriorityState>()
        .map(|p| p.main_hidden.load(std::sync::atomic::Ordering::Acquire))
        .unwrap_or(false);
    Ok(AppBootstrapInfo {
        version: env!("CARGO_PKG_VERSION").to_string(),
        platform: std::env::consts::OS.to_string(),
        device_id: client.identity().device_id.clone(),
        client_header: client.identity().client_header.clone(),
        cache_dir: state.storage.cache_dir.display().to_string(),
        themes_dir: state.storage.themes_dir.display().to_string(),
        stream_proxy_port: state.stream_proxy.port,
        authenticated: client.is_authenticated(),
        window_hidden,
    })
}

#[tauri::command]
async fn auth_start_device_flow(
    state: tauri::State<'_, AppState>,
) -> Result<DeviceCodeResponse, String> {
    let (http, device_id) = {
        let client = state.client.read().await;
        (client.http().clone(), client.identity().device_id.clone())
    };
    request_device_code(&http, &device_id, "Genesis")
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn auth_poll_device_flow(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    device_code: String,
) -> Result<DevicePollUiResult, String> {
    let http = state.client.read().await.http().clone();
    match poll_device_token(&http, &device_code)
        .await
        .map_err(|e| e.to_string())?
    {
        DevicePollResult::Pending => Ok(DevicePollUiResult::Pending),
        DevicePollResult::SlowDown => Ok(DevicePollUiResult::SlowDown),
        DevicePollResult::Expired => Ok(DevicePollUiResult::Expired),
        DevicePollResult::Denied => Ok(DevicePollUiResult::Denied),
        DevicePollResult::Authorized { access_token } => {
            let account = state.apply_and_verify_token(&app, access_token).await?;
            Ok(DevicePollUiResult::Authorized { account })
        }
    }
}

#[tauri::command]
async fn auth_open_oauth_window(app: tauri::AppHandle) -> Result<(), String> {
    #[cfg(desktop)]
    {
        if let Some(existing) = app.get_webview_window("oauth-login") {
            let _ = existing.set_focus();
            return Ok(());
        }

        let url = tauri::Url::parse(oauth_authorize_url()).map_err(|e| e.to_string())?;
        let app_handle = app.clone();

        tauri::WebviewWindowBuilder::new(&app, "oauth-login", tauri::WebviewUrl::External(url))
            .title("Вход в Яндекс ID — Genesis")
            .inner_size(520.0, 680.0)
            .center()
            .on_navigation(move |nav_url| {
                let raw = nav_url.as_str();
                if let Some(token) = extract_token_from_redirect_url(raw) {
                    let handle = app_handle.clone();
                    tauri::async_runtime::spawn(async move {
                        let state = handle.state::<AppState>();
                        match state.apply_and_verify_token(&handle, token).await {
                            Ok(account) => {
                                let _ = handle.emit("auth:success", account);
                            }
                            Err(err) => {
                                let _ = handle.emit("auth:error", err);
                            }
                        }
                        if let Some(win) = handle.get_webview_window("oauth-login") {
                            let _ = win.close();
                        }
                    });
                    return false;
                }
                true
            })
            .build()
            .map_err(|e| e.to_string())?;
        Ok(())
    }
    #[cfg(not(desktop))]
    {
        let _ = app;
        Err("Встроенное OAuth-окно доступно на десктопе; используй Device Flow.".to_string())
    }
}

#[tauri::command]
async fn auth_login_with_token(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    token: String,
) -> Result<AccountStatus, String> {
    state.apply_and_verify_token(&app, token).await
}

#[tauri::command]
async fn auth_logout(state: tauri::State<'_, AppState>) -> Result<(), String> {
    TokenStore::clear_token().map_err(|e| e.to_string())?;
    state.client.write().await.set_token(None);
    *state.cached_uid.write().await = None;
    state.stats_sync.set_account_uid(None).await;
    state.ynison.disconnect().await;
    state.glagol.clear().await;
    state.cast.clear().await;
    *state.cast_ctx.write().await = CastActivationContext::default();
    state.track_cache.write().await.clear();
    let _ = state.db.delete_kv("account_status");
    let _ = state.db.delete_kv("liked_tracks");
    let _ = state.db.delete_kv("liked_albums");
    let _ = state.db.delete_kv("user_playlists");
    Ok(())
}

#[tauri::command]
async fn get_account_status(
    state: tauri::State<'_, AppState>,
) -> Result<AccountStatus, String> {
    let client = state.client.read().await.clone();
    match client.account_status().await {
        Ok(status) => {
            *state.cached_uid.write().await = Some(status.account.uid);
            state.stats_sync.set_account_uid(Some(status.account.uid)).await;
            if let Some(tok) = client.token() {
                let local_vol = state.persisted_local_volume().await;
                state
                    .ynison
                    .connect_with_volume(
                        tok.to_string(),
                        client.identity().device_id.clone(),
                        build_device_title(),
                        cfg!(target_os = "android"),
                        local_vol,
                        Some(state.make_ynison_callback()),
                    )
                    .await;
            }
            let _ = state.db.set_json("account_status", &status);
            Ok(status)
        }
        Err(err) => {
            if let Ok(Some(cached)) = state.db.get_json::<AccountStatus>("account_status") {
                state.stats_sync.set_account_uid(Some(cached.account.uid)).await;
                return Ok(cached);
            }
            Err(err.to_string())
        }
    }
}

#[tauri::command]
async fn get_wave_tracks(
    state: tauri::State<'_, AppState>,
    station_id: Option<String>,
    last_track_id: Option<String>,
    session_id: Option<String>,
    queue_ids: Option<Vec<String>>,
    settings: Option<WaveSettingsInput>,
    create_session: Option<bool>,
) -> Result<WaveBatchDto, String> {
    let client = state.client.read().await.clone();
    if create_session.unwrap_or(false) {
        return client
            .start_wave_session(station_id.as_deref(), settings.as_ref())
            .await
            .map_err(|e| e.to_string());
    }
    if let Some(sid) = session_id.as_deref().filter(|s| !s.trim().is_empty()) {
        let station = station_id
            .as_deref()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or("user:onyourwave");
        let queue = queue_ids.unwrap_or_else(|| {
            last_track_id
                .iter()
                .filter(|s| !s.trim().is_empty())
                .cloned()
                .collect()
        });
        return client
            .next_wave_session_tracks(sid, station, &queue)
            .await
            .map_err(|e| e.to_string());
    }
    client
        .wave_tracks(station_id.as_deref(), last_track_id.as_deref())
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn update_wave_settings(
    state: tauri::State<'_, AppState>,
    settings: WaveSettingsInput,
) -> Result<String, String> {
    let client = state.client.read().await.clone();
    client
        .update_wave_settings(&settings)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn get_liked_tracks(
    state: tauri::State<'_, AppState>,
    limit: Option<usize>,
) -> Result<Vec<TrackSummary>, String> {
    let uid = state.resolve_uid().await?;
    let client = state.client.read().await.clone();
    match client.liked_tracks(uid, limit).await {
        Ok(tracks) => {
            let _ = state.db.set_json("liked_tracks", &tracks);
            Ok(tracks)
        }
        Err(err) => {
            if let Ok(Some(cached)) = state.db.get_json::<Vec<TrackSummary>>("liked_tracks") {
                return Ok(cached);
            }
            Err(err.to_string())
        }
    }
}

#[tauri::command]
async fn dislike_track(
    state: tauri::State<'_, AppState>,
    track_id: String,
) -> Result<(), String> {
    let uid = state.resolve_uid().await?;
    let client = state.client.read().await.clone();
    client
        .dislike_track(uid, &track_id)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn set_track_dislike(
    state: tauri::State<'_, AppState>,
    track_id: String,
    disliked: bool,
) -> Result<(), String> {
    let uid = state.resolve_uid().await?;
    let client = state.client.read().await.clone();
    client
        .set_track_dislike(uid, &track_id, disliked)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn get_disliked_tracks(
    state: tauri::State<'_, AppState>,
) -> Result<Vec<TrackSummary>, String> {
    let uid = state.resolve_uid().await?;
    let client = state.client.read().await.clone();
    client.disliked_tracks(uid).await.map_err(|e| e.to_string())
}

/// Lightweight ID sets used to mark disliked tracks and artist reactions across the UI.
#[tauri::command]
async fn get_library_ids(state: tauri::State<'_, AppState>) -> Result<LibraryIdsDto, String> {
    let cached = state
        .db
        .get_json::<LibraryIdsDto>("library_ids")
        .ok()
        .flatten();
    let uid = state.resolve_uid().await?;
    let client = state.client.read().await.clone();
    let (dis_tracks, liked_art, dis_art) = tokio::join!(
        client.disliked_track_refs(uid),
        client.liked_artist_ids(uid),
        client.disliked_artist_ids(uid),
    );
    let dto = LibraryIdsDto {
        disliked_track_ids: match dis_tracks {
            Ok(refs) => refs.into_iter().map(|r| r.id).collect(),
            Err(_) => cached
                .as_ref()
                .map(|c| c.disliked_track_ids.clone())
                .unwrap_or_default(),
        },
        liked_artist_ids: match liked_art {
            Ok(v) => v,
            Err(_) => cached
                .as_ref()
                .map(|c| c.liked_artist_ids.clone())
                .unwrap_or_default(),
        },
        disliked_artist_ids: match dis_art {
            Ok(v) => v,
            Err(_) => cached
                .as_ref()
                .map(|c| c.disliked_artist_ids.clone())
                .unwrap_or_default(),
        },
    };
    let _ = state.db.set_json("library_ids", &dto);
    Ok(dto)
}

#[cfg(desktop)]
fn apply_window_decorations(window: &tauri::WebviewWindow, native: bool) -> Result<(), String> {
    window.set_decorations(native).map_err(|e| e.to_string())?;
    #[cfg(target_os = "windows")]
    if native {
        if let Ok(hwnd_raw) = window.hwnd() {
            use windows::core::BOOL;
            use windows::Win32::Foundation::HWND;
            use windows::Win32::Graphics::Dwm::{
                DwmSetWindowAttribute, DWMWA_USE_IMMERSIVE_DARK_MODE,
            };
            let dark = BOOL(1);
            unsafe {
                let _ = DwmSetWindowAttribute(
                    HWND(hwnd_raw.0),
                    DWMWA_USE_IMMERSIVE_DARK_MODE,
                    &dark as *const BOOL as *const std::ffi::c_void,
                    std::mem::size_of::<BOOL>() as u32,
                );
            }
        }
    }
    Ok(())
}

#[cfg(not(desktop))]
fn apply_window_decorations(_window: &tauri::WebviewWindow, _native: bool) -> Result<(), String> {
    Ok(())
}

#[tauri::command]
fn set_window_decorations(window: tauri::WebviewWindow, native: bool) -> Result<(), String> {
    apply_window_decorations(&window, native)
}

#[tauri::command]
async fn set_artist_reaction(
    state: tauri::State<'_, AppState>,
    artist_id: String,
    reaction: String,
    enabled: bool,
) -> Result<(), String> {
    let kind = match reaction.as_str() {
        "like" => "likes",
        "dislike" => "dislikes",
        _ => return Err("Неизвестная реакция".to_string()),
    };
    let uid = state.resolve_uid().await?;
    let client = state.client.read().await.clone();
    client
        .set_artist_reaction(uid, &artist_id, kind, enabled)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn get_liked_playlists(
    state: tauri::State<'_, AppState>,
) -> Result<Vec<PlaylistDto>, String> {
    let uid = state.resolve_uid().await?;
    let client = state.client.read().await.clone();
    match client.liked_playlists(uid).await {
        Ok(list) => {
            let _ = state.db.set_json("liked_playlists", &list);
            Ok(list)
        }
        Err(err) => {
            if let Ok(Some(cached)) = state.db.get_json::<Vec<PlaylistDto>>("liked_playlists") {
                return Ok(cached);
            }
            Err(err.to_string())
        }
    }
}

#[tauri::command]
async fn get_liked_albums(
    state: tauri::State<'_, AppState>,
) -> Result<Vec<AlbumSummaryDto>, String> {
    let uid = state.resolve_uid().await?;
    let client = state.client.read().await.clone();
    match client.liked_albums(uid).await {
        Ok(list) => {
            let _ = state.db.set_json("liked_albums", &list);
            Ok(list)
        }
        Err(err) => {
            if let Ok(Some(cached)) = state.db.get_json::<Vec<AlbumSummaryDto>>("liked_albums") {
                return Ok(cached);
            }
            Err(err.to_string())
        }
    }
}

#[tauri::command]
async fn get_artist_tracks(
    state: tauri::State<'_, AppState>,
    artist_id: String,
    page: u32,
    page_size: u32,
) -> Result<ArtistTracksPageDto, String> {
    let client = state.client.read().await.clone();
    client
        .artist_tracks_page(&artist_id, page, page_size.clamp(1, 100))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn get_artist_albums(
    state: tauri::State<'_, AppState>,
    artist_id: String,
) -> Result<Vec<AlbumSummaryDto>, String> {
    let client = state.client.read().await.clone();
    client
        .artist_all_albums(&artist_id)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn get_similar_artists(
    state: tauri::State<'_, AppState>,
    artist_id: String,
) -> Result<Vec<ArtistRef>, String> {
    let client = state.client.read().await.clone();
    client
        .artist_similar(&artist_id)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn get_user_playlists(state: tauri::State<'_, AppState>) -> Result<Vec<PlaylistDto>, String> {
    let uid = state.resolve_uid().await?;
    let client = state.client.read().await.clone();
    match client.user_playlists(uid).await {
        Ok(playlists) => {
            let _ = state.db.set_json("user_playlists", &playlists);
            Ok(playlists)
        }
        Err(err) => {
            if let Ok(Some(cached)) = state.db.get_json::<Vec<PlaylistDto>>("user_playlists") {
                return Ok(cached);
            }
            Err(err.to_string())
        }
    }
}

#[tauri::command]
async fn get_playlist_tracks(
    state: tauri::State<'_, AppState>,
    uid: u64,
    kind: u64,
) -> Result<Vec<TrackSummary>, String> {
    let client = state.client.read().await.clone();
    client
        .playlist_tracks(uid, kind)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn create_playlist(
    state: tauri::State<'_, AppState>,
    title: String,
    visibility: Option<String>,
) -> Result<PlaylistDto, String> {
    let trimmed = title.trim();
    if trimmed.is_empty() {
        return Err("Название плейлиста не может быть пустым".to_string());
    }
    let uid = state.resolve_uid().await?;
    let client = state.client.read().await.clone();
    let vis = visibility.as_deref().unwrap_or("private");
    client
        .create_playlist(uid, trimmed, vis)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn delete_playlist(
    state: tauri::State<'_, AppState>,
    kind: u64,
) -> Result<(), String> {
    let uid = state.resolve_uid().await?;
    let client = state.client.read().await.clone();
    client
        .delete_playlist(uid, kind)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn add_track_to_playlist(
    state: tauri::State<'_, AppState>,
    kind: u64,
    track_id: String,
    album_id: Option<u64>,
) -> Result<PlaylistDto, String> {
    let uid = state.resolve_uid().await?;
    let client = state.client.read().await.clone();
    client
        .add_track_to_playlist(uid, kind, &track_id, album_id)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn remove_track_from_playlist(
    state: tauri::State<'_, AppState>,
    kind: u64,
    track_id: String,
    position_hint: Option<usize>,
) -> Result<PlaylistDto, String> {
    let uid = state.resolve_uid().await?;
    let client = state.client.read().await.clone();
    client
        .remove_track_from_playlist(uid, kind, &track_id, position_hint)
        .await
        .map_err(|e| e.to_string())
}

fn update_cached_user_playlist(db: &StorageDb, updated: &PlaylistDto) {
    if let Ok(Some(mut list)) = db.get_json::<Vec<PlaylistDto>>("user_playlists") {
        let mut found = false;
        for item in &mut list {
            if item.uid == updated.uid && item.kind == updated.kind {
                *item = updated.clone();
                found = true;
                break;
            }
        }
        if found {
            let _ = db.set_json("user_playlists", &list);
        }
    }
}

#[tauri::command]
async fn rename_playlist(
    state: tauri::State<'_, AppState>,
    kind: u64,
    title: String,
) -> Result<PlaylistDto, String> {
    let trimmed = title.trim();
    if trimmed.is_empty() {
        return Err("Название плейлиста не может быть пустым".to_string());
    }
    let uid = state.resolve_uid().await?;
    let client = state.client.read().await.clone();
    let updated = client
        .rename_playlist(uid, kind, trimmed)
        .await
        .map_err(|e| e.to_string())?;
    update_cached_user_playlist(&state.db, &updated);
    Ok(updated)
}

#[tauri::command]
async fn upload_playlist_cover(
    state: tauri::State<'_, AppState>,
    kind: u64,
    image_base64: String,
    mime_type: Option<String>,
) -> Result<PlaylistDto, String> {
    use base64::Engine as _;

    let raw = image_base64.trim();
    let (inferred_mime, b64_payload) = if let Some(rest) = raw.strip_prefix("data:") {
        if let Some((meta, data)) = rest.split_once(',') {
            let mime = meta.split(';').next().unwrap_or("image/jpeg").trim();
            (Some(mime.to_string()), data.trim())
        } else {
            (None, raw)
        }
    } else {
        (None, raw)
    };

    let bytes = base64::engine::general_purpose::STANDARD
        .decode(b64_payload)
        .map_err(|e| format!("Некорректные данные изображения: {e}"))?;
    if bytes.is_empty() {
        return Err("Изображение пустое".to_string());
    }
    if bytes.len() > 10 * 1024 * 1024 {
        return Err("Размер изображения превышает 10 МБ".to_string());
    }

    let mime = mime_type
        .or(inferred_mime)
        .unwrap_or_else(|| "image/jpeg".to_string());
    let uid = state.resolve_uid().await?;
    let client = state.client.read().await.clone();
    let updated = client
        .upload_playlist_cover(uid, kind, bytes, &mime)
        .await
        .map_err(|e| e.to_string())?;
    update_cached_user_playlist(&state.db, &updated);
    Ok(updated)
}

#[tauri::command]
async fn clear_playlist_cover(
    state: tauri::State<'_, AppState>,
    kind: u64,
) -> Result<PlaylistDto, String> {
    let uid = state.resolve_uid().await?;
    let client = state.client.read().await.clone();
    let updated = client
        .clear_playlist_cover(uid, kind)
        .await
        .map_err(|e| e.to_string())?;
    update_cached_user_playlist(&state.db, &updated);
    Ok(updated)
}

#[tauri::command]
async fn move_playlist_track(
    state: tauri::State<'_, AppState>,
    kind: u64,
    from: usize,
    to: usize,
) -> Result<PlaylistDto, String> {
    let uid = state.resolve_uid().await?;
    let client = state.client.read().await.clone();
    client
        .move_playlist_track(uid, kind, from, to)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn remove_playlist_duplicates(
    state: tauri::State<'_, AppState>,
    kind: u64,
) -> Result<(PlaylistDto, usize), String> {
    let uid = state.resolve_uid().await?;
    let client = state.client.read().await.clone();
    client
        .remove_playlist_duplicates(uid, kind)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
async fn record_play_stat(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    track_id: String,
    title: String,
    artist: String,
    album: String,
    cover_url: Option<String>,
    played_sec: i64,
    day_key: String,
    hour: i64,
) -> Result<(), String> {
    state
        .db
        .record_play_event(
            &track_id,
            &title,
            &artist,
            &album,
            cover_url.as_deref(),
            played_sec,
            &day_key,
            hour,
        )
        .map_err(|e| e.to_string())?;

    let stats_sync = Arc::clone(&state.stats_sync);
    tauri::async_runtime::spawn(async move {
        let _ = stats_sync.sync_all_peers(&app).await;
    });
    Ok(())
}

#[tauri::command]
async fn get_listening_stats(
    state: tauri::State<'_, AppState>,
    period: String,
    sort: Option<String>,
    today_start_unix: Option<i64>,
    start_unix: Option<i64>,
    end_unix: Option<i64>,
) -> Result<ListeningStatsDto, String> {
    state
        .db
        .get_listening_stats(
            &period,
            sort.as_deref(),
            today_start_unix,
            start_unix,
            end_unix,
        )
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn clear_listening_stats(state: tauri::State<'_, AppState>) -> Result<(), String> {
    state
        .db
        .clear_listening_stats()
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn upload_local_track_to_playlist(
    state: tauri::State<'_, AppState>,
    kind: u64,
    filename: String,
    bytes: Vec<u8>,
) -> Result<String, String> {
    if bytes.is_empty() {
        return Err("Файл пуст".to_string());
    }
    let uid = state.resolve_uid().await?;
    let client = state.client.read().await.clone();
    client
        .upload_local_track_to_playlist(uid, kind, &filename, bytes)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn upload_local_id_to_playlist(
    state: tauri::State<'_, AppState>,
    kind: u64,
    local_track_id: String,
) -> Result<String, String> {
    let entries = state
        .db
        .get_json::<Vec<LocalTrackEntry>>("local_tracks")
        .ok()
        .flatten()
        .unwrap_or_default();
    let entry = entries
        .into_iter()
        .find(|e| e.track.id == local_track_id)
        .ok_or_else(|| "Локальный файл не найден в медиатеке".to_string())?;
    let path = std::path::PathBuf::from(&entry.path);
    let filename = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("track.mp3")
        .to_string();
    let bytes = tokio::fs::read(&path)
        .await
        .map_err(|e| format!("Не удалось прочитать файл: {e}"))?;
    let uid = state.resolve_uid().await?;
    let client = state.client.read().await.clone();
    client
        .upload_local_track_to_playlist(uid, kind, &filename, bytes)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn search_catalog(
    state: tauri::State<'_, AppState>,
    query: String,
) -> Result<SearchDto, String> {
    let trimmed = query.trim();
    if trimmed.is_empty() {
        return Ok(SearchDto {
            tracks: Vec::new(),
            albums: Vec::new(),
            artists: Vec::new(),
            playlists: Vec::new(),
        });
    }
    let client = state.client.read().await.clone();
    client.search(trimmed).await.map_err(|e| e.to_string())
}

#[tauri::command]
async fn get_album_details(
    state: tauri::State<'_, AppState>,
    album_id: u64,
) -> Result<AlbumDetailsDto, String> {
    let client = state.client.read().await.clone();
    client
        .album_with_tracks(album_id)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn get_artist_profile(
    state: tauri::State<'_, AppState>,
    artist_id: String,
) -> Result<ArtistProfileDto, String> {
    let client = state.client.read().await.clone();
    client
        .artist_brief_info(&artist_id)
        .await
        .map_err(|e| e.to_string())
}

#[derive(Debug, Clone, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct LocalizedSystemLabels {
    tray_play_pause: String,
    tray_next: String,
    tray_prev: String,
    tray_like: String,
    tray_show: String,
    tray_quit: String,
    thumb_dislike: String,
    thumb_undislike: String,
    thumb_prev: String,
    thumb_play: String,
    thumb_pause: String,
    thumb_next: String,
    thumb_like: String,
    thumb_unlike: String,
}

#[tauri::command]
fn set_app_language(
    app: tauri::AppHandle,
    language: String,
    labels: LocalizedSystemLabels,
) -> Result<(), String> {
    tray::update_labels(
        &app,
        &tray::TrayLabels {
            play_pause: &labels.tray_play_pause,
            next: &labels.tray_next,
            prev: &labels.tray_prev,
            like: &labels.tray_like,
            show: &labels.tray_show,
            quit: &labels.tray_quit,
        },
    );
    win_media::update_labels(win_media::ThumbLabels {
        dislike: labels.thumb_dislike,
        undislike: labels.thumb_undislike,
        prev: labels.thumb_prev,
        play: labels.thumb_play,
        pause: labels.thumb_pause,
        next: labels.thumb_next,
        like: labels.thumb_like,
        unlike: labels.thumb_unlike,
    });
    let _ = app.emit("app:language-changed", language);
    Ok(())
}

#[tauri::command]
async fn set_album_presave(
    state: tauri::State<'_, AppState>,
    album_id: u64,
    presaved: bool,
) -> Result<(), String> {
    let uid = state.resolve_uid().await?;
    let client = state.client.read().await.clone();
    if presaved {
        client
            .users_presaves_add(uid, album_id, true)
            .await
            .map_err(|e| e.to_string())
    } else {
        client
            .users_presaves_remove(uid, album_id)
            .await
            .map_err(|e| e.to_string())
    }
}

fn sanitize_station_icon_key(station_id: &str) -> String {
    let mut out = String::with_capacity(station_id.len());
    for ch in station_id.chars() {
        if ch.is_ascii_alphanumeric() || ch == '_' || ch == '-' {
            out.push(ch);
        } else if ch == ':' {
            out.push_str("__");
        } else {
            out.push('_');
        }
    }
    if out.is_empty() {
        "station".to_string()
    } else {
        out
    }
}

fn station_icon_mime_for_ext(ext: &str) -> &'static str {
    match ext {
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "webp" => "image/webp",
        "jpg" | "jpeg" => "image/jpeg",
        _ => "application/octet-stream",
    }
}

fn detect_station_icon_ext(content_type: Option<&str>, url: &str, bytes: &[u8]) -> &'static str {
    if let Some(ct) = content_type {
        let lower = ct.to_ascii_lowercase();
        if lower.contains("svg") {
            return "svg";
        }
        if lower.contains("png") {
            return "png";
        }
        if lower.contains("webp") {
            return "webp";
        }
        if lower.contains("jpeg") || lower.contains("jpg") {
            return "jpg";
        }
    }
    let path_lower = url.split(['?', '#']).next().unwrap_or(url).to_ascii_lowercase();
    if path_lower.ends_with(".svg") {
        return "svg";
    }
    if path_lower.ends_with(".png") {
        return "png";
    }
    if path_lower.ends_with(".webp") {
        return "webp";
    }
    if path_lower.ends_with(".jpg") || path_lower.ends_with(".jpeg") {
        return "jpg";
    }
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        return "png";
    }
    if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        return "webp";
    }
    if bytes.starts_with(b"\xff\xd8\xff") {
        return "jpg";
    }
    let prefix = std::str::from_utf8(&bytes[..bytes.len().min(256)]).unwrap_or("");
    if prefix.trim_start().starts_with("<svg") || prefix.contains("<svg") {
        return "svg";
    }
    "png"
}

fn encode_station_icon_data_url(ext: &str, bytes: &[u8]) -> String {
    use base64::Engine as _;
    let mime = station_icon_mime_for_ext(ext);
    let b64 = base64::engine::general_purpose::STANDARD.encode(bytes);
    format!("data:{mime};base64,{b64}")
}

fn read_cached_station_icon(cache_dir: &std::path::Path, safe_id: &str) -> Option<String> {
    for ext in ["svg", "png", "webp", "jpg"] {
        let path = cache_dir.join(format!("{safe_id}.{ext}"));
        if let Ok(bytes) = std::fs::read(&path) {
            if !bytes.is_empty() {
                return Some(encode_station_icon_data_url(ext, &bytes));
            }
        }
    }
    None
}

async fn hydrate_station_icons_locally(
    stations: &mut [WaveStationDto],
    app_data_dir: &std::path::Path,
) {
    let cache_dir = app_data_dir.join("station-icons");
    let _ = std::fs::create_dir_all(&cache_dir);

    let mut to_download: Vec<(usize, String, String)> = Vec::new();
    for (idx, st) in stations.iter_mut().enumerate() {
        let safe_id = sanitize_station_icon_key(&st.id);
        if let Some(data_url) = read_cached_station_icon(&cache_dir, &safe_id) {
            st.icon_url = Some(data_url);
            continue;
        }
        if let Some(remote) = st.icon_url.as_deref() {
            let trimmed = remote.trim();
            if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
                to_download.push((idx, safe_id, trimmed.to_string()));
            }
        }
    }

    if to_download.is_empty() {
        return;
    }

    let http = match reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(5))
        .build()
    {
        Ok(c) => c,
        Err(_) => return,
    };

    let downloads = to_download.into_iter().map(|(idx, safe_id, url)| {
        let http = http.clone();
        let cache_dir = cache_dir.clone();
        async move {
            let resp = http.get(&url).send().await.ok()?;
            if !resp.status().is_success() {
                return None;
            }
            let content_type = resp
                .headers()
                .get(reqwest::header::CONTENT_TYPE)
                .and_then(|v| v.to_str().ok())
                .map(str::to_string);
            let bytes = resp.bytes().await.ok()?;
            if bytes.is_empty() {
                return None;
            }
            let ext = detect_station_icon_ext(content_type.as_deref(), &url, &bytes);
            let final_path = cache_dir.join(format!("{safe_id}.{ext}"));
            let tmp_path = cache_dir.join(format!("{safe_id}.{ext}.tmp"));
            if std::fs::write(&tmp_path, &bytes).is_ok() {
                let _ = std::fs::rename(&tmp_path, &final_path);
            }
            Some((idx, encode_station_icon_data_url(ext, &bytes)))
        }
    });

    for result in futures_util::future::join_all(downloads).await.into_iter().flatten() {
        let (idx, data_url) = result;
        if let Some(st) = stations.get_mut(idx) {
            st.icon_url = Some(data_url);
        }
    }
}

#[tauri::command]
async fn get_for_you_feed(state: tauri::State<'_, AppState>) -> Result<ForYouFeedDto, String> {
    let client = state.client.read().await.clone();
    match client.for_you_feed().await {
        Ok(mut feed) => {
            hydrate_station_icons_locally(&mut feed.stations, &state.storage.app_data_dir).await;
            let _ = state.db.set_json("for_you_feed", &feed);
            Ok(feed)
        }
        Err(err) => {
            if let Ok(Some(mut cached)) = state.db.get_json::<ForYouFeedDto>("for_you_feed") {
                hydrate_station_icons_locally(&mut cached.stations, &state.storage.app_data_dir)
                    .await;
                return Ok(cached);
            }
            Err(err.to_string())
        }
    }
}

#[tauri::command]
async fn get_in_style_albums(
    artist_id: String,
    state: tauri::State<'_, AppState>,
) -> Result<Vec<AlbumSummaryDto>, String> {
    let client = state.client.read().await.clone();
    let cache_key = format!("in_style_albums:{artist_id}");
    match client.artist_in_style_albums(&artist_id).await {
        Ok(albums) => {
            if !albums.is_empty() {
                let _ = state.db.set_json(&cache_key, &albums);
            }
            Ok(albums)
        }
        Err(err) => {
            if let Ok(Some(cached)) = state.db.get_json::<Vec<AlbumSummaryDto>>(&cache_key) {
                return Ok(cached);
            }
            Err(err.to_string())
        }
    }
}

#[tauri::command]
async fn toggle_track_like(
    state: tauri::State<'_, AppState>,
    track_id: String,
    liked: bool,
) -> Result<(), String> {
    let uid = state.resolve_uid().await?;
    let client = state.client.read().await.clone();
    client
        .set_track_like(uid, &track_id, liked)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn get_track_lyrics(
    state: tauri::State<'_, AppState>,
    track_id: String,
    title: Option<String>,
    artist: Option<String>,
    album: Option<String>,
    duration_sec: Option<f64>,
    providers: Option<Vec<String>>,
    prefer_word_sync: Option<bool>,
    force_refresh: Option<bool>,
) -> Result<TrackLyricsDto, String> {
    let prov_list = providers
        .filter(|p| !p.is_empty())
        .unwrap_or_else(|| {
            vec![
                "better_lyrics".to_string(),
                "lrcmux".to_string(),
                "lrclib".to_string(),
                "yandex".to_string(),
            ]
        });
    let prefer_word = prefer_word_sync.unwrap_or(true);
    let cache_key = format!(
        "lyrics_v2:{track_id}:{}:{prefer_word}",
        prov_list.join(",")
    );

    if !force_refresh.unwrap_or(false) {
        if let Ok(Some(cached)) = state.db.get_json::<TrackLyricsDto>(&cache_key) {
            return Ok(cached);
        }
    }

    let client = state.client.read().await.clone();
    let req = ym_api::lyrics::LyricsLookupRequest {
        track_id,
        title: title.unwrap_or_default(),
        artist: artist.unwrap_or_default(),
        album: album.unwrap_or_default(),
        duration_sec: duration_sec.unwrap_or(0.0),
        providers: prov_list,
        prefer_word_sync: prefer_word,
    };
    let dto = ym_api::lyrics::resolve_lyrics_multi(&client, &req)
        .await
        .map_err(|e| e.to_string())?;
    let _ = state.db.set_json(&cache_key, &dto);
    Ok(dto)
}

#[tauri::command]
async fn genius_search(
    query: String,
    api_token: Option<String>,
) -> Result<genius::GeniusSearchResult, String> {
    genius::search_multi(&query, api_token.as_deref()).await
}

#[tauri::command]
async fn genius_get_song(
    state: tauri::State<'_, AppState>,
    song_id: u64,
    force_refresh: Option<bool>,
    include_lyrics: Option<bool>,
    api_token: Option<String>,
) -> Result<genius::GeniusSongDetails, String> {
    let want_lyrics = include_lyrics.unwrap_or(false);
    let cache_key = format!("genius_song_v1:{song_id}:{want_lyrics}");
    if !force_refresh.unwrap_or(false) {
        if let Ok(Some(cached)) = state.db.get_json::<genius::GeniusSongDetails>(&cache_key) {
            if !want_lyrics || cached.lyrics.is_some() {
                return Ok(cached);
            }
        }
    }
    let dto = genius::get_song_details(song_id, want_lyrics, api_token.as_deref()).await?;
    let _ = state.db.set_json(&cache_key, &dto);
    if want_lyrics && dto.lyrics.is_some() {
        let meta_key = format!("genius_song_v1:{song_id}:false");
        let _ = state.db.set_json(&meta_key, &dto);
    }
    Ok(dto)
}

#[tauri::command]
async fn genius_resolve_track(
    state: tauri::State<'_, AppState>,
    title: String,
    artist: String,
    album: Option<String>,
    force_refresh: Option<bool>,
    include_lyrics: Option<bool>,
    api_token: Option<String>,
) -> Result<genius::GeniusSongDetails, String> {
    let _ = album;
    let want_lyrics = include_lyrics.unwrap_or(false);
    let norm = format!(
        "{}::{}",
        genius::normalize_for_match(&artist),
        genius::normalize_for_match(&title)
    );
    let cache_key = format!("genius_resolve_track_v1:{norm}:{want_lyrics}");
    if !force_refresh.unwrap_or(false) {
        if let Ok(Some(cached)) = state.db.get_json::<genius::GeniusSongDetails>(&cache_key) {
            if !want_lyrics || cached.lyrics.is_some() {
                return Ok(cached);
            }
        }
    }
    let dto = genius::resolve_track(&title, &artist, want_lyrics, api_token.as_deref()).await?;
    let _ = state.db.set_json(&cache_key, &dto);
    let song_key = format!("genius_song_v1:{}:{want_lyrics}", dto.id);
    let _ = state.db.set_json(&song_key, &dto);
    Ok(dto)
}

#[tauri::command]
async fn genius_get_artist(
    state: tauri::State<'_, AppState>,
    artist_id: u64,
    force_refresh: Option<bool>,
    api_token: Option<String>,
) -> Result<genius::GeniusArtistDetails, String> {
    let cache_key = format!("genius_artist_v1:{artist_id}");
    if !force_refresh.unwrap_or(false) {
        if let Ok(Some(cached)) = state.db.get_json::<genius::GeniusArtistDetails>(&cache_key) {
            return Ok(cached);
        }
    }
    let dto = genius::get_artist_details(artist_id, api_token.as_deref()).await?;
    let _ = state.db.set_json(&cache_key, &dto);
    Ok(dto)
}

#[tauri::command]
async fn genius_resolve_artist(
    state: tauri::State<'_, AppState>,
    name: String,
    force_refresh: Option<bool>,
    api_token: Option<String>,
) -> Result<genius::GeniusArtistDetails, String> {
    let norm = genius::normalize_for_match(&name);
    let cache_key = format!("genius_resolve_artist_v1:{norm}");
    if !force_refresh.unwrap_or(false) {
        if let Ok(Some(cached)) = state.db.get_json::<genius::GeniusArtistDetails>(&cache_key) {
            return Ok(cached);
        }
    }
    let dto = genius::resolve_artist(&name, api_token.as_deref()).await?;
    let _ = state.db.set_json(&cache_key, &dto);
    let id_key = format!("genius_artist_v1:{}", dto.id);
    let _ = state.db.set_json(&id_key, &dto);
    Ok(dto)
}

#[tauri::command]
async fn genius_get_album(
    state: tauri::State<'_, AppState>,
    album_id: u64,
    force_refresh: Option<bool>,
) -> Result<genius::GeniusAlbumDetails, String> {
    let cache_key = format!("genius_album_v1:{album_id}");
    if !force_refresh.unwrap_or(false) {
        if let Ok(Some(cached)) = state.db.get_json::<genius::GeniusAlbumDetails>(&cache_key) {
            return Ok(cached);
        }
    }
    let dto = genius::get_album_details(album_id).await?;
    let _ = state.db.set_json(&cache_key, &dto);
    Ok(dto)
}

#[tauri::command]
async fn genius_resolve_album(
    state: tauri::State<'_, AppState>,
    title: String,
    artist: String,
    force_refresh: Option<bool>,
    api_token: Option<String>,
) -> Result<genius::GeniusAlbumDetails, String> {
    let norm = format!(
        "{}::{}",
        genius::normalize_for_match(&artist),
        genius::normalize_for_match(&title)
    );
    let cache_key = format!("genius_resolve_album_v1:{norm}");
    if !force_refresh.unwrap_or(false) {
        if let Ok(Some(cached)) = state.db.get_json::<genius::GeniusAlbumDetails>(&cache_key) {
            return Ok(cached);
        }
    }
    let dto = genius::resolve_album(&title, &artist, api_token.as_deref()).await?;
    let _ = state.db.set_json(&cache_key, &dto);
    let id_key = format!("genius_album_v1:{}", dto.id);
    let _ = state.db.set_json(&id_key, &dto);
    Ok(dto)
}

fn default_translate_provider() -> String {
    "google".to_string()
}

#[derive(Debug, Clone, Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TranslatedLyricsDto {
    pub target_lang: String,
    pub detected_lang: Option<String>,
    pub same_language: bool,
    pub lines: Vec<String>,
    #[serde(default = "default_translate_provider")]
    pub provider_id: String,
}

fn normalize_translate_provider(raw: Option<&str>) -> &'static str {
    match raw.map(|s| s.trim().to_ascii_lowercase()).as_deref() {
        Some("google") => "google",
        Some("bing") => "bing",
        _ => "yandex",
    }
}

fn translate_fallback_order(primary: &'static str) -> [&'static str; 3] {
    match primary {
        "google" => ["google", "bing", "yandex"],
        "bing" => ["bing", "google", "yandex"],
        _ => ["yandex", "google", "bing"],
    }
}

fn normalize_lang_code(raw: &str) -> String {
    let trimmed = raw.trim().to_ascii_lowercase();
    let base = trimmed
        .split(['-', '_'])
        .next()
        .unwrap_or("")
        .trim();
    if base.is_empty() {
        "ru".to_string()
    } else {
        base.to_string()
    }
}

fn fnv1a_hash_lines(lines: &[String]) -> String {
    let mut hash: u64 = 0xcbf29ce484222325;
    for line in lines {
        for b in line.as_bytes() {
            hash ^= *b as u64;
            hash = hash.wrapping_mul(0x100000001b3);
        }
        hash ^= b'\n' as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    format!("{hash:016x}")
}

async fn fetch_google_translate_chunk(
    client: &reqwest::Client,
    text: &str,
    target_lang: &str,
) -> Result<(String, Option<String>), String> {
    let resp = client
        .get("https://translate.googleapis.com/translate_a/single")
        .query(&[
            ("client", "gtx"),
            ("sl", "auto"),
            ("tl", target_lang),
            ("dt", "t"),
            ("q", text),
        ])
        .timeout(std::time::Duration::from_secs(10))
        .send()
        .await
        .map_err(|e| format!("Google translation request failed: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("Google translation HTTP status {}", resp.status()));
    }

    let json: serde_json::Value = resp
        .json()
        .await
        .map_err(|e| format!("Google translation JSON parse failed: {e}"))?;

    let mut out = String::new();
    if let Some(segments) = json.get(0).and_then(|v| v.as_array()) {
        for seg in segments {
            if let Some(part) = seg.get(0).and_then(|v| v.as_str()) {
                out.push_str(part);
            }
        }
    }
    let detected = json
        .get(2)
        .and_then(|v| v.as_str())
        .map(normalize_lang_code);

    Ok((out, detected))
}

async fn translate_lines_google(
    client: &reqwest::Client,
    total_len: usize,
    non_empty: &[(usize, String)],
    target_lang: &str,
) -> Result<(Vec<String>, Option<String>), String> {
    let mut out_lines: Vec<String> = vec![String::new(); total_len];
    let mut detected_lang: Option<String> = None;
    let mut chunks: Vec<Vec<(usize, String)>> = Vec::new();
    let mut cur_chunk: Vec<(usize, String)> = Vec::new();
    let mut cur_len: usize = 0;

    for item in non_empty {
        let add_len = item.1.len() + 1;
        if !cur_chunk.is_empty() && cur_len + add_len > 1500 {
            chunks.push(cur_chunk);
            cur_chunk = Vec::new();
            cur_len = 0;
        }
        cur_len += add_len;
        cur_chunk.push(item.clone());
    }
    if !cur_chunk.is_empty() {
        chunks.push(cur_chunk);
    }

    for chunk in chunks {
        let joined = chunk
            .iter()
            .map(|(_, s)| s.as_str())
            .collect::<Vec<_>>()
            .join("\n");
        let (translated, det) = fetch_google_translate_chunk(client, &joined, target_lang).await?;
        if detected_lang.is_none() {
            detected_lang = det;
        }
        let split_lines: Vec<&str> = translated.split('\n').collect();
        if split_lines.len() == chunk.len() {
            for ((idx, _), tr) in chunk.iter().zip(split_lines.iter()) {
                out_lines[*idx] = tr.trim().to_string();
            }
        } else {
            // Fallback when the translator altered line breaks inside a batch
            for (idx, orig) in &chunk {
                if let Ok((single, det_single)) =
                    fetch_google_translate_chunk(client, orig, target_lang).await
                {
                    if detected_lang.is_none() {
                        detected_lang = det_single;
                    }
                    out_lines[*idx] = single.trim().to_string();
                } else {
                    out_lines[*idx] = orig.clone();
                }
            }
        }
    }

    Ok((out_lines, detected_lang))
}

async fn translate_lines_yandex(
    client: &reqwest::Client,
    total_len: usize,
    non_empty: &[(usize, String)],
    target_lang: &str,
) -> Result<(Vec<String>, Option<String>), String> {
    let mut out_lines: Vec<String> = vec![String::new(); total_len];
    let mut detected_lang: Option<String> = None;
    let mut chunks: Vec<Vec<(usize, String)>> = Vec::new();
    let mut cur_chunk: Vec<(usize, String)> = Vec::new();
    let mut cur_len: usize = 0;

    for item in non_empty {
        let add_len = item.1.len();
        if !cur_chunk.is_empty() && (cur_chunk.len() >= 40 || cur_len + add_len > 4000) {
            chunks.push(cur_chunk);
            cur_chunk = Vec::new();
            cur_len = 0;
        }
        cur_len += add_len;
        cur_chunk.push(item.clone());
    }
    if !cur_chunk.is_empty() {
        chunks.push(cur_chunk);
    }

    for chunk in chunks {
        let pairs: Vec<(&str, &str)> = chunk.iter().map(|(_, s)| ("text", s.as_str())).collect();
        let resp = client
            .post("https://browser.translate.yandex.net/api/v1/tr.json/translate")
            .query(&[("srv", "browser_video_translation"), ("lang", target_lang)])
            .form(&pairs)
            .timeout(std::time::Duration::from_secs(10))
            .send()
            .await
            .map_err(|e| format!("Yandex translation request failed: {e}"))?;

        if !resp.status().is_success() {
            return Err(format!("Yandex translation HTTP status {}", resp.status()));
        }

        let json: serde_json::Value = resp
            .json()
            .await
            .map_err(|e| format!("Yandex translation JSON parse failed: {e}"))?;

        if json.get("code").and_then(|v| v.as_i64()) != Some(200) {
            return Err(format!(
                "Yandex translation API error: {}",
                json.get("message")
                    .and_then(|v| v.as_str())
                    .unwrap_or("unexpected code")
            ));
        }

        let arr = json
            .get("text")
            .and_then(|v| v.as_array())
            .ok_or_else(|| "Yandex translation response missing text array".to_string())?;

        if arr.len() != chunk.len() {
            return Err(format!(
                "Yandex translation line count mismatch: expected {}, got {}",
                chunk.len(),
                arr.len()
            ));
        }

        if detected_lang.is_none() {
            if let Some(lang_pair) = json.get("lang").and_then(|v| v.as_str()) {
                if let Some(src) = lang_pair.split('-').next() {
                    if !src.trim().is_empty() {
                        detected_lang = Some(normalize_lang_code(src));
                    }
                }
            }
        }

        for ((idx, orig), tr_val) in chunk.iter().zip(arr.iter()) {
            let tr = tr_val.as_str().unwrap_or(orig.as_str());
            out_lines[*idx] = tr.trim().to_string();
        }
    }

    Ok((out_lines, detected_lang))
}

async fn translate_lines_bing(
    client: &reqwest::Client,
    total_len: usize,
    non_empty: &[(usize, String)],
    target_lang: &str,
) -> Result<(Vec<String>, Option<String>), String> {
    const EDGE_UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0";

    let mut out_lines: Vec<String> = vec![String::new(); total_len];
    let mut detected_lang: Option<String> = None;
    let mut chunks: Vec<Vec<(usize, String)>> = Vec::new();
    let mut cur_chunk: Vec<(usize, String)> = Vec::new();
    let mut cur_len: usize = 0;

    for item in non_empty {
        let add_len = item.1.len();
        if !cur_chunk.is_empty() && (cur_chunk.len() >= 50 || cur_len + add_len > 4500) {
            chunks.push(cur_chunk);
            cur_chunk = Vec::new();
            cur_len = 0;
        }
        cur_len += add_len;
        cur_chunk.push(item.clone());
    }
    if !cur_chunk.is_empty() {
        chunks.push(cur_chunk);
    }

    for chunk in chunks {
        let texts: Vec<&str> = chunk.iter().map(|(_, s)| s.as_str()).collect();
        let resp = client
            .post("https://edge.microsoft.com/translate/translatetext")
            .query(&[
                ("from", ""),
                ("to", target_lang),
                ("isEnterpriseClient", "false"),
            ])
            .header(reqwest::header::USER_AGENT, EDGE_UA)
            .json(&texts)
            .timeout(std::time::Duration::from_secs(10))
            .send()
            .await
            .map_err(|e| format!("Bing translation request failed: {e}"))?;

        if !resp.status().is_success() {
            return Err(format!("Bing translation HTTP status {}", resp.status()));
        }

        let json: serde_json::Value = resp
            .json()
            .await
            .map_err(|e| format!("Bing translation JSON parse failed: {e}"))?;

        let arr = json
            .as_array()
            .ok_or_else(|| "Bing translation response is not an array".to_string())?;

        if arr.len() != chunk.len() {
            return Err(format!(
                "Bing translation line count mismatch: expected {}, got {}",
                chunk.len(),
                arr.len()
            ));
        }

        for ((idx, orig), item) in chunk.iter().zip(arr.iter()) {
            if detected_lang.is_none() {
                if let Some(lang) = item
                    .get("detectedLanguage")
                    .and_then(|v| v.get("language"))
                    .and_then(|v| v.as_str())
                {
                    if !lang.trim().is_empty() {
                        detected_lang = Some(normalize_lang_code(lang));
                    }
                }
            }
            let tr = item
                .get("translations")
                .and_then(|v| v.as_array())
                .and_then(|a| a.first())
                .and_then(|t| t.get("text"))
                .and_then(|v| v.as_str())
                .unwrap_or(orig.as_str());
            out_lines[*idx] = tr.trim().to_string();
        }
    }

    Ok((out_lines, detected_lang))
}

#[tauri::command]
async fn genesis_pro_auth_yandex(
    state: tauri::State<'_, AppState>,
    relay_url: String,
) -> Result<serde_json::Value, String> {
    let token = state
        .oauth_token()
        .await
        .ok_or_else(|| "Сначала войдите в аккаунт Яндекс Музыки".to_string())?;
    let base = relay_url.trim().trim_end_matches('/');
    if base.is_empty() {
        return Err("Invalid server URL".to_string());
    }
    let client = reqwest::Client::builder()
        .user_agent("YandexMusicGenesis/1.0")
        .build()
        .map_err(|e| e.to_string())?;
    let res = client
        .post(format!("{base}/api/auth/yandex"))
        .json(&serde_json::json!({ "yandexToken": token }))
        .send()
        .await
        .map_err(|e| format!("Не удалось связаться с сервером Genesis Pro: {e}"))?;
    let status = res.status();
    let val = res
        .json::<serde_json::Value>()
        .await
        .unwrap_or_else(|_| serde_json::json!({}));
    if !status.is_success() {
        let msg = val
            .get("error")
            .and_then(|v| v.as_str())
            .map(ToString::to_string)
            .unwrap_or_else(|| format!("HTTP {}", status.as_u16()));
        return Err(msg);
    }
    Ok(val)
}

#[tauri::command]
async fn translate_lyrics(
    state: tauri::State<'_, AppState>,
    track_id: String,
    lines: Vec<String>,
    target_lang: String,
    provider: Option<String>,
    force_refresh: Option<bool>,
) -> Result<TranslatedLyricsDto, String> {
    let primary = normalize_translate_provider(provider.as_deref());
    let lang = normalize_lang_code(&target_lang);
    let hash = fnv1a_hash_lines(&lines);
    let refresh = force_refresh.unwrap_or(false);

    if !refresh {
        let primary_key = format!("lyrics_tr_v2:{primary}:{track_id}:{lang}:{hash}");
        if let Ok(Some(cached)) = state.db.get_json::<TranslatedLyricsDto>(&primary_key) {
            return Ok(cached);
        }
    }

    let non_empty: Vec<(usize, String)> = lines
        .iter()
        .enumerate()
        .filter_map(|(i, l)| {
            let trimmed = l.trim();
            if trimmed.is_empty() {
                None
            } else {
                Some((i, trimmed.to_string()))
            }
        })
        .collect();

    if non_empty.is_empty() {
        return Ok(TranslatedLyricsDto {
            target_lang: lang,
            detected_lang: None,
            same_language: true,
            lines: vec![String::new(); lines.len()],
            provider_id: primary.to_string(),
        });
    }

    let http_client = reqwest::Client::builder()
        .user_agent("YandexMusicGenesis/1.0")
        .build()
        .map_err(|e| e.to_string())?;

    let mut errors: Vec<String> = Vec::new();
    for prov in translate_fallback_order(primary) {
        let cache_key = format!("lyrics_tr_v2:{prov}:{track_id}:{lang}:{hash}");
        if prov != primary && !refresh {
            if let Ok(Some(cached)) = state.db.get_json::<TranslatedLyricsDto>(&cache_key) {
                return Ok(cached);
            }
        }

        let res = match prov {
            "yandex" => translate_lines_yandex(&http_client, lines.len(), &non_empty, &lang).await,
            "bing" => translate_lines_bing(&http_client, lines.len(), &non_empty, &lang).await,
            _ => translate_lines_google(&http_client, lines.len(), &non_empty, &lang).await,
        };

        match res {
            Ok((out_lines, detected_lang)) => {
                let all_unchanged = lines
                    .iter()
                    .zip(out_lines.iter())
                    .filter(|(orig, _)| !orig.trim().is_empty())
                    .all(|(orig, tr)| orig.trim().eq_ignore_ascii_case(tr.trim()));

                let same_language = detected_lang
                    .as_deref()
                    .map(|d| d == lang.as_str())
                    .unwrap_or(false)
                    || all_unchanged;

                let dto = TranslatedLyricsDto {
                    target_lang: lang,
                    detected_lang,
                    same_language,
                    lines: out_lines,
                    provider_id: prov.to_string(),
                };
                let _ = state.db.set_json(&cache_key, &dto);
                return Ok(dto);
            }
            Err(e) => {
                errors.push(format!("{prov}: {e}"));
            }
        }
    }

    Err(errors.join("; "))
}

#[tauri::command]
async fn get_offline_tracks(state: tauri::State<'_, AppState>) -> Result<Vec<TrackSummary>, String> {
    Ok(state
        .db
        .get_json::<Vec<TrackSummary>>("offline_tracks")
        .ok()
        .flatten()
        .unwrap_or_default())
}

#[tauri::command]
async fn get_offline_track_sizes(
    state: tauri::State<'_, AppState>,
) -> Result<std::collections::HashMap<String, u64>, String> {
    Ok(state.stream_proxy.get_offline_track_sizes().await)
}

fn resolve_requested_quality(quality: Option<String>, prefer_lossless: Option<bool>) -> String {
    if let Some(q) = quality {
        match q.trim().to_ascii_lowercase().as_str() {
            "low" | "lq" => return "low".to_string(),
            "high" | "nq" => return "high".to_string(),
            "lossless" => return "lossless".to_string(),
            _ => {}
        }
    }
    if prefer_lossless == Some(false) {
        "high".to_string()
    } else {
        "lossless".to_string()
    }
}

#[tauri::command]
async fn download_track_offline(
    state: tauri::State<'_, AppState>,
    track: TrackSummary,
    quality: Option<String>,
    prefer_lossless: Option<bool>,
) -> Result<PreparedTrackStream, String> {
    let req_quality = resolve_requested_quality(quality, prefer_lossless);
    let prepared = state
        .stream_proxy
        .download_track_offline(&track.id, &req_quality)
        .await
        .map_err(|e| e.to_string())?;

    let mut list = state
        .db
        .get_json::<Vec<TrackSummary>>("offline_tracks")
        .ok()
        .flatten()
        .unwrap_or_default();
    if !list.iter().any(|t| t.id == track.id) {
        list.insert(0, track);
        let _ = state.db.set_json("offline_tracks", &list);
    }
    Ok(prepared)
}

#[tauri::command]
async fn remove_offline_track(
    state: tauri::State<'_, AppState>,
    track_id: String,
) -> Result<(), String> {
    state.stream_proxy.remove_offline_track(&track_id).await;
    let mut list = state
        .db
        .get_json::<Vec<TrackSummary>>("offline_tracks")
        .ok()
        .flatten()
        .unwrap_or_default();
    list.retain(|t| t.id != track_id);
    let _ = state.db.set_json("offline_tracks", &list);
    Ok(())
}

#[tauri::command]
async fn save_app_settings(
    state: tauri::State<'_, AppState>,
    settings: serde_json::Value,
) -> Result<(), String> {
    if let Some(vol) = settings.get("volume").and_then(|v| v.as_f64()) {
        state.ynison.set_local_volume(vol);
    }
    state
        .db
        .set_json("app_settings", &settings)
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn load_app_settings(
    state: tauri::State<'_, AppState>,
) -> Result<Option<serde_json::Value>, String> {
    state
        .db
        .get_json::<serde_json::Value>("app_settings")
        .map_err(|e| e.to_string())
}

#[derive(Debug, Clone, Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalTrackEntry {
    pub track: TrackSummary,
    pub path: String,
}

fn collect_audio_files(dir: &std::path::Path, out: &mut Vec<std::path::PathBuf>) {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            collect_audio_files(&path, out);
        } else if let Some(ext) = path.extension().and_then(|e| e.to_str()) {
            let lower = ext.to_lowercase();
            if matches!(lower.as_str(), "mp3" | "flac" | "m4a" | "ogg" | "wav") {
                out.push(path);
            }
        }
    }
}

#[tauri::command]
async fn scan_local_folder(
    state: tauri::State<'_, AppState>,
    folder_path: String,
) -> Result<Vec<TrackSummary>, String> {
    let trimmed = folder_path.trim().to_string();
    let dir = std::path::PathBuf::from(&trimmed);
    if !dir.is_dir() {
        return Err("Папка не найдена".to_string());
    }

    let mut folders = state
        .db
        .get_json::<Vec<String>>("local_folders")
        .ok()
        .flatten()
        .unwrap_or_default();
    if !folders.contains(&trimmed) {
        folders.push(trimmed.clone());
        let _ = state.db.set_json("local_folders", &folders);
    }

    let mut files = Vec::new();
    for f in &folders {
        collect_audio_files(std::path::Path::new(f), &mut files);
    }

    let mut entries = Vec::with_capacity(files.len());
    for (idx, path) in files.into_iter().enumerate() {
        let stem = path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("Без названия")
            .to_string();
        let (artist, title) = match stem.split_once(" - ") {
            Some((a, t)) => (a.trim().to_string(), t.trim().to_string()),
            None => (
                path.parent()
                    .and_then(|p| p.file_name())
                    .and_then(|n| n.to_str())
                    .unwrap_or("Локальный файл")
                    .to_string(),
                stem,
            ),
        };
        let local_id = format!("local:{idx}");
        state
            .stream_proxy
            .register_local_file(&local_id, path.clone())
            .await;
        entries.push(LocalTrackEntry {
            track: TrackSummary {
                id: local_id,
                album_id: None,
                title,
                artist,
                artists: Vec::new(),
                album: "Локальные файлы".to_string(),
                duration_ms: 0,
                cover_url: None,
                available: true,
                explicit: false,
                accent_color: None,
            },
            path: path.display().to_string(),
        });
    }

    let _ = state.db.set_json("local_tracks", &entries);
    Ok(entries.into_iter().map(|e| e.track).collect())
}

#[tauri::command]
async fn get_local_library(
    state: tauri::State<'_, AppState>,
) -> Result<(Vec<String>, Vec<TrackSummary>), String> {
    let folders = state
        .db
        .get_json::<Vec<String>>("local_folders")
        .ok()
        .flatten()
        .unwrap_or_default();
    let entries = state
        .db
        .get_json::<Vec<LocalTrackEntry>>("local_tracks")
        .ok()
        .flatten()
        .unwrap_or_default();
    for e in &entries {
        state
            .stream_proxy
            .register_local_file(&e.track.id, std::path::PathBuf::from(&e.path))
            .await;
    }
    Ok((folders, entries.into_iter().map(|e| e.track).collect()))
}

#[tauri::command]
async fn remove_local_folder(
    state: tauri::State<'_, AppState>,
    folder_path: String,
) -> Result<(Vec<String>, Vec<TrackSummary>), String> {
    let mut folders = state
        .db
        .get_json::<Vec<String>>("local_folders")
        .ok()
        .flatten()
        .unwrap_or_default();
    folders.retain(|f| f != &folder_path);
    let _ = state.db.set_json("local_folders", &folders);

    let mut files = Vec::new();
    for f in &folders {
        collect_audio_files(std::path::Path::new(f), &mut files);
    }
    let mut entries = Vec::with_capacity(files.len());
    for (idx, path) in files.into_iter().enumerate() {
        let stem = path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("Без названия")
            .to_string();
        let (artist, title) = match stem.split_once(" - ") {
            Some((a, t)) => (a.trim().to_string(), t.trim().to_string()),
            None => ("Локальный файл".to_string(), stem),
        };
        let local_id = format!("local:{idx}");
        state
            .stream_proxy
            .register_local_file(&local_id, path.clone())
            .await;
        entries.push(LocalTrackEntry {
            track: TrackSummary {
                id: local_id,
                album_id: None,
                title,
                artist,
                artists: Vec::new(),
                album: "Локальные файлы".to_string(),
                duration_ms: 0,
                cover_url: None,
                available: true,
                explicit: false,
                accent_color: None,
            },
            path: path.display().to_string(),
        });
    }
    let _ = state.db.set_json("local_tracks", &entries);
    Ok((folders, entries.into_iter().map(|e| e.track).collect()))
}

#[tauri::command]
async fn get_ynison_devices(
    state: tauri::State<'_, AppState>,
) -> Result<Vec<YnisonDeviceDto>, String> {
    Ok(state.merged_ynison_snapshot().await.devices)
}

#[tauri::command]
async fn get_ynison_state(state: tauri::State<'_, AppState>) -> Result<YnisonSnapshotDto, String> {
    Ok(state.merged_ynison_snapshot().await)
}

#[tauri::command]
async fn refresh_devices(
    state: tauri::State<'_, AppState>,
) -> Result<YnisonSnapshotDto, String> {
    if let Some(tok) = state.oauth_token().await {
        let _ = tokio::join!(state.glagol.discover(&tok), state.cast.discover());
    } else {
        let _ = state.cast.discover().await;
    }
    Ok(state.emit_merged_ynison_snapshot().await)
}

#[tauri::command]
async fn ynison_sync_now(
    state: tauri::State<'_, AppState>,
) -> Result<YnisonSnapshotDto, String> {
    if let Some(tok) = state.oauth_token().await {
        let _ = state.glagol.poll_active(&tok).await;
    }
    if state.cast.active_device_id().await.is_some() {
        let _ = state
            .cast
            .poll_active(&state.stream_proxy, &state.client)
            .await;
    }
    Ok(state.emit_merged_ynison_snapshot().await)
}

#[tauri::command]
async fn ynison_disconnect(state: tauri::State<'_, AppState>) -> Result<(), String> {
    state
        .snapshot_pipeline
        .deactivate_local_cast_and_glagol()
        .await;
    state.ynison.disconnect().await;
    let _ = state.emit_merged_ynison_snapshot().await;
    Ok(())
}

#[tauri::command]
async fn ynison_reconnect(state: tauri::State<'_, AppState>) -> Result<(), String> {
    let tok = state
        .oauth_token()
        .await
        .ok_or_else(|| "Не выполнен вход в Яндекс ID".to_string())?;
    let device_id = state.client.read().await.identity().device_id.clone();
    let local_vol = state.persisted_local_volume().await;
    state.ynison.set_local_volume(local_vol);
    if state.ynison.reconnect().await.is_err() {
        state
            .ynison
            .connect_with_volume(
                tok.clone(),
                device_id,
                build_device_title(),
                cfg!(target_os = "android"),
                local_vol,
                Some(state.make_ynison_callback()),
            )
            .await;
    }
    let _ = state.glagol.discover(&tok).await;
    let _ = state.emit_merged_ynison_snapshot().await;
    Ok(())
}

#[tauri::command]
async fn ynison_set_active_device(
    state: tauri::State<'_, AppState>,
    device_id: String,
) -> Result<(), String> {
    if device_id.starts_with("dlna:") || device_id.starts_with("chromecast:") {
        let local_vol = state.persisted_local_volume().await;
        state
            .snapshot_pipeline
            .activate_local_cast_device(device_id, local_vol)
            .await;
        let _ = state.emit_merged_ynison_snapshot().await;
        return Ok(());
    }
    if let Some(sid) = device_id.strip_prefix("glagol:") {
        let sid_owned = sid.to_string();
        let local_vol = state.persisted_local_volume().await;
        state
            .snapshot_pipeline
            .activate_local_glagol_station(sid_owned.clone(), local_vol)
            .await;
        if let Some(tok) = state.oauth_token().await {
            let _ = state
                .glagol
                .send_command(&tok, &sid_owned, serde_json::json!({ "command": "ping" }))
                .await;
        }
        let _ = state.emit_merged_ynison_snapshot().await;
        return Ok(());
    }
    state
        .snapshot_pipeline
        .deactivate_local_cast_and_glagol()
        .await;
    state
        .ynison
        .send_command(YnisonRemoteCommand::SetActiveDevice { device_id })
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn ynison_remote_control(
    state: tauri::State<'_, AppState>,
    command: YnisonRemoteCommand,
) -> Result<(), String> {
    if state.cast.active_device_id().await.is_some() {
        if matches!(command, YnisonRemoteCommand::PlayQueue { .. }) {
            state.yield_ynison_if_local_active().await;
        }
        state
            .cast
            .handle_remote_command(&state.stream_proxy, &state.client, &command)
            .await?;
        let _ = state.emit_merged_ynison_snapshot().await;
        return Ok(());
    }
    if let Some(sid) = state.glagol.active_station_id().await {
        if matches!(command, YnisonRemoteCommand::PlayQueue { .. }) {
            state.yield_ynison_if_local_active().await;
        }
        let tok = state
            .oauth_token()
            .await
            .ok_or_else(|| "Не выполнен вход в Яндекс ID".to_string())?;
        state
            .glagol
            .handle_remote_command(&tok, &sid, &command)
            .await?;
        let _ = state.emit_merged_ynison_snapshot().await;
        return Ok(());
    }
    state
        .ynison
        .send_command(command)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn ynison_set_volume(
    state: tauri::State<'_, AppState>,
    device_id: String,
    volume: f64,
) -> Result<(), String> {
    if device_id.starts_with("dlna:") || device_id.starts_with("chromecast:") {
        state
            .cast
            .handle_remote_command(
                &state.stream_proxy,
                &state.client,
                &YnisonRemoteCommand::SetVolume { device_id, volume },
            )
            .await?;
        let _ = state.emit_merged_ynison_snapshot().await;
        return Ok(());
    }
    if let Some(sid) = device_id.strip_prefix("glagol:") {
        let tok = state
            .oauth_token()
            .await
            .ok_or_else(|| "Не выполнен вход в Яндекс ID".to_string())?;
        state
            .glagol
            .handle_remote_command(
                &tok,
                sid,
                &YnisonRemoteCommand::SetVolume {
                    device_id: device_id.clone(),
                    volume,
                },
            )
            .await?;
        let _ = state.emit_merged_ynison_snapshot().await;
        return Ok(());
    }
    if device_id.is_empty() || device_id == state.client.read().await.identity().device_id {
        state.ynison.set_local_volume(volume);
    }
    state
        .ynison
        .send_command(YnisonRemoteCommand::SetVolume { device_id, volume })
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn ynison_report_local_state(
    state: tauri::State<'_, AppState>,
    update: YnisonLocalStateUpdate,
) -> Result<(), String> {
    state
        .ynison
        .send_command(YnisonRemoteCommand::ReportLocalState(update))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn get_stats_sync_status(
    state: tauri::State<'_, AppState>,
) -> Result<StatsSyncStatusDto, String> {
    state.stats_sync.get_status().await
}

#[tauri::command]
fn set_app_background_state(state: tauri::State<'_, AppState>, in_background: bool) {
    state.stats_sync.set_in_background(in_background);
    if !in_background {
        state.bg_wake.notify_waiters();
    }
    if cfg!(target_os = "android") {
        let ynison = Arc::clone(&state.ynison);
        let cast = Arc::clone(&state.cast);
        let glagol = Arc::clone(&state.glagol);
        let stats_sync = Arc::clone(&state.stats_sync);
        tauri::async_runtime::spawn(async move {
            if in_background {
                // Re-check background state inside async task to avoid race with rapid resume
                if !stats_sync.is_in_background() {
                    return;
                }
                let has_cast = cast.active_device_id().await.is_some();
                let has_glagol = glagol.active_station_id().await.is_some();
                let snap = ynison.snapshot().await;
                let has_remote_ynison = snap
                    .active_device_id
                    .as_deref()
                    .map(|id| !id.is_empty() && id != snap.self_device_id)
                    .unwrap_or(false)
                    && snap
                        .player_state
                        .as_ref()
                        .map(|ps| !ps.paused)
                        .unwrap_or(false);
                if !has_cast && !has_glagol && !has_remote_ynison && stats_sync.is_in_background() {
                    ynison.suspend().await;
                }
            } else if !stats_sync.is_in_background() {
                ynison.resume().await;
            }
        });
    }
}

#[tauri::command]
async fn sync_stats_now(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
) -> Result<Vec<StatsSyncResultDto>, String> {
    state.stats_sync.sync_all_peers(&app).await
}

#[tauri::command]
async fn sync_stats_with_address(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    address: String,
) -> Result<StatsSyncResultDto, String> {
    state.stats_sync.sync_with_address(&app, &address).await
}

#[tauri::command]
async fn remove_stats_sync_peer(
    state: tauri::State<'_, AppState>,
    peer_device_id: String,
) -> Result<(), String> {
    state.stats_sync.remove_peer(&peer_device_id).await
}

#[tauri::command]
async fn get_sync_preferences(
    state: tauri::State<'_, AppState>,
) -> Result<SyncPreferencesDto, String> {
    Ok(state.stats_sync.get_sync_preferences())
}

#[tauri::command]
async fn set_sync_preferences(
    state: tauri::State<'_, AppState>,
    prefs: SyncPreferencesDto,
) -> Result<(), String> {
    state.stats_sync.set_sync_preferences(&prefs)
}

#[tauri::command]
async fn load_lyrics_overrides_sync(
    state: tauri::State<'_, AppState>,
) -> Result<LyricsOverridesSyncDoc, String> {
    Ok(state.stats_sync.load_lyrics_sync_doc())
}

#[tauri::command]
async fn save_lyrics_overrides_sync(
    state: tauri::State<'_, AppState>,
    doc: LyricsOverridesSyncDoc,
) -> Result<(), String> {
    state.stats_sync.save_lyrics_sync_doc(&doc)
}

#[tauri::command]
async fn load_pinned_items_sync(
    state: tauri::State<'_, AppState>,
) -> Result<PinsSyncDoc, String> {
    Ok(state.stats_sync.load_pins_sync_doc())
}

#[tauri::command]
async fn save_pinned_items_sync(
    state: tauri::State<'_, AppState>,
    doc: PinsSyncDoc,
) -> Result<(), String> {
    state.stats_sync.save_pins_sync_doc(&doc)
}

#[tauri::command]
async fn get_update_state(state: tauri::State<'_, AppState>) -> Result<UpdateStateDto, String> {
    Ok(state.updater.get_state().await)
}

#[tauri::command]
async fn check_for_updates(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    auto_download: Option<bool>,
) -> Result<UpdateStateDto, String> {
    let download = auto_download.unwrap_or_else(|| state.updater.is_auto_update_enabled());
    Ok(state.updater.check_for_updates(&app, download).await)
}

#[tauri::command]
async fn install_downloaded_update(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    relaunch: Option<bool>,
) -> Result<(), String> {
    state
        .updater
        .install_update(&app, relaunch.unwrap_or(true))
        .await
}

#[tauri::command]
async fn set_auto_update_enabled(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    enabled: bool,
) -> Result<UpdateStateDto, String> {
    state.updater.set_auto_update_enabled(&app, enabled).await
}

#[tauri::command]
async fn set_update_channel(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    channel: UpdateChannel,
) -> Result<UpdateStateDto, String> {
    state.updater.set_update_channel(&app, channel).await
}

#[tauri::command]
async fn get_release_notes(
    state: tauri::State<'_, AppState>,
    version: Option<String>,
    from_version: Option<String>,
) -> Result<Option<String>, String> {
    Ok(state
        .updater
        .get_release_notes(version.as_deref(), from_version.as_deref())
        .await)
}

#[tauri::command]
async fn prune_stream_cache(
    state: tauri::State<'_, AppState>,
    keep_track_ids: Vec<String>,
) -> Result<(), String> {
    state
        .stream_proxy
        .prune_stream_cache(&keep_track_ids)
        .await;
    Ok(())
}

#[tauri::command]
async fn prune_lyrics_cache(
    state: tauri::State<'_, AppState>,
    keep_track_ids: Vec<String>,
) -> Result<(), String> {
    state
        .db
        .prune_lyrics_cache(&keep_track_ids)
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn get_top_played_tracks(
    state: tauri::State<'_, AppState>,
    period: String,
    limit: Option<u32>,
) -> Result<Vec<ym_storage::StatTopTrack>, String> {
    state
        .db
        .get_top_played_tracks(&period, limit.unwrap_or(200))
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn set_fck_censor_enabled(
    state: tauri::State<'_, AppState>,
    enabled: bool,
) -> Result<(), String> {
    state.stream_proxy.set_fck_censor_enabled(enabled);
    Ok(())
}

#[tauri::command]
async fn get_fck_censor_track_ids(
    state: tauri::State<'_, AppState>,
) -> Result<Vec<String>, String> {
    Ok(state.stream_proxy.fck_censor_track_ids().await)
}

#[tauri::command]
async fn refresh_fck_censor_list(
    state: tauri::State<'_, AppState>,
) -> Result<usize, String> {
    state.stream_proxy.refresh_fck_censor_list().await
}

fn cache_lookup_track(map: &HashMap<String, TrackSummary>, req_id: &str) -> Option<TrackSummary> {
    if let Some(hit) = map.get(req_id) {
        return Some(hit.clone());
    }
    if let Some((base, album)) = req_id.split_once(':') {
        if let Some(hit) = map.get(base) {
            if hit.album_id.map(|a| a.to_string()).as_deref() == Some(album) {
                return Some(hit.clone());
            }
        }
    }
    None
}

async fn resolve_tracks_by_ids_with_cache(
    client: &YmClient,
    cache: &RwLock<HashMap<String, TrackSummary>>,
    track_ids: &[String],
) -> Result<Vec<TrackSummary>, String> {
    let mut unique_ids = Vec::with_capacity(track_ids.len());
    let mut seen = HashSet::new();
    for raw in track_ids {
        let trimmed = raw.trim();
        if trimmed.is_empty() || trimmed.starts_with("local:") {
            continue;
        }
        if seen.insert(trimmed.to_string()) {
            unique_ids.push(trimmed.to_string());
        }
    }
    if unique_ids.is_empty() {
        return Ok(Vec::new());
    }

    let missing_ids: Vec<String> = {
        let map = cache.read().await;
        unique_ids
            .iter()
            .filter(|id| cache_lookup_track(&map, id).is_none())
            .cloned()
            .collect()
    };

    if !missing_ids.is_empty() {
        const CHUNK_SIZE: usize = 300;
        let mut fetched = Vec::with_capacity(missing_ids.len());
        for chunk in missing_ids.chunks(CHUNK_SIZE) {
            let batch = client.tracks_by_ids(chunk).await.map_err(|e| e.to_string())?;
            fetched.extend(batch);
        }

        let mut map = cache.write().await;
        if map.len() >= TRACK_CACHE_MAX_ENTRIES {
            map.clear();
        }
        for track in fetched {
            let summary = track.to_summary();
            let base_id = summary.id.clone();
            let composite = track.composite_id();
            if composite != base_id {
                map.insert(composite, summary.clone());
            }
            map.insert(base_id.clone(), summary.clone());
            for req_id in &missing_ids {
                let req_base = req_id.split(':').next().unwrap_or(req_id.as_str());
                if req_base == base_id {
                    map.entry(req_id.clone()).or_insert_with(|| summary.clone());
                }
            }
        }
    }

    let map = cache.read().await;
    let mut resolved = Vec::with_capacity(unique_ids.len());
    for req_id in &unique_ids {
        if let Some(summary) = cache_lookup_track(&map, req_id) {
            resolved.push(summary);
        }
    }
    Ok(resolved)
}

#[tauri::command]
async fn get_track_by_id(
    state: tauri::State<'_, AppState>,
    track_id: String,
) -> Result<TrackSummary, String> {
    let client = state.client.read().await.clone();
    let list = resolve_tracks_by_ids_with_cache(&client, &state.track_cache, &[track_id]).await?;
    list.into_iter()
        .next()
        .ok_or_else(|| "Track not found".to_string())
}

#[tauri::command]
async fn get_tracks_by_ids(
    state: tauri::State<'_, AppState>,
    track_ids: Vec<String>,
) -> Result<Vec<TrackSummary>, String> {
    let client = state.client.read().await.clone();
    resolve_tracks_by_ids_with_cache(&client, &state.track_cache, &track_ids).await
}

#[tauri::command]
async fn get_playlist_by_owner_kind(
    state: tauri::State<'_, AppState>,
    owner: String,
    kind: u64,
) -> Result<PlaylistDto, String> {
    let client = state.client.read().await.clone();
    client
        .playlist_by_owner_kind(&owner, kind)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn prepare_track_stream(
    state: tauri::State<'_, AppState>,
    track_id: String,
    quality: Option<String>,
    prefer_lossless: Option<bool>,
) -> Result<PreparedTrackStream, String> {
    if track_id.starts_with("local:") {
        return state
            .stream_proxy
            .prepare_local_track(&track_id)
            .await
            .map_err(|e| e.to_string());
    }
    let req_quality = resolve_requested_quality(quality, prefer_lossless);
    state
        .stream_proxy
        .prepare_track(&track_id, &req_quality)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn report_play_audio(
    state: tauri::State<'_, AppState>,
    track_id: String,
    album_id: Option<u64>,
    played_seconds: f64,
    total_seconds: f64,
    end_position_seconds: f64,
) -> Result<(), String> {
    let uid = state.resolve_uid().await?;
    let client = state.client.read().await.clone();
    client
        .send_play_audio(
            uid,
            &track_id,
            album_id,
            played_seconds,
            total_seconds,
            end_position_seconds,
        )
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn send_wave_feedback(
    state: tauri::State<'_, AppState>,
    station_id: Option<String>,
    session_id: Option<String>,
    kind: String,
    batch_id: Option<String>,
    track_id: Option<String>,
    album_id: Option<u64>,
    total_played_seconds: Option<f64>,
) -> Result<(), String> {
    let client = state.client.read().await.clone();
    let station = station_id
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or("user:onyourwave");
    let formatted_track_id = track_id.map(|tid| match album_id {
        Some(aid) if !tid.contains(':') => format!("{tid}:{aid}"),
        _ => tid,
    });
    let from = if kind == "radioStarted" {
        Some(format!("mobile-radio-{}", station.replace(':', "-")))
    } else {
        None
    };
    let payload = RotorFeedbackPayload {
        kind,
        timestamp: ym_api::format_utc_iso8601_now(),
        track_id: formatted_track_id,
        total_played_seconds,
        from,
    };
    if let Some(sid) = session_id.as_deref().filter(|s| !s.trim().is_empty()) {
        if let Ok(()) = client
            .send_rotor_session_feedback(sid, batch_id.as_deref(), &payload)
            .await
        {
            return Ok(());
        }
    }
    client
        .send_rotor_feedback(station, batch_id.as_deref(), &payload)
        .await
        .map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    single_instance::acquire_or_exit();
    let boot_priority_flags = priority::init_webview2_env_before_builder();
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(move |app| {
            single_instance::start_reveal_listener(app.handle().clone());
            let app_data_dir = app
                .path()
                .app_data_dir()
                .unwrap_or_else(|_| std::env::temp_dir().join("yandex-music-genesis"));
            let app_cache_dir = app
                .path()
                .app_cache_dir()
                .unwrap_or_else(|_| app_data_dir.join("cache"));

            let storage = StoragePaths::new(app_data_dir.clone(), app_cache_dir);
            let _ = storage.ensure_dirs();
            TokenStore::init_storage_dir(&storage.app_data_dir);

            // Migrate legacy offline tracks from <app_data_dir>/cache/offline into <app_data_dir>/offline
            let legacy_cache_dir = app_data_dir.join("cache");
            let legacy_offline_dir = legacy_cache_dir.join("offline");
            if legacy_offline_dir.is_dir() && legacy_offline_dir != storage.offline_dir {
                if let Ok(entries) = std::fs::read_dir(&legacy_offline_dir) {
                    for entry in entries.flatten() {
                        let src = entry.path();
                        if !src.is_file() {
                            continue;
                        }
                        if let Some(name) = src.file_name() {
                            let dst = storage.offline_dir.join(name);
                            if !dst.exists() {
                                if std::fs::rename(&src, &dst).is_err() {
                                    if std::fs::copy(&src, &dst).is_ok() {
                                        let _ = std::fs::remove_file(&src);
                                    }
                                }
                            } else {
                                let _ = std::fs::remove_file(&src);
                            }
                        }
                    }
                }
                let _ = std::fs::remove_dir(&legacy_offline_dir);
            }
            // Remove legacy stream audio files from app_data_dir/cache if cache_dir moved to app_cache_dir
            if legacy_cache_dir != storage.cache_dir && legacy_cache_dir.is_dir() {
                if let Ok(entries) = std::fs::read_dir(&legacy_cache_dir) {
                    for entry in entries.flatten() {
                        let p = entry.path();
                        if p.is_file() {
                            let _ = std::fs::remove_file(p);
                        }
                    }
                }
                let _ = std::fs::remove_dir(&legacy_cache_dir);
            }

            let db = Arc::new(StorageDb::open(&storage).expect("failed to open genesis sqlite"));
            let device_id = db
                .get_or_create_device_id()
                .unwrap_or_else(|_| "genesis-fallback-device".to_string());
            let device_title = build_device_title();
            let platform = std::env::consts::OS.to_string();

            let identity = ClientIdentity::new(device_id.clone(), &platform);
            let mut client_inner =
                YmClient::new(identity).expect("failed to create ym http client");
            let saved_token = TokenStore::load_token().ok().flatten();
            if let Some(ref tok) = saved_token {
                client_inner.set_token(Some(tok.clone()));
            }
            let client = Arc::new(RwLock::new(client_inner));

            let ynison = YnisonManager::new();
            let glagol = GlagolManager::new();
            let cast = CastManager::new();
            let cast_ctx = Arc::new(RwLock::new(CastActivationContext::default()));
            let saved_settings = db
                .get_json::<serde_json::Value>("app_settings")
                .ok()
                .flatten();
            let saved_local_volume = saved_settings
                .as_ref()
                .and_then(|s| s.get("volume"))
                .and_then(|v| v.as_f64())
                .filter(|v| v.is_finite())
                .map(|v| v.clamp(0.0, 1.0))
                .unwrap_or(0.78);
            ynison.set_local_volume(saved_local_volume);

            let app_sink_handle = app.handle().clone();
            let snapshot_sink: SnapshotSink = Arc::new(move |snap| {
                let _ = app_sink_handle.emit("ynison:state", snap);
            });
            let (snapshot_pipeline, pipeline_actor) = SnapshotPipeline::new(
                Arc::clone(&ynison),
                Arc::clone(&glagol),
                Arc::clone(&cast),
                Arc::clone(&cast_ctx),
                device_id.clone(),
                device_title.clone(),
                cfg!(target_os = "android"),
                snapshot_sink,
            );
            tauri::async_runtime::spawn(pipeline_actor);

            let updater = UpdateManager::new(Arc::clone(&db), &storage.cache_dir);
            let stats_sync = StatsSyncService::new(
                Arc::clone(&db),
                device_id.clone(),
                device_title.clone(),
                platform,
            );
            stats_sync.start(app.handle().clone());

            let cached_account_uid = db
                .get_json::<AccountStatus>("account_status")
                .ok()
                .flatten()
                .map(|a| a.account.uid);
            if let Some(uid) = cached_account_uid {
                let stats_sync_init = Arc::clone(&stats_sync);
                tauri::async_runtime::spawn(async move {
                    stats_sync_init.set_account_uid(Some(uid)).await;
                });
            }

            if let Some(tok) = saved_token {
                let ynison_init = Arc::clone(&ynison);
                let glagol_init = Arc::clone(&glagol);
                let pipeline_init = Arc::clone(&snapshot_pipeline);
                let app_init = app.handle().clone();
                let dev_id = device_id;
                let dev_title = device_title;
                tauri::async_runtime::spawn(async move {
                    let tok_glagol = tok.clone();
                    let app_glagol = app_init.clone();
                    tauri::async_runtime::spawn(async move {
                        if glagol_init.discover(&tok_glagol).await.is_ok() {
                            if let Some(st) = app_glagol.try_state::<AppState>() {
                                let _ = st.emit_merged_ynison_snapshot().await;
                            }
                        }
                    });
                    ynison_init
                        .connect_with_volume(
                            tok,
                            dev_id,
                            dev_title,
                            cfg!(target_os = "android"),
                            saved_local_volume,
                            Some(pipeline_init.callback()),
                        )
                        .await;
                });
            }

            let stream_config = StreamProxyConfig::default();
            let stream_proxy = tauri::async_runtime::block_on(StreamProxyHandle::start(
                stream_config,
                storage.cache_dir.clone(),
                storage.offline_dir.clone(),
                client.clone(),
            ))
            .expect("failed to start local ym-stream proxy");

            app.manage(AppState {
                client,
                db,
                storage,
                stream_proxy,
                cached_uid: RwLock::new(cached_account_uid),
                ynison,
                glagol,
                cast: Arc::clone(&cast),
                cast_ctx,
                snapshot_pipeline,
                track_cache: RwLock::new(HashMap::new()),
                stats_sync,
                updater: Arc::clone(&updater),
                bg_wake: Arc::new(tokio::sync::Notify::new()),
            });

            {
                let updater_bg = Arc::clone(&updater);
                let app_upd = app.handle().clone();
                tauri::async_runtime::spawn(async move {
                    tokio::time::sleep(std::time::Duration::from_secs(4)).await;
                    let mut interval =
                        tokio::time::interval(std::time::Duration::from_secs(3600));
                    interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
                    loop {
                        interval.tick().await;
                        if updater_bg.is_auto_update_enabled() {
                            updater_bg.check_for_updates(&app_upd, true).await;
                        }
                    }
                });
            }

            let cast_init = Arc::clone(&cast);
            let app_cast_init = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                if cast_init.discover().await > 0 {
                    if let Some(st) = app_cast_init.try_state::<AppState>() {
                        let _ = st.emit_merged_ynison_snapshot().await;
                    }
                }
            });

            let app_cast_poll = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                let is_mobile = cfg!(target_os = "android");
                loop {
                    let mut sleep_secs = if is_mobile { 10 } else { 2 };
                    if let Some(st) = app_cast_poll.try_state::<AppState>() {
                        let has_cast = st.cast.active_device_id().await.is_some();
                        let has_glagol = st.glagol.active_station_id().await.is_some();
                        if is_mobile && !has_cast && !has_glagol {
                            let notified = st.bg_wake.notified();
                            tokio::pin!(notified);
                            notified.as_mut().enable();
                            if st.stats_sync.is_in_background() {
                                notified.await;
                                continue;
                            }
                        }
                        if has_cast {
                            if st.cast.poll_active(&st.stream_proxy, &st.client).await {
                                let _ = st.emit_merged_ynison_snapshot().await;
                            }
                            sleep_secs = if is_mobile && st.stats_sync.is_in_background() {
                                5
                            } else {
                                2
                            };
                        } else if has_glagol {
                            if let Some(tok) = st.oauth_token().await {
                                if st.glagol.poll_active(&tok).await {
                                    let _ = st.emit_merged_ynison_snapshot().await;
                                }
                            }
                            sleep_secs = if is_mobile && st.stats_sync.is_in_background() {
                                5
                            } else {
                                2
                            };
                        }
                    }
                    tokio::time::sleep(std::time::Duration::from_secs(sleep_secs)).await;
                }
            });
            app.manage(hotkey_hud::HotkeyHudState::default());
            app.manage(hotkeys::HotkeyState::init(app.handle().clone()));
            app.manage(tray::TrayState::default());
            app.manage(discord_rpc::DiscordRpcState::default());
            app.manage(priority::PriorityState::new(boot_priority_flags));
            let _ = tray::init(app.handle());
            win_media::init(app.handle());
            let remember_window_state = saved_settings
                .as_ref()
                .and_then(|s| s.get("rememberWindowState"))
                .and_then(|v| v.as_bool())
                .unwrap_or(true);
            app.manage(window_state::WindowStateManager::new(remember_window_state));
            if let Some(saved_settings) = saved_settings
            {
                if saved_settings
                    .get("useNativeTitlebar")
                    .and_then(|v| v.as_bool())
                    == Some(true)
                {
                    if let Some(main_win) = app.get_webview_window("main") {
                        let _ = apply_window_decorations(&main_win, true);
                    }
                }
                let high_priority_bg = saved_settings
                    .get("highPriorityBackground")
                    .and_then(|v| v.as_bool())
                    == Some(true);
                let app_data_dir = app.state::<AppState>().storage.app_data_dir.clone();
                priority::sync_flag_file(&app_data_dir, high_priority_bg);
                app.state::<priority::PriorityState>()
                    .enabled
                    .store(high_priority_bg, std::sync::atomic::Ordering::Release);
                if high_priority_bg {
                    priority::apply_process_priority(true);
                    priority::schedule_reapply_for_children(app.handle());
                    #[cfg(desktop)]
                    {
                        let app_prewarm = app.handle().clone();
                        tauri::async_runtime::spawn(async move {
                            tokio::time::sleep(std::time::Duration::from_millis(1200)).await;
                            hotkey_hud::prewarm(&app_prewarm);
                        });
                    }
                }
            } else {
                let app_data_dir = app.state::<AppState>().storage.app_data_dir.clone();
                priority::sync_flag_file(&app_data_dir, false);
            }
            window_state::restore_main_window(app.handle());
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() == "main" {
                match event {
                    tauri::WindowEvent::Resized(_) => {
                        window_state::on_window_moved_or_resized(window);
                        let is_min = window.is_minimized().unwrap_or(false);
                        let is_vis = window.is_visible().unwrap_or(true);
                        priority::emit_window_visibility(
                            window.app_handle(),
                            is_min || !is_vis,
                        );
                    }
                    tauri::WindowEvent::Moved(_) => {
                        window_state::on_window_moved_or_resized(window);
                    }
                    tauri::WindowEvent::Focused(_) => {
                        let is_min = window.is_minimized().unwrap_or(false);
                        let is_vis = window.is_visible().unwrap_or(true);
                        priority::emit_window_visibility(
                            window.app_handle(),
                            is_min || !is_vis,
                        );
                    }
                    tauri::WindowEvent::CloseRequested { api, .. } => {
                        window_state::save_now(window);
                        let tray_state = window.app_handle().state::<tray::TrayState>();
                        let close_to_tray = tray_state
                            .close_to_tray
                            .load(std::sync::atomic::Ordering::SeqCst);
                        let allow_exit = tray_state
                            .allow_exit
                            .load(std::sync::atomic::Ordering::SeqCst);
                        if close_to_tray && !allow_exit {
                            api.prevent_close();
                            let _ = window.hide();
                            priority::emit_window_visibility(window.app_handle(), true);
                            return;
                        }
                        window
                            .app_handle()
                            .state::<AppState>()
                            .updater
                            .try_apply_on_exit(window.app_handle());
                        win_media::shutdown();
                        window
                            .app_handle()
                            .state::<discord_rpc::DiscordRpcState>()
                            .shutdown();
                        if let Some(hud_win) =
                            window.app_handle().get_webview_window(hotkey_hud::HOTKEY_HUD_WINDOW_LABEL)
                        {
                            let _ = hud_win.destroy();
                        }
                        addons::shutdown_all_runtime(window.app_handle());
                    }
                    _ => {}
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_bootstrap_info,
            auth_start_device_flow,
            auth_poll_device_flow,
            auth_open_oauth_window,
            auth_login_with_token,
            auth_logout,
            get_account_status,
            get_wave_tracks,
            update_wave_settings,
            get_liked_tracks,
            get_user_playlists,
            get_playlist_tracks,
            create_playlist,
            delete_playlist,
            add_track_to_playlist,
            remove_track_from_playlist,
            rename_playlist,
            upload_playlist_cover,
            clear_playlist_cover,
            move_playlist_track,
            remove_playlist_duplicates,
            upload_local_track_to_playlist,
            upload_local_id_to_playlist,
            record_play_stat,
            get_listening_stats,
            clear_listening_stats,
            get_top_played_tracks,
            search_catalog,
            get_album_details,
            get_artist_profile,
            set_album_presave,
            get_for_you_feed,
            get_in_style_albums,
            toggle_track_like,
            dislike_track,
            set_track_dislike,
            get_disliked_tracks,
            get_library_ids,
            set_artist_reaction,
            get_liked_playlists,
            get_liked_albums,
            get_artist_tracks,
            get_artist_albums,
            get_similar_artists,
            get_track_lyrics,
            genius_search,
            genius_get_song,
            genius_resolve_track,
            genius_get_artist,
            genius_resolve_artist,
            genius_get_album,
            genius_resolve_album,
            translate_lyrics,
            genesis_pro_auth_yandex,
            get_offline_tracks,
            get_offline_track_sizes,
            download_track_offline,
            remove_offline_track,
            save_app_settings,
            load_app_settings,
            set_window_decorations,
            window_state::set_remember_window_state,
            scan_local_folder,
            get_local_library,
            remove_local_folder,
            get_ynison_devices,
            get_ynison_state,
            refresh_devices,
            ynison_sync_now,
            ynison_disconnect,
            ynison_reconnect,
            ynison_set_active_device,
            ynison_remote_control,
            ynison_set_volume,
            ynison_report_local_state,
            get_stats_sync_status,
            set_app_background_state,
            sync_stats_now,
            sync_stats_with_address,
            remove_stats_sync_peer,
            get_sync_preferences,
            set_sync_preferences,
            load_lyrics_overrides_sync,
            save_lyrics_overrides_sync,
            load_pinned_items_sync,
            save_pinned_items_sync,
            get_update_state,
            check_for_updates,
            install_downloaded_update,
            set_auto_update_enabled,
            set_update_channel,
            get_release_notes,
            prepare_track_stream,
            prune_stream_cache,
            prune_lyrics_cache,
            set_fck_censor_enabled,
            get_fck_censor_track_ids,
            refresh_fck_censor_list,
            get_track_by_id,
            get_tracks_by_ids,
            get_playlist_by_owner_kind,
            report_play_audio,
            send_wave_feedback,
            hotkey_hud::list_monitors,
            hotkey_hud::hotkey_hud_ready,
            hotkey_hud::show_global_hotkey_hud,
            hotkey_hud::hide_global_hotkey_hud,
            hotkeys::sync_global_hotkeys,
            hotkeys::set_global_hotkeys_suspended,
            win_media::update_windows_media_state,
            tray::set_tray_behavior,
            tray::get_autostart_status,
            tray::set_autostart_status,
            set_app_language,
            discord_rpc::update_discord_rpc,
            priority::get_priority_status,
            priority::set_high_priority_background,
            priority::relaunch_app,
            addons::addon_list,
            addons::addon_get_bundle,
            addons::addon_set_global_enabled,
            addons::addon_mark_boot_start,
            addons::addon_mark_boot_healthy,
            addons::addon_set_dev_mode,
            addons::addon_pack_gaddon,
            addons::addon_create_template,
            addons::addon_set_enabled,
            addons::addon_install_zip,
            addons::addon_install_from_url,
            addons::addon_fetch_catalog,
            addons::addon_add_registry,
            addons::addon_remove_registry,
            addons::addon_check_updates,
            addons::addon_uninstall,
            addons::addon_open_folder,
            addons::addon_storage_get,
            addons::addon_storage_set,
            addons::addon_net_fetch,
            addons::addon_ws_connect,
            addons::addon_ws_send,
            addons::addon_ws_close,
            addons::addon_ws_close_all,
            addons::addon_server_start,
            addons::addon_server_stop,
            addons::addon_server_stop_all,
            addons::addon_server_set_state,
            addons::addon_server_publish,
            addons::addon_server_respond,
            addons::addon_hud_open,
            addons::addon_hud_get_init,
            addons::addon_hud_update,
            addons::addon_hud_close,
            addons::addon_hud_close_all,
            addons::addon_hud_relay_to_main,
            addons::addon_hud_send_to_hud,
        ])
        .build(tauri::generate_context!())
        .expect("error while building Genesis")
        .run(|app_handle, event| {
            #[cfg(target_os = "android")]
            match event {
                tauri::RunEvent::ExitRequested { api, .. } => {
                    api.prevent_exit();
                }
                tauri::RunEvent::ActivityRequested { activity_id, .. } => {
                    let label = if app_handle.get_webview_window("main").is_none() {
                        "main".to_string()
                    } else {
                        format!("main-{activity_id}")
                    };
                    if let Err(err) = tauri::WebviewWindowBuilder::new(
                        app_handle,
                        label,
                        tauri::WebviewUrl::default(),
                    )
                    .activity_id(activity_id)
                    .build()
                    {
                        tracing::error!(
                            "failed to attach webview window for recreated android activity {activity_id}: {err}"
                        );
                    }
                }
                _ => {}
            }
            #[cfg(not(target_os = "android"))]
            let _ = (app_handle, event);
        });
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::sync::Mutex as TokioMutex;
    use ym_ynison::YnisonPlayerStateDto;

    fn make_sample_ynison_snapshot(
        seq: u64,
        active_device_id: Option<&str>,
        remote_status_ts: i64,
    ) -> YnisonSnapshotDto {
        YnisonSnapshotDto {
            connection_state: YnisonConnectionState::Connected,
            active_device_id: active_device_id.map(ToString::to_string),
            devices: vec![
                YnisonDeviceDto {
                    device_id: "self-phone".to_string(),
                    title: "Genesis (Android)".to_string(),
                    device_type: "mobile".to_string(),
                    app_name: "Genesis".to_string(),
                    is_current: true,
                    is_active: active_device_id == Some("self-phone"),
                    can_be_player: true,
                    can_be_remote_controller: true,
                    volume: 0.8,
                    is_offline: false,
                    volume_timestamp_ms: 0,
                    volume_from_device_id: None,
                    raw_device_type: "ANDROID".to_string(),
                },
                YnisonDeviceDto {
                    device_id: "pc-1".to_string(),
                    title: "Genesis · PC".to_string(),
                    device_type: "desktop".to_string(),
                    app_name: "Genesis".to_string(),
                    is_current: false,
                    is_active: active_device_id == Some("pc-1"),
                    can_be_player: true,
                    can_be_remote_controller: true,
                    volume: 0.9,
                    is_offline: false,
                    volume_timestamp_ms: 0,
                    volume_from_device_id: None,
                    raw_device_type: "DESKTOP".to_string(),
                },
            ],
            player_state: Some(YnisonPlayerStateDto {
                track_id: Some("100".to_string()),
                duration_ms: 180_000,
                progress_ms: 12_000,
                paused: false,
                playback_speed: 1.0,
                entity_id: "pl-1".to_string(),
                entity_type: "PLAYLIST".to_string(),
                current_index: 0,
                track_ids: vec!["100".to_string()],
                repeat_mode: "NONE".to_string(),
                timestamp_ms: remote_status_ts,
                from_device_id: active_device_id.map(ToString::to_string),
                status_timestamp_ms: remote_status_ts,
                queue_timestamp_ms: remote_status_ts,
                volume_timestamp_ms: 0,
                status_device_id: active_device_id.map(ToString::to_string),
                queue_device_id: active_device_id.map(ToString::to_string),
            }),
            last_error: None,
            snapshot_seq: seq,
            self_device_id: "self-phone".to_string(),
            received_at_monotonic_ms: monotonic_now_ms(),
        }
    }

    #[tokio::test]
    async fn serialized_snapshot_emitter_enforces_monotonic_seq_and_fifo_order() {
        let ynison = YnisonManager::new();
        let glagol = GlagolManager::new();
        let cast = CastManager::new();
        let cast_ctx = Arc::new(RwLock::new(CastActivationContext::default()));
        let emitted = Arc::new(TokioMutex::new(Vec::<YnisonSnapshotDto>::new()));
        let emitted_sink = Arc::clone(&emitted);
        let sink: SnapshotSink = Arc::new(move |snap| {
            let mut guard = emitted_sink.try_lock().expect("single actor holds no concurrent sink");
            guard.push(snap);
        });

        let (pipeline, actor_fut) = SnapshotPipeline::new(
            ynison,
            glagol,
            cast,
            cast_ctx,
            "self-phone".to_string(),
            "Genesis (Android)".to_string(),
            true,
            sink,
        );
        let actor = tokio::spawn(actor_fut);

        {
            let cb = pipeline.callback();
            for i in 1..=25u64 {
                let snap = make_sample_ynison_snapshot(i, Some("pc-1"), i as i64 * 100);
                cb(snap);
            }
        }
        let flushed = pipeline.emit_merged().await;
        assert_eq!(flushed.snapshot_seq, 26);

        drop(pipeline);
        let _ = actor.await;

        let list = emitted.lock().await;
        assert_eq!(list.len(), 26);
        for (idx, item) in list.iter().enumerate() {
            assert_eq!(item.snapshot_seq, (idx + 1) as u64);
            if idx < 25 {
                assert_eq!(
                    item.player_state.as_ref().map(|p| p.status_timestamp_ms),
                    Some(((idx + 1) * 100) as i64)
                );
            }
        }
    }

    #[tokio::test]
    async fn cast_yields_on_post_activation_ynison_transition_without_clock_skew() {
        let ynison = YnisonManager::new();
        let glagol = GlagolManager::new();
        let cast = CastManager::new();
        let cast_ctx = Arc::new(RwLock::new(CastActivationContext::default()));
        let emitted = Arc::new(TokioMutex::new(Vec::<YnisonSnapshotDto>::new()));
        let emitted_sink = Arc::clone(&emitted);
        let sink: SnapshotSink = Arc::new(move |snap| {
            emitted_sink.try_lock().unwrap().push(snap);
        });

        let (pipeline, actor_fut) = SnapshotPipeline::new(
            ynison,
            Arc::clone(&glagol),
            Arc::clone(&cast),
            Arc::clone(&cast_ctx),
            "self-phone".to_string(),
            "Genesis (Android)".to_string(),
            true,
            sink,
        );
        let actor = tokio::spawn(actor_fut);

        // Activate a Glagol speaker while pc-1 was active in Ynison at snapshot_seq = 5.
        glagol.set_active_station(Some("station-1".to_string())).await;
        *cast_ctx.write().await = CastActivationContext {
            ynison_active_at_cast_start: Some("pc-1".to_string()),
            cast_start_snapshot_seq: 5,
            activating: false,
        };

        {
            let cb = pipeline.callback();

            // 1. Pre-activation / unchanged active_device_id ("pc-1") even with wildly skewed remote timestamp (+10h) -> keep Glagol active.
            cb(make_sample_ynison_snapshot(6, Some("pc-1"), 9_999_999_999_999));

            // 2. Ynison clears active_device_id to None -> keep Glagol active, but clear ynison_active_at_cast_start.
            cb(make_sample_ynison_snapshot(7, None, 1000));

            // 3. Ynison transitions to pc-1 (even with remote timestamp far in the past, simulating -10h skew) -> Glagol must yield!
            cb(make_sample_ynison_snapshot(8, Some("pc-1"), 1));
        }
        // Barrier: wait for actor to process all 3 callbacks in FIFO order.
        let _ = pipeline.query_merged().await;
        assert_eq!(glagol.active_station_id().await, None);

        drop(pipeline);
        let _ = actor.await;

        let list = emitted.lock().await;
        assert_eq!(list.len(), 3);
        assert_eq!(list[0].active_device_id.as_deref(), Some("glagol:station-1"));
        assert_eq!(list[1].active_device_id.as_deref(), Some("glagol:station-1"));
        assert_eq!(list[2].active_device_id.as_deref(), Some("pc-1"));
    }

    #[tokio::test]
    async fn merged_snapshot_when_disconnected_and_empty_never_fabricates_active_device() {
        let ynison = YnisonManager::new();
        let glagol = GlagolManager::new();
        let cast = CastManager::new();
        let cast_ctx = Arc::new(RwLock::new(CastActivationContext::default()));
        let sink: SnapshotSink = Arc::new(|_| {});

        let (pipeline, actor_fut) = SnapshotPipeline::new(
            ynison,
            glagol,
            cast,
            cast_ctx,
            "self-android".to_string(),
            "Genesis (Android)".to_string(),
            true,
            sink,
        );
        let actor = tokio::spawn(actor_fut);

        let snap = pipeline.query_merged().await;
        assert_eq!(snap.connection_state, YnisonConnectionState::Disconnected);
        assert_eq!(snap.active_device_id, None);
        assert_eq!(snap.devices.len(), 1);
        assert!(snap.devices[0].is_current);
        assert!(!snap.devices[0].is_active);
        assert_eq!(snap.devices[0].raw_device_type, "ANDROID");
        assert_eq!(format_os_label("android"), "Android");

        drop(pipeline);
        let _ = actor.await;
    }

    #[tokio::test]
    async fn tracks_cache_lookup_and_dedup_handles_composite_and_local_ids() {
        let client = YmClient::new(ClientIdentity::new("dev-1", "windows")).expect("client");
        let cache = RwLock::new(HashMap::new());
        {
            let mut w = cache.write().await;
            w.insert(
                "100:10".to_string(),
                TrackSummary {
                    id: "100".to_string(),
                    album_id: Some(10),
                    title: "Track One".to_string(),
                    artist: "Artist A".to_string(),
                    artists: Vec::new(),
                    album: "Album A".to_string(),
                    duration_ms: 120_000,
                    cover_url: None,
                    available: true,
                    explicit: false,
                    accent_color: None,
                },
            );
            w.insert(
                "200".to_string(),
                TrackSummary {
                    id: "200".to_string(),
                    album_id: Some(20),
                    title: "Track Two".to_string(),
                    artist: "Artist B".to_string(),
                    artists: Vec::new(),
                    album: "Album B".to_string(),
                    duration_ms: 150_000,
                    cover_url: None,
                    available: true,
                    explicit: false,
                    accent_color: None,
                },
            );
        }

        let res = resolve_tracks_by_ids_with_cache(
            &client,
            &cache,
            &[
                "local:0".to_string(),
                "".to_string(),
                "100:10".to_string(),
                "200:20".to_string(),
                "100:10".to_string(),
            ],
        )
        .await
        .expect("cached tracks resolve without HTTP");
        assert_eq!(res.len(), 2);
        assert_eq!(res[0].id, "100");
        assert_eq!(res[1].id, "200");
    }

    #[tokio::test]
    async fn cast_activation_arms_cast_ctx_before_setting_active_and_pauses_yield_during_activation()
    {
        let ynison = YnisonManager::new();
        let glagol = GlagolManager::new();
        let cast = CastManager::new();
        let cast_ctx = Arc::new(RwLock::new(CastActivationContext::default()));
        let emitted = Arc::new(TokioMutex::new(Vec::<YnisonSnapshotDto>::new()));
        let emitted_sink = Arc::clone(&emitted);
        let sink: SnapshotSink = Arc::new(move |snap| {
            emitted_sink.try_lock().unwrap().push(snap);
        });

        let (pipeline, actor_fut) = SnapshotPipeline::new(
            Arc::clone(&ynison),
            Arc::clone(&glagol),
            Arc::clone(&cast),
            Arc::clone(&cast_ctx),
            "self-phone".to_string(),
            "Genesis (Android)".to_string(),
            true,
            sink,
        );
        let actor = tokio::spawn(actor_fut);

        // Simulate mid-activation window: cast_ctx is armed with `activating: true` BEFORE
        // cast.active_device_id becomes Some(...). A concurrent CallbackSnapshot/FlushMerged
        // with higher seq and remote pc-1 active must NOT yield the newly selected Cast device.
        begin_cast_or_glagol_activation(&ynison, &cast_ctx).await;
        assert!(cast_ctx.read().await.activating);
        cast.set_active_device(Some("chromecast:living".to_string()))
            .await;

        pipeline.callback()(make_sample_ynison_snapshot(10, Some("pc-1"), 1000));
        let mid_flush = pipeline.emit_merged().await;
        assert_eq!(
            mid_flush.active_device_id.as_deref(),
            Some("chromecast:living")
        );
        assert_eq!(
            cast.active_device_id().await.as_deref(),
            Some("chromecast:living")
        );

        // Completing activation clears `activating`, and a subsequent Ynison transition yields Cast.
        finish_cast_or_glagol_activation(&ynison, &cast_ctx, 0.75).await;
        assert!(!cast_ctx.read().await.activating);

        pipeline.callback()(make_sample_ynison_snapshot(11, Some("pc-2"), 1100));
        let _ = pipeline.query_merged().await;
        assert_eq!(cast.active_device_id().await, None);

        // End-to-end helper activation for Cast and Glagol leaves activating == false and device active.
        pipeline
            .activate_local_cast_device("chromecast:kitchen".to_string(), 0.75)
            .await;
        assert!(!cast_ctx.read().await.activating);
        assert_eq!(
            pipeline.query_merged().await.active_device_id.as_deref(),
            Some("chromecast:kitchen")
        );

        pipeline
            .activate_local_glagol_station("station-1".to_string(), 0.75)
            .await;
        assert!(!cast_ctx.read().await.activating);
        assert_eq!(cast.active_device_id().await, None);
        assert_eq!(
            pipeline.query_merged().await.active_device_id.as_deref(),
            Some("glagol:station-1")
        );

        drop(pipeline);
        let _ = actor.await;
    }

    #[tokio::test]
    async fn out_of_order_callback_snapshot_does_not_overwrite_newer_raw_ynison_seq() {
        let ynison = YnisonManager::new();
        let glagol = GlagolManager::new();
        let cast = CastManager::new();
        let cast_ctx = Arc::new(RwLock::new(CastActivationContext::default()));
        let emitted = Arc::new(TokioMutex::new(Vec::<YnisonSnapshotDto>::new()));
        let emitted_sink = Arc::clone(&emitted);
        let sink: SnapshotSink = Arc::new(move |snap| {
            emitted_sink.try_lock().unwrap().push(snap);
        });

        let (pipeline, actor_fut) = SnapshotPipeline::new(
            ynison,
            glagol,
            cast,
            cast_ctx,
            "self-phone".to_string(),
            "Genesis (Android)".to_string(),
            true,
            sink,
        );
        let actor = tokio::spawn(actor_fut);

        {
            let cb = pipeline.callback();
            cb(make_sample_ynison_snapshot(6, Some("pc-1"), 600));
            // Stale out-of-order callback from seq 5 must be dropped.
            cb(make_sample_ynison_snapshot(5, Some("self-phone"), 500));
            cb(make_sample_ynison_snapshot(7, Some("pc-1"), 700));
        }

        let _ = pipeline.query_merged().await;
        drop(pipeline);
        let _ = actor.await;

        let list = emitted.lock().await;
        assert_eq!(list.len(), 2);
        assert_eq!(list[0].snapshot_seq, 1);
        assert_eq!(
            list[0].player_state.as_ref().map(|p| p.status_timestamp_ms),
            Some(600)
        );
        assert_eq!(list[1].snapshot_seq, 2);
        assert_eq!(
            list[1].player_state.as_ref().map(|p| p.status_timestamp_ms),
            Some(700)
        );
    }

    #[tokio::test]
    async fn standalone_playing_glagol_station_never_claims_active_alongside_active_pc() {
        let ynison = YnisonManager::new();
        let glagol = GlagolManager::new();
        glagol
            .set_stations_for_test(vec![crate::glagol::GlagolStation {
                id: "st1".to_string(),
                name: "Station Mini".to_string(),
                platform: "yandexmini".to_string(),
                ip: "192.168.1.20".to_string(),
                port: 1961,
                volume: 0.5,
                is_playing: true,
                current_track_id: Some("100".to_string()),
                track_ids: vec!["100".to_string()],
                current_index: 0,
                entity_id: "pl".to_string(),
                entity_type: "PLAYLIST".to_string(),
                repeat_mode: "NONE".to_string(),
                duration_ms: 180_000,
                progress_ms: 10_000,
                last_command_ms: 0,
                status_timestamp_ms: 0,
                queue_timestamp_ms: 0,
                volume_timestamp_ms: 0,
            }])
            .await;

        let cast = CastManager::new();
        let cast_ctx = Arc::new(RwLock::new(CastActivationContext::default()));
        let emitted = Arc::new(TokioMutex::new(Vec::<YnisonSnapshotDto>::new()));
        let emitted_sink = Arc::clone(&emitted);
        let sink: SnapshotSink = Arc::new(move |snap| {
            emitted_sink.try_lock().unwrap().push(snap);
        });

        let (pipeline, actor_fut) = SnapshotPipeline::new(
            ynison,
            glagol,
            cast,
            cast_ctx,
            "self-phone".to_string(),
            "Genesis (Android)".to_string(),
            true,
            sink,
        );
        let actor = tokio::spawn(actor_fut);

        pipeline.callback()(make_sample_ynison_snapshot(1, Some("pc-1"), 100));
        let _ = pipeline.query_merged().await;

        drop(pipeline);
        let _ = actor.await;

        let list = emitted.lock().await;
        assert_eq!(list.len(), 1);
        let snap = &list[0];
        assert_eq!(snap.active_device_id.as_deref(), Some("pc-1"));
        let active_devices: Vec<_> = snap.devices.iter().filter(|d| d.is_active).collect();
        assert_eq!(active_devices.len(), 1);
        assert_eq!(active_devices[0].device_id, "pc-1");
        let glagol_dev = snap
            .devices
            .iter()
            .find(|d| d.device_id == "glagol:st1")
            .expect("glagol station present");
        assert!(!glagol_dev.is_active);
    }
}
