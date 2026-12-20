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
    effective_progress_ms_monotonic, monotonic_now_ms, YnisonClientConfig, YnisonConnectionState,
    YnisonLocalStateUpdate, YnisonManager, YnisonRemoteCommand, YnisonSnapshotDto,
    YnisonWatchdogConfig,
};

#[derive(Default)]
struct HubState {
    active_device_id: Option<String>,
    devices: HashMap<String, Value>,
    player_state: Option<Value>,
    received_frames: Vec<(String, Value)>,
    clients: HashMap<usize, mpsc::UnboundedSender<Message>>,
    next_client_id: usize,
}

struct MockYnisonServer {
    redirect_url: String,
    state: Arc<Mutex<HubState>>,
    silence_tx: watch::Sender<bool>,
}

impl MockYnisonServer {
    async fn start() -> Self {
        let redirect_listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let redirect_addr = redirect_listener.local_addr().unwrap();

        let state_listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let state_addr = state_listener.local_addr().unwrap();

        let state = Arc::new(Mutex::new(HubState::default()));
        let (silence_tx, _) = watch::channel(false);

        // Spawn redirector WS server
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
                            "redirect_ticket": "mock-ticket-1",
                            "session_id": "mock-session-1",
                            "keep_alive_params": {
                                "keep_alive_time_seconds": 10
                            }
                        });
                        let _ = ws.send(Message::Text(payload.to_string().into())).await;
                        let _ = ws.close(None).await;
                    }
                });
            }
        });

        // Spawn state hub WS server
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

    async fn handle_client_frame(hub_state: &Arc<Mutex<HubState>>, val: &Value) {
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
            guard
                .received_frames
                .push((dev_id.clone(), val.clone()));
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
                if let Some(dev) = guard.devices.get_mut(target_id) {
                    dev["volume_info"] = vol["volume_info"].clone();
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
                ping_interval: Duration::from_millis(60),
                idle_timeout: Duration::from_millis(250),
                backoff_schedule_ms: vec![40, 80, 160],
            },
        }
    }
}

async fn wait_for_snapshot<F>(
    mgr: &YnisonManager,
    timeout: Duration,
    mut pred: F,
) -> YnisonSnapshotDto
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
        tokio::time::sleep(Duration::from_millis(15)).await;
    }
}

