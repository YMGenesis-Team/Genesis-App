mod addons;
mod cast;
mod discord_rpc;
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

use std::sync::Arc;

use serde::Serialize;
use tauri::{Emitter, Manager};
use tokio::sync::RwLock;
use ym_api::auth::{
    extract_token_from_redirect_url, oauth_authorize_url, poll_device_token, request_device_code,
    DeviceCodeResponse, DevicePollResult,
};
use ym_api::models::{
    AccountStatus, AlbumDetailsDto, AlbumSummaryDto, ArtistProfileDto, ArtistRef,
    ArtistTracksPageDto, ForYouFeedDto, LibraryIdsDto, PlaylistDto, RotorFeedbackPayload,
    SearchDto, TrackLyricsDto, TrackSummary, WaveBatchDto, WaveSettingsInput,
};
use ym_api::{ClientIdentity, YmClient};
use ym_storage::{ListeningStatsDto, StorageDb, StoragePaths, TokenStore};
use ym_stream::{PreparedTrackStream, StreamProxyConfig, StreamProxyHandle};
use ym_ynison::{
    StateCallback, YnisonConnectionState, YnisonDeviceDto, YnisonLocalStateUpdate, YnisonManager,
    YnisonRemoteCommand, YnisonSnapshotDto,
};

use crate::cast::CastManager;
use crate::glagol::GlagolManager;
use crate::stats_sync::{
    LyricsOverridesSyncDoc, PinsSyncDoc, StatsSyncResultDto, StatsSyncService, StatsSyncStatusDto,
    SyncPreferencesDto,
};
use crate::updater::{UpdateChannel, UpdateManager, UpdateStateDto};

fn build_device_title() -> String {
    let host = std::env::var("COMPUTERNAME")
        .or_else(|_| std::env::var("HOSTNAME"))
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    match host {
        Some(h) => format!("Genesis · {h}"),
        None => format!("Genesis ({})", std::env::consts::OS),
    }
}

fn make_ynison_callback(app: tauri::AppHandle) -> StateCallback {
    Arc::new(move |mut snapshot| {
        let handle = app.clone();
        tauri::async_runtime::spawn(async move {
            if let Some(state) = handle.try_state::<AppState>() {
                state.merge_glagol_into_snapshot(&mut snapshot).await;
            }
            let _ = handle.emit("ynison:state", snapshot);
        });
    })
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
    pub stats_sync: Arc<StatsSyncService>,
    pub updater: Arc<UpdateManager>,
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

    async fn merge_glagol_into_snapshot(&self, snap: &mut YnisonSnapshotDto) {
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
        if let Some(sid) = self.glagol.active_station_id().await {
            let gid = format!("glagol:{sid}");
            snap.active_device_id = Some(gid.clone());
            for dev in &mut snap.devices {
                dev.is_active = dev.device_id == gid;
            }
            if let Some(gps) = self.glagol.active_player_state().await {
                snap.player_state = Some(gps);
            }
        }
        let cast_devices = self.cast.to_ynison_devices().await;
        for cd in cast_devices {
            if !snap.devices.iter().any(|d| d.device_id == cd.device_id) {
                snap.devices.push(cd);
            }
        }
        if let Some(cid) = self.cast.active_device_id().await {
            snap.active_device_id = Some(cid.clone());
            for dev in &mut snap.devices {
                dev.is_active = dev.device_id == cid;
            }
            if let Some(cps) = self.cast.active_player_state().await {
                snap.player_state = Some(cps);
            }
        }
    }

    async fn merged_ynison_snapshot(&self) -> YnisonSnapshotDto {
        let mut snap = self.ynison.snapshot().await;
        if snap.devices.is_empty() && snap.connection_state == YnisonConnectionState::Disconnected
        {
            let client = self.client.read().await;
            snap.devices = vec![YnisonDeviceDto {
                device_id: client.identity().device_id.clone(),
                title: build_device_title(),
                device_type: if cfg!(target_os = "android") {
                    "mobile".to_string()
                } else {
                    "desktop".to_string()
                },
                app_name: "Genesis".to_string(),
                is_current: true,
                is_active: true,
                can_be_player: true,
                can_be_remote_controller: true,
                volume: 1.0,
                is_offline: false,
                volume_timestamp_ms: 0,
                volume_from_device_id: None,
            }];
        }
        self.merge_glagol_into_snapshot(&mut snap).await;
        snap
    }

    async fn emit_merged_ynison_snapshot(&self, app: &tauri::AppHandle) {
        let snap = self.merged_ynison_snapshot().await;
        let _ = app.emit("ynison:state", snap);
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
        self.ynison
            .connect(
                trimmed.clone(),
                device_id,
                build_device_title(),
                cfg!(target_os = "android"),
                Some(make_ynison_callback(app.clone())),
            )
            .await;
        let glagol_bg = Arc::clone(&self.glagol);
        let app_bg = app.clone();
        tauri::async_runtime::spawn(async move {
            if glagol_bg.discover(&trimmed).await.is_ok() {
                if let Some(st) = app_bg.try_state::<AppState>() {
                    st.emit_merged_ynison_snapshot(&app_bg).await;
                }
            }
        });
        Ok(status)
    }
}

