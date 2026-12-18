use std::sync::atomic::{AtomicI64, AtomicU64, Ordering};
use std::sync::Arc;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use futures_util::{SinkExt, StreamExt};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use thiserror::Error;
use tokio::sync::{mpsc, Mutex, RwLock};
use tokio_tungstenite::connect_async;
use tokio_tungstenite::tungstenite::client::IntoClientRequest;
use tokio_tungstenite::tungstenite::http::HeaderValue;
use tokio_tungstenite::tungstenite::Message;

pub const YNISON_REDIRECT_WS: &str =
    "wss://ynison.music.yandex.ru/redirector.YnisonRedirectService/GetRedirectToYnison";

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
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct YnisonSnapshotDto {
    pub connection_state: YnisonConnectionState,
    pub active_device_id: Option<String>,
    pub devices: Vec<YnisonDeviceDto>,
    pub player_state: Option<YnisonPlayerStateDto>,
    pub last_error: Option<String>,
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

pub type StateCallback = Arc<dyn Fn(YnisonSnapshotDto) + Send + Sync>;

pub struct YnisonManager {
    snapshot: Arc<RwLock<YnisonSnapshotDto>>,
    session_seq: Arc<AtomicU64>,
    last_timestamp_ms: Arc<AtomicI64>,
    cmd_tx: Arc<Mutex<Option<mpsc::UnboundedSender<YnisonRemoteCommand>>>>,
    callback: Arc<RwLock<Option<StateCallback>>>,
    current_config: Arc<RwLock<Option<SessionConfig>>>,
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

impl YnisonManager {
    pub fn new() -> Arc<Self> {
        Arc::new(Self {
            snapshot: Arc::new(RwLock::new(YnisonSnapshotDto {
                connection_state: YnisonConnectionState::Disconnected,
                active_device_id: None,
                devices: Vec::new(),
                player_state: None,
                last_error: None,
            })),
            session_seq: Arc::new(AtomicU64::new(0)),
            last_timestamp_ms: Arc::new(AtomicI64::new(0)),
            cmd_tx: Arc::new(Mutex::new(None)),
            callback: Arc::new(RwLock::new(None)),
            current_config: Arc::new(RwLock::new(None)),
        })
    }

    fn next_timestamp_ms(&self) -> i64 {
        let now = now_ms();
        let prev = self.last_timestamp_ms.load(Ordering::SeqCst);
        let next = now.max(prev + 1);
        self.last_timestamp_ms.store(next, Ordering::SeqCst);
        next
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
        if token.trim().is_empty() || device_id.trim().is_empty() {
            return;
        }
        if let Some(cb) = on_state {
            *self.callback.write().await = Some(cb);
        }

        {
            let existing = self.current_config.read().await;
            if let Some(cfg) = existing.as_ref() {
                if cfg.token == token
                    && cfg.device_id == device_id
                    && self.snapshot.read().await.connection_state != YnisonConnectionState::Disconnected
                {
                    return;
                }
            }
        }

        let seq = self.session_seq.fetch_add(1, Ordering::SeqCst) + 1;
        let cfg = SessionConfig {
            token,
            device_id,
            device_title,
            is_mobile,
        };
        *self.current_config.write().await = Some(cfg.clone());

        let (tx, rx) = mpsc::unbounded_channel();
        *self.cmd_tx.lock().await = Some(tx);

        let mgr = Arc::clone(self);
        tokio::spawn(async move {
            mgr.run_loop(seq, cfg, rx).await;
        });
    }

    pub async fn disconnect(&self) {
        self.session_seq.fetch_add(1, Ordering::SeqCst);
        *self.current_config.write().await = None;
        *self.cmd_tx.lock().await = None;
        {
            let mut snap = self.snapshot.write().await;
            snap.connection_state = YnisonConnectionState::Disconnected;
            snap.active_device_id = None;
            snap.devices.clear();
            snap.player_state = None;
            snap.last_error = None;
        }
        self.emit_snapshot().await;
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
        let snap = self.snapshot.read().await.clone();
        if let Some(cb) = self.callback.read().await.as_ref() {
            cb(snap);
        }
    }

    async fn set_connection_state(&self, state: YnisonConnectionState, error: Option<String>) {
        {
            let mut snap = self.snapshot.write().await;
            snap.connection_state = state;
            snap.last_error = error;
        }
        self.emit_snapshot().await;
    }

    async fn run_loop(
        self: Arc<Self>,
        seq: u64,
        cfg: SessionConfig,
        mut rx: mpsc::UnboundedReceiver<YnisonRemoteCommand>,
    ) {
        let backoffs = [3u64, 8, 15, 30];
        let mut attempt = 0usize;

        while self.session_seq.load(Ordering::SeqCst) == seq {
            self.set_connection_state(YnisonConnectionState::Connecting, None)
                .await;

            match self.connect_and_serve(seq, &cfg, &mut rx).await {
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
                    self.set_connection_state(YnisonConnectionState::Disconnected, Some(err))
                        .await;
                }
            }

            if self.session_seq.load(Ordering::SeqCst) != seq {
                break;
            }
            let wait_secs = backoffs[attempt.min(backoffs.len() - 1)];
            attempt += 1;
            tokio::time::sleep(Duration::from_secs(wait_secs)).await;
        }
    }

    async fn connect_and_serve(
        self: &Arc<Self>,
        seq: u64,
        cfg: &SessionConfig,
        rx: &mut mpsc::UnboundedReceiver<YnisonRemoteCommand>,
    ) -> Result<(), String> {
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

        let mut redirect_req = YNISON_REDIRECT_WS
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

        let (mut redirect_ws, _) = connect_async(redirect_req)
            .await
            .map_err(|e| format!("Redirector connect failed: {e}"))?;

        let redirect_msg = tokio::time::timeout(Duration::from_secs(10), async {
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
        })
        .await
        .map_err(|_| "Redirector timeout".to_string())??;

        let _ = redirect_ws.close(None).await;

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
            .unwrap_or(20)
            .clamp(10, 45);

        let state_url = format!("wss://{host}/ynison_state.YnisonStateService/PutYnisonState");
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

        let (mut ws, _) = connect_async(state_req)
            .await
            .map_err(|e| format!("State WS connect failed: {e}"))?;

        // Send initial registration with timestamp_ms = 0 so we don't override an active device's session
        let register_frame = build_register_frame(cfg);
        ws.send(Message::Text(register_frame.to_string().into()))
            .await
            .map_err(|e| format!("Failed to send registration frame: {e}"))?;

        self.set_connection_state(YnisonConnectionState::Connected, None)
            .await;

        let mut ping_interval = tokio::time::interval(Duration::from_secs(keep_alive_secs));
        ping_interval.tick().await;

        loop {
            if self.session_seq.load(Ordering::SeqCst) != seq {
                let _ = ws.close(None).await;
                return Ok(());
            }

            tokio::select! {
                _ = ping_interval.tick() => {
                    if let Err(e) = ws.send(Message::Ping(Vec::new().into())).await {
                        return Err(format!("Ping error: {e}"));
                    }
                }
                maybe_cmd = rx.recv() => {
                    let Some(cmd) = maybe_cmd else {
                        return Ok(());
                    };
                    if let Some(frame_val) = self.build_command_frame(cfg, cmd).await {
                        ws.send(Message::Text(frame_val.to_string().into()))
                            .await
                            .map_err(|e| format!("Send command error: {e}"))?;
                    }
                }
                maybe_msg = ws.next() => {
                    match maybe_msg {
                        Some(Ok(Message::Text(txt))) => {
                            if let Ok(val) = serde_json::from_str::<Value>(&txt) {
                                self.apply_incoming_state(cfg, &val).await;
                            }
                        }
                        Some(Ok(Message::Binary(bin))) => {
                            if let Ok(val) = serde_json::from_slice::<Value>(&bin) {
                                self.apply_incoming_state(cfg, &val).await;
                            }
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

    async fn apply_incoming_state(&self, cfg: &SessionConfig, val: &Value) {
        let active_device_id = val
            .get("active_device_id_optional")
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .map(ToString::to_string);

        let mut devices = Vec::new();
        if let Some(arr) = val.get("devices").and_then(|v| v.as_array()) {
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
                let is_active = active_device_id.as_deref() == Some(dev_id.as_str());

                devices.push(YnisonDeviceDto {
                    device_id: dev_id,
                    title: raw_title.to_string(),
                    device_type,
                    app_name,
                    is_current,
                    is_active,
                    can_be_player,
                    can_be_remote_controller,
                    volume,
                    is_offline,
                    volume_timestamp_ms,
                    volume_from_device_id,
                });
            }
        }

        // Ensure current device always appears in list once connected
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
                    is_active: active_device_id.as_deref() == Some(cfg.device_id.as_str()),
                    can_be_player: true,
                    can_be_remote_controller: true,
                    volume: 1.0,
                    is_offline: false,
                    volume_timestamp_ms: 0,
                    volume_from_device_id: None,
                },
            );
        }

        let player_state = val.get("player_state").and_then(parse_player_state);
        if let Some(ref ps) = player_state {
            let prev_ts = self.last_timestamp_ms.load(Ordering::SeqCst);
            if ps.timestamp_ms > prev_ts {
                self.last_timestamp_ms.store(ps.timestamp_ms, Ordering::SeqCst);
            }
        }

        {
            let mut snap = self.snapshot.write().await;
            snap.connection_state = YnisonConnectionState::Connected;
            snap.active_device_id = active_device_id;
            snap.devices = devices;
            if player_state.is_some() {
                snap.player_state = player_state;
            }
            snap.last_error = None;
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

        match cmd {
            YnisonRemoteCommand::SetActiveDevice { device_id } => Some(json!({
                "update_active_device": {
                    "device_id_optional": device_id
                },
                "rid": uuid::Uuid::new_v4().to_string(),
                "player_action_timestamp_ms": ts,
                "activity_interception_type": "INTERCEPT_EAGER"
            })),
            YnisonRemoteCommand::SetPlayingStatus {
                paused,
                progress_ms,
                duration_ms,
            } => Some(json!({
                "update_playing_status": {
                    "playing_status": {
                        "progress_ms": progress_ms.max(0),
                        "duration_ms": duration_ms.max(0),
                        "paused": paused,
                        "playback_speed": 1.0,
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
            })),
            YnisonRemoteCommand::SetVolume { device_id, volume } => {
                let target_id = if device_id.is_empty() {
                    cfg.device_id.clone()
                } else {
                    device_id
                };
                Some(json!({
                    "update_volume_info": {
                        "device_id": target_id,
                        "volume_info": {
                            "volume": volume.clamp(0.0, 1.0),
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
                let (progress_ms, duration_ms, paused, speed) = snap
                    .player_state
                    .as_ref()
                    .map(|ps| {
                        (
                            effective_progress_ms(ps, ts),
                            ps.duration_ms.max(0),
                            ps.paused,
                            if ps.playback_speed > 0.0 { ps.playback_speed } else { 1.0 },
                        )
                    })
                    .unwrap_or((0, 0, true, 1.0));
                let norm_repeat = normalize_repeat_mode(&repeat_mode);
                Some(json!({
                    "update_player_state": {
                        "player_state": {
                            "status": {
                                "progress_ms": progress_ms,
                                "duration_ms": duration_ms,
                                "paused": paused,
                                "playback_speed": speed,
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
            YnisonRemoteCommand::SetRepeatMode { repeat_mode } => {
                let ps = snap.player_state.as_ref()?;
                let (filtered_ids, safe_idx) =
                    filter_remote_tracks_and_index(&ps.track_ids, ps.current_index);
                if filtered_ids.is_empty() {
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
                let progress_ms = effective_progress_ms(ps, ts);
                let speed = if ps.playback_speed > 0.0 { ps.playback_speed } else { 1.0 };
                let norm_repeat = normalize_repeat_mode(&repeat_mode);
                Some(json!({
                    "update_player_state": {
                        "player_state": {
                            "status": {
                                "progress_ms": progress_ms,
                                "duration_ms": ps.duration_ms.max(0),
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
            YnisonRemoteCommand::ReportLocalState(local) => {
                let (filtered_ids, safe_idx) =
                    filter_remote_tracks_and_index(&local.track_ids, local.current_index);
                if filtered_ids.is_empty() {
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
                let norm_repeat = normalize_repeat_mode(&local.repeat_mode);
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
                                    "version": ts.to_string(),
                                    "timestamp_ms": ts
                                }
                            },
                            "player_queue": {
                                "entity_id": local.entity_id,
                                "entity_type": map_entity_type(&local.entity_type),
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
                                "volume": local.volume.clamp(0.0, 1.0)
                            },
                            "is_shadow": false
                        },
                        "is_currently_active": true
                    },
                    "rid": uuid::Uuid::new_v4().to_string(),
                    "player_action_timestamp_ms": ts,
                    "activity_interception_type": "INTERCEPT_IF_NO_ONE_ACTIVE"
                }))
            }
            YnisonRemoteCommand::Next | YnisonRemoteCommand::Prev => None,
        }
    }
}

fn build_register_frame(cfg: &SessionConfig) -> Value {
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
                    "volume": 1.0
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

fn parse_player_state(ps: &Value) -> Option<YnisonPlayerStateDto> {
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

    let from_device_id = if status_ts >= queue_ts {
        status_ver.get("device_id").and_then(|v| v.as_str())
    } else {
        queue_ver.get("device_id").and_then(|v| v.as_str())
    }
    .map(ToString::to_string);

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

    Some(YnisonPlayerStateDto {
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
    })
}

fn effective_progress_ms(ps: &YnisonPlayerStateDto, now: i64) -> i64 {
    let mut progress = ps.progress_ms.max(0);
    if !ps.paused && ps.timestamp_ms > 0 && now > ps.timestamp_ms {
        let elapsed = (now - ps.timestamp_ms).clamp(0, 3_600_000);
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
    fn test_parse_player_state_repeat_mode() {
        let val = json!({
            "status": {
                "progress_ms": 12000,
                "duration_ms": 180000,
                "paused": false,
                "playback_speed": 1.0,
                "version": { "device_id": "spk", "timestamp_ms": 1000 }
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
                "version": { "device_id": "spk", "timestamp_ms": 1000 }
            }
        });
        let dto = parse_player_state(&val).expect("parsed state");
        assert_eq!(dto.repeat_mode, "ONE");
        assert_eq!(dto.track_id.as_deref(), Some("20"));
        assert_eq!(dto.track_ids, vec!["10", "20"]);
    }
}