#[tokio::test]
async fn sim_pc_main_and_phone_connected_full_workflow() {
    let server = MockYnisonServer::start().await;

    let pc = YnisonManager::new_with_config(server.client_config());
    let phone = YnisonManager::new_with_config(server.client_config());

    // 1. PC connects with initial volume 0.72 and reports active local playback
    pc.connect_with_volume(
        "tok-pc".into(),
        "pc-1".into(),
        "Genesis (PC)".into(),
        false,
        0.72,
        None,
    )
    .await;
    wait_for_snapshot(&pc, Duration::from_secs(3), |s| {
        s.connection_state == YnisonConnectionState::Connected
    })
    .await;

    pc.send_command(YnisonRemoteCommand::ReportLocalState(
        YnisonLocalStateUpdate {
            track_ids: vec!["101".into(), "102".into(), "103".into()],
            current_index: 0,
            entity_id: "pl:main".into(),
            entity_type: "PLAYLIST".into(),
            paused: false,
            progress_ms: 42_000,
            duration_ms: 200_000,
            volume: 0.72,
            repeat_mode: "NONE".into(),
            status_timestamp_ms: 1_700_000_001_000,
            queue_timestamp_ms: 1_700_000_001_000,
            volume_timestamp_ms: 1_700_000_001_000,
            is_currently_active: Some(true),
        },
    ))
    .await
    .unwrap();

    wait_for_snapshot(&pc, Duration::from_secs(3), |s| {
        s.active_device_id.as_deref() == Some("pc-1") && s.player_state.is_some()
    })
    .await;

    // 2. Phone connects with initial volume 0.35 — must NOT clobber PC as active device!
    phone
        .connect_with_volume(
            "tok-phone".into(),
            "phone-1".into(),
            "Genesis (Android)".into(),
            true,
            0.35,
            None,
        )
        .await;

    let phone_snap = wait_for_snapshot(&phone, Duration::from_secs(3), |s| {
        s.connection_state == YnisonConnectionState::Connected
            && s.devices.len() == 2
            && s.player_state.is_some()
    })
    .await;
    assert_eq!(phone_snap.active_device_id.as_deref(), Some("pc-1"));
    assert_eq!(phone_snap.self_device_id, "phone-1");
    let pc_dev = phone_snap
        .devices
        .iter()
        .find(|d| d.device_id == "pc-1")
        .unwrap();
    assert!((pc_dev.volume - 0.72).abs() < 1e-6);
    assert!(pc_dev.is_active);
    let phone_dev = phone_snap
        .devices
        .iter()
        .find(|d| d.device_id == "phone-1")
        .unwrap();
    assert!((phone_dev.volume - 0.35).abs() < 1e-6);
    assert!(!phone_dev.is_active);

    // 3. Phone sends SetRepeatMode("ALL") — must preserve PC's status & status.version (BUG-04)
    phone
        .send_command(YnisonRemoteCommand::SetRepeatMode {
            repeat_mode: "ALL".into(),
        })
        .await
        .unwrap();

    let pc_after_repeat = wait_for_snapshot(&pc, Duration::from_secs(3), |s| {
        s.player_state
            .as_ref()
            .is_some_and(|ps| ps.repeat_mode == "ALL")
    })
    .await;
    let ps_repeat = pc_after_repeat.player_state.as_ref().unwrap();
    assert_eq!(ps_repeat.progress_ms, 42_000);
    assert!(!ps_repeat.paused);
    assert_eq!(ps_repeat.status_device_id.as_deref(), Some("pc-1"));
    assert_eq!(ps_repeat.status_timestamp_ms, 1_700_000_001_000);
    assert_eq!(ps_repeat.queue_device_id.as_deref(), Some("phone-1"));

    // 4. Phone sends UpdateQueue — must preserve PC's status & status.version (BUG-04)
    phone
        .send_command(YnisonRemoteCommand::UpdateQueue {
            track_ids: vec!["101".into(), "104".into(), "102".into(), "103".into()],
            current_index: 0,
            entity_id: "pl:main".into(),
            entity_type: "PLAYLIST".into(),
            repeat_mode: "ALL".into(),
        })
        .await
        .unwrap();

    let pc_after_uq = wait_for_snapshot(&pc, Duration::from_secs(3), |s| {
        s.player_state
            .as_ref()
            .is_some_and(|ps| ps.track_ids == vec!["101", "104", "102", "103"])
    })
    .await;
    let ps_uq = pc_after_uq.player_state.as_ref().unwrap();
    assert_eq!(ps_uq.progress_ms, 42_000);
    assert_eq!(ps_uq.status_device_id.as_deref(), Some("pc-1"));
    assert_eq!(ps_uq.status_timestamp_ms, 1_700_000_001_000);

    // 5. Phone sends Next & Prev (BUG-10)
    wait_for_snapshot(&phone, Duration::from_secs(3), |s| {
        s.player_state
            .as_ref()
            .is_some_and(|ps| ps.track_ids.len() == 4)
    })
    .await;
    phone.send_command(YnisonRemoteCommand::Next).await.unwrap();
    let pc_after_next = wait_for_snapshot(&pc, Duration::from_secs(3), |s| {
        s.player_state
            .as_ref()
            .is_some_and(|ps| ps.current_index == 1 && ps.track_id.as_deref() == Some("104"))
    })
    .await;
    assert_eq!(pc_after_next.player_state.as_ref().unwrap().progress_ms, 0);

    wait_for_snapshot(&phone, Duration::from_secs(3), |s| {
        s.player_state
            .as_ref()
            .is_some_and(|ps| ps.current_index == 1)
    })
    .await;
    // Prev from index 1 -> 0, then Prev from 0 under ALL -> wraps to 3 ("103")
    phone.send_command(YnisonRemoteCommand::Prev).await.unwrap();
    wait_for_snapshot(&phone, Duration::from_secs(3), |s| {
        s.player_state
            .as_ref()
            .is_some_and(|ps| ps.current_index == 0)
    })
    .await;
    phone.send_command(YnisonRemoteCommand::Prev).await.unwrap();
    wait_for_snapshot(&pc, Duration::from_secs(3), |s| {
        s.player_state
            .as_ref()
            .is_some_and(|ps| ps.current_index == 3 && ps.track_id.as_deref() == Some("103"))
    })
    .await;

    // 6. Phone sends SetPlayingStatus (pause + seek) and SetVolume for PC
    phone
        .send_command(YnisonRemoteCommand::SetPlayingStatus {
            paused: true,
            progress_ms: 88_000,
            duration_ms: 210_000,
        })
        .await
        .unwrap();
    phone
        .send_command(YnisonRemoteCommand::SetVolume {
            device_id: "pc-1".into(),
            volume: 0.45,
        })
        .await
        .unwrap();

    let pc_final = wait_for_snapshot(&pc, Duration::from_secs(3), |s| {
        s.player_state
            .as_ref()
            .is_some_and(|ps| ps.paused && ps.progress_ms == 88_000)
            && s.devices
                .iter()
                .any(|d| d.device_id == "pc-1" && (d.volume - 0.45).abs() < 1e-6)
    })
    .await;
    assert_eq!(pc_final.active_device_id.as_deref(), Some("pc-1"));

    // 7. Partial delta frame without `devices` preserves both devices (BUG-10)
    server
        .broadcast_raw(json!({
            "player_state": {
                "status": {
                    "progress_ms": 91_000,
                    "duration_ms": 210_000,
                    "paused": false,
                    "playback_speed": 1.0,
                    "version": { "device_id": "pc-1", "version": "999", "timestamp_ms": 1_800_000_000_000i64 }
                },
                "player_queue": {
                    "entity_id": "pl:main",
                    "entity_type": "PLAYLIST",
                    "current_playable_index": 3,
                    "playable_list": [
                        { "playable_id": "101" },
                        { "playable_id": "104" },
                        { "playable_id": "102" },
                        { "playable_id": "103" }
                    ],
                    "options": { "repeat_mode": "ALL" },
                    "version": { "device_id": "pc-1", "version": "999", "timestamp_ms": 1_800_000_000_000i64 }
                }
            }
        }))
        .await;

    let phone_after_delta = wait_for_snapshot(&phone, Duration::from_secs(3), |s| {
        s.player_state
            .as_ref()
            .is_some_and(|ps| ps.progress_ms == 91_000)
    })
    .await;
    assert_eq!(phone_after_delta.devices.len(), 2);
    assert_eq!(phone_after_delta.active_device_id.as_deref(), Some("pc-1"));

    // 8. Clock skew immunity check (BUG-08): incoming timestamp is far in the future (+100s)
    let ps_skewed = phone_after_delta.player_state.as_ref().unwrap();
    let interp = effective_progress_ms_monotonic(
        ps_skewed,
        phone_after_delta.received_at_monotonic_ms,
        phone_after_delta.received_at_monotonic_ms + 1_500,
    );
    assert_eq!(interp, 92_500);

    pc.disconnect().await;
    phone.disconnect().await;
}

