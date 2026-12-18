use std::collections::{HashMap, HashSet};
use std::net::{SocketAddr, UdpSocket};
use std::sync::atomic::{AtomicBool, AtomicI64, AtomicU16, Ordering};
use std::sync::Arc;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use axum::extract::State;
use axum::http::StatusCode;
use axum::routing::{get, post};
use axum::{Json, Router};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Emitter};
use tokio::sync::{Mutex, Notify, RwLock};
use ym_storage::{PlayEventRecord, StorageDb, SyncPeerRecord};

const DISCOVERY_PORT: u16 = 47821;
const SYNC_BATCH_LIMIT: i64 = 2000;
const KV_SYNC_PREFS: &str = "sync_preferences";
const KV_LYRICS_SYNC: &str = "lyrics_overrides_sync";
const KV_PINS_SYNC: &str = "pinned_items_sync";

fn now_unix() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

pub fn detect_local_ipv4() -> String {
    if let Ok(sock) = UdpSocket::bind("0.0.0.0:0") {
        if sock.connect("8.8.8.8:80").is_ok() {
            if let Ok(addr) = sock.local_addr() {
                let ip = addr.ip().to_string();
                if !ip.starts_with("127.") {
                    return ip;
                }
            }
        }
    }
    "127.0.0.1".to_string()
}