#[tauri::command]
async fn get_bootstrap_info(state: tauri::State<'_, AppState>) -> Result<AppBootstrapInfo, String> {
    let client = state.client.read().await;
    Ok(AppBootstrapInfo {
        version: env!("CARGO_PKG_VERSION").to_string(),
        platform: std::env::consts::OS.to_string(),
        device_id: client.identity().device_id.clone(),
        client_header: client.identity().client_header.clone(),
        cache_dir: state.storage.cache_dir.display().to_string(),
        themes_dir: state.storage.themes_dir.display().to_string(),
        stream_proxy_port: state.stream_proxy.port,
        authenticated: client.is_authenticated(),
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
    let _ = state.db.delete_kv("account_status");
    let _ = state.db.delete_kv("liked_tracks");
    let _ = state.db.delete_kv("liked_albums");
    let _ = state.db.delete_kv("user_playlists");
    Ok(())
}

#[tauri::command]
async fn get_account_status(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
) -> Result<AccountStatus, String> {
    let client = state.client.read().await.clone();
    match client.account_status().await {
        Ok(status) => {
            *state.cached_uid.write().await = Some(status.account.uid);
            state.stats_sync.set_account_uid(Some(status.account.uid)).await;
            if let Some(tok) = client.token() {
                state
                    .ynison
                    .connect(
                        tok.to_string(),
                        client.identity().device_id.clone(),
                        build_device_title(),
                        cfg!(target_os = "android"),
                        Some(make_ynison_callback(app)),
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
    client
        .rename_playlist(uid, kind, trimmed)
        .await
        .map_err(|e| e.to_string())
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

#[tauri::command]
async fn get_for_you_feed(state: tauri::State<'_, AppState>) -> Result<ForYouFeedDto, String> {
    let client = state.client.read().await.clone();
    match client.for_you_feed().await {
        Ok(feed) => {
            let _ = state.db.set_json("for_you_feed", &feed);
            Ok(feed)
        }
        Err(err) => {
            if let Ok(Some(cached)) = state.db.get_json::<ForYouFeedDto>("for_you_feed") {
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
async fn get_offline_tracks(state: tauri::State<'_, AppState>) -> Result<Vec<TrackSummary>, String> {
    Ok(state
        .db
        .get_json::<Vec<TrackSummary>>("offline_tracks")
        .ok()
        .flatten()
        .unwrap_or_default())
}

#[tauri::command]
async fn download_track_offline(
    state: tauri::State<'_, AppState>,
    track: TrackSummary,
    prefer_lossless: Option<bool>,
) -> Result<PreparedTrackStream, String> {
    let prepared = state
        .stream_proxy
        .download_track_offline(&track.id, prefer_lossless.unwrap_or(true))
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
    let snap = state.ynison.snapshot().await;
    if !snap.devices.is_empty() {
        return Ok(snap.devices);
    }
    let client = state.client.read().await;
    let current = YnisonDeviceDto {
        device_id: client.identity().device_id.clone(),
        title: build_device_title(),
        device_type: if cfg!(target_os = "android") {
            "mobile".to_string()
        } else {
            "desktop".to_string()
        },
        app_name: "Genesis".to_string(),
        is_current: true,
        is_active: true,
        can_be_player: true,
        can_be_remote_controller: true,
        volume: 1.0,
        is_offline: false,
        volume_timestamp_ms: 0,
        volume_from_device_id: None,
    };
    Ok(vec![current])
}

#[tauri::command]
async fn get_ynison_state(state: tauri::State<'_, AppState>) -> Result<YnisonSnapshotDto, String> {
    Ok(state.merged_ynison_snapshot().await)
}

#[tauri::command]
async fn refresh_devices(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
) -> Result<YnisonSnapshotDto, String> {
    if let Some(tok) = state.oauth_token().await {
        let _ = tokio::join!(state.glagol.discover(&tok), state.cast.discover());
    } else {
        let _ = state.cast.discover().await;
    }
    let snap = state.merged_ynison_snapshot().await;
    let _ = app.emit("ynison:state", snap.clone());
    Ok(snap)
}

#[tauri::command]
async fn ynison_sync_now(
    app: tauri::AppHandle,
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
    let snap = state.merged_ynison_snapshot().await;
    let _ = app.emit("ynison:state", snap.clone());
    Ok(snap)
}

#[tauri::command]
async fn ynison_disconnect(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
) -> Result<(), String> {
    state.glagol.set_active_station(None).await;
    state.cast.set_active_device(None).await;
    state.ynison.disconnect().await;
    state.emit_merged_ynison_snapshot(&app).await;
    Ok(())
}

#[tauri::command]
async fn ynison_reconnect(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
) -> Result<(), String> {
    let tok = state
        .oauth_token()
        .await
        .ok_or_else(|| "Не выполнен вход в Яндекс ID".to_string())?;
    let device_id = state.client.read().await.identity().device_id.clone();
    state
        .ynison
        .connect(
            tok.clone(),
            device_id,
            build_device_title(),
            cfg!(target_os = "android"),
            Some(make_ynison_callback(app.clone())),
        )
        .await;
    let _ = state.glagol.discover(&tok).await;
    state.emit_merged_ynison_snapshot(&app).await;
    Ok(())
}

#[tauri::command]
async fn ynison_set_active_device(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    device_id: String,
) -> Result<(), String> {
    if device_id.starts_with("dlna:") || device_id.starts_with("chromecast:") {
        state.glagol.set_active_station(None).await;
        state.cast.set_active_device(Some(device_id)).await;
        state.emit_merged_ynison_snapshot(&app).await;
        return Ok(());
    }
    state.cast.set_active_device(None).await;
    if let Some(sid) = device_id.strip_prefix("glagol:") {
        let sid_owned = sid.to_string();
        state.glagol.set_active_station(Some(sid_owned.clone())).await;
        if let Some(tok) = state.oauth_token().await {
            let _ = state
                .glagol
                .send_command(&tok, &sid_owned, serde_json::json!({ "command": "ping" }))
                .await;
        }
        state.emit_merged_ynison_snapshot(&app).await;
        return Ok(());
    }
    state.glagol.set_active_station(None).await;
    state
        .ynison
        .send_command(YnisonRemoteCommand::SetActiveDevice { device_id })
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn ynison_remote_control(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    command: YnisonRemoteCommand,
) -> Result<(), String> {
    if state.cast.active_device_id().await.is_some() {
        state
            .cast
            .handle_remote_command(&state.stream_proxy, &state.client, &command)
            .await?;
        state.emit_merged_ynison_snapshot(&app).await;
        return Ok(());
    }
    if let Some(sid) = state.glagol.active_station_id().await {
        let tok = state
            .oauth_token()
            .await
            .ok_or_else(|| "Не выполнен вход в Яндекс ID".to_string())?;
        state
            .glagol
            .handle_remote_command(&tok, &sid, &command)
            .await?;
        state.emit_merged_ynison_snapshot(&app).await;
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
    app: tauri::AppHandle,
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
        state.emit_merged_ynison_snapshot(&app).await;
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
        state.emit_merged_ynison_snapshot(&app).await;
        return Ok(());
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

#[tauri::command]
async fn get_track_by_id(
    state: tauri::State<'_, AppState>,
    track_id: String,
) -> Result<TrackSummary, String> {
    let client = state.client.read().await.clone();
    let list = client
        .tracks_by_ids(&[track_id])
        .await
        .map_err(|e| e.to_string())?;
    list.into_iter()
        .next()
        .map(|t| t.to_summary())
        .ok_or_else(|| "Track not found".to_string())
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
    prefer_lossless: Option<bool>,
) -> Result<PreparedTrackStream, String> {
    if track_id.starts_with("local:") {
        return state
            .stream_proxy
            .prepare_local_track(&track_id)
            .await
            .map_err(|e| e.to_string());
    }
    state
        .stream_proxy
        .prepare_track(&track_id, prefer_lossless.unwrap_or(true))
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
                let app_init = app.handle().clone();
                let dev_id = device_id;
                let dev_title = device_title;
                tauri::async_runtime::spawn(async move {
                    let tok_glagol = tok.clone();
                    let app_glagol = app_init.clone();
                    tauri::async_runtime::spawn(async move {
                        if glagol_init.discover(&tok_glagol).await.is_ok() {
                            if let Some(st) = app_glagol.try_state::<AppState>() {
                                st.emit_merged_ynison_snapshot(&app_glagol).await;
                            }
                        }
                    });
                    ynison_init
                        .connect(
                            tok,
                            dev_id,
                            dev_title,
                            cfg!(target_os = "android"),
                            Some(make_ynison_callback(app_init)),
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
                stats_sync,
                updater: Arc::clone(&updater),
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
                        st.emit_merged_ynison_snapshot(&app_cast_init).await;
                    }
                }
            });

            let app_cast_poll = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                let is_mobile = cfg!(target_os = "android");
                loop {
                    let mut sleep_secs = if is_mobile { 10 } else { 2 };
                    if let Some(st) = app_cast_poll.try_state::<AppState>() {
                        if st.cast.active_device_id().await.is_some() {
                            if st.cast.poll_active(&st.stream_proxy, &st.client).await {
                                st.emit_merged_ynison_snapshot(&app_cast_poll).await;
                            }
                            sleep_secs = if is_mobile && st.stats_sync.is_in_background() {
                                5
                            } else {
                                2
                            };
                        } else if st.glagol.active_station_id().await.is_some() {
                            if let Some(tok) = st.oauth_token().await {
                                if st.glagol.poll_active(&tok).await {
                                    st.emit_merged_ynison_snapshot(&app_cast_poll).await;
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
            let saved_settings = app
                .state::<AppState>()
                .db
                .get_json::<serde_json::Value>("app_settings")
                .ok()
                .flatten();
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
            get_offline_tracks,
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
        .run(tauri::generate_context!())
        .expect("error while running Genesis");
}