#[tokio::test]
async fn sim_role_handoff_phone_main_and_same_type_pairs() {
    let server = MockYnisonServer::start().await;

    let pc1 = YnisonManager::new_with_config(server.client_config());
    let pc2 = YnisonManager::new_with_config(server.client_config());
    let phone1 = YnisonManager::new_with_config(server.client_config());
    let phone2 = YnisonManager::new_with_config(server.client_config());

    for (mgr, id, mobile) in [
        (&pc1, "pc-1", false),
        (&pc2, "pc-2", false),
        (&phone1, "phone-1", true),
        (&phone2, "phone-2", true),
    ] {
        mgr.connect(
            format!("tok-{id}"),
            id.into(),
            format!("Device {id}"),
            mobile,
            None,
        )
        .await;
    }

    wait_for_snapshot(&phone1, Duration::from_secs(3), |s| {
        s.connection_state == YnisonConnectionState::Connected && s.devices.len() == 4
    })
    .await;

    // Phone-1 takes over as active main (PHONE-MAIN + PC-CONNECTED + PHONE-CONNECTED)
    phone1
        .send_command(YnisonRemoteCommand::SetActiveDevice {
            device_id: "phone-1".into(),
        })
        .await
        .unwrap();
    wait_for_snapshot(&pc1, Duration::from_secs(3), |s| {
        s.active_device_id.as_deref() == Some("phone-1")
    })
    .await;

    phone1
        .send_command(YnisonRemoteCommand::ReportLocalState(
            YnisonLocalStateUpdate {
                track_ids: vec!["501".into(), "502".into()],
                current_index: 0,
                entity_id: "al:50".into(),
                entity_type: "ALBUM".into(),
                paused: false,
                progress_ms: 10_000,
                duration_ms: 180_000,
                volume: 0.8,
                repeat_mode: "NONE".into(),
                status_timestamp_ms: 0,
                queue_timestamp_ms: 0,
                volume_timestamp_ms: 0,
                is_currently_active: Some(true),
            },
        ))
        .await
        .unwrap();

    // PC-1 & Phone-2 observe Phone-1
    let pc1_obs = wait_for_snapshot(&pc1, Duration::from_secs(3), |s| {
        s.player_state
            .as_ref()
            .is_some_and(|ps| ps.track_id.as_deref() == Some("501"))
    })
    .await;
    assert_eq!(pc1_obs.active_device_id.as_deref(), Some("phone-1"));

    // PC-2 sends PlayQueue to control Phone-1, then PC-1 takes active ownership (PC-MAIN + PC-CONNECTED)
    pc2.send_command(YnisonRemoteCommand::SetPlayingStatus {
        paused: true,
        progress_ms: 15_000,
        duration_ms: 180_000,
    })
    .await
    .unwrap();
    wait_for_snapshot(&phone2, Duration::from_secs(3), |s| {
        s.player_state
            .as_ref()
            .is_some_and(|ps| ps.paused && ps.progress_ms == 15_000)
    })
    .await;

    // Handoff back to PC-1
    pc1.send_command(YnisonRemoteCommand::SetActiveDevice {
        device_id: "pc-1".into(),
    })
    .await
    .unwrap();
    wait_for_snapshot(&phone1, Duration::from_secs(3), |s| {
        s.active_device_id.as_deref() == Some("pc-1")
    })
    .await;

    // Phone-1 yields explicitly (`is_currently_active: Some(false)`) — must NOT steal active back
    phone1
        .send_command(YnisonRemoteCommand::ReportLocalState(
            YnisonLocalStateUpdate {
                track_ids: vec![],
                current_index: -1,
                entity_id: "".into(),
                entity_type: "VARIOUS".into(),
                paused: true,
                progress_ms: 0,
                duration_ms: 0,
                volume: 0.8,
                repeat_mode: "NONE".into(),
                status_timestamp_ms: 0,
                queue_timestamp_ms: 0,
                volume_timestamp_ms: 0,
                is_currently_active: Some(false),
            },
        ))
        .await
        .unwrap();

    // Give server a moment to process frame and verify PC-1 stays active
    tokio::time::sleep(Duration::from_millis(80)).await;
    assert_eq!(
        pc1.snapshot().await.active_device_id.as_deref(),
        Some("pc-1")
    );

    // Check recorded frames for phone-1 passive report
    let frames = server.state.lock().await.received_frames.clone();
    let passive = frames
        .iter()
        .rev()
        .find(|(dev, f)| dev == "phone-1" && f.get("update_full_state").is_some())
        .map(|(_, f)| f)
        .unwrap();
    assert_eq!(
        passive["activity_interception_type"],
        "DO_NOT_INTERCEPT_BY_DEFAULT"
    );
    assert_eq!(
        passive.pointer("/update_full_state/is_currently_active"),
        Some(&json!(false))
    );

    pc1.disconnect().await;
    pc2.disconnect().await;
    phone1.disconnect().await;
    phone2.disconnect().await;
}

