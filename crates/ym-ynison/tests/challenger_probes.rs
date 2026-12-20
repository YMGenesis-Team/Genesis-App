use std::collections::HashMap;
use std::sync::Arc;
use std::time::Duration;

use futures_util::{SinkExt, StreamExt};
use serde_json::{json, Value};
use tokio::net::TcpListener;
use tokio::sync::{mpsc, watch, Mutex};
use tokio_tungstenite::accept_hdr_async;
use tokio_tungstenite::tungstenite::handshake::server::{Request, Response};
use tokio_tungstenite::tungstenite::http::HeaderValue;
use tokio_tungstenite::tungstenite::Message;
use ym_ynison::{
    effective_progress_ms_monotonic, parse_player_state, YnisonClientConfig,
    YnisonConnectionState, YnisonLocalStateUpdate, YnisonManager, YnisonPlayerStateDto,
    YnisonRemoteCommand, YnisonSnapshotDto, YnisonWatchdogConfig,
};

#[derive(Default)]
struct ProbeHubState {
    active_device_id: Option<String>,
    devices: HashMap<String, Value>,
    player_state: Option<Value>,
    received_frames: Vec<(String, Value)>,
    clients: HashMap<usize, mpsc::UnboundedSender<Message>>,
    next_client_id: usize,
}

struct ProbeMockServer {
    redirect_url: String,
    state: Arc<Mutex<ProbeHubState>>,
    silence_tx: watch::Sender<bool>,
}

impl ProbeMockServer {
    async fn start() -> Self {
        let redirect_listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let redirect_addr = redirect_listener.local_addr().unwrap();

        let state_listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let state_addr = state_listener.local_addr().unwrap();

        let state = Arc::new(Mutex::new(ProbeHubState::default()));
        let (silence_tx, _) = watch::channel(false);

        let state_host = state_addr.to_string();
        tokio::spawn(async move {
            while let Ok((stream, _)) = redirect_listener.accept().await {
                let host = state_host.clone();
                tokio::spawn(async move {
                    let cb = |_req: &Request, mut resp: Response| {
                        resp.headers_mut().insert(
                            "Sec-WebSocket-Protocol",
                            HeaderValue::from_static("Bearer"),
                        );
                        Ok(resp)
                    };
                    if let Ok(mut ws) = accept_hdr_async(stream, cb).await {
                        let payload = json!({
                            "host": host,
                            "redirect_ticket": "probe-ticket",
                            "session_id": "probe-session",
                            "keep_alive_params": { "keep_alive_time_seconds": 10 }
                        });
                        let _ = ws.send(Message::Text(payload.to_string().into())).await;
                        let _ = ws.close(None).await;
                    }
                });
            }
        });

        let hub_state = Arc::clone(&state);
        let silence_tx_hub = silence_tx.clone();
        tokio::spawn(async move {
            while let Ok((stream, _)) = state_listener.accept().await {
                let hub_state = Arc::clone(&hub_state);
                let mut silence_rx = silence_tx_hub.subscribe();
                tokio::spawn(async move {
                    let cb = |_req: &Request, mut resp: Response| {
                        resp.headers_mut().insert(
                            "Sec-WebSocket-Protocol",
                            HeaderValue::from_static("Bearer"),
                        );
                        Ok(resp)
                    };
                    let Ok(ws) = accept_hdr_async(stream, cb).await else {
                        return;
                    };
                    let (mut ws_tx, mut ws_rx) = ws.split();
                    let (tx, mut rx) = mpsc::unbounded_channel::<Message>();
                    let client_id = {
                        let mut guard = hub_state.lock().await;
                        let id = guard.next_client_id;
                        guard.next_client_id += 1;
                        guard.clients.insert(id, tx);
                        id
                    };

                    let writer = tokio::spawn(async move {
                        while let Some(msg) = rx.recv().await {
                            if ws_tx.send(msg).await.is_err() {
                                break;
                            }
                        }
                    });

                    loop {
                        if *silence_rx.borrow_and_update() {
                            if silence_rx.changed().await.is_err() {
                                break;
                            }
                            continue;
                        }
                        let frame = tokio::select! {
                            biased;
                            res = silence_rx.changed() => {
                                if res.is_err() {
                                    break;
                                }
                                continue;
                            }
                            next = ws_rx.next() => {
                                match next {
                                    Some(Ok(f)) => f,
                                    _ => break,
                                }
                            }
                        };
                        match frame {
                            Message::Text(txt) => {
                                if let Ok(val) = serde_json::from_str::<Value>(&txt) {
                                    Self::handle_client_frame(&hub_state, &val).await;
                                }
                            }
                            Message::Binary(bin) => {
                                if let Ok(val) = serde_json::from_slice::<Value>(&bin) {
                                    Self::handle_client_frame(&hub_state, &val).await;
                                }
                            }
                            Message::Close(_) => break,
                            _ => {}
                        }
                    }

                    {
                        let mut guard = hub_state.lock().await;
                        guard.clients.remove(&client_id);
                    }
                    writer.abort();
                });
            }
        });

        Self {
            redirect_url: format!("ws://{redirect_addr}/redirect"),
            state,
            silence_tx,
        }
    }