fn hash_uid(uid: u64) -> String {
    let mut hasher = Sha256::new();
    hasher.update(format!("genesis-sync:{uid}").as_bytes());
    let digest = hasher.finalize();
    hex::encode(&digest[..12])
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscoveredPeerDto {
    pub device_id: String,
    pub device_name: String,
    pub platform: String,
    pub address: String,
    pub last_seen_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StatsSyncStatusDto {
    pub device_id: String,
    pub device_name: String,
    pub platform: String,
    pub local_addr: String,
    pub local_port: u16,
    pub account_linked: bool,
    pub last_sync_at: Option<i64>,
    pub discovered_peers: Vec<DiscoveredPeerDto>,
    pub synced_peers: Vec<SyncPeerRecord>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StatsSyncResultDto {
    pub peer_device_id: String,
    pub peer_name: String,
    pub address: String,
    pub imported_count: usize,
    pub sent_count: usize,
    pub synced_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct DiscoveryBeacon {
    protocol: String,
    device_id: String,
    device_name: String,
    platform: String,
    port: u16,
    account_hash: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncPreferencesDto {
    #[serde(default = "default_true")]
    pub sync_stats: bool,
    #[serde(default)]
    pub sync_lyrics: bool,
    #[serde(default)]
    pub sync_pins: bool,
}

fn default_true() -> bool {
    true
}

impl Default for SyncPreferencesDto {
    fn default() -> Self {
        Self {
            sync_stats: true,
            sync_lyrics: false,
            sync_pins: false,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncedLyricsEntry {
    pub value: Option<serde_json::Value>,
    pub updated_at_ms: i64,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LyricsOverridesSyncDoc {
    #[serde(default)]
    pub entries: HashMap<String, SyncedLyricsEntry>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PinsSyncDoc {
    #[serde(default)]
    pub items: Vec<serde_json::Value>,
    #[serde(default)]
    pub updated_at_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSyncDataUpdatedEvent {
    pub lyrics_updated: bool,
    pub pins_updated: bool,
}

pub fn merge_lyrics_sync_docs(
    local: &LyricsOverridesSyncDoc,
    remote: &LyricsOverridesSyncDoc,
) -> (LyricsOverridesSyncDoc, bool) {
    let mut merged = local.entries.clone();
    let mut changed = false;
    for (track_id, remote_entry) in &remote.entries {
        match merged.get(track_id) {
            Some(local_entry) if local_entry.updated_at_ms >= remote_entry.updated_at_ms => {}
            _ => {
                merged.insert(track_id.clone(), remote_entry.clone());
                changed = true;
            }
        }
    }
    (LyricsOverridesSyncDoc { entries: merged }, changed)
}

fn is_mobile_platform(platform: &str) -> bool {
    matches!(
        platform.trim().to_ascii_lowercase().as_str(),
        "android" | "ios"
    )
}

pub fn merge_pins_sync_docs_for_peer(
    local: &PinsSyncDoc,
    remote: &PinsSyncDoc,
    preserve_local_sections: bool,
) -> (PinsSyncDoc, bool) {
    if remote.updated_at_ms > local.updated_at_ms {
        let mut items = remote.items.clone();
        let mut updated_at_ms = remote.updated_at_ms;
        if preserve_local_sections {
            let mut existing_ids: HashSet<String> = items
                .iter()
                .filter_map(|item| item.get("id").and_then(|v| v.as_str()).map(str::to_string))
                .collect();
            let mut missing_sections = Vec::new();
            for item in &local.items {
                let is_section = item.get("kind").and_then(|v| v.as_str()) == Some("section");
                if !is_section {
                    continue;
                }
                if let Some(id) = item.get("id").and_then(|v| v.as_str()) {
                    if !id.is_empty() && existing_ids.insert(id.to_string()) {
                        missing_sections.push(item.clone());
                    }
                }
            }
            if !missing_sections.is_empty() {
                missing_sections.extend(items);
                items = missing_sections;
                updated_at_ms = remote.updated_at_ms.saturating_add(1);
            }
        }
        (
            PinsSyncDoc {
                items,
                updated_at_ms,
            },
            true,
        )
    } else {
        (local.clone(), false)
    }
}

pub fn merge_pins_sync_docs(local: &PinsSyncDoc, remote: &PinsSyncDoc) -> (PinsSyncDoc, bool) {
    merge_pins_sync_docs_for_peer(local, remote, false)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PeerInfoResponse {
    device_id: String,
    device_name: String,
    platform: String,
    max_event_id: i64,
    account_hash: Option<String>,
    #[serde(default)]
    sync_prefs: SyncPreferencesDto,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StatsExchangeRequest {
    from_device_id: String,
    from_name: String,
    from_platform: String,
    from_address: String,
    account_hash: Option<String>,
    last_known_remote_id: i64,
    events: Vec<PlayEventRecord>,
    #[serde(default)]
    sync_prefs: SyncPreferencesDto,
    #[serde(default)]
    lyrics_sync: Option<LyricsOverridesSyncDoc>,
    #[serde(default)]
    pins_sync: Option<PinsSyncDoc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StatsExchangeResponse {
    peer_device_id: String,
    peer_name: String,
    peer_platform: String,
    imported_count: usize,
    max_received_from_caller_id: i64,
    max_local_id: i64,
    events: Vec<PlayEventRecord>,
    #[serde(default)]
    sync_prefs: SyncPreferencesDto,
    #[serde(default)]
    lyrics_sync: Option<LyricsOverridesSyncDoc>,
    #[serde(default)]
    pins_sync: Option<PinsSyncDoc>,
}

#[derive(Clone)]
struct HttpSyncState {
    service: Arc<StatsSyncService>,
    app: AppHandle,
}

pub struct StatsSyncService {
    storage: Arc<StorageDb>,
    device_id: String,
    device_name: String,
    platform: String,
    account_hash: Arc<RwLock<Option<String>>>,
    local_port: Arc<AtomicU16>,
    local_ip: Arc<RwLock<String>>,
    discovered_peers: Arc<RwLock<HashMap<String, DiscoveredPeerDto>>>,
    in_flight_addrs: Arc<Mutex<HashSet<String>>>,
    last_aux_change_at: AtomicI64,
    in_background: AtomicBool,
    bg_notify: Arc<Notify>,
    http: reqwest::Client,
}

impl StatsSyncService {
    pub fn new(storage: Arc<StorageDb>, device_id: String, device_name: String, platform: String) -> Arc<Self> {
        let http = reqwest::Client::builder()
            .timeout(Duration::from_secs(10))
            .build()
            .unwrap_or_default();
        Arc::new(Self {
            storage,
            device_id,
            device_name,
            platform,
            account_hash: Arc::new(RwLock::new(None)),
            local_port: Arc::new(AtomicU16::new(0)),
            local_ip: Arc::new(RwLock::new(detect_local_ipv4())),
            discovered_peers: Arc::new(RwLock::new(HashMap::new())),
            in_flight_addrs: Arc::new(Mutex::new(HashSet::new())),
            last_aux_change_at: AtomicI64::new(0),
            in_background: AtomicBool::new(false),
            bg_notify: Arc::new(Notify::new()),
            http,
        })
    }

    pub fn set_in_background(&self, bg: bool) {
        let was = self.in_background.swap(bg, Ordering::Relaxed);
        if was && !bg {
            self.bg_notify.notify_waiters();
        }
    }

    pub fn is_in_background(&self) -> bool {
        self.in_background.load(Ordering::Relaxed)
    }

    pub fn get_sync_preferences(&self) -> SyncPreferencesDto {
        self.storage
            .get_json::<SyncPreferencesDto>(KV_SYNC_PREFS)
            .ok()
            .flatten()
            .unwrap_or_default()
    }

    pub fn set_sync_preferences(&self, prefs: &SyncPreferencesDto) -> Result<(), String> {
        self.storage
            .set_json(KV_SYNC_PREFS, prefs)
            .map_err(|e| e.to_string())
    }

    pub fn load_lyrics_sync_doc(&self) -> LyricsOverridesSyncDoc {
        self.storage
            .get_json::<LyricsOverridesSyncDoc>(KV_LYRICS_SYNC)
            .ok()
            .flatten()
            .unwrap_or_default()
    }

    pub fn save_lyrics_sync_doc(&self, doc: &LyricsOverridesSyncDoc) -> Result<(), String> {
        self.storage
            .set_json(KV_LYRICS_SYNC, doc)
            .map_err(|e| e.to_string())?;
        self.last_aux_change_at.store(now_unix(), Ordering::Relaxed);
        Ok(())
    }

    pub fn load_pins_sync_doc(&self) -> PinsSyncDoc {
        self.storage
            .get_json::<PinsSyncDoc>(KV_PINS_SYNC)
            .ok()
            .flatten()
            .unwrap_or_default()
    }

    pub fn save_pins_sync_doc(&self, doc: &PinsSyncDoc) -> Result<(), String> {
        self.storage
            .set_json(KV_PINS_SYNC, doc)
            .map_err(|e| e.to_string())?;
        self.last_aux_change_at.store(now_unix(), Ordering::Relaxed);
        Ok(())
    }

    pub async fn set_account_uid(&self, uid: Option<u64>) {
        let next = uid.map(hash_uid);
        *self.account_hash.write().await = next;
    }

    pub fn start(self: &Arc<Self>, app: AppHandle) {
        let svc_http = Arc::clone(self);
        let app_http = app.clone();
        tauri::async_runtime::spawn(async move {
            if let Err(err) = svc_http.run_http_server(app_http).await {
                tracing::warn!("Stats sync HTTP server stopped: {err}");
            }
        });

        let svc_udp = Arc::clone(self);
        let app_udp = app;
        tauri::async_runtime::spawn(async move {
            svc_udp.run_udp_discovery(app_udp).await;
        });
    }

    async fn run_http_server(self: Arc<Self>, app: AppHandle) -> Result<(), String> {
        let listener = tokio::net::TcpListener::bind("0.0.0.0:0")
            .await
            .map_err(|e| format!("bind failed: {e}"))?;
        let port = listener
            .local_addr()
            .map_err(|e| format!("local_addr failed: {e}"))?
            .port();
        self.local_port.store(port, Ordering::SeqCst);
        *self.local_ip.write().await = detect_local_ipv4();

        let state = HttpSyncState {
            service: Arc::clone(&self),
            app,
        };

        let router = Router::new()
            .route("/genesis-sync/v1/info", get(handle_info))
            .route("/genesis-sync/v1/exchange", post(handle_exchange))
            .with_state(state);

        axum::serve(listener, router)
            .await
            .map_err(|e| format!("axum serve error: {e}"))
    }

    async fn run_udp_discovery(self: Arc<Self>, app: AppHandle) {
        // Bind best-effort UDP socket for LAN discovery
        let recv_sock = tokio::net::UdpSocket::bind(("0.0.0.0", DISCOVERY_PORT))
            .await
            .ok();
        if let Some(ref s) = recv_sock {
            let _ = s.set_broadcast(true);
        }

        let send_sock = tokio::net::UdpSocket::bind("0.0.0.0:0").await.ok();
        if let Some(ref s) = send_sock {
            let _ = s.set_broadcast(true);
        }

        let svc_recv = Arc::clone(&self);
        let app_recv = app.clone();
        if let Some(sock) = recv_sock {
            tauri::async_runtime::spawn(async move {
                let mut buf = [0u8; 4096];
                loop {
                    let Ok((len, src_addr)) = sock.recv_from(&mut buf).await else {
                        tokio::time::sleep(Duration::from_secs(2)).await;
                        continue;
                    };
                    let Ok(beacon) = serde_json::from_slice::<DiscoveryBeacon>(&buf[..len]) else {
                        continue;
                    };
                    if beacon.protocol != "genesis-sync-v1"
                        || beacon.device_id == svc_recv.device_id
                        || beacon.port == 0
                    {
                        continue;
                    }
                    let local_hash = svc_recv.account_hash.read().await.clone();
                    let Some(our_hash) = local_hash else {
                        continue;
                    };
                    if beacon.account_hash.is_empty() || beacon.account_hash != our_hash {
                        continue;
                    }

                    let peer_addr = format!("{}:{}", src_addr.ip(), beacon.port);
                    let now = now_unix();
                    {
                        let mut peers = svc_recv.discovered_peers.write().await;
                        peers.insert(
                            beacon.device_id.clone(),
                            DiscoveredPeerDto {
                                device_id: beacon.device_id.clone(),
                                device_name: beacon.device_name.clone(),
                                platform: beacon.platform.clone(),
                                address: peer_addr.clone(),
                                last_seen_at: now,
                            },
                        );
                    }

                    if is_mobile_platform(&svc_recv.platform) && svc_recv.is_in_background() {
                        continue;
                    }

                    // Auto-sync when newly connected or new local plays / aux data exist
                    let is_mobile = is_mobile_platform(&svc_recv.platform);
                    let idle_cooldown = if is_mobile { 180 } else { 30 };
                    let active_cooldown = if is_mobile { 10 } else { 5 };
                    let should_sync = {
                        let existing = svc_recv.storage.get_sync_peer(&beacon.device_id).ok().flatten();
                        let max_local = svc_recv.storage.get_max_play_event_id().unwrap_or(0);
                        let last_aux = svc_recv.last_aux_change_at.load(Ordering::Relaxed);
                        match existing {
                            None => true,
                            Some(p) => {
                                (now - p.last_sync_at >= idle_cooldown)
                                    || ((max_local > p.last_sent_local_id || last_aux > p.last_sync_at)
                                        && now - p.last_sync_at >= active_cooldown)
                            }
                        }
                    };

                    if should_sync {
                        let svc_sync = Arc::clone(&svc_recv);
                        let app_sync = app_recv.clone();
                        let addr_clone = peer_addr.clone();
                        tauri::async_runtime::spawn(async move {
                            let _ = svc_sync.sync_with_address(&app_sync, &addr_clone).await;
                        });
                    }
                }
            });
        }

        // Periodically refresh local IP and broadcast UDP beacon
        let broadcast_target: SocketAddr = format!("255.255.255.255:{DISCOVERY_PORT}")
            .parse()
            .expect("valid broadcast addr");

        loop {
            if is_mobile_platform(&self.platform) && self.is_in_background() {
                self.bg_notify.notified().await;
                continue;
            }
            let port = self.local_port.load(Ordering::SeqCst);
            let hash_opt = self.account_hash.read().await.clone();
            *self.local_ip.write().await = detect_local_ipv4();

            if port > 0 {
                if let (Some(sock), Some(hash)) = (&send_sock, hash_opt) {
                    let beacon = DiscoveryBeacon {
                        protocol: "genesis-sync-v1".to_string(),
                        device_id: self.device_id.clone(),
                        device_name: self.device_name.clone(),
                        platform: self.platform.clone(),
                        port,
                        account_hash: hash,
                    };
                    if let Ok(bytes) = serde_json::to_vec(&beacon) {
                        let _ = sock.send_to(&bytes, broadcast_target).await;
                    }
                }
            }
            let wait_secs = if is_mobile_platform(&self.platform) {
                30
            } else {
                10
            };
            tokio::select! {
                _ = tokio::time::sleep(Duration::from_secs(wait_secs)) => {}
                _ = self.bg_notify.notified() => {}
            }
        }
    }

    pub fn local_device_info(&self) -> (&str, &str) {
        (&self.device_name, &self.platform)
    }

    pub async fn get_status(&self) -> Result<StatsSyncStatusDto, String> {
        let now = now_unix();
        {
            let mut peers = self.discovered_peers.write().await;
            peers.retain(|_, p| now - p.last_seen_at <= 30);
        }
        let discovered_peers: Vec<DiscoveredPeerDto> = self
            .discovered_peers
            .read()
            .await
            .values()
            .cloned()
            .collect();
        let synced_peers = self.storage.list_sync_peers().map_err(|e| e.to_string())?;
        let last_sync_at = synced_peers
            .iter()
            .map(|p| p.last_sync_at)
            .filter(|t| *t > 0)
            .max();
        let local_addr = self.local_ip.read().await.clone();
        let local_port = self.local_port.load(Ordering::SeqCst);
        let account_linked = self.account_hash.read().await.is_some();

        Ok(StatsSyncStatusDto {
            device_id: self.device_id.clone(),
            device_name: self.device_name.clone(),
            platform: self.platform.clone(),
            local_addr,
            local_port,
            account_linked,
            last_sync_at,
            discovered_peers,
            synced_peers,
        })
    }

    pub async fn remove_peer(&self, peer_device_id: &str) -> Result<(), String> {
        self.storage
            .remove_sync_peer(peer_device_id)
            .map_err(|e| e.to_string())?;
        self.discovered_peers.write().await.remove(peer_device_id);
        Ok(())
    }

    pub async fn sync_with_address(
        &self,
        app: &AppHandle,
        raw_address: &str,
    ) -> Result<StatsSyncResultDto, String> {
        let addr = raw_address
            .trim()
            .trim_start_matches("http://")
            .trim_start_matches("https://")
            .trim_end_matches('/')
            .to_string();
        if addr.is_empty() {
            return Err("Укажи IP:порт устройства".to_string());
        }

        {
            let mut guard = self.in_flight_addrs.lock().await;
            if guard.contains(&addr) {
                return Err("Синхронизация с этим устройством уже выполняется".to_string());
            }
            guard.insert(addr.clone());
        }

        let res = self.perform_exchange(app, &addr).await;

        {
            let mut guard = self.in_flight_addrs.lock().await;
            guard.remove(&addr);
        }

        res
    }

    async fn perform_exchange(
        &self,
        app: &AppHandle,
        addr: &str,
    ) -> Result<StatsSyncResultDto, String> {
        let info_url = format!("http://{addr}/genesis-sync/v1/info");
        let info = self
            .http
            .get(&info_url)
            .send()
            .await
            .map_err(|e| format!("Не удалось подключиться к {addr}: {e}"))?
            .error_for_status()
            .map_err(|e| format!("Ошибка ответа от {addr}: {e}"))?
            .json::<PeerInfoResponse>()
            .await
            .map_err(|e| format!("Неверный ответ от {addr}: {e}"))?;

        if info.device_id == self.device_id {
            return Err("Нельзя синхронизировать устройство само с собой".to_string());
        }

        let our_hash = self.account_hash.read().await.clone();
        if let (Some(ours), Some(theirs)) = (&our_hash, &info.account_hash) {
            if ours != theirs {
                return Err("Устройства авторизованы под разными аккаунтами Яндекс ID".to_string());
            }
        }

        let existing_peer = self
            .storage
            .get_sync_peer(&info.device_id)
            .map_err(|e| e.to_string())?;
        let mut last_sent_local_id = existing_peer.as_ref().map(|p| p.last_sent_local_id).unwrap_or(0);
        let mut last_received_remote_id = existing_peer
            .as_ref()
            .map(|p| p.last_received_remote_id)
            .unwrap_or(0);

        let local_port = self.local_port.load(Ordering::SeqCst);
        let local_ip = self.local_ip.read().await.clone();
        let from_address = if local_port > 0 {
            format!("{local_ip}:{local_port}")
        } else {
            String::new()
        };

        let local_prefs = self.get_sync_preferences();
        let sync_stats = local_prefs.sync_stats && info.sync_prefs.sync_stats;
        let sync_lyrics = local_prefs.sync_lyrics && info.sync_prefs.sync_lyrics;
        let sync_pins = local_prefs.sync_pins && info.sync_prefs.sync_pins;

        let mut total_imported = 0usize;
        let mut total_sent = 0usize;
        let mut lyrics_updated = false;
        let mut pins_updated = false;
        let exchange_url = format!("http://{addr}/genesis-sync/v1/exchange");

        for batch_idx in 0..20 {
            let outgoing = if sync_stats {
                self.storage
                    .export_play_events_since(last_sent_local_id, SYNC_BATCH_LIMIT)
                    .map_err(|e| e.to_string())?
            } else {
                Vec::new()
            };
            let out_len = outgoing.len();
            let batch_max_sent = outgoing.last().map(|e| e.id).unwrap_or(last_sent_local_id);

            let lyrics_payload = if batch_idx == 0 && sync_lyrics {
                Some(self.load_lyrics_sync_doc())
            } else {
                None
            };
            let pins_payload = if batch_idx == 0 && sync_pins {
                Some(self.load_pins_sync_doc())
            } else {
                None
            };

            let req = StatsExchangeRequest {
                from_device_id: self.device_id.clone(),
                from_name: self.device_name.clone(),
                from_platform: self.platform.clone(),
                from_address: from_address.clone(),
                account_hash: our_hash.clone(),
                last_known_remote_id: last_received_remote_id,
                events: outgoing,
                sync_prefs: local_prefs.clone(),
                lyrics_sync: lyrics_payload,
                pins_sync: pins_payload,
            };

            let resp = self
                .http
                .post(&exchange_url)
                .json(&req)
                .send()
                .await
                .map_err(|e| format!("Ошибка обмена с {addr}: {e}"))?
                .error_for_status()
                .map_err(|e| format!("Устройство отклонило синхронизацию: {e}"))?
                .json::<StatsExchangeResponse>()
                .await
                .map_err(|e| format!("Некорректный пакет синхронизации: {e}"))?;

            if sync_stats {
                let (imported_now, max_remote_batch) = self
                    .storage
                    .import_play_events(&resp.events)
                    .map_err(|e| e.to_string())?;

                total_imported += imported_now;
                total_sent += out_len;
                last_sent_local_id = last_sent_local_id.max(batch_max_sent);
                if max_remote_batch > last_received_remote_id {
                    last_received_remote_id = max_remote_batch;
                }
            }

            if batch_idx == 0 {
                if local_prefs.sync_lyrics && resp.sync_prefs.sync_lyrics {
                    if let Some(ref remote_lyrics) = resp.lyrics_sync {
                        let local_lyrics = self.load_lyrics_sync_doc();
                        let (merged, changed) = merge_lyrics_sync_docs(&local_lyrics, remote_lyrics);
                        if changed {
                            let _ = self.storage.set_json(KV_LYRICS_SYNC, &merged);
                            lyrics_updated = true;
                        }
                    }
                }
                if local_prefs.sync_pins && resp.sync_prefs.sync_pins {
                    if let Some(ref remote_pins) = resp.pins_sync {
                        let local_pins = self.load_pins_sync_doc();
                        let (merged, changed) = merge_pins_sync_docs_for_peer(
                            &local_pins,
                            remote_pins,
                            is_mobile_platform(&resp.peer_platform),
                        );
                        if changed {
                            let _ = self.storage.set_json(KV_PINS_SYNC, &merged);
                            pins_updated = true;
                        }
                    }
                }
            }

            let no_more_outgoing = !sync_stats || out_len < SYNC_BATCH_LIMIT as usize;
            let no_more_incoming = !sync_stats
                || resp.events.len() < SYNC_BATCH_LIMIT as usize
                || last_received_remote_id >= resp.max_local_id;
            if no_more_outgoing && no_more_incoming {
                break;
            }
        }

        let updated = self
            .storage
            .upsert_sync_peer(
                &info.device_id,
                &info.device_name,
                &info.platform,
                addr,
                last_sent_local_id,
                last_received_remote_id,
                total_imported as i64,
                total_sent as i64,
            )
            .map_err(|e| e.to_string())?;

        let result = StatsSyncResultDto {
            peer_device_id: updated.peer_device_id,
            peer_name: updated.peer_name,
            address: addr.to_string(),
            imported_count: total_imported,
            sent_count: total_sent,
            synced_at: updated.last_sync_at,
        };

        let _ = app.emit("stats-sync:updated", &result);
        if lyrics_updated || pins_updated {
            let _ = app.emit(
                "app-sync:data-updated",
                AppSyncDataUpdatedEvent {
                    lyrics_updated,
                    pins_updated,
                },
            );
        }
        Ok(result)
    }

    pub async fn sync_all_peers(&self, app: &AppHandle) -> Result<Vec<StatsSyncResultDto>, String> {
        let mut addrs: Vec<String> = Vec::new();
        {
            let discovered = self.discovered_peers.read().await;
            for p in discovered.values() {
                if !p.address.is_empty() && !addrs.contains(&p.address) {
                    addrs.push(p.address.clone());
                }
            }
        }
        if let Ok(known) = self.storage.list_sync_peers() {
            for p in known {
                if !p.last_addr.is_empty() && !addrs.contains(&p.last_addr) {
                    addrs.push(p.last_addr);
                }
            }
        }

        let mut results = Vec::new();
        for addr in addrs {
            if let Ok(res) = self.sync_with_address(app, &addr).await {
                results.push(res);
            }
        }
        Ok(results)
    }
}

async fn handle_info(State(state): State<HttpSyncState>) -> Json<PeerInfoResponse> {
    let max_event_id = state.service.storage.get_max_play_event_id().unwrap_or(0);
    let account_hash = state.service.account_hash.read().await.clone();
    let sync_prefs = state.service.get_sync_preferences();
    Json(PeerInfoResponse {
        device_id: state.service.device_id.clone(),
        device_name: state.service.device_name.clone(),
        platform: state.service.platform.clone(),
        max_event_id,
        account_hash,
        sync_prefs,
    })
}

async fn handle_exchange(
    State(state): State<HttpSyncState>,
    Json(req): Json<StatsExchangeRequest>,
) -> Result<Json<StatsExchangeResponse>, (StatusCode, String)> {
    if req.from_device_id.is_empty() || req.from_device_id == state.service.device_id {
        return Err((StatusCode::BAD_REQUEST, "Invalid caller device id".to_string()));
    }

    let our_hash = state.service.account_hash.read().await.clone();
    if let (Some(ours), Some(theirs)) = (&our_hash, &req.account_hash) {
        if ours != theirs {
            return Err((
                StatusCode::FORBIDDEN,
                "Account mismatch between Genesis peers".to_string(),
            ));
        }
    }

    let local_prefs = state.service.get_sync_preferences();
    let sync_stats = local_prefs.sync_stats && req.sync_prefs.sync_stats;
    let sync_lyrics = local_prefs.sync_lyrics && req.sync_prefs.sync_lyrics;
    let sync_pins = local_prefs.sync_pins && req.sync_prefs.sync_pins;

    let caller_count = if sync_stats { req.events.len() as i64 } else { 0 };
    let (imported_count, max_received_from_caller_id) = if sync_stats {
        state
            .service
            .storage
            .import_play_events(&req.events)
            .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?
    } else {
        (0, req.last_known_remote_id)
    };

    let outgoing = if sync_stats {
        state
            .service
            .storage
            .export_play_events_since(req.last_known_remote_id, SYNC_BATCH_LIMIT)
            .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?
    } else {
        Vec::new()
    };

    let mut lyrics_updated = false;
    let lyrics_resp = if sync_lyrics {
        let local_lyrics = state.service.load_lyrics_sync_doc();
        let merged = if let Some(ref remote_lyrics) = req.lyrics_sync {
            let (m, changed) = merge_lyrics_sync_docs(&local_lyrics, remote_lyrics);
            if changed {
                let _ = state.service.storage.set_json(KV_LYRICS_SYNC, &m);
                lyrics_updated = true;
            }
            m
        } else {
            local_lyrics
        };
        Some(merged)
    } else {
        None
    };

    let mut pins_updated = false;
    let pins_resp = if sync_pins {
        let local_pins = state.service.load_pins_sync_doc();
        let merged = if let Some(ref remote_pins) = req.pins_sync {
            let (m, changed) = merge_pins_sync_docs_for_peer(
                &local_pins,
                remote_pins,
                is_mobile_platform(&req.from_platform),
            );
            if changed {
                let _ = state.service.storage.set_json(KV_PINS_SYNC, &m);
                pins_updated = true;
            }
            m
        } else {
            local_pins
        };
        Some(merged)
    } else {
        None
    };

    let max_local_id = state
        .service
        .storage
        .get_max_play_event_id()
        .unwrap_or(0);
    let sent_max_id = outgoing.last().map(|e| e.id).unwrap_or(req.last_known_remote_id);

    let _ = state.service.storage.upsert_sync_peer(
        &req.from_device_id,
        &req.from_name,
        &req.from_platform,
        &req.from_address,
        sent_max_id,
        max_received_from_caller_id,
        imported_count as i64,
        outgoing.len() as i64,
    );

    if imported_count > 0 || caller_count > 0 || lyrics_updated || pins_updated {
        let _ = state.app.emit(
            "stats-sync:updated",
            StatsSyncResultDto {
                peer_device_id: req.from_device_id,
                peer_name: req.from_name,
                address: req.from_address,
                imported_count,
                sent_count: outgoing.len(),
                synced_at: now_unix(),
            },
        );
    }

    if lyrics_updated || pins_updated {
        let _ = state.app.emit(
            "app-sync:data-updated",
            AppSyncDataUpdatedEvent {
                lyrics_updated,
                pins_updated,
            },
        );
    }

    Ok(Json(StatsExchangeResponse {
        peer_device_id: state.service.device_id.clone(),
        peer_name: state.service.device_name.clone(),
        peer_platform: state.service.platform.clone(),
        imported_count,
        max_received_from_caller_id,
        max_local_id,
        events: outgoing,
        sync_prefs: local_prefs,
        lyrics_sync: lyrics_resp,
        pins_sync: pins_resp,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn sync_preferences_default_only_stats_enabled() {
        let prefs = SyncPreferencesDto::default();
        assert!(prefs.sync_stats);
        assert!(!prefs.sync_lyrics);
        assert!(!prefs.sync_pins);
    }

    #[test]
    fn lyrics_sync_merges_per_track_with_tombstone_support() {
        let mut local = LyricsOverridesSyncDoc::default();
        local.entries.insert(
            "100".to_string(),
            SyncedLyricsEntry {
                value: Some(json!({ "offsetSec": 1.2 })),
                updated_at_ms: 2000,
            },
        );
        local.entries.insert(
            "200".to_string(),
            SyncedLyricsEntry {
                value: Some(json!({ "offsetSec": -0.5 })),
                updated_at_ms: 1000,
            },
        );

        let mut remote = LyricsOverridesSyncDoc::default();
        remote.entries.insert(
            "100".to_string(),
            SyncedLyricsEntry {
                value: Some(json!({ "offsetSec": 0.4 })),
                updated_at_ms: 1500, // older than local
            },
        );
        remote.entries.insert(
            "200".to_string(),
            SyncedLyricsEntry {
                value: None, // newer reset tombstone
                updated_at_ms: 3000,
            },
        );
        remote.entries.insert(
            "300".to_string(),
            SyncedLyricsEntry {
                value: Some(json!({ "providerId": "lrcmux" })),
                updated_at_ms: 2500,
            },
        );

        let (merged, changed) = merge_lyrics_sync_docs(&local, &remote);
        assert!(changed);
        assert_eq!(
            merged.entries.get("100").unwrap().value,
            Some(json!({ "offsetSec": 1.2 }))
        );
        assert_eq!(merged.entries.get("200").unwrap().value, None);
        assert_eq!(merged.entries.get("200").unwrap().updated_at_ms, 3000);
        assert_eq!(
            merged.entries.get("300").unwrap().value,
            Some(json!({ "providerId": "lrcmux" }))
        );
    }

    #[test]
    fn pins_sync_uses_last_write_wins() {
        let local = PinsSyncDoc {
            items: vec![json!({ "id": "pl:1:1" })],
            updated_at_ms: 1000,
        };
        let older_remote = PinsSyncDoc {
            items: vec![json!({ "id": "artist:2" })],
            updated_at_ms: 900,
        };
        let (merged_older, changed_older) = merge_pins_sync_docs(&local, &older_remote);
        assert!(!changed_older);
        assert_eq!(merged_older.items, local.items);

        let newer_remote = PinsSyncDoc {
            items: vec![json!({ "id": "artist:2" }), json!({ "id": "pl:1:1" })],
            updated_at_ms: 2000,
        };
        let (merged_newer, changed_newer) = merge_pins_sync_docs(&local, &newer_remote);
        assert!(changed_newer);
        assert_eq!(merged_newer.items, newer_remote.items);
        assert_eq!(merged_newer.updated_at_ms, 2000);
    }

    #[test]
    fn pins_sync_preserves_local_sections_from_mobile_peer() {
        let local = PinsSyncDoc {
            items: vec![
                json!({ "kind": "section", "id": "sec:likes", "section": "likes" }),
                json!({ "kind": "playlist", "id": "pl:1:1" }),
            ],
            updated_at_ms: 1000,
        };
        let remote_missing_section = PinsSyncDoc {
            items: vec![json!({ "kind": "playlist", "id": "pl:1:2" })],
            updated_at_ms: 2000,
        };

        let (merged_mobile, changed_mobile) =
            merge_pins_sync_docs_for_peer(&local, &remote_missing_section, true);
        assert!(changed_mobile);
        assert_eq!(
            merged_mobile.items,
            vec![
                json!({ "kind": "section", "id": "sec:likes", "section": "likes" }),
                json!({ "kind": "playlist", "id": "pl:1:2" }),
            ]
        );
        assert_eq!(merged_mobile.updated_at_ms, 2001);

        let remote_with_section = PinsSyncDoc {
            items: vec![
                json!({ "kind": "playlist", "id": "pl:1:2" }),
                json!({ "kind": "section", "id": "sec:likes", "section": "likes" }),
            ],
            updated_at_ms: 2500,
        };
        let (merged_same, changed_same) =
            merge_pins_sync_docs_for_peer(&local, &remote_with_section, true);
        assert!(changed_same);
        assert_eq!(merged_same.items, remote_with_section.items);
        assert_eq!(merged_same.updated_at_ms, 2500);

        let (merged_desktop, changed_desktop) =
            merge_pins_sync_docs_for_peer(&local, &remote_missing_section, false);
        assert!(changed_desktop);
        assert_eq!(merged_desktop.items, remote_missing_section.items);
        assert_eq!(merged_desktop.updated_at_ms, 2000);
    }
}
