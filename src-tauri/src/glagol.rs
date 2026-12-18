use std::collections::HashMap;
use std::net::Ipv4Addr;
use std::sync::Arc;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use futures_util::{SinkExt, StreamExt};
use rustls::client::danger::{HandshakeSignatureValid, ServerCertVerified, ServerCertVerifier};
use rustls::pki_types::{CertificateDer, ServerName, UnixTime};
use rustls::{DigitallySignedStruct, SignatureScheme};
use serde_json::{json, Value};
use tokio::sync::RwLock;
use tokio_tungstenite::tungstenite::Message;
use tokio_tungstenite::{connect_async_tls_with_config, Connector};
use uuid::Uuid;
use ym_ynison::{
    filter_remote_tracks_and_index, next_index_on_finish, normalize_repeat_mode, YnisonDeviceDto,
    YnisonPlayerStateDto, YnisonRemoteCommand,
};

const QUASAR_DEVICE_LIST_URL: &str = "https://quasar.yandex.net/glagol/device_list";
const QUASAR_TOKEN_URL: &str = "https://quasar.yandex.net/glagol/token";
const JWT_CACHE_TTL: Duration = Duration::from_secs(240);

#[derive(Debug, Clone)]
pub struct GlagolStation {
    pub id: String,
    pub name: String,
    pub platform: String,
    pub ip: String,
    pub port: u16,
    pub volume: f64,
    pub is_playing: bool,
    pub current_track_id: Option<String>,
    pub track_ids: Vec<String>,
    pub current_index: i64,
    pub entity_id: String,
    pub entity_type: String,
    pub repeat_mode: String,
    pub duration_ms: i64,
    pub progress_ms: i64,
    pub last_command_ms: i64,
}

#[derive(Debug)]
struct NoCertVerification;