#[tokio::test]
async fn sim_watchdog_half_open_drop_and_immediate_reconnect_disconnect() {
    let server = MockYnisonServer::start().await;
    let mgr = YnisonManager::new_with_config(YnisonClientConfig {
        redirect_ws_url: server.redirect_url.clone(),
        watchdog: YnisonWatchdogConfig {
            connect_timeout: Duration::from_millis(300),
            redirect_read_timeout: Duration::from_millis(300),
            ping_interval: Duration::from_millis(50),
            idle_timeout: Duration::from_millis(160),
            backoff_schedule_ms: vec![2_000],
        },
    });

    let events = Arc::new(Mutex::new(Vec::<YnisonConnectionState>::new()));
    let events_cb = Arc::clone(&events);
    let cb = Arc::new(move |snap: YnisonSnapshotDto| {
        if let Ok(mut guard) = events_cb.try_lock() {
            guard.push(snap.connection_state);
        }
    });

    mgr.connect(
        "tok".into(),
        "phone-wd".into(),
        "Phone".into(),
        true,
        Some(cb),
    )
    .await;

    wait_for_snapshot(&mgr, Duration::from_secs(2), |s| {
        s.connection_state == YnisonConnectionState::Connected
    })
    .await;

    // Simulate half-open socket: peer stops reading/responding (no Pong, no data frames)
    let _ = server.silence_tx.send(true);

    let dropped = wait_for_snapshot(&mgr, Duration::from_secs(2), |s| {
        s.connection_state == YnisonConnectionState::Disconnected
            && s.last_error
                .as_deref()
                .is_some_and(|e| e.contains("idle timeout"))
    })
    .await;
    assert!(dropped.last_error.is_some());

    // Now restore server responsiveness and call `reconnect()` while run_loop is in 2_000ms backoff sleep!
    // `reconnect()` must cancel the 2s sleep and reconnect in < 500ms!
    let _ = server.silence_tx.send(false);
    let t0 = monotonic_now_ms();
    mgr.reconnect().await.unwrap();
    wait_for_snapshot(&mgr, Duration::from_millis(800), |s| {
        s.connection_state == YnisonConnectionState::Connected
    })
    .await;
    let elapsed_ms = monotonic_now_ms() - t0;
    assert!(
        elapsed_ms < 800,
        "reconnect took {elapsed_ms}ms instead of cancelling backoff immediately"
    );

    // Also test bounded connect_timeout on blackhole TCP listener + immediate disconnect cancellation
    let blackhole = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let blackhole_addr = blackhole.local_addr().unwrap();
    tokio::spawn(async move {
        // Accept TCP and hold open without completing WS handshake
        let mut sockets = Vec::new();
        while let Ok((sock, _)) = blackhole.accept().await {
            sockets.push(sock);
        }
    });

    let timeout_mgr = YnisonManager::new_with_config(YnisonClientConfig {
        redirect_ws_url: format!("ws://{blackhole_addr}/redirect"),
        watchdog: YnisonWatchdogConfig {
            connect_timeout: Duration::from_millis(120),
            redirect_read_timeout: Duration::from_millis(120),
            ping_interval: Duration::from_millis(50),
            idle_timeout: Duration::from_millis(150),
            backoff_schedule_ms: vec![5_000],
        },
    });
    timeout_mgr
        .connect(
            "tok".into(),
            "phone-timeout".into(),
            "Phone".into(),
            true,
            None,
        )
        .await;
    let timed_out = wait_for_snapshot(&timeout_mgr, Duration::from_secs(1), |s| {
        s.connection_state == YnisonConnectionState::Disconnected
            && s.last_error
                .as_deref()
                .is_some_and(|e| e.contains("timeout"))
    })
    .await;
    assert!(timed_out.last_error.is_some());
    timeout_mgr.disconnect().await;

    let stalled_mgr = YnisonManager::new_with_config(YnisonClientConfig {
        redirect_ws_url: format!("ws://{blackhole_addr}/redirect"),
        watchdog: YnisonWatchdogConfig {
            connect_timeout: Duration::from_secs(5),
            redirect_read_timeout: Duration::from_secs(5),
            ping_interval: Duration::from_secs(1),
            idle_timeout: Duration::from_secs(3),
            backoff_schedule_ms: vec![5_000],
        },
    });
    stalled_mgr
        .connect(
            "tok".into(),
            "phone-stalled".into(),
            "Phone".into(),
            true,
            None,
        )
        .await;
    tokio::time::sleep(Duration::from_millis(40)).await;

    let d0 = monotonic_now_ms();
    stalled_mgr.disconnect().await;
    let d_elapsed = monotonic_now_ms() - d0;
    assert!(
        d_elapsed < 300,
        "disconnect took {d_elapsed}ms during stalled connect"
    );
    let snap = stalled_mgr.snapshot().await;
    assert_eq!(snap.connection_state, YnisonConnectionState::Disconnected);
    assert!(snap.devices.is_empty());
    assert!(snap.player_state.is_none());

    mgr.disconnect().await;
}
