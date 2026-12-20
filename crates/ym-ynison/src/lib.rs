use std::sync::atomic::{AtomicI64, AtomicU64, Ordering};
use std::sync::{Arc, OnceLock, Weak};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use futures_util::{SinkExt, StreamExt};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use thiserror::Error;
use tokio::sync::{mpsc, watch, Mutex, RwLock};
use tokio_tungstenite::connect_async;
use tokio_tungstenite::tungstenite::client::IntoClientRequest;
use tokio_tungstenite::tungstenite::http::HeaderValue;
use tokio_tungstenite::tungstenite::Message;

pub const YNISON_REDIRECT_WS: &str =
    "wss://ynison.music.yandex.ru/redirector.YnisonRedirectService/GetRedirectToYnison";

static PROCESS_START: OnceLock<Instant> = OnceLock::new();

/// Monotonic process-local timestamp in milliseconds, immune to wall-clock jumps
/// and cross-device clock skew.
pub fn monotonic_now_ms() -> u64 {
    let start = PROCESS_START.get_or_init(Instant::now);
    start.elapsed().as_millis().min(u64::MAX as u128) as u64
}

#[derive(Debug, Error)]
pub enum YnisonError {
    #[error("Ynison connection error: {0}")]
    Connection(String),

    #[error("Not authenticated")]
    Unauthorized,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum YnisonConnectionState {
    Disconnected,
    Connecting,
    Connected,
}

#[derive(Debug, Clone)]
pub struct YnisonWatchdogConfig {
    pub connect_timeout: Duration,
    pub redirect_read_timeout: Duration,
    pub ping_interval: Duration,
    pub idle_timeout: Duration,
    pub backoff_schedule_ms: Vec<u64>,
}

impl Default for YnisonWatchdogConfig {
    fn default() -> Self {
        Self {
            connect_timeout: Duration::from_secs(10),
            redirect_read_timeout: Duration::from_secs(10),
            ping_interval: Duration::from_secs(15),
            idle_timeout: Duration::from_secs(35),
            backoff_schedule_ms: vec![1000, 2000, 4000, 8000, 15000, 30000],
        }
    }
}

#[derive(Debug, Clone)]
pub struct YnisonClientConfig {
    pub redirect_ws_url: String,
    pub watchdog: YnisonWatchdogConfig,
}

impl Default for YnisonClientConfig {
    fn default() -> Self {
        Self {
            redirect_ws_url: YNISON_REDIRECT_WS.to_string(),
            watchdog: YnisonWatchdogConfig::default(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct YnisonDeviceDto {
    pub device_id: String,
    pub title: String,
    pub device_type: String,
    pub app_name: String,
    pub is_current: bool,
    pub is_active: bool,
    pub can_be_player: bool,
    pub can_be_remote_controller: bool,
    pub volume: f64,
    pub is_offline: bool,
    pub volume_timestamp_ms: i64,
    pub volume_from_device_id: Option<String>,
    #[serde(default)]
    pub raw_device_type: String,
}

pub fn default_repeat_mode() -> String {
    "NONE".to_string()
}

pub fn normalize_repeat_mode(raw: &str) -> &'static str {
    match raw.trim().to_ascii_uppercase().as_str() {
        "ONE" => "ONE",
        "ALL" => "ALL",
        _ => "NONE",
    }
}

/// Filters out empty and local-only track IDs while keeping `current_index`
/// aligned with the surviving tracks.
pub fn filter_remote_tracks_and_index(track_ids: &[String], current_index: i64) -> (Vec<String>, i64) {
    let mut filtered = Vec::with_capacity(track_ids.len());
    let mut removed_before = 0i64;
    for (idx, id) in track_ids.iter().enumerate() {
        if id.is_empty() || id.starts_with("local:") {
            if (idx as i64) < current_index {
                removed_before += 1;
            }
        } else {
            filtered.push(id.clone());
        }
    }
    if filtered.is_empty() {
        return (filtered, 0);
    }
    let adjusted = (current_index - removed_before).clamp(0, (filtered.len() as i64) - 1);
    (filtered, adjusted)
}

pub fn next_index_on_finish(current_index: i64, len: usize, repeat_mode: &str) -> Option<i64> {
    if len == 0 {
        return None;
    }
    let len_i64 = len as i64;
    let clamped = current_index.clamp(0, len_i64 - 1);
    match normalize_repeat_mode(repeat_mode) {
        "ONE" => Some(clamped),
        "ALL" => Some((clamped + 1).rem_euclid(len_i64)),
        _ => (clamped + 1 < len_i64).then_some(clamped + 1),
    }
}

/// Computes target playable index for manual `Next` (`forward = true`) or `Prev`
/// (`forward = false`) commands respecting `repeat_mode` (`ONE`/`ALL`/`NONE`) and bounds.
pub fn compute_next_prev_index(
    current_index: i64,
    len: usize,
    repeat_mode: &str,
    forward: bool,
) -> Option<i64> {
    if len == 0 {
        return None;
    }
    let len_i64 = len as i64;
    let cur = current_index.clamp(0, len_i64 - 1);
    let repeat = normalize_repeat_mode(repeat_mode);
    if forward {
        if cur + 1 < len_i64 {
            Some(cur + 1)
        } else if repeat == "ALL" {
            Some(0)
        } else {
            Some(cur)
        }
    } else if cur > 0 {
        Some(cur - 1)
    } else if repeat == "ALL" {
        Some(len_i64 - 1)
    } else {
        Some(0)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct YnisonPlayerStateDto {
    pub track_id: Option<String>,
    pub duration_ms: i64,
    pub progress_ms: i64,
    pub paused: bool,
    pub playback_speed: f64,
    pub entity_id: String,
    pub entity_type: String,
    pub current_index: i64,
    pub track_ids: Vec<String>,
    #[serde(default = "default_repeat_mode")]
    pub repeat_mode: String,
    pub timestamp_ms: i64,
    pub from_device_id: Option<String>,
    #[serde(default)]
    pub status_timestamp_ms: i64,
    #[serde(default)]
    pub queue_timestamp_ms: i64,
    #[serde(default)]
    pub volume_timestamp_ms: i64,
    #[serde(default)]
    pub status_device_id: Option<String>,
    #[serde(default)]
    pub queue_device_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct YnisonSnapshotDto {
    pub connection_state: YnisonConnectionState,
    pub active_device_id: Option<String>,
    pub devices: Vec<YnisonDeviceDto>,
    pub player_state: Option<YnisonPlayerStateDto>,
    pub last_error: Option<String>,
    #[serde(default)]
    pub snapshot_seq: u64,
    #[serde(default)]
    pub self_device_id: String,
    #[serde(default)]
    pub received_at_monotonic_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct YnisonLocalStateUpdate {
    pub track_ids: Vec<String>,
    pub current_index: i64,
    pub entity_id: String,
    pub entity_type: String,
    pub paused: bool,
    pub progress_ms: i64,
    pub duration_ms: i64,
    pub volume: f64,
    #[serde(default = "default_repeat_mode")]
    pub repeat_mode: String,
    #[serde(default)]
    pub status_timestamp_ms: i64,
    #[serde(default)]
    pub queue_timestamp_ms: i64,
    #[serde(default)]
    pub volume_timestamp_ms: i64,
    #[serde(default)]
    pub is_currently_active: Option<bool>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum YnisonRemoteCommand {
    SetActiveDevice {
        #[serde(rename = "deviceId")]
        device_id: String,
    },
    SetPlayingStatus {
        paused: bool,
        #[serde(rename = "progressMs")]
        progress_ms: i64,
        #[serde(rename = "durationMs")]
        duration_ms: i64,
    },
    PlayQueue {
        #[serde(rename = "trackIds")]
        track_ids: Vec<String>,
        #[serde(rename = "currentIndex")]
        current_index: i64,
        #[serde(rename = "entityId")]
        entity_id: String,
        #[serde(rename = "entityType")]
        entity_type: String,
        paused: bool,
        #[serde(rename = "progressMs")]
        progress_ms: i64,
        #[serde(rename = "durationMs", default)]
        duration_ms: i64,
        #[serde(rename = "repeatMode", default = "default_repeat_mode")]
        repeat_mode: String,
    },
    UpdateQueue {
        #[serde(rename = "trackIds")]
        track_ids: Vec<String>,
        #[serde(rename = "currentIndex")]
        current_index: i64,
        #[serde(rename = "entityId")]
        entity_id: String,
        #[serde(rename = "entityType")]
        entity_type: String,
        #[serde(rename = "repeatMode", default = "default_repeat_mode")]
        repeat_mode: String,
    },
    SetRepeatMode {
        #[serde(rename = "repeatMode")]
        repeat_mode: String,
    },
    SetVolume {
        #[serde(rename = "deviceId")]
        device_id: String,
        volume: f64,
    },
    Next,
    #[serde(alias = "previous")]
    Prev,
    ReportLocalState(YnisonLocalStateUpdate),
}

#[derive(Debug, Clone)]
struct SessionConfig {
    token: String,
    device_id: String,
    device_title: String,
    is_mobile: bool,
}

#[derive(Debug, Clone)]
struct WireVersion {
    device_id: String,
    version: String,
    timestamp_ms: i64,
}

#[derive(Debug, Clone, Default)]
struct CachedWireVersions {
    status: Option<WireVersion>,
}

pub type StateCallback = Arc<dyn Fn(YnisonSnapshotDto) + Send + Sync>;

pub struct YnisonManager {
    self_weak: Weak<Self>,
    client_config: YnisonClientConfig,
    snapshot: Arc<RwLock<YnisonSnapshotDto>>,
    session_seq: Arc<AtomicU64>,
    snapshot_seq: Arc<AtomicU64>,
    last_timestamp_ms: Arc<AtomicI64>,
    local_volume_bits: Arc<AtomicU64>,
    cached_versions: Arc<RwLock<CachedWireVersions>>,
    cancel_tx: watch::Sender<u64>,
    cmd_tx: Arc<Mutex<Option<mpsc::UnboundedSender<YnisonRemoteCommand>>>>,
    callback: Arc<RwLock<Option<StateCallback>>>,
    emit_lock: Arc<Mutex<u64>>,
    current_config: Arc<RwLock<Option<SessionConfig>>>,
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis().min(i64::MAX as u128) as i64)
        .unwrap_or(0)
}

async fn wait_cancelled(cancel_rx: &mut watch::Receiver<u64>, seq: u64) {
    loop {
        if *cancel_rx.borrow_and_update() != seq {
            return;
        }
        if cancel_rx.changed().await.is_err() {
            return;
        }
    }
}

fn build_state_ws_url(redirect_url: &str, host: &str) -> String {
    let trimmed = host.trim_end_matches('/');
    if trimmed.starts_with("ws://") || trimmed.starts_with("wss://") {
        format!("{trimmed}/ynison_state.YnisonStateService/PutYnisonState")
    } else if redirect_url.starts_with("ws://") {
        format!("ws://{trimmed}/ynison_state.YnisonStateService/PutYnisonState")
    } else {
        format!("wss://{trimmed}/ynison_state.YnisonStateService/PutYnisonState")
    }
}

impl YnisonManager {
    pub fn new() -> Arc<Self> {
        Self::new_with_config(YnisonClientConfig::default())
    }

    pub fn new_with_config(client_config: YnisonClientConfig) -> Arc<Self> {
        let (cancel_tx, _) = watch::channel(0u64);
        Arc::new_cyclic(|weak| Self {
            self_weak: weak.clone(),
            client_config,
            snapshot: Arc::new(RwLock::new(YnisonSnapshotDto {
                connection_state: YnisonConnectionState::Disconnected,
                active_device_id: None,
                devices: Vec::new(),
                player_state: None,
                last_error: None,
                snapshot_seq: 0,
                self_device_id: String::new(),
                received_at_monotonic_ms: monotonic_now_ms(),
            })),
            session_seq: Arc::new(AtomicU64::new(0)),
            snapshot_seq: Arc::new(AtomicU64::new(0)),
            last_timestamp_ms: Arc::new(AtomicI64::new(0)),
            local_volume_bits: Arc::new(AtomicU64::new(1.0f64.to_bits())),
            cached_versions: Arc::new(RwLock::new(CachedWireVersions::default())),
            cancel_tx,
            cmd_tx: Arc::new(Mutex::new(None)),
            callback: Arc::new(RwLock::new(None)),
            emit_lock: Arc::new(Mutex::new(0)),
            current_config: Arc::new(RwLock::new(None)),
        })
    }

    pub fn set_local_volume(&self, volume: f64) {
        let clamped = if volume.is_finite() {
            volume.clamp(0.0, 1.0)
        } else {
            1.0
        };
        self.local_volume_bits
            .store(clamped.to_bits(), Ordering::SeqCst);
    }

    fn current_local_volume(&self) -> f64 {
        f64::from_bits(self.local_volume_bits.load(Ordering::SeqCst)).clamp(0.0, 1.0)
    }

    fn next_timestamp_ms(&self) -> i64 {
        let now = now_ms();
        let mut prev = self.last_timestamp_ms.load(Ordering::SeqCst);
        loop {
            let next = now.max(prev.saturating_add(1));
            match self.last_timestamp_ms.compare_exchange(
                prev,
                next,
                Ordering::SeqCst,
                Ordering::SeqCst,
            ) {
                Ok(_) => return next,
                Err(actual) => prev = actual,
            }
        }
    }

    fn advance_timestamp_floor(&self, ts: i64) {
        if ts <= 0 {
            return;
        }
        let capped = ts.min(i64::MAX - 1_000_000);
        let mut prev = self.last_timestamp_ms.load(Ordering::SeqCst);
        while capped > prev {
            match self.last_timestamp_ms.compare_exchange(
                prev,
                capped,
                Ordering::SeqCst,
                Ordering::SeqCst,
            ) {
                Ok(_) => break,
                Err(actual) => prev = actual,
            }
        }
    }

    fn next_snapshot_seq(&self) -> u64 {
        self.snapshot_seq.fetch_add(1, Ordering::SeqCst) + 1
    }

    pub async fn snapshot(&self) -> YnisonSnapshotDto {
        self.snapshot.read().await.clone()
    }

    pub async fn connect(
        self: &Arc<Self>,
        token: String,
        device_id: String,
        device_title: String,
        is_mobile: bool,
        on_state: Option<StateCallback>,
    ) {
        self.connect_with_volume(
            token,
            device_id,
            device_title,
            is_mobile,
            self.current_local_volume(),
            on_state,
        )
        .await;
    }

    pub async fn connect_with_volume(
        self: &Arc<Self>,
        token: String,
        device_id: String,
        device_title: String,
        is_mobile: bool,
        initial_volume: f64,
        on_state: Option<StateCallback>,
    ) {
        if token.trim().is_empty() || device_id.trim().is_empty() {
            return;
        }
        self.set_local_volume(initial_volume);
        if let Some(cb) = on_state {
            *self.callback.write().await = Some(cb);
        }

        {
            let existing = self.current_config.read().await;
            if let Some(cfg) = existing.as_ref() {
                if cfg.token == token
                    && cfg.device_id == device_id
                    && self.snapshot.read().await.connection_state
                        != YnisonConnectionState::Disconnected
                {
                    return;
                }
            }
        }

        let cfg = SessionConfig {
            token,
            device_id,
            device_title,
            is_mobile,
        };
        *self.current_config.write().await = Some(cfg.clone());
        self.spawn_epoch(cfg).await;
    }

    /// Immediately cancels any in-flight connect, backoff sleep, or active WebSocket
    /// session (even if half-open) and initiates a fresh connection attempt using the
    /// stored `SessionConfig`.
    pub async fn reconnect(&self) -> Result<(), YnisonError> {
        let cfg = self.current_config.read().await.clone().ok_or_else(|| {
            YnisonError::Connection("Ynison session is not configured".to_string())
        })?;
        self.spawn_epoch(cfg).await;
        Ok(())
    }

    async fn spawn_epoch(&self, cfg: SessionConfig) {
        let seq = self.session_seq.fetch_add(1, Ordering::SeqCst) + 1;
        self.cancel_tx.send_replace(seq);
        let cancel_rx = self.cancel_tx.subscribe();

        {
            let mut snap = self.snapshot.write().await;
            snap.self_device_id = cfg.device_id.clone();
            snap.snapshot_seq = self.next_snapshot_seq();
            snap.received_at_monotonic_ms = monotonic_now_ms();
        }
        *self.cached_versions.write().await = CachedWireVersions::default();

        let (tx, rx) = mpsc::unbounded_channel();
        *self.cmd_tx.lock().await = Some(tx);

        if let Some(mgr) = self.self_weak.upgrade() {
            tokio::spawn(async move {
                mgr.run_loop(seq, cfg, rx, cancel_rx).await;
            });
        }
    }

    pub async fn disconnect(&self) {
        let seq = self.session_seq.fetch_add(1, Ordering::SeqCst) + 1;
        self.cancel_tx.send_replace(seq);
        *self.current_config.write().await = None;
        *self.cmd_tx.lock().await = None;
        *self.cached_versions.write().await = CachedWireVersions::default();
        {
            let mut snap = self.snapshot.write().await;
            snap.connection_state = YnisonConnectionState::Disconnected;
            snap.active_device_id = None;
            snap.devices.clear();
            snap.player_state = None;
            snap.last_error = None;
            snap.self_device_id.clear();
            snap.snapshot_seq = self.next_snapshot_seq();
            snap.received_at_monotonic_ms = monotonic_now_ms();
        }
        self.emit_snapshot().await;
    }

    /// Suspends the active WebSocket connection to save battery in background
    /// while preserving `current_config` so `resume()` can seamlessly reconnect.
    pub async fn suspend(&self) {
        if self.current_config.read().await.is_none() {
            return;
        }
        let already_disconnected = self.snapshot.read().await.connection_state
            == YnisonConnectionState::Disconnected
            && self.cmd_tx.lock().await.is_none();
        if already_disconnected {
            return;
        }
        let seq = self.session_seq.fetch_add(1, Ordering::SeqCst) + 1;
        self.cancel_tx.send_replace(seq);
        *self.cmd_tx.lock().await = None;
        *self.cached_versions.write().await = CachedWireVersions::default();
        {
            let mut snap = self.snapshot.write().await;
            snap.connection_state = YnisonConnectionState::Disconnected;
            snap.last_error = None;
            snap.snapshot_seq = self.next_snapshot_seq();
            snap.received_at_monotonic_ms = monotonic_now_ms();
        }
        self.emit_snapshot().await;
    }

    /// Resumes a previously suspended Ynison session if a config is stored and
    /// no active session is currently running.
    pub async fn resume(&self) {
        let cfg = match self.current_config.read().await.clone() {
            Some(c) => c,
            None => return,
        };
        let is_running = self.cmd_tx.lock().await.is_some()
            && self.snapshot.read().await.connection_state != YnisonConnectionState::Disconnected;
        if is_running {
            return;
        }
        self.spawn_epoch(cfg).await;
    }

    pub async fn send_command(&self, cmd: YnisonRemoteCommand) -> Result<(), YnisonError> {
        let tx = self.cmd_tx.lock().await.clone();
        match tx {
            Some(sender) => sender
                .send(cmd)
                .map_err(|_| YnisonError::Connection("Ynison command channel closed".to_string())),
            None => Err(YnisonError::Connection(
                "Ynison session is not connected".to_string(),
            )),
        }
    }

    async fn emit_snapshot(&self) {
        let Some(cb) = self.callback.read().await.clone() else {
            return;
        };
        let mut last_emitted = self.emit_lock.lock().await;
        let snap = self.snapshot.read().await.clone();
        if snap.snapshot_seq > *last_emitted {
            *last_emitted = snap.snapshot_seq;
            cb(snap);
        }
    }

    async fn set_connection_state_for_epoch(
        &self,
        seq: u64,
        state: YnisonConnectionState,
        error: Option<String>,
    ) {
        let updated = {
            let mut snap = self.snapshot.write().await;
            if self.session_seq.load(Ordering::SeqCst) != seq {
                false
            } else {
                snap.connection_state = state;
                snap.last_error = error;
                snap.snapshot_seq = self.next_snapshot_seq();
                if snap.player_state.is_none() {
                    snap.received_at_monotonic_ms = monotonic_now_ms();
                }
                true
            }
        };
        if updated {
            self.emit_snapshot().await;
        }
    }

    async fn run_loop(
        self: Arc<Self>,
        seq: u64,
        cfg: SessionConfig,
        mut rx: mpsc::UnboundedReceiver<YnisonRemoteCommand>,
        mut cancel_rx: watch::Receiver<u64>,
    ) {
        let backoffs = if self.client_config.watchdog.backoff_schedule_ms.is_empty() {
            vec![1000, 2000, 4000, 8000, 15000, 30000]
        } else {
            self.client_config.watchdog.backoff_schedule_ms.clone()
        };
        let mut attempt = 0usize;

        while self.session_seq.load(Ordering::SeqCst) == seq {
            self.set_connection_state_for_epoch(seq, YnisonConnectionState::Connecting, None)
                .await;

            match self
                .connect_and_serve(seq, &cfg, &mut rx, &mut cancel_rx)
                .await
            {
                Ok(()) => {
                    if self.session_seq.load(Ordering::SeqCst) != seq {
                        break;
                    }
                    attempt = 0;
                }
                Err(err) => {
                    tracing::warn!("Ynison session error: {err}");
                    if self.session_seq.load(Ordering::SeqCst) != seq {
                        break;
                    }
                    self.set_connection_state_for_epoch(
                        seq,
                        YnisonConnectionState::Disconnected,
                        Some(err),
                    )
                    .await;
                }
            }

            if self.session_seq.load(Ordering::SeqCst) != seq {
                break;
            }
            let wait_ms = backoffs[attempt.min(backoffs.len() - 1)];
            attempt += 1;
            tokio::select! {
                biased;
                _ = wait_cancelled(&mut cancel_rx, seq) => break,
                _ = tokio::time::sleep(Duration::from_millis(wait_ms)) => {}
            }
        }
    }

    async fn connect_and_serve(
        self: &Arc<Self>,
        seq: u64,
        cfg: &SessionConfig,
        rx: &mut mpsc::UnboundedReceiver<YnisonRemoteCommand>,
        cancel_rx: &mut watch::Receiver<u64>,
    ) -> Result<(), String> {
        let watchdog = &self.client_config.watchdog;
        let redirect_url = &self.client_config.redirect_ws_url;

        let device_info_str = serde_json::to_string(&json!({
            "app_name": "Genesis",
            "type": if cfg.is_mobile { 2 } else { 1 }
        }))
        .unwrap_or_else(|_| "{\"app_name\":\"Genesis\",\"type\":1}".to_string());

        let redirect_proto = serde_json::to_string(&json!({
            "Ynison-Device-Id": cfg.device_id,
            "Ynison-Device-Info": device_info_str,
        }))
        .map_err(|e| e.to_string())?;

        let mut redirect_req = redirect_url
            .as_str()
            .into_client_request()
            .map_err(|e| format!("Invalid redirect URI: {e}"))?;
        redirect_req
            .headers_mut()
            .insert("Origin", HeaderValue::from_static("https://music.yandex.ru"));
        redirect_req.headers_mut().insert(
            "Authorization",
            HeaderValue::from_str(&format!("OAuth {}", cfg.token))
                .map_err(|e| format!("Invalid token header: {e}"))?,
        );
        redirect_req.headers_mut().insert(
            "Sec-WebSocket-Protocol",
            HeaderValue::from_str(&format!("Bearer, v2, {redirect_proto}"))
                .map_err(|e| format!("Invalid subprotocol header: {e}"))?,
        );

        let (mut redirect_ws, _) = tokio::select! {
            biased;
            _ = wait_cancelled(cancel_rx, seq) => return Ok(()),
            res = tokio::time::timeout(watchdog.connect_timeout, connect_async(redirect_req)) => {
                res.map_err(|_| "Redirector connect timeout".to_string())?
                    .map_err(|e| format!("Redirector connect failed: {e}"))?
            }
        };

        let redirect_msg = tokio::select! {
            biased;
            _ = wait_cancelled(cancel_rx, seq) => {
                let _ = tokio::time::timeout(Duration::from_millis(300), redirect_ws.close(None)).await;
                return Ok(());
            }
            res = tokio::time::timeout(watchdog.redirect_read_timeout, async {
                while let Some(frame) = redirect_ws.next().await {
                    match frame {
                        Ok(Message::Text(txt)) => return Ok(txt.to_string()),
                        Ok(Message::Binary(bin)) => {
                            return String::from_utf8(bin.to_vec())
                                .map_err(|e| format!("Non-UTF8 redirect frame: {e}"));
                        }
                        Ok(Message::Close(c)) => {
                            return Err(format!("Redirector closed: {c:?}"));
                        }
                        Err(e) => return Err(format!("Redirector read error: {e}")),
                        _ => {}
                    }
                }
                Err("Redirector ended without payload".to_string())
            }) => {
                res.map_err(|_| "Redirector timeout".to_string())??
            }
        };

        let _ = tokio::time::timeout(Duration::from_millis(300), redirect_ws.close(None)).await;

        let redirect_json: Value = serde_json::from_str(&redirect_msg)
            .map_err(|e| format!("Invalid redirect JSON: {e}"))?;
        let host = redirect_json
            .get("host")
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .ok_or_else(|| "Redirect response missing host".to_string())?;
        let ticket = redirect_json
            .get("redirect_ticket")
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .ok_or_else(|| "Redirect response missing redirect_ticket".to_string())?;
        let session_id = redirect_json
            .get("session_id")
            .and_then(|v| v.as_str())
            .unwrap_or("");
        let keep_alive_secs = redirect_json
            .pointer("/keep_alive_params/keep_alive_time_seconds")
            .and_then(|v| v.as_u64())
            .unwrap_or(15)
            .clamp(10, 45);

        let state_url = build_state_ws_url(redirect_url, host);
        let mut state_proto_obj = serde_json::Map::new();
        state_proto_obj.insert("Ynison-Device-Id".to_string(), json!(cfg.device_id));
        state_proto_obj.insert("Ynison-Device-Info".to_string(), json!(device_info_str));
        state_proto_obj.insert("Ynison-Redirect-Ticket".to_string(), json!(ticket));
        if !session_id.is_empty() {
            state_proto_obj.insert("Ynison-Session-Id".to_string(), json!(session_id));
        }
        let state_proto = Value::Object(state_proto_obj).to_string();

        let mut state_req = state_url
            .into_client_request()
            .map_err(|e| format!("Invalid state URI: {e}"))?;
        state_req
            .headers_mut()
            .insert("Origin", HeaderValue::from_static("https://music.yandex.ru"));
        state_req.headers_mut().insert(
            "Authorization",
            HeaderValue::from_str(&format!("OAuth {}", cfg.token))
                .map_err(|e| format!("Invalid token header: {e}"))?,
        );
        state_req.headers_mut().insert(
            "Sec-WebSocket-Protocol",
            HeaderValue::from_str(&format!("Bearer, v2, {state_proto}"))
                .map_err(|e| format!("Invalid state subprotocol header: {e}"))?,
        );

        let (mut ws, _) = tokio::select! {
            biased;
            _ = wait_cancelled(cancel_rx, seq) => return Ok(()),
            res = tokio::time::timeout(watchdog.connect_timeout, connect_async(state_req)) => {
                res.map_err(|_| "State WS connect timeout".to_string())?
                    .map_err(|e| format!("State WS connect failed: {e}"))?
            }
        };

        // Send initial registration with timestamp_ms = 0 and configured initial volume
        let register_frame = build_register_frame(cfg, self.current_local_volume());
        tokio::select! {
            biased;
            _ = wait_cancelled(cancel_rx, seq) => {
                let _ = ws.close(None).await;
                return Ok(());
            }
            res = tokio::time::timeout(
                watchdog.connect_timeout,
                ws.send(Message::Text(register_frame.to_string().into())),
            ) => {
                res.map_err(|_| "Registration frame send timeout".to_string())?
                    .map_err(|e| format!("Failed to send registration frame: {e}"))?;
            }
        }

        self.set_connection_state_for_epoch(seq, YnisonConnectionState::Connected, None)
            .await;

        let ping_every = Duration::from_secs(keep_alive_secs).min(watchdog.ping_interval);
        let mut ping_interval = tokio::time::interval(ping_every.max(Duration::from_millis(10)));
        ping_interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
        ping_interval.tick().await;

        let idle_timeout = watchdog.idle_timeout.max(Duration::from_millis(20));
        let mut last_rx_at = tokio::time::Instant::now();

        loop {
            if self.session_seq.load(Ordering::SeqCst) != seq {
                let _ = tokio::time::timeout(Duration::from_millis(200), ws.close(None)).await;
                return Ok(());
            }

            let idle_deadline = last_rx_at + idle_timeout;
            tokio::select! {
                biased;
                _ = wait_cancelled(cancel_rx, seq) => {
                    let _ = tokio::time::timeout(Duration::from_millis(200), ws.close(None)).await;
                    return Ok(());
                }
                _ = tokio::time::sleep_until(idle_deadline) => {
                    drop(ws);
                    return Err("Ynison WS read/pong idle timeout (half-open socket)".to_string());
                }
                _ = ping_interval.tick() => {
                    match tokio::time::timeout(
                        watchdog.connect_timeout,
                        ws.send(Message::Ping(Vec::new().into())),
                    ).await {
                        Ok(Ok(())) => {}
                        Ok(Err(e)) => return Err(format!("Ping error: {e}")),
                        Err(_) => return Err("Ping send timeout".to_string()),
                    }
                }
                maybe_cmd = rx.recv() => {
                    let Some(cmd) = maybe_cmd else {
                        return Ok(());
                    };
                    if let Some(frame_val) = self.build_command_frame(cfg, cmd).await {
                        tokio::time::timeout(
                            watchdog.connect_timeout,
                            ws.send(Message::Text(frame_val.to_string().into())),
                        )
                        .await
                        .map_err(|_| "Send command timeout".to_string())?
                        .map_err(|e| format!("Send command error: {e}"))?;
                    }
                }
                maybe_msg = ws.next() => {
                    match maybe_msg {
                        Some(Ok(Message::Text(txt))) => {
                            last_rx_at = tokio::time::Instant::now();
                            if let Ok(val) = serde_json::from_str::<Value>(&txt) {
                                self.apply_incoming_state_for_epoch(seq, cfg, &val).await;
                            }
                        }
                        Some(Ok(Message::Binary(bin))) => {
                            last_rx_at = tokio::time::Instant::now();
                            if let Ok(val) = serde_json::from_slice::<Value>(&bin) {
                                self.apply_incoming_state_for_epoch(seq, cfg, &val).await;
                            }
                        }
                        Some(Ok(Message::Pong(_))) | Some(Ok(Message::Ping(_))) => {
                            last_rx_at = tokio::time::Instant::now();
                        }
                        Some(Ok(Message::Close(c))) => {
                            return Err(format!("Ynison WS closed: {c:?}"));
                        }
                        Some(Err(e)) => {
                            return Err(format!("Ynison WS read error: {e}"));
                        }
                        None => {
                            return Err("Ynison WS stream ended".to_string());
                        }
                        _ => {}
                    }
                }
            }
        }
    }

    async fn apply_incoming_state_for_epoch(&self, seq: u64, cfg: &SessionConfig, val: &Value) {
        if self.session_seq.load(Ordering::SeqCst) != seq {
            return;
        }
        self.apply_incoming_state_inner(Some(seq), cfg, val).await;
    }

    #[cfg(test)]
    async fn apply_incoming_state(&self, cfg: &SessionConfig, val: &Value) {
        self.apply_incoming_state_inner(None, cfg, val).await;
    }

    async fn apply_incoming_state_inner(
        &self,
        expected_seq: Option<u64>,
        cfg: &SessionConfig,
        val: &Value,
    ) {
        if let Some(seq) = expected_seq {
            if self.session_seq.load(Ordering::SeqCst) != seq {
                return;
            }
        }

        let has_active_device_field = val.get("active_device_id_optional").is_some();
        let parsed_active_device_id = val
            .get("active_device_id_optional")
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .map(ToString::to_string);

        let incoming_devices_arr = val.get("devices").and_then(|v| v.as_array());
        let mut parsed_devices = if let Some(arr) = incoming_devices_arr {
            let mut list = Vec::with_capacity(arr.len());
            for item in arr {
                let info = item.get("info").unwrap_or(&Value::Null);
                let dev_id = info
                    .get("device_id")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string();
                if dev_id.is_empty() {
                    continue;
                }
                let raw_title = info
                    .get("title")
                    .and_then(|v| v.as_str())
                    .filter(|s| !s.is_empty())
                    .unwrap_or("Устройство");
                let app_name = info
                    .get("app_name")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string();
                let raw_type = info
                    .get("type")
                    .map(|v| {
                        if let Some(s) = v.as_str() {
                            s.to_string()
                        } else if let Some(n) = v.as_i64() {
                            n.to_string()
                        } else {
                            String::new()
                        }
                    })
                    .unwrap_or_default();

                let raw_device_type = normalize_raw_device_type(&raw_type, &app_name, raw_title);
                let device_type = map_device_type(&raw_type, &app_name, raw_title);
                let caps = item.get("capabilities").unwrap_or(&Value::Null);
                let can_be_player = caps
                    .get("can_be_player")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(true);
                let can_be_remote_controller = caps
                    .get("can_be_remote_controller")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(true);
                let vol_info = item.get("volume_info").unwrap_or(&Value::Null);
                let volume = vol_info
                    .get("volume")
                    .and_then(|v| v.as_f64())
                    .unwrap_or(1.0)
                    .clamp(0.0, 1.0);
                let vol_ver = vol_info.get("version").unwrap_or(&Value::Null);
                let volume_timestamp_ms = parse_i64_field(vol_ver.get("timestamp_ms"));
                let volume_from_device_id = vol_ver
                    .get("device_id")
                    .and_then(|v| v.as_str())
                    .filter(|s| !s.is_empty())
                    .map(ToString::to_string);
                let is_offline = item
                    .get("is_offline")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false);

                let is_current = dev_id == cfg.device_id;

                list.push(YnisonDeviceDto {
                    device_id: dev_id,
                    title: raw_title.to_string(),
                    device_type,
                    app_name,
                    is_current,
                    is_active: false,
                    can_be_player,
                    can_be_remote_controller,
                    volume,
                    is_offline,
                    volume_timestamp_ms,
                    volume_from_device_id,
                    raw_device_type,
                });
            }
            Some(list)
        } else {
            None
        };

        let parsed_ps_with_versions = val
            .get("player_state")
            .filter(|v| !v.is_null())
            .and_then(parse_player_state_with_versions);

        {
            let mut snap = self.snapshot.write().await;
            let mut cached_versions_guard = if parsed_ps_with_versions.is_some() {
                Some(self.cached_versions.write().await)
            } else {
                None
            };
            if let Some(seq) = expected_seq {
                if self.session_seq.load(Ordering::SeqCst) != seq {
                    return;
                }
            }

            if let Some(ref devs) = parsed_devices {
                for dev in devs {
                    self.advance_timestamp_floor(dev.volume_timestamp_ms);
                }
            }
            if let Some((ref ps, ref versions)) = parsed_ps_with_versions {
                self.advance_timestamp_floor(ps.timestamp_ms);
                if let Some(ref mut cv) = cached_versions_guard {
                    **cv = versions.clone();
                }
            }

            let next_active_device_id = if has_active_device_field || parsed_devices.is_some() {
                parsed_active_device_id
            } else {
                snap.active_device_id.clone()
            };

            let mut devices = match parsed_devices.take() {
                Some(list) => list,
                None => snap.devices.clone(),
            };

            if !devices.iter().any(|d| d.is_current) {
                devices.insert(
                    0,
                    YnisonDeviceDto {
                        device_id: cfg.device_id.clone(),
                        title: cfg.device_title.clone(),
                        device_type: if cfg.is_mobile {
                            "mobile".to_string()
                        } else {
                            "desktop".to_string()
                        },
                        app_name: "Genesis".to_string(),
                        is_current: true,
                        is_active: false,
                        can_be_player: true,
                        can_be_remote_controller: true,
                        volume: self.current_local_volume(),
                        is_offline: false,
                        volume_timestamp_ms: 0,
                        volume_from_device_id: None,
                        raw_device_type: if cfg.is_mobile {
                            "ANDROID".to_string()
                        } else {
                            "DESKTOP".to_string()
                        },
                    },
                );
            }

            for dev in &mut devices {
                dev.is_active = next_active_device_id.as_deref() == Some(dev.device_id.as_str());
            }

            if let Some((mut ps, _)) = parsed_ps_with_versions {
                if ps.volume_timestamp_ms == 0 {
                    let vol_ts = next_active_device_id
                        .as_deref()
                        .and_then(|aid| devices.iter().find(|d| d.device_id == aid))
                        .or_else(|| devices.iter().find(|d| d.is_current))
                        .map(|d| d.volume_timestamp_ms)
                        .unwrap_or(0);
                    ps.volume_timestamp_ms = vol_ts;
                }
                snap.player_state = Some(ps);
                snap.received_at_monotonic_ms = monotonic_now_ms();
            } else if snap.player_state.is_none() {
                snap.received_at_monotonic_ms = monotonic_now_ms();
            }

            snap.connection_state = YnisonConnectionState::Connected;
            snap.active_device_id = next_active_device_id;
            snap.devices = devices;
            snap.self_device_id = cfg.device_id.clone();
            snap.last_error = None;
            snap.snapshot_seq = self.next_snapshot_seq();
        }

        self.emit_snapshot().await;
    }

    async fn build_command_frame(
        &self,
        cfg: &SessionConfig,
        cmd: YnisonRemoteCommand,
    ) -> Option<Value> {
        let ts = self.next_timestamp_ms();
        let snap = self.snapshot.read().await.clone();
        let cached_versions = self.cached_versions.read().await.clone();

        match cmd {
            YnisonRemoteCommand::SetActiveDevice { device_id } => {
                let target_opt = if device_id.trim().is_empty() {
                    Value::Null
                } else {
                    json!(device_id)
                };
                Some(json!({
                    "update_active_device": {
                        "device_id_optional": target_opt
                    },
                    "rid": uuid::Uuid::new_v4().to_string(),
                    "player_action_timestamp_ms": ts,
                    "activity_interception_type": "INTERCEPT_EAGER"
                }))
            }
            YnisonRemoteCommand::SetPlayingStatus {
                paused,
                progress_ms,
                duration_ms,
            } => {
                let speed = snap
                    .player_state
                    .as_ref()
                    .map(|ps| {
                        if ps.playback_speed > 0.0 {
                            ps.playback_speed
                        } else {
                            1.0
                        }
                    })
                    .unwrap_or(1.0);
                Some(json!({
                    "update_playing_status": {
                        "playing_status": {
                            "progress_ms": progress_ms.max(0),
                            "duration_ms": duration_ms.max(0),
                            "paused": paused,
                            "playback_speed": speed,
                            "version": {
                                "device_id": cfg.device_id,
                                "version": ts.to_string(),
                                "timestamp_ms": ts
                            }
                        }
                    },
                    "rid": uuid::Uuid::new_v4().to_string(),
                    "player_action_timestamp_ms": ts,
                    "activity_interception_type": "DO_NOT_INTERCEPT_BY_DEFAULT"
                }))
            }
            YnisonRemoteCommand::SetVolume { device_id, volume } => {
                let clamped = if volume.is_finite() {
                    volume.clamp(0.0, 1.0)
                } else {
                    1.0
                };
                let target_id = if device_id.is_empty() {
                    cfg.device_id.clone()
                } else {
                    device_id
                };
                if target_id == cfg.device_id {
                    self.set_local_volume(clamped);
                }
                Some(json!({
                    "update_volume_info": {
                        "device_id": target_id,
                        "volume_info": {
                            "volume": clamped,
                            "version": {
                                "device_id": cfg.device_id,
                                "version": ts.to_string(),
                                "timestamp_ms": ts
                            }
                        }
                    },
                    "rid": uuid::Uuid::new_v4().to_string(),
                    "player_action_timestamp_ms": ts,
                    "activity_interception_type": "DO_NOT_INTERCEPT_BY_DEFAULT"
                }))
            }
            YnisonRemoteCommand::PlayQueue {
                track_ids,
                current_index,
                entity_id,
                entity_type,
                paused,
                progress_ms,
                duration_ms,
                repeat_mode,
            } => {
                let (filtered_ids, safe_idx) =
                    filter_remote_tracks_and_index(&track_ids, current_index);
                if filtered_ids.is_empty() {
                    tracing::warn!("Ynison PlayQueue ignored: no remote-playable tracks");
                    return None;
                }
                let playable_list: Vec<Value> = filtered_ids
                    .iter()
                    .map(|id| {
                        json!({
                            "playable_id": id,
                            "playable_type": "TRACK",
                            "from": "genesis"
                        })
                    })
                    .collect();
                let dur = duration_ms.max(0);
                let norm_repeat = normalize_repeat_mode(&repeat_mode);
                Some(json!({
                    "update_player_state": {
                        "player_state": {
                            "status": {
                                "progress_ms": progress_ms.max(0),
                                "duration_ms": dur,
                                "paused": paused,
                                "playback_speed": 1.0,
                                "version": {
                                    "device_id": cfg.device_id,
                                    "version": ts.to_string(),
                                    "timestamp_ms": ts
                                }
                            },
                            "player_queue": {
                                "entity_id": entity_id,
                                "entity_type": map_entity_type(&entity_type),
                                "entity_context": "BASED_ON_ENTITY_BY_DEFAULT",
                                "current_playable_index": safe_idx,
                                "playable_list": playable_list,
                                "from_optional": "genesis",
                                "options": {
                                    "repeat_mode": norm_repeat
                                },
                                "version": {
                                    "device_id": cfg.device_id,
                                    "version": ts.to_string(),
                                    "timestamp_ms": ts
                                }
                            }
                        }
                    },
                    "rid": uuid::Uuid::new_v4().to_string(),
                    "player_action_timestamp_ms": ts,
                    "activity_interception_type": "DO_NOT_INTERCEPT_BY_DEFAULT"
                }))
            }
            YnisonRemoteCommand::UpdateQueue {
                track_ids,
                current_index,
                entity_id,
                entity_type,
                repeat_mode,
            } => {
                let (filtered_ids, safe_idx) =
                    filter_remote_tracks_and_index(&track_ids, current_index);
                if filtered_ids.is_empty() {
                    tracing::warn!("Ynison UpdateQueue ignored: no remote-playable tracks");
                    return None;
                }
                let playable_list: Vec<Value> = filtered_ids
                    .iter()
                    .map(|id| {
                        json!({
                            "playable_id": id,
                            "playable_type": "TRACK",
                            "from": "genesis"
                        })
                    })
                    .collect();
                let (status_json, norm_repeat) = (
                    preserve_target_status_json(
                        snap.player_state.as_ref(),
                        cached_versions.status.as_ref(),
                        &cfg.device_id,
                    ),
                    normalize_repeat_mode(&repeat_mode),
                );
                Some(json!({
                    "update_player_state": {
                        "player_state": {
                            "status": status_json,
                            "player_queue": {
                                "entity_id": entity_id,
                                "entity_type": map_entity_type(&entity_type),
                                "entity_context": "BASED_ON_ENTITY_BY_DEFAULT",
                                "current_playable_index": safe_idx,
                                "playable_list": playable_list,
                                "from_optional": "genesis",
                                "options": {
                                    "repeat_mode": norm_repeat
                                },
                                "version": {
                                    "device_id": cfg.device_id,
                                    "version": ts.to_string(),
                                    "timestamp_ms": ts
                                }
                            }
                        }
                    },
                    "rid": uuid::Uuid::new_v4().to_string(),
                    "player_action_timestamp_ms": ts,
                    "activity_interception_type": "DO_NOT_INTERCEPT_BY_DEFAULT"
                }))
            }
            YnisonRemoteCommand::SetRepeatMode { repeat_mode } => {
                let Some(ps) = snap.player_state.as_ref() else {
                    tracing::warn!("Ynison SetRepeatMode ignored: no active player_state");
                    return None;
                };
                let (filtered_ids, safe_idx) =
                    filter_remote_tracks_and_index(&ps.track_ids, ps.current_index);
                if filtered_ids.is_empty() {
                    tracing::warn!("Ynison SetRepeatMode ignored: empty remote queue");
                    return None;
                }
                let playable_list: Vec<Value> = filtered_ids
                    .iter()
                    .map(|id| {
                        json!({
                            "playable_id": id,
                            "playable_type": "TRACK",
                            "from": "genesis"
                        })
                    })
                    .collect();
                let status_json = preserve_target_status_json(
                    Some(ps),
                    cached_versions.status.as_ref(),
                    &cfg.device_id,
                );
                let norm_repeat = normalize_repeat_mode(&repeat_mode);
                Some(json!({
                    "update_player_state": {
                        "player_state": {
                            "status": status_json,
                            "player_queue": {
                                "entity_id": ps.entity_id,
                                "entity_type": map_entity_type(&ps.entity_type),
                                "entity_context": "BASED_ON_ENTITY_BY_DEFAULT",
                                "current_playable_index": safe_idx,
                                "playable_list": playable_list,
                                "from_optional": "genesis",
                                "options": {
                                    "repeat_mode": norm_repeat
                                },
                                "version": {
                                    "device_id": cfg.device_id,
                                    "version": ts.to_string(),
                                    "timestamp_ms": ts
                                }
                            }
                        }
                    },
                    "rid": uuid::Uuid::new_v4().to_string(),
                    "player_action_timestamp_ms": ts,
                    "activity_interception_type": "DO_NOT_INTERCEPT_BY_DEFAULT"
                }))
            }
            YnisonRemoteCommand::Next | YnisonRemoteCommand::Prev => {
                let forward = matches!(cmd, YnisonRemoteCommand::Next);
                let Some(ps) = snap.player_state.as_ref() else {
                    tracing::warn!(
                        "Ynison {} ignored: no active player_state",
                        if forward { "Next" } else { "Prev" }
                    );
                    return None;
                };
                let (filtered_ids, safe_idx) =
                    filter_remote_tracks_and_index(&ps.track_ids, ps.current_index);
                let Some(target_idx) = compute_next_prev_index(
                    safe_idx,
                    filtered_ids.len(),
                    &ps.repeat_mode,
                    forward,
                ) else {
                    tracing::warn!(
                        "Ynison {} ignored: remote playable_list is empty",
                        if forward { "Next" } else { "Prev" }
                    );
                    return None;
                };

                let playable_list: Vec<Value> = filtered_ids
                    .iter()
                    .map(|id| {
                        json!({
                            "playable_id": id,
                            "playable_type": "TRACK",
                            "from": "genesis"
                        })
                    })
                    .collect();
                let speed = if ps.playback_speed > 0.0 {
                    ps.playback_speed
                } else {
                    1.0
                };
                let duration_ms = if target_idx == safe_idx {
                    ps.duration_ms.max(0)
                } else {
                    0
                };
                let norm_repeat = normalize_repeat_mode(&ps.repeat_mode);
                Some(json!({
                    "update_player_state": {
                        "player_state": {
                            "status": {
                                "progress_ms": 0,
                                "duration_ms": duration_ms,
                                "paused": ps.paused,
                                "playback_speed": speed,
                                "version": {
                                    "device_id": cfg.device_id,
                                    "version": ts.to_string(),
                                    "timestamp_ms": ts
                                }
                            },
                            "player_queue": {
                                "entity_id": ps.entity_id,
                                "entity_type": map_entity_type(&ps.entity_type),
                                "entity_context": "BASED_ON_ENTITY_BY_DEFAULT",
                                "current_playable_index": target_idx,
                                "playable_list": playable_list,
                                "from_optional": "genesis",
                                "options": {
                                    "repeat_mode": norm_repeat
                                },
                                "version": {
                                    "device_id": cfg.device_id,
                                    "version": ts.to_string(),
                                    "timestamp_ms": ts
                                }
                            }
                        }
                    },
                    "rid": uuid::Uuid::new_v4().to_string(),
                    "player_action_timestamp_ms": ts,
                    "activity_interception_type": "DO_NOT_INTERCEPT_BY_DEFAULT"
                }))
            }
            YnisonRemoteCommand::ReportLocalState(local) => {
                let is_active = local.is_currently_active.unwrap_or(true);
                let (filtered_ids, safe_idx) =
                    filter_remote_tracks_and_index(&local.track_ids, local.current_index);
                if filtered_ids.is_empty() && is_active {
                    tracing::warn!("Ynison ReportLocalState ignored: no remote-playable tracks");
                    return None;
                }
                let current_playable_index = if filtered_ids.is_empty() { -1 } else { safe_idx };
                let playable_list: Vec<Value> = filtered_ids
                    .iter()
                    .map(|id| {
                        json!({
                            "playable_id": id,
                            "playable_type": "TRACK",
                            "from": "genesis"
                        })
                    })
                    .collect();

                let status_ts = if local.status_timestamp_ms > 0 {
                    self.advance_timestamp_floor(local.status_timestamp_ms);
                    local.status_timestamp_ms
                } else {
                    ts
                };
                let queue_ts = if local.queue_timestamp_ms > 0 {
                    self.advance_timestamp_floor(local.queue_timestamp_ms);
                    local.queue_timestamp_ms
                } else {
                    ts
                };
                let vol_ts = if local.volume_timestamp_ms > 0 {
                    self.advance_timestamp_floor(local.volume_timestamp_ms);
                    local.volume_timestamp_ms
                } else {
                    ts
                };
                let action_ts = ts.max(status_ts).max(queue_ts).max(vol_ts);

                let clamped_vol = if local.volume.is_finite() {
                    local.volume.clamp(0.0, 1.0)
                } else {
                    1.0
                };
                self.set_local_volume(clamped_vol);

                let norm_repeat = normalize_repeat_mode(&local.repeat_mode);
                let interception = if is_active {
                    "INTERCEPT_IF_NO_ONE_ACTIVE"
                } else {
                    "DO_NOT_INTERCEPT_BY_DEFAULT"
                };

                Some(json!({
                    "update_full_state": {
                        "player_state": {
                            "status": {
                                "progress_ms": local.progress_ms.max(0),
                                "duration_ms": local.duration_ms.max(0),
                                "paused": local.paused,
                                "playback_speed": 1.0,
                                "version": {
                                    "device_id": cfg.device_id,
                                    "version": status_ts.to_string(),
                                    "timestamp_ms": status_ts
                                }
                            },
                            "player_queue": {
                                "entity_id": local.entity_id,
                                "entity_type": map_entity_type(&local.entity_type),
                                "entity_context": "BASED_ON_ENTITY_BY_DEFAULT",
                                "current_playable_index": current_playable_index,
                                "playable_list": playable_list,
                                "from_optional": "genesis",
                                "options": {
                                    "repeat_mode": norm_repeat
                                },
                                "version": {
                                    "device_id": cfg.device_id,
                                    "version": queue_ts.to_string(),
                                    "timestamp_ms": queue_ts
                                }
                            }
                        },
                        "device": {
                            "info": {
                                "device_id": cfg.device_id,
                                "app_name": "Genesis",
                                "app_version": env!("CARGO_PKG_VERSION"),
                                "title": cfg.device_title,
                                "type": if cfg.is_mobile { "ANDROID" } else { "WEB" }
                            },
                            "capabilities": {
                                "can_be_player": true,
                                "can_be_remote_controller": true,
                                "volume_granularity": 16
                            },
                            "volume_info": {
                                "volume": clamped_vol,
                                "version": {
                                    "device_id": cfg.device_id,
                                    "version": vol_ts.to_string(),
                                    "timestamp_ms": vol_ts
                                }
                            },
                            "is_shadow": false
                        },
                        "is_currently_active": is_active
                    },
                    "rid": uuid::Uuid::new_v4().to_string(),
                    "player_action_timestamp_ms": action_ts,
                    "activity_interception_type": interception
                }))
            }
        }
    }
}

fn preserve_target_status_json(
    ps_opt: Option<&YnisonPlayerStateDto>,
    cached_status_ver: Option<&WireVersion>,
    fallback_device_id: &str,
) -> Value {
    match ps_opt {
        Some(ps) => {
            let speed = if ps.playback_speed > 0.0 {
                ps.playback_speed
            } else {
                1.0
            };
            let ver_ts = cached_status_ver
                .map(|v| v.timestamp_ms)
                .unwrap_or_else(|| {
                    if ps.status_timestamp_ms > 0 {
                        ps.status_timestamp_ms
                    } else {
                        ps.timestamp_ms
                    }
                });
            let ver_device_id = cached_status_ver
                .map(|v| v.device_id.as_str())
                .filter(|s| !s.is_empty())
                .or(ps.status_device_id.as_deref())
                .or(ps.from_device_id.as_deref())
                .unwrap_or(fallback_device_id);
            let ver_str = cached_status_ver
                .map(|v| v.version.as_str())
                .filter(|s| !s.is_empty())
                .map(ToString::to_string)
                .unwrap_or_else(|| ver_ts.to_string());
            json!({
                "progress_ms": ps.progress_ms.max(0),
                "duration_ms": ps.duration_ms.max(0),
                "paused": ps.paused,
                "playback_speed": speed,
                "version": {
                    "device_id": ver_device_id,
                    "version": ver_str,
                    "timestamp_ms": ver_ts
                }
            })
        }
        None => json!({
            "progress_ms": 0,
            "duration_ms": 0,
            "paused": true,
            "playback_speed": 1.0,
            "version": {
                "device_id": fallback_device_id,
                "version": "0",
                "timestamp_ms": 0
            }
        }),
    }
}

fn build_register_frame(cfg: &SessionConfig, initial_volume: f64) -> Value {
    let vol = if initial_volume.is_finite() {
        initial_volume.clamp(0.0, 1.0)
    } else {
        1.0
    };
    json!({
        "update_full_state": {
            "player_state": {
                "status": {
                    "progress_ms": 0,
                    "duration_ms": 0,
                    "paused": true,
                    "playback_speed": 1.0,
                    "version": {
                        "device_id": cfg.device_id,
                        "version": "0",
                        "timestamp_ms": 0
                    }
                },
                "player_queue": {
                    "entity_id": "",
                    "entity_type": "VARIOUS",
                    "entity_context": "BASED_ON_ENTITY_BY_DEFAULT",
                    "current_playable_index": -1,
                    "playable_list": [],
                    "options": {
                        "repeat_mode": "NONE"
                    },
                    "version": {
                        "device_id": cfg.device_id,
                        "version": "0",
                        "timestamp_ms": 0
                    }
                }
            },
            "device": {
                "info": {
                    "device_id": cfg.device_id,
                    "app_name": "Genesis",
                    "app_version": env!("CARGO_PKG_VERSION"),
                    "title": cfg.device_title,
                    "type": if cfg.is_mobile { "ANDROID" } else { "WEB" }
                },
                "capabilities": {
                    "can_be_player": true,
                    "can_be_remote_controller": true,
                    "volume_granularity": 16
                },
                "volume_info": {
                    "volume": vol,
                    "version": {
                        "device_id": cfg.device_id,
                        "version": "0",
                        "timestamp_ms": 0
                    }
                },
                "is_shadow": false
            },
            "is_currently_active": false
        },
        "rid": uuid::Uuid::new_v4().to_string(),
        "player_action_timestamp_ms": 0,
        "activity_interception_type": "DO_NOT_INTERCEPT_BY_DEFAULT"
    })
}

fn normalize_raw_device_type(raw_type: &str, app_name: &str, title: &str) -> String {
    let up = raw_type.trim().to_ascii_uppercase();
    match up.as_str() {
        "1" => return "DESKTOP".to_string(),
        "2" => return "ANDROID".to_string(),
        "3" => return "WEB".to_string(),
        "4" => return "SMART_TV".to_string(),
        "5" | "6" => return "SPEAKER".to_string(),
        "" => {}
        _ => return up,
    }
    match map_device_type(raw_type, app_name, title).as_str() {
        "speaker" => "SPEAKER".to_string(),
        "mobile" => "ANDROID".to_string(),
        "tv" => "SMART_TV".to_string(),
        "web" => "WEB".to_string(),
        _ => "DESKTOP".to_string(),
    }
}

fn map_device_type(raw_type: &str, app_name: &str, title: &str) -> String {
    let up = raw_type.to_uppercase();
    let app_up = app_name.to_uppercase();
    let title_up = title.to_uppercase();
    if up.contains("SPEAKER")
        || up.contains("STATION")
        || up.contains("ALICE")
        || up == "5"
        || up == "6"
        || app_up.contains("QUASAR")
        || app_up.contains("ALICE")
        || title_up.contains("СТАНЦИЯ")
        || title_up.contains("STATION")
    {
        return "speaker".to_string();
    }
    if up.contains("ANDROID") || up.contains("IOS") || up.contains("MOBILE") || up == "2" {
        return "mobile".to_string();
    }
    if up.contains("TV") || up == "4" {
        return "tv".to_string();
    }
    if app_name.eq_ignore_ascii_case("Genesis") && (up == "WEB" || up == "1" || up == "3") {
        return "desktop".to_string();
    }
    if up.contains("WEB") || up.contains("BROWSER") || up == "3" {
        return "web".to_string();
    }
    "desktop".to_string()
}

fn map_entity_type(raw: &str) -> &'static str {
    match raw.to_uppercase().as_str() {
        "ALBUM" => "ALBUM",
        "PLAYLIST" => "PLAYLIST",
        "ARTIST" => "ARTIST",
        "RADIO" | "WAVE" => "RADIO",
        _ => "VARIOUS",
    }
}

fn parse_wire_version(ver: &Value) -> Option<WireVersion> {
    let timestamp_ms = parse_i64_field(ver.get("timestamp_ms"));
    let device_id = ver
        .get("device_id")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let version = ver
        .get("version")
        .map(|v| {
            if let Some(s) = v.as_str() {
                s.to_string()
            } else if let Some(n) = v.as_i64() {
                n.to_string()
            } else {
                String::new()
            }
        })
        .unwrap_or_default();
    if device_id.is_empty() && version.is_empty() && timestamp_ms == 0 {
        None
    } else {
        Some(WireVersion {
            device_id,
            version,
            timestamp_ms,
        })
    }
}

pub fn parse_player_state(ps: &Value) -> Option<YnisonPlayerStateDto> {
    parse_player_state_with_versions(ps).map(|(dto, _)| dto)
}

fn parse_player_state_with_versions(ps: &Value) -> Option<(YnisonPlayerStateDto, CachedWireVersions)> {
    let status = ps.get("status").unwrap_or(&Value::Null);
    let queue = ps.get("player_queue").unwrap_or(&Value::Null);

    let progress_ms = status
        .get("progress_ms")
        .and_then(|v| v.as_i64())
        .or_else(|| {
            status
                .get("progress_ms")
                .and_then(|v| v.as_str())
                .and_then(|s| s.parse().ok())
        })
        .unwrap_or(0);
    let duration_ms = status
        .get("duration_ms")
        .and_then(|v| v.as_i64())
        .or_else(|| {
            status
                .get("duration_ms")
                .and_then(|v| v.as_str())
                .and_then(|s| s.parse().ok())
        })
        .unwrap_or(0);
    let paused = status
        .get("paused")
        .and_then(|v| v.as_bool())
        .unwrap_or(true);
    let playback_speed = status
        .get("playback_speed")
        .and_then(|v| v.as_f64())
        .unwrap_or(1.0);

    let status_ver = status.get("version").unwrap_or(&Value::Null);
    let queue_ver = queue.get("version").unwrap_or(&Value::Null);
    let status_ts = parse_i64_field(status_ver.get("timestamp_ms"));
    let queue_ts = parse_i64_field(queue_ver.get("timestamp_ms"));
    let timestamp_ms = status_ts.max(queue_ts);

    let status_device_id = status_ver
        .get("device_id")
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty())
        .map(ToString::to_string);
    let queue_device_id = queue_ver
        .get("device_id")
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty())
        .map(ToString::to_string);

    let from_device_id = if status_ts >= queue_ts {
        status_device_id.clone().or_else(|| queue_device_id.clone())
    } else {
        queue_device_id.clone().or_else(|| status_device_id.clone())
    };

    let entity_id = queue
        .get("entity_id")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let entity_type = queue
        .get("entity_type")
        .and_then(|v| v.as_str())
        .unwrap_or("VARIOUS")
        .to_string();
    let current_index = queue
        .get("current_playable_index")
        .and_then(|v| v.as_i64())
        .unwrap_or(-1);

    let mut track_ids = Vec::new();
    if let Some(items) = queue.get("playable_list").and_then(|v| v.as_array()) {
        for it in items {
            if let Some(id) = it.get("playable_id").and_then(|v| v.as_str()) {
                if !id.is_empty() {
                    track_ids.push(id.to_string());
                }
            }
        }
    }

    let repeat_mode = queue
        .pointer("/options/repeat_mode")
        .and_then(|v| v.as_str())
        .map(normalize_repeat_mode)
        .unwrap_or("NONE")
        .to_string();

    let track_id = if current_index >= 0 {
        track_ids.get(current_index as usize).cloned()
    } else {
        None
    };

    let cached = CachedWireVersions {
        status: parse_wire_version(status_ver),
    };

    Some((
        YnisonPlayerStateDto {
            track_id,
            duration_ms,
            progress_ms,
            paused,
            playback_speed,
            entity_id,
            entity_type,
            current_index,
            track_ids,
            repeat_mode,
            timestamp_ms,
            from_device_id,
            status_timestamp_ms: status_ts,
            queue_timestamp_ms: queue_ts,
            volume_timestamp_ms: 0,
            status_device_id,
            queue_device_id,
        },
        cached,
    ))
}

/// Computes effective playback progress anchored to the local monotonic receive
/// timestamp (`received_at_monotonic_ms`), avoiding any cross-device wall-clock skew.
pub fn effective_progress_ms_monotonic(
    ps: &YnisonPlayerStateDto,
    received_at_monotonic_ms: u64,
    now_monotonic_ms: u64,
) -> i64 {
    let mut progress = ps.progress_ms.max(0);
    if !ps.paused && received_at_monotonic_ms > 0 && now_monotonic_ms > received_at_monotonic_ms {
        let elapsed = (now_monotonic_ms - received_at_monotonic_ms).min(3_600_000);
        let speed = if ps.playback_speed > 0.0 {
            ps.playback_speed
        } else {
            1.0
        };
        progress = progress.saturating_add(((elapsed as f64) * speed).round() as i64);
    }
    if ps.duration_ms > 0 {
        progress = progress.min(ps.duration_ms);
    }
    progress.max(0)
}

fn parse_i64_field(v: Option<&Value>) -> i64 {
    let Some(val) = v else {
        return 0;
    };
    val.as_i64()
        .or_else(|| val.as_str().and_then(|s| s.parse::<i64>().ok()))
        .unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make_cfg(device_id: &str, is_mobile: bool) -> SessionConfig {
        SessionConfig {
            token: "tok".to_string(),
            device_id: device_id.to_string(),
            device_title: if is_mobile {
                "Genesis (Android)".to_string()
            } else {
                "Genesis (PC)".to_string()
            },
            is_mobile,
        }
    }

    #[test]
    fn test_normalize_repeat_mode() {
        assert_eq!(normalize_repeat_mode("one"), "ONE");
        assert_eq!(normalize_repeat_mode("ONE"), "ONE");
        assert_eq!(normalize_repeat_mode(" all "), "ALL");
        assert_eq!(normalize_repeat_mode("ALL"), "ALL");
        assert_eq!(normalize_repeat_mode("off"), "NONE");
        assert_eq!(normalize_repeat_mode("NONE"), "NONE");
        assert_eq!(normalize_repeat_mode(""), "NONE");
    }

    #[test]
    fn test_filter_remote_tracks_and_index() {
        let list = vec![
            "local:1".to_string(),
            "100".to_string(),
            "".to_string(),
            "200".to_string(),
            "local:2".to_string(),
            "300".to_string(),
        ];
        let (filtered, idx) = filter_remote_tracks_and_index(&list, 3);
        assert_eq!(filtered, vec!["100", "200", "300"]);
        assert_eq!(idx, 1);

        let (filtered2, idx2) = filter_remote_tracks_and_index(&list, 5);
        assert_eq!(filtered2, vec!["100", "200", "300"]);
        assert_eq!(idx2, 2);

        let (empty, idx3) = filter_remote_tracks_and_index(&["local:a".to_string()], 0);
        assert!(empty.is_empty());
        assert_eq!(idx3, 0);
    }

    #[test]
    fn test_next_index_on_finish() {
        assert_eq!(next_index_on_finish(0, 0, "ALL"), None);
        assert_eq!(next_index_on_finish(1, 3, "ONE"), Some(1));
        assert_eq!(next_index_on_finish(2, 3, "ALL"), Some(0));
        assert_eq!(next_index_on_finish(0, 3, "ALL"), Some(1));
        assert_eq!(next_index_on_finish(2, 3, "NONE"), None);
        assert_eq!(next_index_on_finish(1, 3, "NONE"), Some(2));
    }

    #[test]
    fn test_compute_next_prev_index_rules() {
        assert_eq!(compute_next_prev_index(0, 0, "ALL", true), None);
        assert_eq!(compute_next_prev_index(0, 3, "NONE", true), Some(1));
        assert_eq!(compute_next_prev_index(2, 3, "NONE", true), Some(2));
        assert_eq!(compute_next_prev_index(2, 3, "ALL", true), Some(0));
        assert_eq!(compute_next_prev_index(0, 3, "ONE", true), Some(1));
        assert_eq!(compute_next_prev_index(2, 3, "ONE", true), Some(2));

        assert_eq!(compute_next_prev_index(2, 3, "NONE", false), Some(1));
        assert_eq!(compute_next_prev_index(0, 3, "NONE", false), Some(0));
        assert_eq!(compute_next_prev_index(0, 3, "ALL", false), Some(2));
        assert_eq!(compute_next_prev_index(0, 3, "ONE", false), Some(0));
    }

    #[test]
    fn test_parse_player_state_split_timestamps() {
        let val = json!({
            "status": {
                "progress_ms": 12000,
                "duration_ms": 180000,
                "paused": false,
                "playback_speed": 1.0,
                "version": { "device_id": "pc-1", "version": "77", "timestamp_ms": 5000 }
            },
            "player_queue": {
                "entity_id": "pl:1",
                "entity_type": "PLAYLIST",
                "current_playable_index": 1,
                "playable_list": [
                    { "playable_id": "10" },
                    { "playable_id": "20" }
                ],
                "options": {
                    "repeat_mode": "ONE"
                },
                "version": { "device_id": "phone-1", "version": "88", "timestamp_ms": 9000 }
            }
        });
        let dto = parse_player_state(&val).expect("parsed state");
        assert_eq!(dto.repeat_mode, "ONE");
        assert_eq!(dto.track_id.as_deref(), Some("20"));
        assert_eq!(dto.track_ids, vec!["10", "20"]);
        assert_eq!(dto.status_timestamp_ms, 5000);
        assert_eq!(dto.queue_timestamp_ms, 9000);
        assert_eq!(dto.timestamp_ms, 9000);
        assert_eq!(dto.status_device_id.as_deref(), Some("pc-1"));
        assert_eq!(dto.queue_device_id.as_deref(), Some("phone-1"));
        assert_eq!(dto.from_device_id.as_deref(), Some("phone-1"));
    }

    #[test]
    fn test_effective_progress_ms_monotonic_immune_to_clock_skew() {
        let ps = YnisonPlayerStateDto {
            track_id: Some("10".to_string()),
            duration_ms: 200_000,
            progress_ms: 45_000,
            paused: false,
            playback_speed: 1.0,
            entity_id: "pl:1".to_string(),
            entity_type: "PLAYLIST".to_string(),
            current_index: 0,
            track_ids: vec!["10".to_string()],
            repeat_mode: "NONE".to_string(),
            // Skewed +25s relative to local clock — monotonic helper ignores this completely
            timestamp_ms: 9_999_999_999_999,
            from_device_id: Some("pc-1".to_string()),
            status_timestamp_ms: 9_999_999_999_999,
            queue_timestamp_ms: 9_999_999_999_999,
            volume_timestamp_ms: 0,
            status_device_id: Some("pc-1".to_string()),
            queue_device_id: Some("pc-1".to_string()),
        };
        assert_eq!(effective_progress_ms_monotonic(&ps, 10_000, 12_500), 47_500);
        let mut paused_ps = ps.clone();
        paused_ps.paused = true;
        assert_eq!(
            effective_progress_ms_monotonic(&paused_ps, 10_000, 12_500),
            45_000
        );
    }

    #[tokio::test]
    async fn test_update_queue_and_set_repeat_preserve_target_status_and_version() {
        let mgr = YnisonManager::new();
        let phone_cfg = make_cfg("phone-1", true);

        mgr.apply_incoming_state(
            &phone_cfg,
            &json!({
                "active_device_id_optional": "pc-1",
                "devices": [
                    {
                        "info": { "device_id": "pc-1", "title": "PC", "app_name": "Genesis", "type": "WEB" },
                        "volume_info": { "volume": 0.7, "version": { "device_id": "pc-1", "timestamp_ms": 1100 } }
                    },
                    {
                        "info": { "device_id": "phone-1", "title": "Phone", "app_name": "Genesis", "type": "ANDROID" },
                        "volume_info": { "volume": 0.5, "version": { "device_id": "phone-1", "timestamp_ms": 1100 } }
                    }
                ],
                "player_state": {
                    "status": {
                        "progress_ms": 135_000,
                        "duration_ms": 240_000,
                        "paused": false,
                        "playback_speed": 1.25,
                        "version": { "device_id": "pc-1", "version": "pc-ver-42", "timestamp_ms": 1_700_000_010_000i64 }
                    },
                    "player_queue": {
                        "entity_id": "pl:9",
                        "entity_type": "PLAYLIST",
                        "current_playable_index": 0,
                        "playable_list": [{ "playable_id": "101" }, { "playable_id": "102" }],
                        "options": { "repeat_mode": "NONE" },
                        "version": { "device_id": "pc-1", "version": "pc-q-42", "timestamp_ms": 1_700_000_010_000i64 }
                    }
                }
            }),
        )
        .await;

        let repeat_frame = mgr
            .build_command_frame(
                &phone_cfg,
                YnisonRemoteCommand::SetRepeatMode {
                    repeat_mode: "ALL".to_string(),
                },
            )
            .await
            .expect("repeat frame");

        let status = repeat_frame.pointer("/update_player_state/player_state/status").unwrap();
        assert_eq!(status["progress_ms"], 135_000);
        assert_eq!(status["duration_ms"], 240_000);
        assert_eq!(status["paused"], false);
        assert_eq!(status["playback_speed"], 1.25);
        assert_eq!(status["version"]["device_id"], "pc-1");
        assert_eq!(status["version"]["version"], "pc-ver-42");
        assert_eq!(status["version"]["timestamp_ms"], 1_700_000_010_000i64);

        let queue = repeat_frame.pointer("/update_player_state/player_state/player_queue").unwrap();
        assert_eq!(queue["options"]["repeat_mode"], "ALL");
        assert_eq!(queue["version"]["device_id"], "phone-1");
        assert!(queue["version"]["timestamp_ms"].as_i64().unwrap() > 1_700_000_010_000i64);

        let uq_frame = mgr
            .build_command_frame(
                &phone_cfg,
                YnisonRemoteCommand::UpdateQueue {
                    track_ids: vec!["101".into(), "103".into(), "102".into()],
                    current_index: 0,
                    entity_id: "pl:9".into(),
                    entity_type: "PLAYLIST".into(),
                    repeat_mode: "ONE".into(),
                },
            )
            .await
            .expect("update queue frame");

        let uq_status = uq_frame.pointer("/update_player_state/player_state/status").unwrap();
        assert_eq!(uq_status["progress_ms"], 135_000);
        assert_eq!(uq_status["version"]["device_id"], "pc-1");
        assert_eq!(uq_status["version"]["version"], "pc-ver-42");
        assert_eq!(uq_status["version"]["timestamp_ms"], 1_700_000_010_000i64);
    }

    #[tokio::test]
    async fn test_delta_frame_without_devices_preserves_device_roster() {
        let mgr = YnisonManager::new();
        let phone_cfg = make_cfg("phone-1", true);

        mgr.apply_incoming_state(
            &phone_cfg,
            &json!({
                "active_device_id_optional": "pc-1",
                "devices": [
                    { "info": { "device_id": "pc-1", "title": "PC", "app_name": "Genesis", "type": "WEB" } },
                    { "info": { "device_id": "phone-1", "title": "Phone", "app_name": "Genesis", "type": "ANDROID" } }
                ]
            }),
        )
        .await;
        assert_eq!(mgr.snapshot().await.devices.len(), 2);

        // Partial delta frame omits `devices` and `active_device_id_optional`
        mgr.apply_incoming_state(
            &phone_cfg,
            &json!({
                "player_state": {
                    "status": { "progress_ms": 5000, "duration_ms": 120000, "paused": false, "version": { "device_id": "pc-1", "timestamp_ms": 2000 } },
                    "player_queue": { "entity_id": "a", "entity_type": "ALBUM", "current_playable_index": 0, "playable_list": [{ "playable_id": "55" }], "options": { "repeat_mode": "NONE" }, "version": { "device_id": "pc-1", "timestamp_ms": 2000 } }
                }
            }),
        )
        .await;

        let snap = mgr.snapshot().await;
        assert_eq!(snap.devices.len(), 2);
        assert_eq!(snap.active_device_id.as_deref(), Some("pc-1"));
        assert!(snap.devices.iter().any(|d| d.device_id == "pc-1" && d.is_active));
    }

    #[tokio::test]
    async fn test_report_local_state_respects_is_currently_active_and_volume_version() {
        let mgr = YnisonManager::new();
        let phone_cfg = make_cfg("phone-1", true);

        let passive_frame = mgr
            .build_command_frame(
                &phone_cfg,
                YnisonRemoteCommand::ReportLocalState(YnisonLocalStateUpdate {
                    track_ids: vec!["10".into()],
                    current_index: 0,
                    entity_id: "10".into(),
                    entity_type: "VARIOUS".into(),
                    paused: true,
                    progress_ms: 0,
                    duration_ms: 100_000,
                    volume: 0.42,
                    repeat_mode: "NONE".into(),
                    status_timestamp_ms: 0,
                    queue_timestamp_ms: 0,
                    volume_timestamp_ms: 0,
                    is_currently_active: Some(false),
                }),
            )
            .await
            .expect("passive frame");

        assert_eq!(
            passive_frame["activity_interception_type"],
            "DO_NOT_INTERCEPT_BY_DEFAULT"
        );
        assert_eq!(
            passive_frame.pointer("/update_full_state/is_currently_active"),
            Some(&json!(false))
        );
        let vol_ver = passive_frame.pointer("/update_full_state/device/volume_info/version").unwrap();
        assert_eq!(vol_ver["device_id"], "phone-1");
        assert!(vol_ver["timestamp_ms"].as_i64().unwrap() > 0);
    }

    #[test]
    fn test_register_frame_uses_initial_volume() {
        let cfg = make_cfg("phone-1", true);
        let frame = build_register_frame(&cfg, 0.35);
        assert_eq!(
            frame.pointer("/update_full_state/device/volume_info/volume"),
            Some(&json!(0.35))
        );
        assert_eq!(
            frame.pointer("/update_full_state/is_currently_active"),
            Some(&json!(false))
        );
        assert_eq!(
            frame["activity_interception_type"],
            "DO_NOT_INTERCEPT_BY_DEFAULT"
        );
    }

    #[test]
    fn test_backward_compat_deserialization_of_local_state_update() {
        let legacy_json = r#"{
            "trackIds": ["1", "2"],
            "currentIndex": 0,
            "entityId": "pl:1",
            "entityType": "PLAYLIST",
            "paused": false,
            "progressMs": 1000,
            "durationMs": 200000,
            "volume": 0.8
        }"#;
        let parsed: YnisonLocalStateUpdate =
            serde_json::from_str(legacy_json).expect("legacy json deserializes");
        assert_eq!(parsed.repeat_mode, "NONE");
        assert_eq!(parsed.status_timestamp_ms, 0);
        assert_eq!(parsed.queue_timestamp_ms, 0);
        assert_eq!(parsed.volume_timestamp_ms, 0);
        assert_eq!(parsed.is_currently_active, None);
    }

    #[tokio::test]
    async fn test_stale_epoch_frame_does_not_poison_cached_versions_or_timestamp_floor() {
        let mgr = YnisonManager::new();
        let cfg = make_cfg("phone-1", true);
        let current_seq = mgr.session_seq.fetch_add(1, Ordering::SeqCst) + 1;
        let stale_seq = current_seq - 1;
        let before_floor = mgr.last_timestamp_ms.load(Ordering::SeqCst);

        mgr.apply_incoming_state_inner(
            Some(stale_seq),
            &cfg,
            &json!({
                "devices": [
                    {
                        "info": { "device_id": "pc-1", "title": "PC" },
                        "volume_info": { "volume": 0.5, "version": { "device_id": "pc-1", "timestamp_ms": 9_999_999_999_999i64 } }
                    }
                ],
                "player_state": {
                    "status": {
                        "progress_ms": 1000,
                        "duration_ms": 100_000,
                        "paused": false,
                        "version": { "device_id": "pc-1", "version": "stale-v", "timestamp_ms": 9_999_999_999_999i64 }
                    },
                    "player_queue": {
                        "entity_id": "e",
                        "entity_type": "ALBUM",
                        "current_playable_index": 0,
                        "playable_list": [{ "playable_id": "1" }],
                        "version": { "device_id": "pc-1", "timestamp_ms": 9_999_999_999_999i64 }
                    }
                }
            }),
        )
        .await;

        assert!(mgr.cached_versions.read().await.status.is_none());
        assert_eq!(mgr.last_timestamp_ms.load(Ordering::SeqCst), before_floor);
    }

    #[test]
    fn test_advance_timestamp_floor_clamps_i64_max_without_overflow() {
        let mgr = YnisonManager::new();
        mgr.advance_timestamp_floor(i64::MAX);
        let ts1 = mgr.next_timestamp_ms();
        let ts2 = mgr.next_timestamp_ms();
        assert!(ts2 > ts1);

        mgr.last_timestamp_ms.store(i64::MAX, Ordering::SeqCst);
        assert_eq!(mgr.next_timestamp_ms(), i64::MAX);
    }
}