impl ServerCertVerifier for NoCertVerification {
    fn verify_server_cert(
        &self,
        _end_entity: &CertificateDer<'_>,
        _intermediates: &[CertificateDer<'_>],
        _server_name: &ServerName<'_>,
        _ocsp_response: &[u8],
        _now: UnixTime,
    ) -> Result<ServerCertVerified, rustls::Error> {
        Ok(ServerCertVerified::assertion())
    }

    fn verify_tls12_signature(
        &self,
        _message: &[u8],
        _cert: &CertificateDer<'_>,
        _dss: &DigitallySignedStruct,
    ) -> Result<HandshakeSignatureValid, rustls::Error> {
        Ok(HandshakeSignatureValid::assertion())
    }

    fn verify_tls13_signature(
        &self,
        _message: &[u8],
        _cert: &CertificateDer<'_>,
        _dss: &DigitallySignedStruct,
    ) -> Result<HandshakeSignatureValid, rustls::Error> {
        Ok(HandshakeSignatureValid::assertion())
    }

    fn supported_verify_schemes(&self) -> Vec<SignatureScheme> {
        rustls::crypto::ring::default_provider()
            .signature_verification_algorithms
            .supported_schemes()
    }
}

fn build_glagol_tls_config() -> Result<Arc<rustls::ClientConfig>, String> {
    let provider = Arc::new(rustls::crypto::ring::default_provider());
    let cfg = rustls::ClientConfig::builder_with_provider(provider)
        .with_safe_default_protocol_versions()
        .map_err(|e| format!("TLS versions error: {e}"))?
        .dangerous()
        .with_custom_certificate_verifier(Arc::new(NoCertVerification))
        .with_no_client_auth();
    Ok(Arc::new(cfg))
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

fn extract_ipv4(device: &Value) -> Option<String> {
    let candidates = [
        device.pointer("/networkInfo/ip_addresses"),
        device.pointer("/glagol/networkInfo/ip_addresses"),
        device.pointer("/glagol/ip_addresses"),
    ];
    for arr_opt in candidates.into_iter().flatten() {
        if let Some(arr) = arr_opt.as_array() {
            for val in arr {
                if let Some(s) = val.as_str() {
                    let trimmed = s.trim();
                    if trimmed.parse::<Ipv4Addr>().is_ok() {
                        return Some(trimmed.to_string());
                    }
                }
            }
        }
    }
    None
}

pub struct GlagolManager {
    http: reqwest::Client,
    stations: RwLock<Vec<GlagolStation>>,
    active_station_id: RwLock<Option<String>>,
    jwt_cache: RwLock<HashMap<String, (String, Instant)>>,
    poll_lock: tokio::sync::Mutex<()>,
}

impl GlagolManager {
    pub fn new() -> Arc<Self> {
        let http = reqwest::Client::builder()
            .timeout(Duration::from_secs(7))
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());
        Arc::new(Self {
            http,
            stations: RwLock::new(Vec::new()),
            active_station_id: RwLock::new(None),
            jwt_cache: RwLock::new(HashMap::new()),
            poll_lock: tokio::sync::Mutex::new(()),
        })
    }

    pub async fn active_station_id(&self) -> Option<String> {
        self.active_station_id.read().await.clone()
    }

    pub async fn set_active_station(&self, station_id: Option<String>) {
        *self.active_station_id.write().await = station_id;
    }

    pub async fn clear(&self) {
        self.stations.write().await.clear();
        *self.active_station_id.write().await = None;
        self.jwt_cache.write().await.clear();
    }

    pub async fn discover(&self, oauth_token: &str) -> Result<Vec<GlagolStation>, String> {
        let tok = oauth_token.trim();
        if tok.is_empty() {
            return Ok(Vec::new());
        }

        let resp = self
            .http
            .get(QUASAR_DEVICE_LIST_URL)
            .header("Authorization", format!("OAuth {tok}"))
            .send()
            .await
            .map_err(|e| format!("Quasar device_list error: {e}"))?;

        if !resp.status().is_success() {
            return Err(format!("Quasar device_list HTTP {}", resp.status()));
        }

        let body: Value = resp
            .json()
            .await
            .map_err(|e| format!("Quasar device_list JSON error: {e}"))?;

        let prev_map: HashMap<String, GlagolStation> = {
            let guard = self.stations.read().await;
            guard.iter().map(|s| (s.id.clone(), s.clone())).collect()
        };

        let mut found = Vec::new();
        if let Some(arr) = body.get("devices").and_then(|v| v.as_array()) {
            for item in arr {
                let id = match item.get("id").and_then(|v| v.as_str()) {
                    Some(s) if !s.trim().is_empty() => s.trim().to_string(),
                    _ => continue,
                };
                let platform = item
                    .get("platform")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .trim()
                    .to_string();
                let has_glagol = item
                    .get("glagol")
                    .map(|g| !g.is_null())
                    .unwrap_or(false);
                let Some(ip) = extract_ipv4(item) else {
                    continue;
                };
                if !has_glagol && platform.is_empty() {
                    continue;
                }

                let name = item
                    .get("name")
                    .and_then(|v| v.as_str())
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .unwrap_or("Яндекс Станция")
                    .to_string();

                let port = item
                    .pointer("/glagol/security/port")
                    .and_then(|v| v.as_u64())
                    .or_else(|| item.pointer("/glagol/port").and_then(|v| v.as_u64()))
                    .map(|p| p as u16)
                    .filter(|&p| p > 0)
                    .unwrap_or(1961);

                let prev = prev_map.get(&id);
                found.push(GlagolStation {
                    id,
                    name,
                    platform,
                    ip,
                    port,
                    volume: prev.map(|p| p.volume).unwrap_or(0.5),
                    is_playing: prev.map(|p| p.is_playing).unwrap_or(false),
                    current_track_id: prev.and_then(|p| p.current_track_id.clone()),
                    track_ids: prev.map(|p| p.track_ids.clone()).unwrap_or_default(),
                    current_index: prev.map(|p| p.current_index).unwrap_or(0),
                    entity_id: prev.map(|p| p.entity_id.clone()).unwrap_or_default(),
                    entity_type: prev
                        .map(|p| p.entity_type.clone())
                        .unwrap_or_else(|| "VARIOUS".to_string()),
                    repeat_mode: prev
                        .map(|p| p.repeat_mode.clone())
                        .unwrap_or_else(|| "NONE".to_string()),
                    duration_ms: prev.map(|p| p.duration_ms).unwrap_or(0),
                    progress_ms: prev.map(|p| p.progress_ms).unwrap_or(0),
                    last_command_ms: prev.map(|p| p.last_command_ms).unwrap_or(0),
                });
            }
        }

        *self.stations.write().await = found.clone();

        // Best-effort ping each discovered station in parallel to refresh volume/playing status
        let ping_futs: Vec<_> = found
            .iter()
            .map(|s| {
                let id = s.id.clone();
                async move {
                    let _ = self.send_command(tok, &id, json!({ "command": "ping" })).await;
                }
            })
            .collect();
        futures_util::future::join_all(ping_futs).await;

        Ok(self.stations.read().await.clone())
    }

    async fn fetch_jwt(
        &self,
        oauth_token: &str,
        device_id: &str,
        platform: &str,
    ) -> Result<String, String> {
        {
            let cache = self.jwt_cache.read().await;
            if let Some((tok, ts)) = cache.get(device_id) {
                if ts.elapsed() < JWT_CACHE_TTL {
                    return Ok(tok.clone());
                }
            }
        }

        let resp = self
            .http
            .get(QUASAR_TOKEN_URL)
            .query(&[("device_id", device_id), ("platform", platform)])
            .header("Authorization", format!("OAuth {oauth_token}"))
            .send()
            .await
            .map_err(|e| format!("Quasar glagol/token error: {e}"))?;

        if !resp.status().is_success() {
            return Err(format!("Quasar glagol/token HTTP {}", resp.status()));
        }

        let val: Value = resp
            .json()
            .await
            .map_err(|e| format!("Quasar glagol/token JSON error: {e}"))?;
        let token = val
            .get("token")
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .ok_or_else(|| "Quasar glagol/token returned empty token".to_string())?
            .to_string();

        self.jwt_cache
            .write()
            .await
            .insert(device_id.to_string(), (token.clone(), Instant::now()));
        Ok(token)
    }

    pub async fn send_command(
        &self,
        oauth_token: &str,
        station_id: &str,
        payload: Value,
    ) -> Result<(), String> {
        let tok = oauth_token.trim();
        if tok.is_empty() {
            return Err("Не выполнен вход в Яндекс ID".to_string());
        }

        let station = {
            let guard = self.stations.read().await;
            guard.iter().find(|s| s.id == station_id).cloned()
        };
        let station = match station {
            Some(s) => s,
            None => {
                self.discover(tok).await?;
                let guard = self.stations.read().await;
                guard
                    .iter()
                    .find(|s| s.id == station_id)
                    .cloned()
                    .ok_or_else(|| "Яндекс Станция не найдена в локальной сети".to_string())?
            }
        };

        let jwt = self.fetch_jwt(tok, &station.id, &station.platform).await?;
        let tls_config = build_glagol_tls_config()?;
        let url = format!("wss://{}:{}/", station.ip, station.port);

        let (mut ws, _) = tokio::time::timeout(
            Duration::from_secs(5),
            connect_async_tls_with_config(url, None, false, Some(Connector::Rustls(tls_config))),
        )
        .await
        .map_err(|_| "Таймаут подключения к Яндекс Станции".to_string())?
        .map_err(|e| format!("Glagol WS connect error: {e}"))?;

        let frame = json!({
            "conversationToken": jwt,
            "id": Uuid::new_v4().to_string(),
            "sentTime": now_ms(),
            "payload": payload,
        });

        ws.send(Message::Text(frame.to_string().into()))
            .await
            .map_err(|e| format!("Glagol WS send error: {e}"))?;

        if let Ok(Some(Ok(msg))) =
            tokio::time::timeout(Duration::from_millis(1200), ws.next()).await
        {
            let text_opt = match msg {
                Message::Text(t) => Some(t.to_string()),
                Message::Binary(b) => String::from_utf8(b.to_vec()).ok(),
                _ => None,
            };
            if let Some(txt) = text_opt {
                if let Ok(val) = serde_json::from_str::<Value>(&txt) {
                    self.apply_station_response(&station.id, &val).await;
                }
            }
        }

        let _ = ws.close(None).await;
        Ok(())
    }

    pub async fn ping_active(&self, oauth_token: &str) {
        let tok = oauth_token.trim();
        if tok.is_empty() {
            return;
        }
        let Some(sid) = self.active_station_id().await else {
            return;
        };
        let _ = self
            .send_command(tok, &sid, json!({ "command": "ping" }))
            .await;
    }

    async fn send_repeat_command(&self, oauth_token: &str, station_id: &str, repeat_mode: &str) {
        let mode_str = match normalize_repeat_mode(repeat_mode) {
            "ONE" => "One",
            "ALL" => "All",
            _ => "None",
        };
        let _ = self
            .send_command(
                oauth_token,
                station_id,
                json!({ "command": "repeat", "mode": mode_str }),
            )
            .await;
    }

    async fn play_track_at_index(
        &self,
        oauth_token: &str,
        station_id: &str,
        idx: i64,
    ) -> Result<(), String> {
        let tid = {
            let guard = self.stations.read().await;
            let st = guard
                .iter()
                .find(|s| s.id == station_id)
                .ok_or_else(|| "Яндекс Станция не найдена".to_string())?;
            if st.track_ids.is_empty() {
                return Ok(());
            }
            let safe_idx = idx.clamp(0, (st.track_ids.len() as i64) - 1) as usize;
            st.track_ids[safe_idx].clone()
        };
        self.send_command(
            oauth_token,
            station_id,
            json!({
                "command": "playMusic",
                "id": tid,
                "type": "track",
                "from": "yandexmusic"
            }),
        )
        .await?;
        let mut guard = self.stations.write().await;
        if let Some(st) = guard.iter_mut().find(|s| s.id == station_id) {
            let safe_idx = idx.clamp(0, (st.track_ids.len().max(1) as i64) - 1);
            st.current_index = safe_idx;
            st.current_track_id = Some(tid);
            st.progress_ms = 0;
            st.is_playing = true;
            st.last_command_ms = now_ms();
        }
        Ok(())
    }

    pub async fn poll_active(&self, oauth_token: &str) -> bool {
        let tok = oauth_token.trim();
        if tok.is_empty() {
            return false;
        }
        let Some(sid) = self.active_station_id().await else {
            return false;
        };
        let Ok(_guard) = self.poll_lock.try_lock() else {
            return false;
        };

        let prev = {
            let guard = self.stations.read().await;
            guard.iter().find(|s| s.id == sid).cloned()
        };
        let Some(prev) = prev else {
            return false;
        };

        if self
            .send_command(tok, &sid, json!({ "command": "ping" }))
            .await
            .is_err()
        {
            return false;
        }

        let cur = {
            let guard = self.stations.read().await;
            guard.iter().find(|s| s.id == sid).cloned()
        };
        let Some(cur) = cur else {
            return false;
        };

        let mut changed = prev.is_playing != cur.is_playing
            || prev.current_track_id != cur.current_track_id
            || prev.duration_ms != cur.duration_ms
            || (prev.progress_ms - cur.progress_ms).abs() >= 400
            || (prev.volume - cur.volume).abs() > 0.01
            || prev.repeat_mode != cur.repeat_mode
            || prev.current_index != cur.current_index;

        if now_ms() - cur.last_command_ms < 4000 || cur.track_ids.is_empty() {
            return changed;
        }

        let stopped_at_end = prev.is_playing
            && !cur.is_playing
            && prev.duration_ms > 5000
            && prev.progress_ms >= prev.duration_ms.saturating_sub(6000);
        let jumped_at_end = prev.current_track_id.is_some()
            && cur.current_track_id != prev.current_track_id
            && prev.duration_ms > 5000
            && prev.progress_ms >= prev.duration_ms.saturating_sub(8000)
            && cur.progress_ms < 20000;

        if stopped_at_end || jumped_at_end {
            if let Some(next_idx) =
                next_index_on_finish(prev.current_index, cur.track_ids.len(), &cur.repeat_mode)
            {
                let target_tid = cur.track_ids.get(next_idx as usize).cloned();
                let already_on_target =
                    jumped_at_end && target_tid.is_some() && cur.current_track_id == target_tid;
                if already_on_target {
                    let mut guard = self.stations.write().await;
                    if let Some(st) = guard.iter_mut().find(|s| s.id == sid) {
                        st.current_index = next_idx;
                    }
                    changed = true;
                } else if self.play_track_at_index(tok, &sid, next_idx).await.is_ok() {
                    changed = true;
                }
            }
        } else if prev.current_track_id.is_some() && cur.current_track_id != prev.current_track_id
        {
            if let Some(ref new_tid) = cur.current_track_id {
                if !cur.track_ids.contains(new_tid) {
                    let mut guard = self.stations.write().await;
                    if let Some(st) = guard.iter_mut().find(|s| s.id == sid) {
                        st.track_ids = vec![new_tid.clone()];
                        st.current_index = 0;
                    }
                    changed = true;
                }
            }
        }

        changed
    }

    pub async fn handle_remote_command(
        &self,
        oauth_token: &str,
        station_id: &str,
        command: &YnisonRemoteCommand,
    ) -> Result<(), String> {
        match command {
            YnisonRemoteCommand::SetVolume { volume, .. } => {
                let clamped = volume.clamp(0.0, 1.0);
                self.send_command(
                    oauth_token,
                    station_id,
                    json!({ "command": "setVolume", "volume": clamped }),
                )
                .await?;
                let mut guard = self.stations.write().await;
                if let Some(st) = guard.iter_mut().find(|s| s.id == station_id) {
                    st.volume = clamped;
                }
                Ok(())
            }
            YnisonRemoteCommand::SetPlayingStatus {
                paused,
                progress_ms,
                ..
            } => {
                let prev = {
                    let guard = self.stations.read().await;
                    guard.iter().find(|s| s.id == station_id).cloned()
                };
                let is_pure_seek = prev
                    .as_ref()
                    .map(|st| (progress_ms - st.progress_ms).abs() > 2500)
                    .unwrap_or(false);

                if is_pure_seek {
                    let pos_sec = (*progress_ms).max(0) / 1000;
                    self.send_command(
                        oauth_token,
                        station_id,
                        json!({ "command": "rewind", "position": pos_sec }),
                    )
                    .await?;
                    let mut guard = self.stations.write().await;
                    if let Some(cur) = guard.iter_mut().find(|s| s.id == station_id) {
                        cur.progress_ms = (*progress_ms).max(0);
                        cur.last_command_ms = now_ms();
                    }
                    if let Some(st) = prev.as_ref() {
                        if st.is_playing == !paused {
                            return Ok(());
                        }
                    }
                }

                let cmd = if *paused { "stop" } else { "play" };
                self.send_command(oauth_token, station_id, json!({ "command": cmd }))
                    .await?;
                {
                    let mut guard = self.stations.write().await;
                    if let Some(cur) = guard.iter_mut().find(|s| s.id == station_id) {
                        cur.is_playing = !paused;
                        cur.last_command_ms = now_ms();
                    }
                }
                Ok(())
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
                let (clean, idx) = filter_remote_tracks_and_index(track_ids, *current_index);
                if clean.is_empty() {
                    return Ok(());
                }
                let tid = clean[idx as usize].clone();
                let norm_repeat = normalize_repeat_mode(repeat_mode).to_string();
                self.send_command(
                    oauth_token,
                    station_id,
                    json!({
                        "command": "playMusic",
                        "id": tid,
                        "type": "track",
                        "from": "yandexmusic"
                    }),
                )
                .await?;
                if *progress_ms > 2000 {
                    let _ = self
                        .send_command(
                            oauth_token,
                            station_id,
                            json!({ "command": "rewind", "position": (*progress_ms) / 1000 }),
                        )
                        .await;
                }
                if *paused {
                    let _ = self
                        .send_command(oauth_token, station_id, json!({ "command": "stop" }))
                        .await;
                }
                if norm_repeat != "NONE" {
                    self.send_repeat_command(oauth_token, station_id, &norm_repeat)
                        .await;
                }
                let mut guard = self.stations.write().await;
                if let Some(st) = guard.iter_mut().find(|s| s.id == station_id) {
                    st.current_track_id = Some(tid);
                    st.track_ids = clean;
                    st.current_index = idx;
                    st.entity_id = entity_id.clone();
                    st.entity_type = entity_type.clone();
                    st.repeat_mode = norm_repeat;
                    if *duration_ms > 0 {
                        st.duration_ms = *duration_ms;
                    }
                    st.is_playing = !paused;
                    st.progress_ms = (*progress_ms).max(0);
                    st.last_command_ms = now_ms();
                }
                Ok(())
            }
            YnisonRemoteCommand::UpdateQueue {
                track_ids,
                current_index,
                entity_id,
                entity_type,
                repeat_mode,
            } => {
                let (clean, idx) = filter_remote_tracks_and_index(track_ids, *current_index);
                if clean.is_empty() {
                    return Ok(());
                }
                let norm_repeat = normalize_repeat_mode(repeat_mode).to_string();
                let repeat_changed = {
                    let mut guard = self.stations.write().await;
                    if let Some(st) = guard.iter_mut().find(|s| s.id == station_id) {
                        let changed = st.repeat_mode != norm_repeat;
                        st.track_ids = clean;
                        st.current_index = idx;
                        st.entity_id = entity_id.clone();
                        st.entity_type = entity_type.clone();
                        st.repeat_mode = norm_repeat.clone();
                        changed
                    } else {
                        false
                    }
                };
                if repeat_changed {
                    self.send_repeat_command(oauth_token, station_id, &norm_repeat)
                        .await;
                }
                Ok(())
            }
            YnisonRemoteCommand::SetRepeatMode { repeat_mode } => {
                let norm_repeat = normalize_repeat_mode(repeat_mode).to_string();
                {
                    let mut guard = self.stations.write().await;
                    if let Some(st) = guard.iter_mut().find(|s| s.id == station_id) {
                        st.repeat_mode = norm_repeat.clone();
                        st.last_command_ms = now_ms();
                    }
                }
                self.send_repeat_command(oauth_token, station_id, &norm_repeat)
                    .await;
                Ok(())
            }
            YnisonRemoteCommand::Next => {
                let target_idx = {
                    let guard = self.stations.read().await;
                    guard.iter().find(|s| s.id == station_id).and_then(|st| {
                        if st.track_ids.is_empty() {
                            None
                        } else if normalize_repeat_mode(&st.repeat_mode) == "ALL" {
                            Some((st.current_index + 1).rem_euclid(st.track_ids.len() as i64))
                        } else {
                            Some((st.current_index + 1).clamp(0, (st.track_ids.len() as i64) - 1))
                        }
                    })
                };
                if let Some(idx) = target_idx {
                    return self.play_track_at_index(oauth_token, station_id, idx).await;
                }
                self.send_command(oauth_token, station_id, json!({ "command": "next" }))
                    .await?;
                let _ = self
                    .send_command(oauth_token, station_id, json!({ "command": "ping" }))
                    .await;
                Ok(())
            }
            YnisonRemoteCommand::Prev => {
                let target_idx = {
                    let guard = self.stations.read().await;
                    guard.iter().find(|s| s.id == station_id).and_then(|st| {
                        if st.track_ids.is_empty() {
                            None
                        } else if normalize_repeat_mode(&st.repeat_mode) == "ALL" {
                            Some((st.current_index - 1).rem_euclid(st.track_ids.len() as i64))
                        } else {
                            Some((st.current_index - 1).clamp(0, (st.track_ids.len() as i64) - 1))
                        }
                    })
                };
                if let Some(idx) = target_idx {
                    return self.play_track_at_index(oauth_token, station_id, idx).await;
                }
                self.send_command(oauth_token, station_id, json!({ "command": "prev" }))
                    .await?;
                let _ = self
                    .send_command(oauth_token, station_id, json!({ "command": "ping" }))
                    .await;
                Ok(())
            }
            YnisonRemoteCommand::SetActiveDevice { .. }
            | YnisonRemoteCommand::ReportLocalState(_) => Ok(()),
        }
    }

    async fn apply_station_response(&self, station_id: &str, val: &Value) {
        let Some(state) = val.get("state") else {
            return;
        };
        let mut guard = self.stations.write().await;
        let Some(st) = guard.iter_mut().find(|s| s.id == station_id) else {
            return;
        };
        if let Some(vol) = state.get("volume").and_then(|v| v.as_f64()) {
            let norm = if vol > 1.0 { vol / 10.0 } else { vol };
            st.volume = norm.clamp(0.0, 1.0);
        }
        if let Some(playing) = state.get("playing").and_then(|v| v.as_bool()) {
            st.is_playing = playing;
        }
        if let Some(ps) = state.get("playerState") {
            if let Some(tid) = ps.get("id").and_then(|v| v.as_str()) {
                st.current_track_id = if tid.is_empty() {
                    None
                } else {
                    Some(tid.to_string())
                };
                if let Some(ref cur_tid) = st.current_track_id {
                    let cur_matches = st
                        .track_ids
                        .get(st.current_index.max(0) as usize)
                        .is_some_and(|id| id == cur_tid);
                    if !cur_matches {
                        if let Some(pos) = st.track_ids.iter().position(|id| id == cur_tid) {
                            st.current_index = pos as i64;
                        }
                    }
                }
            }
            if let Some(dur) = ps.get("duration").and_then(|v| v.as_f64()) {
                st.duration_ms = (dur * 1000.0).round() as i64;
            }
            if let Some(prog) = ps.get("progress").and_then(|v| v.as_f64()) {
                st.progress_ms = (prog * 1000.0).round() as i64;
            }
            if now_ms() - st.last_command_ms > 4000 {
                if let Some(rm) = ps
                    .pointer("/entityInfo/repeatMode")
                    .and_then(|v| v.as_str())
                {
                    st.repeat_mode = normalize_repeat_mode(rm).to_string();
                }
            }
        }
    }

    pub async fn to_ynison_devices(&self) -> Vec<YnisonDeviceDto> {
        let active_id = self.active_station_id.read().await.clone();
        let stations = self.stations.read().await;
        stations
            .iter()
            .map(|s| YnisonDeviceDto {
                device_id: format!("glagol:{}", s.id),
                title: s.name.clone(),
                device_type: "speaker".to_string(),
                app_name: "Яндекс Станция".to_string(),
                is_current: false,
                is_active: active_id.as_deref() == Some(s.id.as_str()) || s.is_playing,
                can_be_player: true,
                can_be_remote_controller: false,
                volume: s.volume,
                is_offline: false,
                volume_timestamp_ms: 0,
                volume_from_device_id: None,
            })
            .collect()
    }

    pub async fn active_player_state(&self) -> Option<YnisonPlayerStateDto> {
        let active_id = self.active_station_id.read().await.clone()?;
        let guard = self.stations.read().await;
        let st = guard.iter().find(|s| s.id == active_id)?;
        let tid = st.current_track_id.clone();
        let track_ids = if !st.track_ids.is_empty() {
            st.track_ids.clone()
        } else {
            tid.iter().cloned().collect()
        };
        let entity_id = if st.entity_id.is_empty() {
            st.id.clone()
        } else {
            st.entity_id.clone()
        };
        let entity_type = if st.entity_type.is_empty() {
            "VARIOUS".to_string()
        } else {
            st.entity_type.clone()
        };
        Some(YnisonPlayerStateDto {
            track_id: tid,
            duration_ms: st.duration_ms,
            progress_ms: st.progress_ms,
            paused: !st.is_playing,
            playback_speed: 1.0,
            entity_id,
            entity_type,
            current_index: st.current_index,
            track_ids,
            repeat_mode: st.repeat_mode.clone(),
            timestamp_ms: now_ms(),
            from_device_id: Some(format!("glagol:{}", st.id)),
        })
    }
}