    async fn handle_client_frame(hub_state: &Arc<Mutex<ProbeHubState>>, val: &Value) {
        let mut guard = hub_state.lock().await;
        let interception = val
            .get("activity_interception_type")
            .and_then(|v| v.as_str())
            .unwrap_or("DO_NOT_INTERCEPT_BY_DEFAULT")
            .to_string();

        if let Some(full) = val.get("update_full_state") {
            let dev_id = full
                .pointer("/device/info/device_id")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            guard.received_frames.push((dev_id.clone(), val.clone()));
            if !dev_id.is_empty() {
                if let Some(dev) = full.get("device") {
                    guard.devices.insert(dev_id.clone(), dev.clone());
                }
            }
            let is_active = full
                .get("is_currently_active")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
            if interception == "INTERCEPT_EAGER" && is_active {
                guard.active_device_id = Some(dev_id.clone());
            } else if interception == "INTERCEPT_IF_NO_ONE_ACTIVE" && is_active {
                if guard.active_device_id.is_none() {
                    guard.active_device_id = Some(dev_id.clone());
                }
            } else if !is_active && guard.active_device_id.as_deref() == Some(dev_id.as_str()) {
                guard.active_device_id = None;
            }

            if let Some(ps) = full.get("player_state") {
                let status_ts = ps
                    .pointer("/status/version/timestamp_ms")
                    .and_then(|v| v.as_i64())
                    .unwrap_or(0);
                let queue_ts = ps
                    .pointer("/player_queue/version/timestamp_ms")
                    .and_then(|v| v.as_i64())
                    .unwrap_or(0);
                if status_ts > 0 || queue_ts > 0 {
                    let allow = guard.active_device_id.as_deref() == Some(dev_id.as_str())
                        || guard.player_state.is_none();
                    if allow {
                        guard.player_state = Some(ps.clone());
                    }
                }
            }
        } else if let Some(active) = val.get("update_active_device") {
            guard.received_frames.push(("active".into(), val.clone()));
            let next_active = active
                .get("device_id_optional")
                .and_then(|v| v.as_str())
                .filter(|s| !s.is_empty())
                .map(ToString::to_string);
            guard.active_device_id = next_active;
        } else if let Some(playing) = val.get("update_playing_status") {
            let sender = playing
                .pointer("/playing_status/version/device_id")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            guard.received_frames.push((sender, val.clone()));
            if let Some(new_status) = playing.get("playing_status") {
                if let Some(ref mut ps) = guard.player_state {
                    ps["status"] = new_status.clone();
                }
            }
        } else if let Some(ups) = val.get("update_player_state") {
            let sender = ups
                .pointer("/player_state/player_queue/version/device_id")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            guard.received_frames.push((sender, val.clone()));
            if let Some(new_ps) = ups.get("player_state") {
                match guard.player_state {
                    None => guard.player_state = Some(new_ps.clone()),
                    Some(ref mut existing) => {
                        let old_status_ts = existing
                            .pointer("/status/version/timestamp_ms")
                            .and_then(|v| v.as_i64())
                            .unwrap_or(0);
                        let new_status_ts = new_ps
                            .pointer("/status/version/timestamp_ms")
                            .and_then(|v| v.as_i64())
                            .unwrap_or(0);
                        if new_status_ts > old_status_ts {
                            existing["status"] = new_ps["status"].clone();
                        }
                        let old_queue_ts = existing
                            .pointer("/player_queue/version/timestamp_ms")
                            .and_then(|v| v.as_i64())
                            .unwrap_or(0);
                        let new_queue_ts = new_ps
                            .pointer("/player_queue/version/timestamp_ms")
                            .and_then(|v| v.as_i64())
                            .unwrap_or(0);
                        if new_queue_ts >= old_queue_ts {
                            existing["player_queue"] = new_ps["player_queue"].clone();
                        }
                    }
                }
            }
        } else if let Some(vol) = val.get("update_volume_info") {
            let sender = vol
                .pointer("/volume_info/version/device_id")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            guard.received_frames.push((sender, val.clone()));
            if let Some(target_id) = vol.get("device_id").and_then(|v| v.as_str()) {
                let incoming_ts = vol
                    .pointer("/volume_info/version/timestamp_ms")
                    .and_then(|v| v.as_i64())
                    .unwrap_or(0);
                if let Some(dev) = guard.devices.get_mut(target_id) {
                    let current_ts = dev
                        .pointer("/volume_info/version/timestamp_ms")
                        .and_then(|v| v.as_i64())
                        .unwrap_or(0);
                    // Real Ynison LWW: newer timestamp wins
                    if incoming_ts >= current_ts {
                        dev["volume_info"] = vol["volume_info"].clone();
                    }
                }
            }
        }

        let devices: Vec<Value> = guard.devices.values().cloned().collect();
        let broadcast = json!({
            "active_device_id_optional": guard.active_device_id,
            "devices": devices,
            "player_state": guard.player_state,
        });
        let msg = Message::Text(broadcast.to_string().into());
        for sender in guard.clients.values() {
            let _ = sender.send(msg.clone());
        }
    }

    async fn broadcast_raw(&self, payload: Value) {
        let guard = self.state.lock().await;
        let msg = Message::Text(payload.to_string().into());
        for sender in guard.clients.values() {
            let _ = sender.send(msg.clone());
        }
    }

    fn client_config(&self) -> YnisonClientConfig {
        YnisonClientConfig {
            redirect_ws_url: self.redirect_url.clone(),
            watchdog: YnisonWatchdogConfig {
                connect_timeout: Duration::from_secs(2),
                redirect_read_timeout: Duration::from_secs(2),
                ping_interval: Duration::from_millis(40),
                idle_timeout: Duration::from_millis(180),
                backoff_schedule_ms: vec![40, 80, 160],
            },
        }
    }
}

async fn wait_for<F>(mgr: &YnisonManager, timeout: Duration, mut pred: F) -> YnisonSnapshotDto
where
    F: FnMut(&YnisonSnapshotDto) -> bool,
{
    let deadline = tokio::time::Instant::now() + timeout;
    loop {
        let snap = mgr.snapshot().await;
        if pred(&snap) {
            return snap;
        }
        if tokio::time::Instant::now() >= deadline {
            panic!("Timed out waiting for snapshot condition; last snapshot: {snap:?}");
        }
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
}

#[tokio::test]
async fn probe_pc_main_phone_connected_empty_and_single_track_next_prev() {
    let server = ProbeMockServer::start().await;
    let pc = YnisonManager::new_with_config(server.client_config());
    let phone = YnisonManager::new_with_config(server.client_config());

    pc.connect("tok".into(), "pc-1".into(), "PC".into(), false, None)
        .await;
    phone
        .connect("tok".into(), "phone-1".into(), "Phone".into(), true, None)
        .await;

    wait_for(&phone, Duration::from_secs(2), |s| {
        s.connection_state == YnisonConnectionState::Connected && s.devices.len() == 2
    })
    .await;

    // 1. Before any player_state exists, Next / Prev / SetRepeatMode must safely no-op without dropping connection
    phone.send_command(YnisonRemoteCommand::Next).await.unwrap();
    phone.send_command(YnisonRemoteCommand::Prev).await.unwrap();
    phone
        .send_command(YnisonRemoteCommand::SetRepeatMode {
            repeat_mode: "ALL".into(),
        })
        .await
        .unwrap();
    tokio::time::sleep(Duration::from_millis(60)).await;

    {
        let frames = &server.state.lock().await.received_frames;
        assert!(
            !frames.iter().any(|(_, v)| v.get("update_player_state").is_some()),
            "Next/Prev/SetRepeatMode with no player_state should not emit update_player_state"
        );
    }

    // 2. Local-only tracks while active must be ignored; while passive emits index -1
    pc.send_command(YnisonRemoteCommand::ReportLocalState(
        YnisonLocalStateUpdate {
            track_ids: vec!["local:0".into(), "".into()],
            current_index: 0,
            entity_id: "local".into(),
            entity_type: "VARIOUS".into(),
            paused: false,
            progress_ms: 1000,
            duration_ms: 50_000,
            volume: 0.7,
            repeat_mode: "NONE".into(),
            status_timestamp_ms: 0,
            queue_timestamp_ms: 0,
            volume_timestamp_ms: 0,
            is_currently_active: Some(true),
        },
    ))
    .await
    .unwrap();
    tokio::time::sleep(Duration::from_millis(50)).await;
    assert_eq!(pc.snapshot().await.active_device_id, None);

    // 3. Single-track queue on PC -> Phone Next/Prev under NONE, ONE, ALL
    pc.send_command(YnisonRemoteCommand::ReportLocalState(
        YnisonLocalStateUpdate {
            track_ids: vec!["101".into()],
            current_index: 0,
            entity_id: "tr:101".into(),
            entity_type: "VARIOUS".into(),
            paused: false,
            progress_ms: 55_000,
            duration_ms: 180_000,
            volume: 0.8,
            repeat_mode: "NONE".into(),
            status_timestamp_ms: 1_700_000_001_000,
            queue_timestamp_ms: 1_700_000_001_000,
            volume_timestamp_ms: 1_700_000_001_000,
            is_currently_active: Some(true),
        },
    ))
    .await
    .unwrap();

    wait_for(&phone, Duration::from_secs(2), |s| {
        s.player_state
            .as_ref()
            .is_some_and(|ps| ps.track_ids == vec!["101"])
    })
    .await;

    for mode in ["NONE", "ONE", "ALL"] {
        phone
            .send_command(YnisonRemoteCommand::SetRepeatMode {
                repeat_mode: mode.into(),
            })
            .await
            .unwrap();
        wait_for(&phone, Duration::from_secs(2), |s| {
            s.player_state
                .as_ref()
                .is_some_and(|ps| ps.repeat_mode == mode)
        })
        .await;

        phone.send_command(YnisonRemoteCommand::Next).await.unwrap();
        let after_next = wait_for(&pc, Duration::from_secs(2), |s| {
            s.player_state
                .as_ref()
                .is_some_and(|ps| ps.progress_ms == 0 && ps.repeat_mode == mode)
        })
        .await;
        let ps = after_next.player_state.unwrap();
        assert_eq!(ps.current_index, 0);
        assert_eq!(ps.duration_ms, 180_000);

        phone.send_command(YnisonRemoteCommand::Prev).await.unwrap();
        let after_prev = wait_for(&phone, Duration::from_secs(2), |s| {
            s.player_state
                .as_ref()
                .is_some_and(|ps| ps.current_index == 0 && ps.progress_ms == 0)
        })
        .await;
        assert_eq!(after_prev.player_state.unwrap().duration_ms, 180_000);
    }

    pc.disconnect().await;
    phone.disconnect().await;
}

#[tokio::test]
async fn probe_rapid_update_queue_and_set_repeat_preserve_pc_status_version() {
    let server = ProbeMockServer::start().await;
    let pc = YnisonManager::new_with_config(server.client_config());
    let phone = YnisonManager::new_with_config(server.client_config());

    pc.connect("tok".into(), "pc-1".into(), "PC".into(), false, None)
        .await;
    phone
        .connect("tok".into(), "phone-1".into(), "Phone".into(), true, None)
        .await;

    wait_for(&phone, Duration::from_secs(2), |s| {
        s.connection_state == YnisonConnectionState::Connected && s.devices.len() == 2
    })
    .await;

    // Seed PC state with explicit status.version = pc-v7
    server
        .broadcast_raw(json!({
            "active_device_id_optional": "pc-1",
            "devices": [
                { "info": { "device_id": "pc-1", "title": "PC", "app_name": "Genesis", "type": "WEB" } },
                { "info": { "device_id": "phone-1", "title": "Phone", "app_name": "Genesis", "type": "ANDROID" } }
            ],
            "player_state": {
                "status": {
                    "progress_ms": 135_000,
                    "duration_ms": 240_000,
                    "paused": false,
                    "playback_speed": 1.25,
                    "version": {
                        "device_id": "pc-1",
                        "version": "pc-v7",
                        "timestamp_ms": 1_700_000_050_000i64
                    }
                },
                "player_queue": {
                    "entity_id": "pl:9",
                    "entity_type": "PLAYLIST",
                    "current_playable_index": 0,
                    "playable_list": [
                        { "playable_id": "101:10" },
                        { "playable_id": "102:20" }
                    ],
                    "options": { "repeat_mode": "NONE" },
                    "version": {
                        "device_id": "pc-1",
                        "version": "pc-q7",
                        "timestamp_ms": 1_700_000_050_000i64
                    }
                }
            }
        }))
        .await;

    wait_for(&phone, Duration::from_secs(2), |s| {
        s.player_state
            .as_ref()
            .is_some_and(|ps| ps.status_timestamp_ms == 1_700_000_050_000)
    })
    .await;

    // Rapidly fire 10 UpdateQueue and SetRepeatMode commands back-to-back
    for i in 0..10 {
        let mode = match i % 3 {
            0 => "ALL",
            1 => "ONE",
            _ => "NONE",
        };
        if i % 2 == 0 {
            phone
                .send_command(YnisonRemoteCommand::SetRepeatMode {
                    repeat_mode: mode.into(),
                })
                .await
                .unwrap();
        } else {
            phone
                .send_command(YnisonRemoteCommand::UpdateQueue {
                    track_ids: vec![
                        "101:10".into(),
                        format!("20{i}:99"),
                        "102:20".into(),
                    ],
                    current_index: 0,
                    entity_id: "pl:9".into(),
                    entity_type: "PLAYLIST".into(),
                    repeat_mode: mode.into(),
                })
                .await
                .unwrap();
        }
    }

    // Wait until server has received all 10 update_player_state frames
    let deadline = tokio::time::Instant::now() + Duration::from_secs(3);
    let ups_frames: Vec<Value> = loop {
        let guard = server.state.lock().await;
        let frames: Vec<Value> = guard
            .received_frames
            .iter()
            .filter(|(sender, v)| sender == "phone-1" && v.get("update_player_state").is_some())
            .map(|(_, v)| v.clone())
            .collect();
        if frames.len() >= 10 {
            break frames;
        }
        drop(guard);
        assert!(
            tokio::time::Instant::now() < deadline,
            "Timed out waiting for 10 rapid update_player_state frames"
        );
        tokio::time::sleep(Duration::from_millis(10)).await;
    };

    let mut last_queue_ts = 1_700_000_050_000i64;
    for frame in &ups_frames {
        let status = frame
            .pointer("/update_player_state/player_state/status")
            .unwrap();
        assert_eq!(status["progress_ms"], 135_000);
        assert_eq!(status["duration_ms"], 240_000);
        assert_eq!(status["paused"], false);
        assert_eq!(status["playback_speed"], 1.25);
        assert_eq!(status["version"]["device_id"], "pc-1");
        assert_eq!(status["version"]["version"], "pc-v7");
        assert_eq!(status["version"]["timestamp_ms"], 1_700_000_050_000i64);

        let queue = frame
            .pointer("/update_player_state/player_state/player_queue")
            .unwrap();
        assert_eq!(queue["version"]["device_id"], "phone-1");
        let q_ts = queue["version"]["timestamp_ms"].as_i64().unwrap();
        assert!(
            q_ts > last_queue_ts,
            "queue timestamp must strictly increase: {q_ts} <= {last_queue_ts}"
        );
        last_queue_ts = q_ts;
    }

    pc.disconnect().await;
    phone.disconnect().await;
}

#[tokio::test]
async fn probe_delta_omitted_devices_vs_explicit_empty_devices_and_composite_ids() {
    let server = ProbeMockServer::start().await;
    let phone = YnisonManager::new_with_config(server.client_config());
    phone
        .connect("tok".into(), "phone-1".into(), "Phone".into(), true, None)
        .await;
    wait_for(&phone, Duration::from_secs(2), |s| {
        s.connection_state == YnisonConnectionState::Connected
    })
    .await;

    // Initial full roster with composite + bare IDs
    server
        .broadcast_raw(json!({
            "active_device_id_optional": "pc-1",
            "devices": [
                { "info": { "device_id": "pc-1", "title": "PC", "app_name": "Genesis", "type": "WEB" } },
                { "info": { "device_id": "phone-1", "title": "Phone", "app_name": "Genesis", "type": "ANDROID" } }
            ],
            "player_state": {
                "status": { "progress_ms": 1000, "duration_ms": 100_000, "paused": false, "version": { "device_id": "pc-1", "timestamp_ms": 100 } },
                "player_queue": {
                    "entity_id": "pl:1",
                    "entity_type": "PLAYLIST",
                    "current_playable_index": 0,
                    "playable_list": [{ "playable_id": "101:55" }, { "playable_id": "102" }],
                    "options": { "repeat_mode": "NONE" },
                    "version": { "device_id": "pc-1", "timestamp_ms": 100 }
                }
            }
        }))
        .await;

    let snap1 = wait_for(&phone, Duration::from_secs(2), |s| {
        s.devices.len() == 2 && s.active_device_id.as_deref() == Some("pc-1")
    })
    .await;
    assert_eq!(
        snap1.player_state.as_ref().unwrap().track_id.as_deref(),
        Some("101:55")
    );

    // Delta omitting `devices` and `active_device_id_optional` -> preserves roster & active_device_id
    server
        .broadcast_raw(json!({
            "player_state": {
                "status": { "progress_ms": 2000, "duration_ms": 100_000, "paused": false, "version": { "device_id": "pc-1", "timestamp_ms": 200 } },
                "player_queue": {
                    "entity_id": "pl:1",
                    "entity_type": "PLAYLIST",
                    "current_playable_index": 1,
                    "playable_list": [{ "playable_id": "101:55" }, { "playable_id": "102" }],
                    "options": { "repeat_mode": "NONE" },
                    "version": { "device_id": "pc-1", "timestamp_ms": 200 }
                }
            }
        }))
        .await;

    let snap2 = wait_for(&phone, Duration::from_secs(2), |s| {
        s.player_state
            .as_ref()
            .is_some_and(|ps| ps.progress_ms == 2000)
    })
    .await;
    assert_eq!(snap2.devices.len(), 2);
    assert_eq!(snap2.active_device_id.as_deref(), Some("pc-1"));
    assert_eq!(
        snap2.player_state.as_ref().unwrap().track_id.as_deref(),
        Some("102")
    );

    // Explicit empty `devices: []` + `active_device_id_optional: null` -> clears remote devices, keeps self
    server
        .broadcast_raw(json!({
            "active_device_id_optional": null,
            "devices": []
        }))
        .await;

    let snap3 = wait_for(&phone, Duration::from_secs(2), |s| {
        s.devices.len() == 1 && s.active_device_id.is_none()
    })
    .await;
    assert_eq!(snap3.devices[0].device_id, "phone-1");
    assert!(snap3.devices[0].is_current);
    assert!(!snap3.devices[0].is_active);

    phone.disconnect().await;
}

#[test]
fn probe_clock_skew_speed_and_progress_clamping() {
    let make_ps = |progress_ms: i64, duration_ms: i64, paused: bool, speed: f64, skew_ts: i64| {
        YnisonPlayerStateDto {
            track_id: Some("10".into()),
            duration_ms,
            progress_ms,
            paused,
            playback_speed: speed,
            entity_id: "e".into(),
            entity_type: "VARIOUS".into(),
            current_index: 0,
            track_ids: vec!["10".into()],
            repeat_mode: "NONE".into(),
            timestamp_ms: skew_ts,
            from_device_id: Some("pc-1".into()),
            status_timestamp_ms: skew_ts,
            queue_timestamp_ms: skew_ts,
            volume_timestamp_ms: 0,
            status_device_id: Some("pc-1".into()),
            queue_device_id: Some("pc-1".into()),
        }
    };

    // -60s and +60s clock skew ignored
    let ps_neg = make_ps(30_000, 180_000, false, 1.0, -60_000);
    assert_eq!(effective_progress_ms_monotonic(&ps_neg, 5_000, 7_500), 32_500);
    let ps_pos = make_ps(30_000, 180_000, false, 1.0, 9_999_999_999_999);
    assert_eq!(effective_progress_ms_monotonic(&ps_pos, 5_000, 7_500), 32_500);

    // Paused state does not advance
    let ps_paused = make_ps(30_000, 180_000, true, 1.5, 1_000);
    assert_eq!(
        effective_progress_ms_monotonic(&ps_paused, 5_000, 50_000),
        30_000
    );

    // playback_speed != 1.0 (0.5, 1.25, 2.0) and invalid speeds (0.0, -1.0, NaN)
    assert_eq!(
        effective_progress_ms_monotonic(&make_ps(10_000, 180_000, false, 0.5, 1), 1000, 5000),
        12_000
    );
    assert_eq!(
        effective_progress_ms_monotonic(&make_ps(10_000, 180_000, false, 1.25, 1), 1000, 5000),
        15_000
    );
    assert_eq!(
        effective_progress_ms_monotonic(&make_ps(10_000, 180_000, false, 2.0, 1), 1000, 5000),
        18_000
    );
    assert_eq!(
        effective_progress_ms_monotonic(&make_ps(10_000, 180_000, false, 0.0, 1), 1000, 5000),
        14_000
    );
    assert_eq!(
        effective_progress_ms_monotonic(&make_ps(10_000, 180_000, false, -2.0, 1), 1000, 5000),
        14_000
    );
    assert_eq!(
        effective_progress_ms_monotonic(&make_ps(10_000, 180_000, false, f64::NAN, 1), 1000, 5000),
        14_000
    );

    // Out-of-bounds clamping: < 0, > duration_ms, duration_ms == 0, now < received
    assert_eq!(
        effective_progress_ms_monotonic(&make_ps(-5_000, 180_000, true, 1.0, 1), 1000, 5000),
        0
    );
    assert_eq!(
        effective_progress_ms_monotonic(&make_ps(-5_000, 180_000, false, 1.0, 1), 1000, 3000),
        2_000
    );
    assert_eq!(
        effective_progress_ms_monotonic(&make_ps(250_000, 200_000, false, 1.0, 1), 1000, 5000),
        200_000
    );
    assert_eq!(
        effective_progress_ms_monotonic(&make_ps(50_000, 0, false, 1.0, 1), 1000, 5000),
        54_000
    );
    assert_eq!(
        effective_progress_ms_monotonic(&make_ps(50_000, 200_000, false, 1.0, 1), 5000, 1000),
        50_000
    );

    // Parse negative progress / string fields safely
    let parsed = parse_player_state(&json!({
        "status": {
            "progress_ms": -1200,
            "duration_ms": "180000",
            "paused": false,
            "playback_speed": 1.5,
            "version": { "device_id": "pc-1", "timestamp_ms": "-60000" }
        },
        "player_queue": {
            "entity_id": "e",
            "entity_type": "RADIO",
            "current_playable_index": 0,
            "playable_list": [{ "playable_id": "42:7" }],
            "options": { "repeat_mode": "NONE" },
            "version": { "device_id": "pc-1", "timestamp_ms": "5000" }
        }
    }))
    .unwrap();
    assert_eq!(
        effective_progress_ms_monotonic(&parsed, 1000, 3000),
        3_000
    );
}

#[tokio::test]
async fn probe_watchdog_pong_keeps_alive_and_stalled_pong_drops() {
    let server = ProbeMockServer::start().await;
    let mgr = YnisonManager::new_with_config(YnisonClientConfig {
        redirect_ws_url: server.redirect_url.clone(),
        watchdog: YnisonWatchdogConfig {
            connect_timeout: Duration::from_millis(500),
            redirect_read_timeout: Duration::from_millis(500),
            ping_interval: Duration::from_millis(40),
            idle_timeout: Duration::from_millis(150),
            backoff_schedule_ms: vec![2000],
        },
    });

    mgr.connect("tok".into(), "phone-1".into(), "Phone".into(), true, None)
        .await;
    wait_for(&mgr, Duration::from_secs(2), |s| {
        s.connection_state == YnisonConnectionState::Connected
    })
    .await;

    // While server is responsive (returning Pongs), connection must stay Connected past 2x idle_timeout
    tokio::time::sleep(Duration::from_millis(320)).await;
    assert_eq!(
        mgr.snapshot().await.connection_state,
        YnisonConnectionState::Connected
    );

    // Silence server -> Pong stops -> watchdog must disconnect with idle timeout
    let _ = server.silence_tx.send(true);
    let dropped = wait_for(&mgr, Duration::from_secs(2), |s| {
        s.connection_state == YnisonConnectionState::Disconnected
            && s.last_error
                .as_deref()
                .is_some_and(|e| e.contains("idle timeout"))
    })
    .await;
    assert!(dropped.last_error.is_some());

    mgr.disconnect().await;
}

#[tokio::test]
async fn probe_concurrent_reconnect_disconnect_storm_preserves_monotonic_callback_seq() {
    let server = ProbeMockServer::start().await;
    let mgr = YnisonManager::new_with_config(server.client_config());

    let seqs = Arc::new(std::sync::Mutex::new(Vec::<(u64, YnisonConnectionState)>::new()));
    let seqs_cb = Arc::clone(&seqs);
    let cb = Arc::new(move |snap: YnisonSnapshotDto| {
        seqs_cb
            .lock()
            .unwrap()
            .push((snap.snapshot_seq, snap.connection_state));
    });

    mgr.connect(
        "tok".into(),
        "phone-storm".into(),
        "Phone".into(),
        true,
        Some(cb.clone()),
    )
    .await;
    wait_for(&mgr, Duration::from_secs(2), |s| {
        s.connection_state == YnisonConnectionState::Connected
    })
    .await;

    // Storm: concurrent reconnect(), connect_with_volume(), disconnect(), and incoming broadcasts
    let mut handles = Vec::new();
    for i in 0..16 {
        let m = Arc::clone(&mgr);
        let c = cb.clone();
        let srv = &server;
        if i % 4 == 0 {
            handles.push(tokio::spawn(async move {
                let _ = m.reconnect().await;
            }));
        } else if i % 4 == 1 {
            handles.push(tokio::spawn(async move {
                m.connect_with_volume(
                    "tok".into(),
                    "phone-storm".into(),
                    "Phone".into(),
                    true,
                    0.5,
                    Some(c),
                )
                .await;
            }));
        } else if i % 4 == 2 {
            handles.push(tokio::spawn(async move {
                m.disconnect().await;
            }));
        } else {
            let state = Arc::clone(&srv.state);
            handles.push(tokio::spawn(async move {
                let guard = state.lock().await;
                let msg = Message::Text(
                    json!({
                        "active_device_id_optional": "pc-1",
                        "devices": [{ "info": { "device_id": "pc-1", "title": "PC" } }]
                    })
                    .to_string()
                    .into(),
                );
                for tx in guard.clients.values() {
                    let _ = tx.send(msg.clone());
                }
            }));
        }
    }
    for h in handles {
        h.await.unwrap();
    }

    mgr.disconnect().await;
    let final_snap = mgr.snapshot().await;
    assert_eq!(final_snap.connection_state, YnisonConnectionState::Disconnected);
    assert!(final_snap.devices.is_empty());
    assert!(final_snap.player_state.is_none());

    let recorded = seqs.lock().unwrap().clone();
    for win in recorded.windows(2) {
        assert!(
            win[0].0 < win[1].0,
            "Callback snapshot_seq regressed/duplicated during storm: {:?} -> {:?}",
            win[0],
            win[1]
        );
    }
}

#[tokio::test]
async fn probe_volume_timestamp_conflict_resolution_under_plus_60s_skew() {
    let server = ProbeMockServer::start().await;
    let phone = YnisonManager::new_with_config(server.client_config());
    phone
        .connect("tok".into(), "phone-1".into(), "Phone".into(), true, None)
        .await;
    wait_for(&phone, Duration::from_secs(2), |s| {
        s.connection_state == YnisonConnectionState::Connected
    })
    .await;

    let skewed_pc_vol_ts = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap()
        .as_millis() as i64
        + 60_000;

    // PC is idle (player_state: null) with clock skewed +60s on its volume_info.version.timestamp_ms
    server
        .broadcast_raw(json!({
            "active_device_id_optional": null,
            "devices": [
                {
                    "info": { "device_id": "pc-1", "title": "PC", "app_name": "Genesis", "type": "WEB" },
                    "volume_info": {
                        "volume": 0.85,
                        "version": {
                            "device_id": "pc-1",
                            "version": skewed_pc_vol_ts.to_string(),
                            "timestamp_ms": skewed_pc_vol_ts
                        }
                    }
                },
                {
                    "info": { "device_id": "phone-1", "title": "Phone", "app_name": "Genesis", "type": "ANDROID" },
                    "volume_info": { "volume": 0.5, "version": { "device_id": "phone-1", "timestamp_ms": 1000 } }
                }
            ],
            "player_state": null
        }))
        .await;

    wait_for(&phone, Duration::from_secs(2), |s| {
        s.devices
            .iter()
            .any(|d| d.device_id == "pc-1" && d.volume_timestamp_ms == skewed_pc_vol_ts)
    })
    .await;

    // Phone adjusts PC volume to 0.40
    phone
        .send_command(YnisonRemoteCommand::SetVolume {
            device_id: "pc-1".into(),
            volume: 0.40,
        })
        .await
        .unwrap();

    // Wait for server to receive update_volume_info from phone-1
    let deadline = tokio::time::Instant::now() + Duration::from_secs(2);
    let sent_vol_ts = loop {
        let guard = server.state.lock().await;
        if let Some((_, frame)) = guard
            .received_frames
            .iter()
            .find(|(s, v)| s == "phone-1" && v.get("update_volume_info").is_some())
        {
            break frame
                .pointer("/update_volume_info/volume_info/version/timestamp_ms")
                .and_then(|v| v.as_i64())
                .unwrap();
        }
        drop(guard);
        assert!(tokio::time::Instant::now() < deadline);
        tokio::time::sleep(Duration::from_millis(10)).await;
    };

    assert!(
        sent_vol_ts > skewed_pc_vol_ts,
        "Phone SetVolume timestamp ({sent_vol_ts}) must beat PC skewed volume_timestamp_ms ({skewed_pc_vol_ts}) in LWW conflict resolution"
    );

    phone.disconnect().await;
}

#[tokio::test]
async fn probe_i64_max_timestamp_does_not_panic() {
    let server = ProbeMockServer::start().await;
    let phone = YnisonManager::new_with_config(server.client_config());
    phone
        .connect("tok".into(), "phone-1".into(), "Phone".into(), true, None)
        .await;
    wait_for(&phone, Duration::from_secs(2), |s| {
        s.connection_state == YnisonConnectionState::Connected
    })
    .await;

    server
        .broadcast_raw(json!({
            "active_device_id_optional": "pc-1",
            "devices": [
                { "info": { "device_id": "pc-1", "title": "PC", "app_name": "Genesis", "type": "WEB" } },
                { "info": { "device_id": "phone-1", "title": "Phone", "app_name": "Genesis", "type": "ANDROID" } }
            ],
            "player_state": {
                "status": {
                    "progress_ms": 1000,
                    "duration_ms": 100_000,
                    "paused": false,
                    "version": { "device_id": "pc-1", "timestamp_ms": i64::MAX }
                },
                "player_queue": {
                    "entity_id": "e",
                    "entity_type": "ALBUM",
                    "current_playable_index": 0,
                    "playable_list": [{ "playable_id": "1" }],
                    "options": { "repeat_mode": "NONE" },
                    "version": { "device_id": "pc-1", "timestamp_ms": i64::MAX }
                }
            }
        }))
        .await;

    wait_for(&phone, Duration::from_secs(2), |s| {
        s.player_state
            .as_ref()
            .is_some_and(|ps| ps.timestamp_ms == i64::MAX)
    })
    .await;

    phone
        .send_command(YnisonRemoteCommand::SetVolume {
            device_id: "pc-1".into(),
            volume: 0.5,
        })
        .await
        .unwrap();

    // Verify run_loop did not panic when building SetVolume after i64::MAX timestamp
    let deadline = tokio::time::Instant::now() + Duration::from_secs(2);
    loop {
        let received = {
            let guard = server.state.lock().await;
            guard
                .received_frames
                .iter()
                .any(|(s, v)| s == "phone-1" && v.get("update_volume_info").is_some())
        };
        if received {
            break;
        }
        assert!(
            tokio::time::Instant::now() < deadline,
            "Ynison run_loop failed to send SetVolume after i64::MAX timestamp (likely panicked on prev + 1 overflow)"
        );
        tokio::time::sleep(Duration::from_millis(10)).await;
    }

    assert_eq!(
        phone.snapshot().await.connection_state,
        YnisonConnectionState::Connected
    );

    phone.disconnect().await;
}
