use std::collections::{HashMap, HashSet};
use std::net::{Ipv4Addr, SocketAddr, SocketAddrV4};
use std::sync::atomic::{AtomicI64, AtomicU64, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use rustls::client::danger::{HandshakeSignatureValid, ServerCertVerified, ServerCertVerifier};
use rustls::pki_types::{CertificateDer, ServerName, UnixTime};
use rustls::{DigitallySignedStruct, SignatureScheme};
use serde_json::{json, Value};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpStream, UdpSocket};
use tokio::sync::{mpsc, watch, Mutex, Notify, RwLock};
use tokio_rustls::TlsConnector;
use ym_api::YmClient;
use ym_stream::{content_type_for_codec, StreamProxyHandle};
use ym_ynison::{
    next_index_on_finish, normalize_repeat_mode, YnisonDeviceDto, YnisonPlayerStateDto,
    YnisonRemoteCommand,
};

const SSDP_MULTICAST_ADDR: &str = "239.255.255.250:1900";
const MDNS_MULTICAST_ADDR: &str = "224.0.0.251:5353";
const CHROMECAST_DEFAULT_MEDIA_APP: &str = "CC1AD845";
const SENDER_ID: &str = "sender-0";
const RECEIVER_ID: &str = "receiver-0";

const NS_CONNECTION: &str = "urn:x-cast:com.google.cast.tp.connection";
const NS_HEARTBEAT: &str = "urn:x-cast:com.google.cast.tp.heartbeat";
const NS_RECEIVER: &str = "urn:x-cast:com.google.cast.receiver";
const NS_MEDIA: &str = "urn:x-cast:com.google.cast.media";

const DLNA_FEATURES: &str =
    "DLNA.ORG_OP=01;DLNA.ORG_CI=0;DLNA.ORG_FLAGS=01700000000000000000000000000000";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CastProtocol {
    Dlna,
    Chromecast,
}

#[derive(Debug, Clone)]
pub struct CastDevice {
    pub id: String,
    pub protocol: CastProtocol,
    pub friendly_name: String,
    pub model_name: String,
    pub host_ip: String,
    pub port: u16,
    pub av_transport_url: Option<String>,
    pub rendering_control_url: Option<String>,
    pub volume: f64,
    pub is_playing: bool,
    pub track_ids: Vec<String>,
    pub current_index: i64,
    pub entity_id: String,
    pub entity_type: String,
    pub repeat_mode: String,
    pub duration_ms: i64,
    pub progress_ms: i64,
    pub last_poll_ms: i64,
    pub status_timestamp_ms: i64,
    pub queue_timestamp_ms: i64,
    pub volume_timestamp_ms: i64,
}

#[derive(Debug, Clone)]
struct TrackMeta {
    title: String,
    artist: String,
    album: String,
    duration_ms: i64,
    cover_url: Option<String>,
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

fn build_cast_tls_config() -> Result<Arc<rustls::ClientConfig>, String> {
    let provider = Arc::new(rustls::crypto::ring::default_provider());
    let cfg = rustls::ClientConfig::builder_with_provider(provider)
        .with_safe_default_protocol_versions()
        .map_err(|e| format!("Cast TLS versions error: {e}"))?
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

fn sanitize_device_suffix(raw: &str) -> String {
    let cleaned: String = raw
        .trim()
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect();
    if cleaned.is_empty() {
        "unknown".to_string()
    } else {
        cleaned
    }
}

fn local_ip_for_target(target_ip: &str) -> Option<String> {
    let parsed: Ipv4Addr = target_ip.parse().ok()?;
    let sock = std::net::UdpSocket::bind("0.0.0.0:0").ok()?;
    sock.connect(SocketAddr::V4(SocketAddrV4::new(parsed, 80)))
        .ok()?;
    match sock.local_addr().ok()? {
        SocketAddr::V4(v4) => Some(v4.ip().to_string()),
        SocketAddr::V6(_) => None,
    }
}

// ---------------------------------------------------------------------------
// CastV2 TLS Session
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, PartialEq, Eq)]
struct CastMessage {
    protocol_version: u32,
    source_id: String,
    destination_id: String,
    namespace: String,
    payload_type: u32,
    payload_utf8: Option<String>,
}

fn encode_varint(mut v: u64, out: &mut Vec<u8>) {
    loop {
        let mut byte = (v & 0x7F) as u8;
        v >>= 7;
        if v != 0 {
            byte |= 0x80;
        }
        out.push(byte);
        if v == 0 {
            break;
        }
    }
}

fn decode_varint(buf: &[u8], pos: &mut usize) -> Option<u64> {
    let mut res = 0u64;
    let mut shift = 0u32;
    while *pos < buf.len() && shift < 64 {
        let b = buf[*pos];
        *pos += 1;
        res |= u64::from(b & 0x7F) << shift;
        if (b & 0x80) == 0 {
            return Some(res);
        }
        shift += 7;
    }
    None
}

fn encode_cast_string_field(field_num: u8, s: &str, out: &mut Vec<u8>) {
    let tag = u64::from((field_num << 3) | 2);
    encode_varint(tag, out);
    encode_varint(s.len() as u64, out);
    out.extend_from_slice(s.as_bytes());
}

fn encode_cast_message(msg: &CastMessage) -> Vec<u8> {
    let mut body = Vec::with_capacity(128);
    // field 1: protocol_version (varint)
    encode_varint((1 << 3) | 0, &mut body);
    encode_varint(u64::from(msg.protocol_version), &mut body);
    // field 2: source_id
    encode_cast_string_field(2, &msg.source_id, &mut body);
    // field 3: destination_id
    encode_cast_string_field(3, &msg.destination_id, &mut body);
    // field 4: namespace
    encode_cast_string_field(4, &msg.namespace, &mut body);
    // field 5: payload_type (varint)
    encode_varint((5 << 3) | 0, &mut body);
    encode_varint(u64::from(msg.payload_type), &mut body);
    // field 6: payload_utf8
    if let Some(ref payload) = msg.payload_utf8 {
        encode_cast_string_field(6, payload, &mut body);
    }

    let mut frame = Vec::with_capacity(4 + body.len());
    frame.extend_from_slice(&(body.len() as u32).to_be_bytes());
    frame.extend_from_slice(&body);
    frame
}

fn decode_cast_message(buf: &[u8]) -> Result<CastMessage, String> {
    let mut pos = 0usize;
    let mut protocol_version = 0u32;
    let mut source_id = String::new();
    let mut destination_id = String::new();
    let mut namespace = String::new();
    let mut payload_type = 0u32;
    let mut payload_utf8 = None;

    while pos < buf.len() {
        let tag = decode_varint(buf, &mut pos)
            .ok_or_else(|| "Truncated CastMessage field tag".to_string())?;
        let field_num = tag >> 3;
        let wire_type = tag & 0x07;
        match wire_type {
            0 => {
                let v = decode_varint(buf, &mut pos)
                    .ok_or_else(|| "Truncated CastMessage varint".to_string())?;
                match field_num {
                    1 => protocol_version = v as u32,
                    5 => payload_type = v as u32,
                    _ => {}
                }
            }
            2 => {
                let len = decode_varint(buf, &mut pos)
                    .ok_or_else(|| "Truncated CastMessage length".to_string())?
                    as usize;
                if pos + len > buf.len() {
                    return Err("CastMessage length out of bounds".to_string());
                }
                let slice = &buf[pos..pos + len];
                pos += len;
                let text = String::from_utf8_lossy(slice).into_owned();
                match field_num {
                    2 => source_id = text,
                    3 => destination_id = text,
                    4 => namespace = text,
                    6 => payload_utf8 = Some(text),
                    _ => {}
                }
            }
            5 => {
                if pos + 4 > buf.len() {
                    return Err("CastMessage fixed32 out of bounds".to_string());
                }
                pos += 4;
            }
            1 => {
                if pos + 8 > buf.len() {
                    return Err("CastMessage fixed64 out of bounds".to_string());
                }
                pos += 8;
            }
            other => {
                return Err(format!("Unsupported CastMessage wire type {other}"));
            }
        }
    }

    Ok(CastMessage {
        protocol_version,
        source_id,
        destination_id,
        namespace,
        payload_type,
        payload_utf8,
    })
}

#[derive(Debug, Default)]
struct CastSessionShared {
    connected: bool,
    transport_id: Option<String>,
    connected_transports: HashSet<String>,
    media_session_id: Option<i64>,
    player_state: String,
    idle_reason: Option<String>,
    current_time_sec: f64,
    duration_sec: f64,
    volume: f64,
    last_media_update_ms: i64,
    track_finished: bool,
    status_seq: u64,
}

struct ChromecastSession {
    device_id: String,
    host_ip: String,
    port: u16,
    out_tx: mpsc::UnboundedSender<CastMessage>,
    shared: Arc<RwLock<CastSessionShared>>,
    notify: Arc<Notify>,
    status_seq_tx: watch::Sender<u64>,
    req_seq: AtomicU64,
}

impl ChromecastSession {
    async fn connect(device_id: String, host_ip: String, port: u16) -> Result<Arc<Self>, String> {
        let tls_cfg = build_cast_tls_config()?;
        let connector = TlsConnector::from(tls_cfg);
        let addr = format!("{host_ip}:{port}");
        let tcp = tokio::time::timeout(Duration::from_secs(4), TcpStream::connect(&addr))
            .await
            .map_err(|_| format!("Chromecast TCP timeout ({addr})"))?
            .map_err(|e| format!("Chromecast TCP error ({addr}): {e}"))?;
        let server_name = ServerName::try_from(host_ip.clone())
            .or_else(|_| ServerName::try_from("chromecast.local".to_string()))
            .map_err(|e| format!("Invalid Cast server name: {e}"))?;
        let tls = tokio::time::timeout(Duration::from_secs(4), connector.connect(server_name, tcp))
            .await
            .map_err(|_| "Chromecast TLS handshake timeout".to_string())?
            .map_err(|e| format!("Chromecast TLS error: {e}"))?;

        let (mut reader, mut writer) = tokio::io::split(tls);
        let (out_tx, mut out_rx) = mpsc::unbounded_channel::<CastMessage>();
        let shared = Arc::new(RwLock::new(CastSessionShared {
            connected: true,
            volume: 1.0,
            ..Default::default()
        }));
        let notify = Arc::new(Notify::new());
        let (status_seq_tx, _) = watch::channel(0u64);

        let writer_shared = Arc::clone(&shared);
        let writer_tx = out_tx.clone();
        tokio::spawn(async move {
            let mut ping_interval = tokio::time::interval(Duration::from_secs(5));
            loop {
                tokio::select! {
                    msg_opt = out_rx.recv() => {
                        let Some(msg) = msg_opt else { break; };
                        let encoded = encode_cast_message(&msg);
                        if writer.write_all(&encoded).await.is_err() || writer.flush().await.is_err() {
                            break;
                        }
                    }
                    _ = ping_interval.tick() => {
                        let _ = writer_tx.send(CastMessage {
                            protocol_version: 0,
                            source_id: SENDER_ID.to_string(),
                            destination_id: RECEIVER_ID.to_string(),
                            namespace: NS_HEARTBEAT.to_string(),
                            payload_type: 0,
                            payload_utf8: Some(r#"{"type":"PING"}"#.to_string()),
                        });
                    }
                }
            }
            writer_shared.write().await.connected = false;
        });

        let reader_shared = Arc::clone(&shared);
        let reader_notify = Arc::clone(&notify);
        let reader_status_tx = status_seq_tx.clone();
        let reader_tx = out_tx.clone();
        tokio::spawn(async move {
            let mut len_buf = [0u8; 4];
            loop {
                if reader.read_exact(&mut len_buf).await.is_err() {
                    break;
                }
                let frame_len = u32::from_be_bytes(len_buf) as usize;
                if frame_len == 0 || frame_len > 1024 * 1024 {
                    break;
                }
                let mut payload = vec![0u8; frame_len];
                if reader.read_exact(&mut payload).await.is_err() {
                    break;
                }
                let Ok(msg) = decode_cast_message(&payload) else {
                    continue;
                };
                if msg.namespace == NS_HEARTBEAT {
                    if let Some(ref text) = msg.payload_utf8 {
                        if text.contains("PING") {
                            let _ = reader_tx.send(CastMessage {
                                protocol_version: 0,
                                source_id: SENDER_ID.to_string(),
                                destination_id: msg.source_id,
                                namespace: NS_HEARTBEAT.to_string(),
                                payload_type: 0,
                                payload_utf8: Some(r#"{"type":"PONG"}"#.to_string()),
                            });
                        }
                    }
                    continue;
                }

                let Some(ref text) = msg.payload_utf8 else {
                    continue;
                };
                let Ok(val) = serde_json::from_str::<Value>(text) else {
                    continue;
                };
                let msg_type = val.get("type").and_then(|v| v.as_str()).unwrap_or("");
                if msg.namespace == NS_RECEIVER && msg_type == "RECEIVER_STATUS" {
                    let mut st = reader_shared.write().await;
                    if let Some(vol) = val.pointer("/status/volume/level").and_then(|v| v.as_f64()) {
                        st.volume = vol.clamp(0.0, 1.0);
                    }
                    let mut found_transport = None;
                    if let Some(apps) = val.pointer("/status/applications").and_then(|v| v.as_array()) {
                        for app in apps {
                            let app_id = app.get("appId").and_then(|v| v.as_str()).unwrap_or("");
                            if app_id == CHROMECAST_DEFAULT_MEDIA_APP {
                                if let Some(tid) = app.get("transportId").and_then(|v| v.as_str()) {
                                    found_transport = Some(tid.to_string());
                                    break;
                                }
                            }
                        }
                    }
                    st.transport_id = found_transport;
                    drop(st);
                    reader_notify.notify_waiters();
                } else if msg.namespace == NS_MEDIA && msg_type == "MEDIA_STATUS" {
                    let mut st = reader_shared.write().await;
                    if let Some(status) = val
                        .get("status")
                        .and_then(|v| v.as_array())
                        .and_then(|arr| arr.first())
                    {
                        if let Some(msid) = status.get("mediaSessionId").and_then(|v| v.as_i64()) {
                            st.media_session_id = Some(msid);
                        }
                        if let Some(ps) = status.get("playerState").and_then(|v| v.as_str()) {
                            st.player_state = ps.to_string();
                        }
                        let idle_reason = status
                            .get("idleReason")
                            .and_then(|v| v.as_str())
                            .map(ToString::to_string);
                        if st.player_state == "IDLE" && idle_reason.as_deref() == Some("FINISHED") {
                            st.track_finished = true;
                        }
                        st.idle_reason = idle_reason;
                        if let Some(ct) = status.get("currentTime").and_then(|v| v.as_f64()) {
                            st.current_time_sec = ct.max(0.0);
                        }
                        if let Some(dur) = status.pointer("/media/duration").and_then(|v| v.as_f64())
                        {
                            st.duration_sec = dur.max(0.0);
                        }
                        st.last_media_update_ms = now_ms();
                    }
                    st.status_seq = st.status_seq.saturating_add(1);
                    let new_seq = st.status_seq;
                    drop(st);
                    let _ = reader_status_tx.send_replace(new_seq);
                    reader_notify.notify_waiters();
                }
            }
            reader_shared.write().await.connected = false;
            reader_notify.notify_waiters();
        });

        let session = Arc::new(Self {
            device_id,
            host_ip,
            port,
            out_tx,
            shared,
            notify,
            status_seq_tx,
            req_seq: AtomicU64::new(1),
        });

        session.send_connect(RECEIVER_ID)?;
        session.send_json(
            RECEIVER_ID,
            NS_RECEIVER,
            json!({ "type": "GET_STATUS", "requestId": session.next_req_id() }),
        )?;
        Ok(session)
    }

    fn next_req_id(&self) -> u64 {
        self.req_seq.fetch_add(1, Ordering::Relaxed)
    }

    async fn is_alive(&self) -> bool {
        self.shared.read().await.connected
    }

    fn send_connect(&self, dest: &str) -> Result<(), String> {
        self.send_json(
            dest,
            NS_CONNECTION,
            json!({
                "type": "CONNECT",
                "origin": {}
            }),
        )
    }

    fn send_json(&self, dest: &str, ns: &str, payload: Value) -> Result<(), String> {
        let text = serde_json::to_string(&payload).map_err(|e| e.to_string())?;
        self.out_tx
            .send(CastMessage {
                protocol_version: 0,
                source_id: SENDER_ID.to_string(),
                destination_id: dest.to_string(),
                namespace: ns.to_string(),
                payload_type: 0,
                payload_utf8: Some(text),
            })
            .map_err(|_| "Chromecast connection closed".to_string())
    }

    async fn ensure_media_transport(&self) -> Result<String, String> {
        if let Some(tid) = self.shared.read().await.transport_id.clone() {
            self.ensure_transport_connected(&tid).await?;
            return Ok(tid);
        }

        self.send_json(
            RECEIVER_ID,
            NS_RECEIVER,
            json!({
                "type": "LAUNCH",
                "appId": CHROMECAST_DEFAULT_MEDIA_APP,
                "requestId": self.next_req_id()
            }),
        )?;

        let deadline = Instant::now() + Duration::from_secs(8);
        loop {
            {
                let guard = self.shared.read().await;
                if !guard.connected {
                    return Err("Chromecast disconnected during app launch".to_string());
                }
                if let Some(ref tid) = guard.transport_id {
                    let tid_cloned = tid.clone();
                    drop(guard);
                    self.ensure_transport_connected(&tid_cloned).await?;
                    return Ok(tid_cloned);
                }
            }
            let remaining = deadline.saturating_duration_since(Instant::now());
            if remaining.is_zero() {
                return Err("Timed out waiting for Chromecast media receiver".to_string());
            }
            let _ = tokio::time::timeout(remaining, self.notify.notified()).await;
        }
    }

    async fn ensure_transport_connected(&self, tid: &str) -> Result<(), String> {
        let mut st = self.shared.write().await;
        if !st.connected_transports.contains(tid) {
            self.send_connect(tid)?;
            st.connected_transports.insert(tid.to_string());
        }
        Ok(())
    }

    async fn load_media(
        &self,
        stream_url: &str,
        content_type: &str,
        meta: &TrackMeta,
        paused: bool,
        start_sec: f64,
    ) -> Result<(), String> {
        let tid = self.ensure_media_transport().await?;
        {
            let mut st = self.shared.write().await;
            st.track_finished = false;
            st.media_session_id = None;
            st.current_time_sec = start_sec;
            if meta.duration_ms > 0 {
                st.duration_sec = meta.duration_ms as f64 / 1000.0;
            }
        }
        let mut metadata = json!({
            "metadataType": 3,
            "title": meta.title,
            "artist": meta.artist,
            "albumName": meta.album,
        });
        if let Some(ref cover) = meta.cover_url {
            metadata["images"] = json!([{ "url": cover }]);
        }
        let media = json!({
            "contentId": stream_url,
            "contentType": content_type,
            "streamType": "BUFFERED",
            "duration": if meta.duration_ms > 0 { Value::from(meta.duration_ms as f64 / 1000.0) } else { Value::Null },
            "metadata": metadata,
        });
        self.send_json(
            &tid,
            NS_MEDIA,
            json!({
                "type": "LOAD",
                "requestId": self.next_req_id(),
                "media": media,
                "autoplay": !paused,
                "currentTime": start_sec.max(0.0),
            }),
        )
    }

    async fn set_playing(&self, paused: bool) -> Result<(), String> {
        let (tid, msid) = {
            let st = self.shared.read().await;
            (st.transport_id.clone(), st.media_session_id)
        };
        let tid = tid.ok_or_else(|| "Chromecast receiver not active".to_string())?;
        let msid = msid.ok_or_else(|| "No active Chromecast media session".to_string())?;
        self.ensure_transport_connected(&tid).await?;
        self.send_json(
            &tid,
            NS_MEDIA,
            json!({
                "type": if paused { "PAUSE" } else { "PLAY" },
                "mediaSessionId": msid,
                "requestId": self.next_req_id(),
            }),
        )
    }

    async fn seek(&self, sec: f64) -> Result<(), String> {
        let (tid, msid) = {
            let st = self.shared.read().await;
            (st.transport_id.clone(), st.media_session_id)
        };
        let tid = tid.ok_or_else(|| "Chromecast receiver not active".to_string())?;
        let msid = msid.ok_or_else(|| "No active Chromecast media session".to_string())?;
        self.ensure_transport_connected(&tid).await?;
        self.send_json(
            &tid,
            NS_MEDIA,
            json!({
                "type": "SEEK",
                "mediaSessionId": msid,
                "currentTime": sec.max(0.0),
                "requestId": self.next_req_id(),
            }),
        )
    }

    async fn set_volume(&self, volume: f64) -> Result<(), String> {
        let level = volume.clamp(0.0, 1.0);
        self.send_json(
            RECEIVER_ID,
            NS_RECEIVER,
            json!({
                "type": "SET_VOLUME",
                "requestId": self.next_req_id(),
                "volume": { "level": level }
            }),
        )
    }

    async fn stop(&self) {
        let (tid, msid) = {
            let st = self.shared.read().await;
            (st.transport_id.clone(), st.media_session_id)
        };
        if let (Some(tid), Some(msid)) = (tid, msid) {
            let _ = self.send_json(
                &tid,
                NS_MEDIA,
                json!({
                    "type": "STOP",
                    "mediaSessionId": msid,
                    "requestId": self.next_req_id(),
                }),
            );
        }
    }

    async fn request_status(&self) {
        let tid = self.shared.read().await.transport_id.clone();
        let Some(tid) = tid else {
            return;
        };
        let mut rx = self.status_seq_tx.subscribe();
        let prev_seq = *rx.borrow_and_update();
        if self
            .send_json(
                &tid,
                NS_MEDIA,
                json!({
                    "type": "GET_STATUS",
                    "requestId": self.next_req_id(),
                }),
            )
            .is_err()
        {
            return;
        }
        let deadline = tokio::time::Instant::now() + Duration::from_millis(600);
        loop {
            if *rx.borrow() > prev_seq || !self.is_alive().await {
                break;
            }
            let remaining = deadline.saturating_duration_since(tokio::time::Instant::now());
            if remaining.is_zero() {
                break;
            }
            if tokio::time::timeout(remaining, rx.changed()).await.is_err() {
                break;
            }
        }
    }
}

// ---------------------------------------------------------------------------
// CastManager
// ---------------------------------------------------------------------------

const CAST_DISCOVERY_COOLDOWN: Duration = Duration::from_secs(5);

pub(crate) fn should_cast_seek(current_progress_ms: i64, target_progress_ms: i64) -> bool {
    (current_progress_ms - target_progress_ms).abs() > 250
}

pub struct CastManager {
    http: reqwest::Client,
    devices: RwLock<Vec<CastDevice>>,
    active_device_id: RwLock<Option<String>>,
    cast_session: Mutex<Option<Arc<ChromecastSession>>>,
    connect_lock: Mutex<()>,
    poll_lock: Mutex<()>,
    discover_lock: Mutex<()>,
    last_discover_at: RwLock<Option<Instant>>,
    last_timestamp_ms: AtomicI64,
}

impl CastManager {
    pub fn new() -> Arc<Self> {
        let http = reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(2))
            .timeout(Duration::from_secs(4))
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());
        Arc::new(Self {
            http,
            devices: RwLock::new(Vec::new()),
            active_device_id: RwLock::new(None),
            cast_session: Mutex::new(None),
            connect_lock: Mutex::new(()),
            poll_lock: Mutex::new(()),
            discover_lock: Mutex::new(()),
            last_discover_at: RwLock::new(None),
            last_timestamp_ms: AtomicI64::new(0),
        })
    }

    fn next_timestamp_ms(&self) -> i64 {
        let now = now_ms();
        let mut prev = self.last_timestamp_ms.load(Ordering::SeqCst);
        loop {
            let next = now.max(prev + 1);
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

    pub async fn discover(&self) -> usize {
        let _flight = self.discover_lock.lock().await;
        if let Some(last) = *self.last_discover_at.read().await {
            if last.elapsed() < CAST_DISCOVERY_COOLDOWN {
                return self.devices.read().await.len();
            }
        }

        let (dlna_devs, cc_devs) = tokio::join!(
            discover_dlna_devices(&self.http),
            discover_chromecast_devices()
        );

        let mut merged = Vec::with_capacity(dlna_devs.len() + cc_devs.len());
        let existing = self.devices.read().await;
        for mut dev in dlna_devs.into_iter().chain(cc_devs.into_iter()) {
            if let Some(prev) = existing.iter().find(|d| d.id == dev.id) {
                dev.volume = prev.volume;
                dev.is_playing = prev.is_playing;
                dev.track_ids = prev.track_ids.clone();
                dev.current_index = prev.current_index;
                dev.entity_id = prev.entity_id.clone();
                dev.entity_type = prev.entity_type.clone();
                dev.repeat_mode = prev.repeat_mode.clone();
                dev.duration_ms = prev.duration_ms;
                dev.progress_ms = prev.progress_ms;
                dev.last_poll_ms = prev.last_poll_ms;
                dev.status_timestamp_ms = prev.status_timestamp_ms;
                dev.queue_timestamp_ms = prev.queue_timestamp_ms;
                dev.volume_timestamp_ms = prev.volume_timestamp_ms;
            }
            merged.push(dev);
        }
        drop(existing);

        let count = merged.len();
        *self.devices.write().await = merged;
        *self.last_discover_at.write().await = Some(Instant::now());
        count
    }

    pub async fn to_ynison_devices(&self) -> Vec<YnisonDeviceDto> {
        let active_id = self.active_device_id.read().await.clone();
        let devs = self.devices.read().await;
        devs.iter()
            .map(|d| {
                let (device_type, raw_device_type, app_name) = match d.protocol {
                    CastProtocol::Dlna => (
                        "dlna".to_string(),
                        "DLNA".to_string(),
                        "DLNA".to_string(),
                    ),
                    CastProtocol::Chromecast => (
                        "chromecast".to_string(),
                        "CHROMECAST".to_string(),
                        "Chromecast".to_string(),
                    ),
                };
                YnisonDeviceDto {
                    device_id: d.id.clone(),
                    title: d.friendly_name.clone(),
                    device_type,
                    app_name,
                    is_current: false,
                    is_active: active_id.as_deref() == Some(d.id.as_str()),
                    can_be_player: true,
                    can_be_remote_controller: false,
                    volume: d.volume,
                    is_offline: false,
                    volume_timestamp_ms: d.volume_timestamp_ms,
                    volume_from_device_id: None,
                    raw_device_type,
                }
            })
            .collect()
    }

    pub async fn active_device_id(&self) -> Option<String> {
        self.active_device_id.read().await.clone()
    }

    pub async fn set_active_device(&self, id: Option<String>) {
        let prev = {
            let mut active_guard = self.active_device_id.write().await;
            if *active_guard == id {
                return;
            }
            let prev = active_guard.clone();
            *active_guard = id;
            prev
        };
        if let Some(prev_id) = prev {
            self.stop_device(&prev_id).await;
        }
    }

    pub async fn yield_active_device(&self) -> Option<String> {
        self.active_device_id.write().await.take()
    }

    pub async fn stop_device_if_inactive(&self, device_id: &str) {
        if self.active_device_id.read().await.as_deref() == Some(device_id) {
            return;
        }
        self.stop_device(device_id).await;
    }

    pub async fn clear(&self) {
        self.set_active_device(None).await;
        let sess_opt = self.cast_session.lock().await.take();
        if let Some(sess) = sess_opt {
            sess.stop().await;
        }
        self.devices.write().await.clear();
        *self.last_discover_at.write().await = None;
    }

    async fn stop_device(&self, device_id: &str) {
        let dev = self
            .devices
            .read()
            .await
            .iter()
            .find(|d| d.id == device_id)
            .cloned();
        let Some(dev) = dev else {
            return;
        };
        match dev.protocol {
            CastProtocol::Dlna => {
                if let Some(ref url) = dev.av_transport_url {
                    let _ = dlna_stop(&self.http, url).await;
                }
            }
            CastProtocol::Chromecast => {
                let sess_opt = self.cast_session.lock().await.take();
                if let Some(sess) = sess_opt {
                    sess.stop().await;
                }
            }
        }
        if let Some(d) = self
            .devices
            .write()
            .await
            .iter_mut()
            .find(|d| d.id == device_id)
        {
            d.is_playing = false;
            d.status_timestamp_ms = self.next_timestamp_ms();
        }
    }

    pub async fn active_player_state(&self) -> Option<YnisonPlayerStateDto> {
        let active_id = self.active_device_id.read().await.clone()?;
        let devs = self.devices.read().await;
        let dev = devs.iter().find(|d| d.id == active_id)?;
        let idx = dev.current_index.max(0) as usize;
        let track_id = dev.track_ids.get(idx).cloned();
        let fallback_ts = self.next_timestamp_ms();
        let status_ts = if dev.status_timestamp_ms > 0 {
            dev.status_timestamp_ms
        } else {
            fallback_ts
        };
        let queue_ts = if dev.queue_timestamp_ms > 0 {
            dev.queue_timestamp_ms
        } else {
            fallback_ts
        };
        let ts = status_ts.max(queue_ts);
        Some(YnisonPlayerStateDto {
            track_id,
            duration_ms: dev.duration_ms,
            progress_ms: dev.progress_ms,
            paused: !dev.is_playing,
            playback_speed: 1.0,
            entity_id: dev.entity_id.clone(),
            entity_type: dev.entity_type.clone(),
            current_index: dev.current_index,
            track_ids: dev.track_ids.clone(),
            repeat_mode: dev.repeat_mode.clone(),
            timestamp_ms: ts,
            from_device_id: Some(dev.id.clone()),
            status_timestamp_ms: status_ts,
            queue_timestamp_ms: queue_ts,
            volume_timestamp_ms: dev.volume_timestamp_ms,
            status_device_id: Some(dev.id.clone()),
            queue_device_id: Some(dev.id.clone()),
        })
    }

    async fn get_or_connect_chromecast(&self, dev: &CastDevice) -> Result<Arc<ChromecastSession>, String> {
        {
            let existing = self.cast_session.lock().await.clone();
            if let Some(sess) = existing {
                if sess.device_id == dev.id
                    && sess.host_ip == dev.host_ip
                    && sess.port == dev.port
                    && sess.is_alive().await
                {
                    return Ok(sess);
                }
            }
        }
        let _connect_guard = self.connect_lock.lock().await;
        {
            let existing = self.cast_session.lock().await.clone();
            if let Some(sess) = existing {
                if sess.device_id == dev.id
                    && sess.host_ip == dev.host_ip
                    && sess.port == dev.port
                    && sess.is_alive().await
                {
                    return Ok(sess);
                }
            }
        }
        let session =
            ChromecastSession::connect(dev.id.clone(), dev.host_ip.clone(), dev.port).await?;
        *self.cast_session.lock().await = Some(Arc::clone(&session));
        Ok(session)
    }

    pub async fn handle_remote_command(
        &self,
        stream_proxy: &StreamProxyHandle,
        ym_client: &Arc<RwLock<YmClient>>,
        cmd: &YnisonRemoteCommand,
    ) -> Result<(), String> {
        match cmd {
            YnisonRemoteCommand::SetVolume { device_id, volume } => {
                let clamped = volume.clamp(0.0, 1.0);
                let dev = self
                    .devices
                    .read()
                    .await
                    .iter()
                    .find(|d| d.id == *device_id)
                    .cloned()
                    .ok_or_else(|| format!("Устройство не найдено: {device_id}"))?;
                match dev.protocol {
                    CastProtocol::Dlna => {
                        if let Some(ref rc_url) = dev.rendering_control_url {
                            dlna_set_volume(&self.http, rc_url, clamped).await?;
                        }
                    }
                    CastProtocol::Chromecast => {
                        let sess = self.get_or_connect_chromecast(&dev).await?;
                        sess.set_volume(clamped).await?;
                    }
                }
                if let Some(d) = self
                    .devices
                    .write()
                    .await
                    .iter_mut()
                    .find(|d| d.id == *device_id)
                {
                    d.volume = clamped;
                    d.volume_timestamp_ms = self.next_timestamp_ms();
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
                let active_id = self
                    .active_device_id
                    .read()
                    .await
                    .clone()
                    .ok_or_else(|| "Не выбрано устройство DLNA / Chromecast".to_string())?;
                if track_ids.is_empty() {
                    return Err("Пустая очередь воспроизведения".to_string());
                }
                let idx = (*current_index).clamp(0, (track_ids.len() - 1) as i64);
                let norm_repeat = normalize_repeat_mode(repeat_mode).to_string();
                {
                    let mut devs = self.devices.write().await;
                    if let Some(d) = devs.iter_mut().find(|d| d.id == active_id) {
                        d.track_ids = track_ids.clone();
                        d.current_index = idx;
                        d.entity_id = entity_id.clone();
                        d.entity_type = entity_type.clone();
                        d.repeat_mode = norm_repeat;
                        if *duration_ms > 0 {
                            d.duration_ms = *duration_ms;
                        }
                        d.progress_ms = (*progress_ms).max(0);
                        d.is_playing = !*paused;
                        let ts = self.next_timestamp_ms();
                        d.status_timestamp_ms = ts;
                        d.queue_timestamp_ms = ts;
                    }
                }
                let track_id = track_ids[idx as usize].clone();
                self.play_track_on_device(
                    stream_proxy,
                    ym_client,
                    &active_id,
                    &track_id,
                    *paused,
                    (*progress_ms).max(0),
                )
                .await
            }
            YnisonRemoteCommand::UpdateQueue {
                track_ids,
                current_index,
                entity_id,
                entity_type,
                repeat_mode,
            } => {
                let active_id = self
                    .active_device_id
                    .read()
                    .await
                    .clone()
                    .ok_or_else(|| "Не выбрано устройство DLNA / Chromecast".to_string())?;
                if track_ids.is_empty() {
                    return Ok(());
                }
                let idx = (*current_index).clamp(0, (track_ids.len() - 1) as i64);
                let norm_repeat = normalize_repeat_mode(repeat_mode).to_string();
                let mut devs = self.devices.write().await;
                if let Some(d) = devs.iter_mut().find(|d| d.id == active_id) {
                    d.track_ids = track_ids.clone();
                    d.current_index = idx;
                    d.entity_id = entity_id.clone();
                    d.entity_type = entity_type.clone();
                    d.repeat_mode = norm_repeat;
                    d.queue_timestamp_ms = self.next_timestamp_ms();
                }
                Ok(())
            }
            YnisonRemoteCommand::SetRepeatMode { repeat_mode } => {
                let active_id = self
                    .active_device_id
                    .read()
                    .await
                    .clone()
                    .ok_or_else(|| "Не выбрано устройство DLNA / Chromecast".to_string())?;
                let norm_repeat = normalize_repeat_mode(repeat_mode).to_string();
                let mut devs = self.devices.write().await;
                if let Some(d) = devs.iter_mut().find(|d| d.id == active_id) {
                    d.repeat_mode = norm_repeat;
                    d.queue_timestamp_ms = self.next_timestamp_ms();
                }
                Ok(())
            }
            YnisonRemoteCommand::SetPlayingStatus {
                paused,
                progress_ms,
                ..
            } => {
                let active_id = self
                    .active_device_id
                    .read()
                    .await
                    .clone()
                    .ok_or_else(|| "Не выбрано устройство DLNA / Chromecast".to_string())?;
                let dev = self
                    .devices
                    .read()
                    .await
                    .iter()
                    .find(|d| d.id == active_id)
                    .cloned()
                    .ok_or_else(|| "Устройство недоступно".to_string())?;

                let should_seek = should_cast_seek(dev.progress_ms, *progress_ms);
                let play_state_changed = dev.is_playing != !*paused;
                match dev.protocol {
                    CastProtocol::Dlna => {
                        let av_url = dev
                            .av_transport_url
                            .as_deref()
                            .ok_or_else(|| "AVTransport недоступен".to_string())?;
                        if should_seek {
                            let _ = dlna_seek(&self.http, av_url, *progress_ms).await;
                        }
                        if !should_seek || play_state_changed {
                            if *paused {
                                dlna_pause(&self.http, av_url).await?;
                            } else {
                                dlna_play(&self.http, av_url).await?;
                            }
                        }
                    }
                    CastProtocol::Chromecast => {
                        let sess = self.get_or_connect_chromecast(&dev).await?;
                        if should_seek {
                            let _ = sess.seek(*progress_ms as f64 / 1000.0).await;
                        }
                        if !should_seek || play_state_changed {
                            sess.set_playing(*paused).await?;
                        }
                    }
                }
                if let Some(d) = self
                    .devices
                    .write()
                    .await
                    .iter_mut()
                    .find(|d| d.id == active_id)
                {
                    let ts = now_ms();
                    d.is_playing = !*paused;
                    d.progress_ms = (*progress_ms).max(0);
                    d.last_poll_ms = ts;
                    d.status_timestamp_ms = self.next_timestamp_ms();
                }
                Ok(())
            }
            YnisonRemoteCommand::Next => self.step_track(stream_proxy, ym_client, 1).await,
            YnisonRemoteCommand::Prev => self.step_track(stream_proxy, ym_client, -1).await,
            _ => Ok(()),
        }
    }

    async fn step_track(
        &self,
        stream_proxy: &StreamProxyHandle,
        ym_client: &Arc<RwLock<YmClient>>,
        delta: i64,
    ) -> Result<(), String> {
        let active_id = self
            .active_device_id
            .read()
            .await
            .clone()
            .ok_or_else(|| "Не выбрано устройство DLNA / Chromecast".to_string())?;
        let next_track = {
            let mut devs = self.devices.write().await;
            let d = devs
                .iter_mut()
                .find(|d| d.id == active_id)
                .ok_or_else(|| "Устройство недоступно".to_string())?;
            if d.track_ids.is_empty() {
                return Ok(());
            }
            let len_i64 = d.track_ids.len() as i64;
            let next_idx = if normalize_repeat_mode(&d.repeat_mode) == "ALL" {
                (d.current_index + delta).rem_euclid(len_i64)
            } else {
                (d.current_index + delta).clamp(0, len_i64 - 1)
            };
            d.current_index = next_idx;
            d.progress_ms = 0;
            d.is_playing = true;
            let ts = self.next_timestamp_ms();
            d.status_timestamp_ms = ts;
            d.queue_timestamp_ms = ts;
            d.track_ids[next_idx as usize].clone()
        };
        self.play_track_on_device(stream_proxy, ym_client, &active_id, &next_track, false, 0)
            .await
    }

    async fn play_track_on_device(
        &self,
        stream_proxy: &StreamProxyHandle,
        ym_client: &Arc<RwLock<YmClient>>,
        device_id: &str,
        track_id: &str,
        paused: bool,
        start_ms: i64,
    ) -> Result<(), String> {
        let dev = self
            .devices
            .read()
            .await
            .iter()
            .find(|d| d.id == device_id)
            .cloned()
            .ok_or_else(|| format!("Устройство не найдено: {device_id}"))?;

        let lan_ip = local_ip_for_target(&dev.host_ip).ok_or_else(|| {
            format!(
                "Не удалось определить локальный IP для подсети устройства {}",
                dev.host_ip
            )
        })?;
        let lan_port = stream_proxy
            .ensure_lan_port()
            .await
            .map_err(|e| format!("Ошибка запуска LAN-прокси: {e}"))?;

        // Use standard MP3/AAC (prefer_lossless = false) for maximum DLNA/Chromecast compatibility.
        let prepared = if track_id.starts_with("local:") {
            stream_proxy
                .prepare_local_track(track_id)
                .await
                .map_err(|e| format!("Ошибка подготовки локального трека: {e}"))?
        } else {
            stream_proxy
                .prepare_track(track_id, "high")
                .await
                .map_err(|e| format!("Ошибка подготовки потока: {e}"))?
        };

        let meta = fetch_track_metadata(ym_client, track_id).await;
        let stream_url =
            stream_proxy.build_lan_stream_url(&lan_ip, lan_port, track_id, &prepared.codec);
        let content_type = content_type_for_codec(&prepared.codec);

        match dev.protocol {
            CastProtocol::Dlna => {
                let av_url = dev
                    .av_transport_url
                    .as_deref()
                    .ok_or_else(|| "AVTransport сервис недоступен".to_string())?;
                dlna_set_uri_and_play(
                    &self.http,
                    av_url,
                    &stream_url,
                    content_type,
                    &meta,
                    paused,
                    start_ms,
                )
                .await?;
            }
            CastProtocol::Chromecast => {
                let sess = self.get_or_connect_chromecast(&dev).await?;
                sess.load_media(
                    &stream_url,
                    content_type,
                    &meta,
                    paused,
                    start_ms as f64 / 1000.0,
                )
                .await?;
            }
        }

        if let Some(d) = self
            .devices
            .write()
            .await
            .iter_mut()
            .find(|d| d.id == device_id)
        {
            d.duration_ms = meta.duration_ms;
            d.progress_ms = start_ms;
            d.is_playing = !paused;
            d.last_poll_ms = now_ms();
            d.status_timestamp_ms = self.next_timestamp_ms();
        }
        Ok(())
    }

    pub async fn poll_active(
        &self,
        stream_proxy: &StreamProxyHandle,
        ym_client: &Arc<RwLock<YmClient>>,
    ) -> bool {
        let Ok(_poll_guard) = self.poll_lock.try_lock() else {
            return false;
        };
        let Some(active_id) = self.active_device_id.read().await.clone() else {
            return false;
        };
        let dev = self
            .devices
            .read()
            .await
            .iter()
            .find(|d| d.id == active_id)
            .cloned();
        let Some(dev) = dev else {
            return false;
        };

        let mut advance_next: Option<String> = None;
        let mut changed = false;

        match dev.protocol {
            CastProtocol::Dlna => {
                let Some(ref av_url) = dev.av_transport_url else {
                    return false;
                };
                if let Ok(status) = dlna_get_status(&self.http, av_url).await {
                    let mut devs = self.devices.write().await;
                    if let Some(d) = devs.iter_mut().find(|d| d.id == active_id) {
                        let new_playing = status.state == "PLAYING" || status.state == "TRANSITIONING";
                        let finished = status.state == "STOPPED"
                            && d.is_playing
                            && d.duration_ms > 5000
                            && (d.progress_ms >= d.duration_ms.saturating_sub(4000));

                        if let Some(pos_ms) = status.rel_time_ms {
                            if (d.progress_ms - pos_ms).abs() >= 400 {
                                d.progress_ms = pos_ms;
                                changed = true;
                            }
                        }
                        if let Some(dur_ms) = status.duration_ms {
                            if dur_ms > 0 && d.duration_ms != dur_ms {
                                d.duration_ms = dur_ms;
                                changed = true;
                            }
                        }
                        if d.is_playing != new_playing && status.state != "TRANSITIONING" {
                            d.is_playing = new_playing;
                            changed = true;
                        }
                        d.last_poll_ms = now_ms();
                        if changed {
                            d.status_timestamp_ms = self.next_timestamp_ms();
                        }

                        if finished {
                            if let Some(next_idx) = next_index_on_finish(
                                d.current_index,
                                d.track_ids.len(),
                                &d.repeat_mode,
                            ) {
                                d.current_index = next_idx;
                                d.progress_ms = 0;
                                d.is_playing = true;
                                let ts = self.next_timestamp_ms();
                                d.status_timestamp_ms = ts;
                                d.queue_timestamp_ms = ts;
                                advance_next = Some(d.track_ids[next_idx as usize].clone());
                                changed = true;
                            }
                        }
                    }
                }
            }
            CastProtocol::Chromecast => {
                let sess_opt = self.cast_session.lock().await.clone();
                if let Some(sess) = sess_opt {
                    if sess.device_id == active_id && sess.is_alive().await {
                        sess.request_status().await;
                        let mut st = sess.shared.write().await;
                        let finished = st.track_finished;
                        if finished {
                            st.track_finished = false;
                        }
                        let ps = st.player_state.clone();
                        let mut pos_ms = (st.current_time_sec * 1000.0) as i64;
                        if ps == "PLAYING" && st.last_media_update_ms > 0 {
                            pos_ms += (now_ms() - st.last_media_update_ms).max(0);
                        }
                        let dur_ms = (st.duration_sec * 1000.0) as i64;
                        let vol = st.volume;
                        drop(st);

                        let mut devs = self.devices.write().await;
                        if let Some(d) = devs.iter_mut().find(|d| d.id == active_id) {
                            let new_playing = ps == "PLAYING" || ps == "BUFFERING";
                            if !ps.is_empty() && d.is_playing != new_playing && ps != "BUFFERING" {
                                d.is_playing = new_playing;
                                changed = true;
                            }
                            if (d.progress_ms - pos_ms).abs() >= 400 {
                                d.progress_ms = pos_ms;
                                changed = true;
                            }
                            if dur_ms > 0 && d.duration_ms != dur_ms {
                                d.duration_ms = dur_ms;
                                changed = true;
                            }
                            if (d.volume - vol).abs() > 0.01 {
                                d.volume = vol;
                                d.volume_timestamp_ms = self.next_timestamp_ms();
                                changed = true;
                            }
                            d.last_poll_ms = now_ms();
                            if changed {
                                d.status_timestamp_ms = self.next_timestamp_ms();
                            }

                            if finished {
                                if let Some(next_idx) = next_index_on_finish(
                                    d.current_index,
                                    d.track_ids.len(),
                                    &d.repeat_mode,
                                ) {
                                    d.current_index = next_idx;
                                    d.progress_ms = 0;
                                    d.is_playing = true;
                                    let ts = self.next_timestamp_ms();
                                    d.status_timestamp_ms = ts;
                                    d.queue_timestamp_ms = ts;
                                    advance_next = Some(d.track_ids[next_idx as usize].clone());
                                    changed = true;
                                }
                            }
                        }
                    }
                }
            }
        }

        if let Some(next_track_id) = advance_next {
            let _ = self
                .play_track_on_device(
                    stream_proxy,
                    ym_client,
                    &active_id,
                    &next_track_id,
                    false,
                    0,
                )
                .await;
        }

        changed
    }
}

async fn fetch_track_metadata(ym_client: &Arc<RwLock<YmClient>>, track_id: &str) -> TrackMeta {
    let fallback = TrackMeta {
        title: if track_id.starts_with("local:") {
            "Локальный трек".to_string()
        } else {
            format!("Трек {track_id}")
        },
        artist: "Yandex Music Genesis".to_string(),
        album: String::new(),
        duration_ms: 0,
        cover_url: None,
    };

    if track_id.starts_with("local:") {
        return fallback;
    }

    let client = ym_client.read().await.clone();
    let res = tokio::time::timeout(
        Duration::from_millis(1500),
        client.tracks_by_ids(&[track_id.to_string()]),
    )
    .await;

    if let Ok(Ok(tracks)) = res {
        if let Some(t) = tracks.into_iter().next() {
            let s = t.to_summary();
            return TrackMeta {
                title: s.title,
                artist: s.artist,
                album: s.album,
                duration_ms: s.duration_ms as i64,
                cover_url: s.cover_url,
            };
        }
    }
    fallback
}

// ---------------------------------------------------------------------------
// DLNA Discovery & UPnP SOAP
// ---------------------------------------------------------------------------

async fn discover_dlna_devices(http: &reqwest::Client) -> Vec<CastDevice> {
    let Ok(sock) = UdpSocket::bind("0.0.0.0:0").await else {
        return Vec::new();
    };
    let _ = sock.set_broadcast(true);

    let targets = [
        "urn:schemas-upnp-org:device:MediaRenderer:1",
        "urn:schemas-upnp-org:service:AVTransport:1",
    ];

    for round in 0..2 {
        for st in &targets {
            let msg = format!(
                "M-SEARCH * HTTP/1.1\r\nHOST: {SSDP_MULTICAST_ADDR}\r\nMAN: \"ssdp:discover\"\r\nMX: 2\r\nST: {st}\r\n\r\n"
            );
            let _ = sock.send_to(msg.as_bytes(), SSDP_MULTICAST_ADDR).await;
        }
        if round == 0 {
            tokio::time::sleep(Duration::from_millis(150)).await;
        }
    }

    let mut locations: HashSet<String> = HashSet::new();
    let deadline = tokio::time::Instant::now() + Duration::from_millis(1800);
    let mut buf = [0u8; 4096];
    loop {
        let remaining = deadline.saturating_duration_since(tokio::time::Instant::now());
        if remaining.is_zero() {
            break;
        }
        match tokio::time::timeout(remaining, sock.recv_from(&mut buf)).await {
            Ok(Ok((n, _))) => {
                let text = String::from_utf8_lossy(&buf[..n]);
                if let Some(loc) = extract_ssdp_location(&text) {
                    locations.insert(loc);
                }
            }
            _ => break,
        }
    }

    let mut handles = Vec::new();
    for loc in locations {
        let client = http.clone();
        handles.push(tokio::spawn(async move {
            fetch_dlna_description(&client, &loc).await
        }));
    }

    let mut devices = Vec::new();
    let mut seen_ids = HashSet::new();
    for h in handles {
        if let Ok(Some(dev)) = h.await {
            if seen_ids.insert(dev.id.clone()) {
                devices.push(dev);
            }
        }
    }
    devices
}

fn extract_ssdp_location(packet: &str) -> Option<String> {
    for line in packet.lines() {
        let trimmed = line.trim();
        if let Some((key, val)) = trimmed.split_once(':') {
            if key.trim().eq_ignore_ascii_case("location") {
                let url = val.trim();
                if url.starts_with("http://") || url.starts_with("https://") {
                    return Some(url.to_string());
                }
            }
        }
    }
    None
}

async fn fetch_dlna_description(http: &reqwest::Client, location_url: &str) -> Option<CastDevice> {
    let resp = http.get(location_url).send().await.ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let xml = resp.text().await.ok()?;
    parse_dlna_description(location_url, &xml)
}

fn parse_dlna_description(location_url: &str, xml: &str) -> Option<CastDevice> {
    let mut av_transport_url = None;
    let mut rendering_control_url = None;

    for block in extract_xml_blocks(xml, "service") {
        let stype = extract_xml_tag(block, "serviceType").unwrap_or_default();
        let ctrl = extract_xml_tag(block, "controlURL").unwrap_or_default();
        if ctrl.trim().is_empty() {
            continue;
        }
        if stype.contains("AVTransport") && av_transport_url.is_none() {
            av_transport_url = Some(resolve_relative_url(location_url, &ctrl));
        } else if stype.contains("RenderingControl") && rendering_control_url.is_none() {
            rendering_control_url = Some(resolve_relative_url(location_url, &ctrl));
        }
    }

    let av_url = av_transport_url?;
    let (host_ip, port) = parse_host_port_from_url(location_url)?;
    let friendly = extract_xml_tag(xml, "friendlyName")
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| format!("DLNA ({host_ip})"));
    let model = extract_xml_tag(xml, "modelName").unwrap_or_default();
    let udn = extract_xml_tag(xml, "UDN")
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| format!("{host_ip}_{port}"));

    Some(CastDevice {
        id: format!("dlna:{}", sanitize_device_suffix(&udn)),
        protocol: CastProtocol::Dlna,
        friendly_name: friendly,
        model_name: model,
        host_ip,
        port,
        av_transport_url: Some(av_url),
        rendering_control_url,
        volume: 1.0,
        is_playing: false,
        track_ids: Vec::new(),
        current_index: 0,
        entity_id: String::new(),
        entity_type: "VARIOUS".to_string(),
        repeat_mode: "NONE".to_string(),
        duration_ms: 0,
        progress_ms: 0,
        last_poll_ms: 0,
        status_timestamp_ms: 0,
        queue_timestamp_ms: 0,
        volume_timestamp_ms: 0,
    })
}

fn parse_host_port_from_url(url: &str) -> Option<(String, u16)> {
    let rest = url
        .strip_prefix("http://")
        .or_else(|| url.strip_prefix("https://"))?;
    let authority = rest.split('/').next()?;
    let host_port = authority.rsplit('@').next().unwrap_or(authority);
    if let Some((h, p)) = host_port.rsplit_once(':') {
        let port = p.parse::<u16>().unwrap_or(80);
        Some((h.to_string(), port))
    } else {
        Some((host_port.to_string(), if url.starts_with("https://") { 443 } else { 80 }))
    }
}

fn resolve_relative_url(base_url: &str, rel: &str) -> String {
    let trimmed = rel.trim();
    if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
        return trimmed.to_string();
    }
    let Some(scheme_end) = base_url.find("://") else {
        return trimmed.to_string();
    };
    let after_scheme = &base_url[scheme_end + 3..];
    let path_start = after_scheme.find('/');
    let origin = match path_start {
        Some(idx) => &base_url[..scheme_end + 3 + idx],
        None => base_url,
    };
    if trimmed.starts_with('/') {
        return format!("{origin}{trimmed}");
    }
    let base_path = match path_start {
        Some(idx) => &after_scheme[idx..],
        None => "/",
    };
    let dir = match base_path.rfind('/') {
        Some(idx) => &base_path[..=idx],
        None => "/",
    };
    format!("{origin}{dir}{trimmed}")
}

fn extract_xml_blocks<'a>(xml: &'a str, tag: &str) -> Vec<&'a str> {
    let open = format!("<{tag}");
    let close = format!("</{tag}>");
    let mut blocks = Vec::new();
    let mut cursor = 0usize;
    while let Some(start_rel) = xml[cursor..].find(&open) {
        let start = cursor + start_rel;
        let after_open = &xml[start + open.len()..];
        let next_char = after_open.chars().next();
        if !matches!(next_char, Some('>') | Some(' ') | Some('\t') | Some('\r') | Some('\n')) {
            cursor = start + open.len();
            continue;
        }
        let Some(tag_end_rel) = after_open.find('>') else {
            break;
        };
        let content_start = start + open.len() + tag_end_rel + 1;
        let Some(end_rel) = xml[content_start..].find(&close) else {
            break;
        };
        let content_end = content_start + end_rel;
        blocks.push(&xml[content_start..content_end]);
        cursor = content_end + close.len();
    }
    blocks
}

fn extract_xml_tag(xml: &str, tag: &str) -> Option<String> {
    let open_exact = format!("<{tag}>");
    if let Some(start) = xml.find(&open_exact) {
        let content_start = start + open_exact.len();
        let close = format!("</{tag}>");
        if let Some(end) = xml[content_start..].find(&close) {
            return Some(xml_unescape(xml[content_start..content_start + end].trim()));
        }
    }
    let open_prefix = format!("<{tag} ");
    if let Some(start) = xml.find(&open_prefix) {
        let rest = &xml[start + open_prefix.len()..];
        if let Some(gt) = rest.find('>') {
            let content_start = start + open_prefix.len() + gt + 1;
            let close = format!("</{tag}>");
            if let Some(end) = xml[content_start..].find(&close) {
                return Some(xml_unescape(xml[content_start..content_start + end].trim()));
            }
        }
    }
    None
}

fn xml_escape(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for ch in input.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&apos;"),
            _ => out.push(ch),
        }
    }
    out
}

fn xml_unescape(input: &str) -> String {
    input
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&apos;", "'")
}

fn format_dlna_time(ms: i64) -> String {
    let total_sec = (ms.max(0)) / 1000;
    let h = total_sec / 3600;
    let m = (total_sec % 3600) / 60;
    let s = total_sec % 60;
    format!("{h:02}:{m:02}:{s:02}")
}

fn parse_dlna_time(text: &str) -> Option<i64> {
    let cleaned = text.trim();
    if cleaned.is_empty() || cleaned.eq_ignore_ascii_case("NOT_IMPLEMENTED") {
        return None;
    }
    let no_frac = cleaned.split('.').next().unwrap_or(cleaned);
    let mut parts = no_frac.split(':');
    let h = parts.next()?.trim().parse::<i64>().ok()?;
    let m = parts.next()?.trim().parse::<i64>().ok()?;
    let s = parts.next()?.trim().parse::<i64>().ok()?;
    Some((h * 3600 + m * 60 + s) * 1000)
}

async fn send_soap(
    http: &reqwest::Client,
    control_url: &str,
    service_type: &str,
    action: &str,
    body_inner: &str,
) -> Result<String, String> {
    let envelope = format!(
        r#"<?xml version="1.0" encoding="utf-8"?>
<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/">
  <s:Body>
    <u:{action} xmlns:u="{service_type}">
      {body_inner}
    </u:{action}>
  </s:Body>
</s:Envelope>"#
    );
    let soap_action = format!("\"{service_type}#{action}\"");
    let resp = http
        .post(control_url)
        .header("Content-Type", "text/xml; charset=\"utf-8\"")
        .header("SOAPAction", soap_action)
        .body(envelope)
        .send()
        .await
        .map_err(|e| format!("DLNA SOAP error ({action}): {e}"))?;
    let status = resp.status();
    let text = resp.text().await.unwrap_or_default();
    if !status.is_success() {
        return Err(format!("DLNA {action} HTTP {status}: {text}"));
    }
    Ok(text)
}

async fn dlna_set_uri_and_play(
    http: &reqwest::Client,
    av_url: &str,
    stream_url: &str,
    mime: &str,
    meta: &TrackMeta,
    paused: bool,
    start_ms: i64,
) -> Result<(), String> {
    const AVT: &str = "urn:schemas-upnp-org:service:AVTransport:1";
    let art_tag = meta
        .cover_url
        .as_deref()
        .map(|u| format!("<upnp:albumArtURI>{}</upnp:albumArtURI>", xml_escape(u)))
        .unwrap_or_default();
    let dur_attr = if meta.duration_ms > 0 {
        format!(r#" duration="{}""#, format_dlna_time(meta.duration_ms))
    } else {
        String::new()
    };

    let didl = format!(
        r#"<DIDL-Lite xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/"><item id="0" parentID="-1" restricted="1"><dc:title>{}</dc:title><upnp:artist>{}</upnp:artist><upnp:album>{}</upnp:album>{art_tag}<upnp:class>object.item.audioItem.musicTrack</upnp:class><res protocolInfo="http-get:*:{mime}:{DLNA_FEATURES}"{dur_attr}>{}</res></item></DIDL-Lite>"#,
        xml_escape(&meta.title),
        xml_escape(&meta.artist),
        xml_escape(&meta.album),
        xml_escape(stream_url),
    );

    let set_uri_body = format!(
        "<InstanceID>0</InstanceID><CurrentURI>{}</CurrentURI><CurrentURIMetaData>{}</CurrentURIMetaData>",
        xml_escape(stream_url),
        xml_escape(&didl)
    );
    send_soap(http, av_url, AVT, "SetAVTransportURI", &set_uri_body).await?;

    if !paused {
        dlna_play(http, av_url).await?;
        if start_ms > 250 {
            tokio::time::sleep(Duration::from_millis(200)).await;
            let _ = dlna_seek(http, av_url, start_ms).await;
        }
    }
    Ok(())
}

async fn dlna_play(http: &reqwest::Client, av_url: &str) -> Result<(), String> {
    send_soap(
        http,
        av_url,
        "urn:schemas-upnp-org:service:AVTransport:1",
        "Play",
        "<InstanceID>0</InstanceID><Speed>1</Speed>",
    )
    .await
    .map(|_| ())
}

async fn dlna_pause(http: &reqwest::Client, av_url: &str) -> Result<(), String> {
    send_soap(
        http,
        av_url,
        "urn:schemas-upnp-org:service:AVTransport:1",
        "Pause",
        "<InstanceID>0</InstanceID>",
    )
    .await
    .map(|_| ())
}

async fn dlna_stop(http: &reqwest::Client, av_url: &str) -> Result<(), String> {
    send_soap(
        http,
        av_url,
        "urn:schemas-upnp-org:service:AVTransport:1",
        "Stop",
        "<InstanceID>0</InstanceID>",
    )
    .await
    .map(|_| ())
}

async fn dlna_seek(http: &reqwest::Client, av_url: &str, ms: i64) -> Result<(), String> {
    let target = format_dlna_time(ms);
    send_soap(
        http,
        av_url,
        "urn:schemas-upnp-org:service:AVTransport:1",
        "Seek",
        &format!("<InstanceID>0</InstanceID><Unit>REL_TIME</Unit><Target>{target}</Target>"),
    )
    .await
    .map(|_| ())
}

async fn dlna_set_volume(
    http: &reqwest::Client,
    rc_url: &str,
    volume: f64,
) -> Result<(), String> {
    let pct = (volume.clamp(0.0, 1.0) * 100.0).round() as u32;
    send_soap(
        http,
        rc_url,
        "urn:schemas-upnp-org:service:RenderingControl:1",
        "SetVolume",
        &format!(
            "<InstanceID>0</InstanceID><Channel>Master</Channel><DesiredVolume>{pct}</DesiredVolume>"
        ),
    )
    .await
    .map(|_| ())
}

struct DlnaStatus {
    state: String,
    rel_time_ms: Option<i64>,
    duration_ms: Option<i64>,
}

async fn dlna_get_status(http: &reqwest::Client, av_url: &str) -> Result<DlnaStatus, String> {
    const AVT: &str = "urn:schemas-upnp-org:service:AVTransport:1";
    let (pos_res, tr_res) = tokio::join!(
        send_soap(http, av_url, AVT, "GetPositionInfo", "<InstanceID>0</InstanceID>"),
        send_soap(http, av_url, AVT, "GetTransportInfo", "<InstanceID>0</InstanceID>")
    );
    let tr_xml = tr_res?;
    let state = extract_xml_tag(&tr_xml, "CurrentTransportState")
        .unwrap_or_else(|| "STOPPED".to_string())
        .to_uppercase();
    let (rel_time_ms, duration_ms) = if let Ok(pos_xml) = pos_res {
        (
            extract_xml_tag(&pos_xml, "RelTime").and_then(|s| parse_dlna_time(&s)),
            extract_xml_tag(&pos_xml, "TrackDuration").and_then(|s| parse_dlna_time(&s)),
        )
    } else {
        (None, None)
    };
    Ok(DlnaStatus {
        state,
        rel_time_ms,
        duration_ms,
    })
}

// ---------------------------------------------------------------------------
// Chromecast Discovery (mDNS _googlecast._tcp.local)
// ---------------------------------------------------------------------------

fn build_mdns_ptr_query(service_name: &str) -> Vec<u8> {
    let mut pkt = Vec::with_capacity(64);
    // Transaction ID = 0, Flags = 0, QDCOUNT = 1, AN/NS/AR = 0
    pkt.extend_from_slice(&[0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0]);
    for label in service_name.split('.').filter(|s| !s.is_empty()) {
        let bytes = label.as_bytes();
        pkt.push(bytes.len() as u8);
        pkt.extend_from_slice(bytes);
    }
    pkt.push(0);
    // QTYPE = PTR (12)
    pkt.extend_from_slice(&12u16.to_be_bytes());
    // QCLASS = IN (1) + QU unicast-response bit (0x8000)
    pkt.extend_from_slice(&0x8001u16.to_be_bytes());
    pkt
}

fn read_dns_name(pkt: &[u8], pos: &mut usize) -> Option<String> {
    let mut labels = Vec::new();
    let mut jumped = false;
    let mut cur = *pos;
    let mut hops = 0usize;

    while cur < pkt.len() && hops < 64 {
        hops += 1;
        let len = pkt[cur];
        if (len & 0xC0) == 0xC0 {
            if cur + 1 >= pkt.len() {
                return None;
            }
            let ptr = (usize::from(len & 0x3F) << 8) | usize::from(pkt[cur + 1]);
            if !jumped {
                *pos = cur + 2;
                jumped = true;
            }
            cur = ptr;
            continue;
        }
        cur += 1;
        if len == 0 {
            if !jumped {
                *pos = cur;
            }
            return Some(labels.join("."));
        }
        let end = cur + usize::from(len);
        if end > pkt.len() {
            return None;
        }
        labels.push(String::from_utf8_lossy(&pkt[cur..end]).into_owned());
        cur = end;
    }
    None
}

#[derive(Default)]
struct MdnsAccum {
    ptr_instances: HashSet<String>,
    srv: HashMap<String, (String, u16)>,
    txt: HashMap<String, HashMap<String, String>>,
    a_records: HashMap<String, Ipv4Addr>,
    source_fallback_ip: HashMap<String, Ipv4Addr>,
}

fn parse_mdns_response(pkt: &[u8], src_ip: Option<Ipv4Addr>, acc: &mut MdnsAccum) {
    if pkt.len() < 12 {
        return;
    }
    let qdcount = u16::from_be_bytes([pkt[4], pkt[5]]);
    let ancount = u16::from_be_bytes([pkt[6], pkt[7]]);
    let nscount = u16::from_be_bytes([pkt[8], pkt[9]]);
    let arcount = u16::from_be_bytes([pkt[10], pkt[11]]);

    let mut pos = 12usize;
    for _ in 0..qdcount {
        if read_dns_name(pkt, &mut pos).is_none() || pos + 4 > pkt.len() {
            return;
        }
        pos += 4;
    }

    let total_rr = usize::from(ancount) + usize::from(nscount) + usize::from(arcount);
    for _ in 0..total_rr {
        let Some(name) = read_dns_name(pkt, &mut pos) else {
            break;
        };
        if pos + 10 > pkt.len() {
            break;
        }
        let rtype = u16::from_be_bytes([pkt[pos], pkt[pos + 1]]);
        let rdlength = u16::from_be_bytes([pkt[pos + 8], pkt[pos + 9]]) as usize;
        pos += 10;
        if pos + rdlength > pkt.len() {
            break;
        }
        let rdata_start = pos;
        let rdata_end = pos + rdlength;

        match rtype {
            12 => {
                // PTR
                let mut rpos = rdata_start;
                if let Some(target) = read_dns_name(pkt, &mut rpos) {
                    if name.eq_ignore_ascii_case("_googlecast._tcp.local") {
                        let key = target.to_ascii_lowercase();
                        acc.ptr_instances.insert(target.clone());
                        if let Some(ip) = src_ip {
                            acc.source_fallback_ip.insert(key, ip);
                        }
                    }
                }
            }
            33 => {
                // SRV
                if rdlength >= 6 {
                    let port = u16::from_be_bytes([pkt[rdata_start + 4], pkt[rdata_start + 5]]);
                    let mut rpos = rdata_start + 6;
                    if let Some(target) = read_dns_name(pkt, &mut rpos) {
                        let key = name.to_ascii_lowercase();
                        acc.srv.insert(key.clone(), (target.to_ascii_lowercase(), port));
                        if let Some(ip) = src_ip {
                            acc.source_fallback_ip.insert(key, ip);
                        }
                    }
                }
            }
            16 => {
                // TXT
                let mut rpos = rdata_start;
                let mut map = HashMap::new();
                while rpos < rdata_end {
                    let slen = usize::from(pkt[rpos]);
                    rpos += 1;
                    if rpos + slen > rdata_end {
                        break;
                    }
                    let kv = String::from_utf8_lossy(&pkt[rpos..rpos + slen]);
                    if let Some((k, v)) = kv.split_once('=') {
                        map.insert(k.trim().to_string(), v.trim().to_string());
                    }
                    rpos += slen;
                }
                acc.txt.insert(name.to_ascii_lowercase(), map);
            }
            1 => {
                // A
                if rdlength == 4 {
                    let ip = Ipv4Addr::new(
                        pkt[rdata_start],
                        pkt[rdata_start + 1],
                        pkt[rdata_start + 2],
                        pkt[rdata_start + 3],
                    );
                    acc.a_records.insert(name.to_ascii_lowercase(), ip);
                }
            }
            _ => {}
        }

        pos = rdata_end;
    }
}

fn mdns_accum_to_devices(acc: &MdnsAccum) -> Vec<CastDevice> {
    let mut devices = Vec::new();
    let mut seen = HashSet::new();

    for inst in &acc.ptr_instances {
        let key = inst.to_ascii_lowercase();
        let Some((target_host, port)) = acc.srv.get(&key) else {
            continue;
        };
        let ip = acc
            .a_records
            .get(target_host)
            .copied()
            .or_else(|| acc.source_fallback_ip.get(&key).copied());
        let Some(ip) = ip else {
            continue;
        };

        let txt = acc.txt.get(&key);
        let friendly = txt
            .and_then(|m| m.get("fn"))
            .filter(|s| !s.trim().is_empty())
            .cloned()
            .unwrap_or_else(|| {
                inst.split("._googlecast")
                    .next()
                    .unwrap_or("Chromecast")
                    .to_string()
            });
        let model = txt.and_then(|m| m.get("md")).cloned().unwrap_or_default();
        let raw_id = txt
            .and_then(|m| m.get("id"))
            .filter(|s| !s.trim().is_empty())
            .cloned()
            .unwrap_or_else(|| format!("{ip}_{port}"));

        let dev_id = format!("chromecast:{}", sanitize_device_suffix(&raw_id));
        if !seen.insert(dev_id.clone()) {
            continue;
        }

        devices.push(CastDevice {
            id: dev_id,
            protocol: CastProtocol::Chromecast,
            friendly_name: friendly,
            model_name: model,
            host_ip: ip.to_string(),
            port: *port,
            av_transport_url: None,
            rendering_control_url: None,
            volume: 1.0,
            is_playing: false,
            track_ids: Vec::new(),
            current_index: 0,
            entity_id: String::new(),
            entity_type: "VARIOUS".to_string(),
            repeat_mode: "NONE".to_string(),
            duration_ms: 0,
            progress_ms: 0,
            last_poll_ms: 0,
            status_timestamp_ms: 0,
            queue_timestamp_ms: 0,
            volume_timestamp_ms: 0,
        });
    }

    devices
}

async fn discover_chromecast_devices() -> Vec<CastDevice> {
    let Ok(sock) = UdpSocket::bind("0.0.0.0:0").await else {
        return Vec::new();
    };
    let _ = sock.set_broadcast(true);
    let query = build_mdns_ptr_query("_googlecast._tcp.local");

    for round in 0..2 {
        let _ = sock.send_to(&query, MDNS_MULTICAST_ADDR).await;
        if round == 0 {
            tokio::time::sleep(Duration::from_millis(150)).await;
        }
    }

    let mut acc = MdnsAccum::default();
    let deadline = tokio::time::Instant::now() + Duration::from_millis(1800);
    let mut buf = [0u8; 4096];
    loop {
        let remaining = deadline.saturating_duration_since(tokio::time::Instant::now());
        if remaining.is_zero() {
            break;
        }
        match tokio::time::timeout(remaining, sock.recv_from(&mut buf)).await {
            Ok(Ok((n, src))) => {
                let src_ip = match src {
                    SocketAddr::V4(v4) => Some(*v4.ip()),
                    SocketAddr::V6(_) => None,
                };
                parse_mdns_response(&buf[..n], src_ip, &mut acc);
            }
            _ => break,
        }
    }

    mdns_accum_to_devices(&acc)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dlna_xml_description_and_relative_urls() {
        let xml = r#"<?xml version="1.0"?>
        <root xmlns="urn:schemas-upnp-org:device-1-0">
          <device>
            <friendlyName>Living Room TV &amp; Bar</friendlyName>
            <modelName>Bravia XR</modelName>
            <UDN>uuid:1234-abcd-5678</UDN>
            <serviceList>
              <service>
                <serviceType>urn:schemas-upnp-org:service:AVTransport:1</serviceType>
                <controlURL>/upnp/control/AVTransport1</controlURL>
              </service>
              <service>
                <serviceType>urn:schemas-upnp-org:service:RenderingControl:1</serviceType>
                <controlURL>control/RenderingControl1</controlURL>
              </service>
            </serviceList>
          </device>
        </root>"#;

        let dev = parse_dlna_description("http://192.168.1.50:49152/desc/device.xml", xml)
            .expect("should parse DLNA renderer");
        assert_eq!(dev.id, "dlna:uuid_1234-abcd-5678");
        assert_eq!(dev.friendly_name, "Living Room TV & Bar");
        assert_eq!(dev.host_ip, "192.168.1.50");
        assert_eq!(dev.port, 49152);
        assert_eq!(
            dev.av_transport_url.as_deref(),
            Some("http://192.168.1.50:49152/upnp/control/AVTransport1")
        );
        assert_eq!(
            dev.rendering_control_url.as_deref(),
            Some("http://192.168.1.50:49152/desc/control/RenderingControl1")
        );
    }

    #[test]
    fn dlna_time_roundtrip_and_xml_escape() {
        assert_eq!(format_dlna_time(3_665_000), "01:01:05");
        assert_eq!(parse_dlna_time("01:01:05.500"), Some(3_665_000));
        assert_eq!(parse_dlna_time("NOT_IMPLEMENTED"), None);
        assert_eq!(
            xml_escape(r#"A & B <"test"> '1'"#),
            "A &amp; B &lt;&quot;test&quot;&gt; &apos;1&apos;"
        );
    }

    #[test]
    fn cast_v2_protobuf_roundtrip() {
        let msg = CastMessage {
            protocol_version: 0,
            source_id: "sender-0".to_string(),
            destination_id: "receiver-0".to_string(),
            namespace: NS_RECEIVER.to_string(),
            payload_type: 0,
            payload_utf8: Some(r#"{"type":"GET_STATUS","requestId":42}"#.to_string()),
        };
        let frame = encode_cast_message(&msg);
        let len = u32::from_be_bytes([frame[0], frame[1], frame[2], frame[3]]) as usize;
        assert_eq!(len + 4, frame.len());
        let decoded = decode_cast_message(&frame[4..]).expect("should decode CastMessage");
        assert_eq!(decoded, msg);
    }

    #[test]
    fn mdns_query_and_compressed_response_parse() {
        let query = build_mdns_ptr_query("_googlecast._tcp.local");
        assert!(query.len() > 16);
        assert_eq!(&query[query.len() - 4..], &[0x00, 0x0C, 0x80, 0x01]);

        // Synthetic mDNS response with PTR, SRV, TXT, and A records using name compression.
        let mut pkt = Vec::new();
        // Header: 0 questions, 1 answer, 0 auth, 3 additional
        pkt.extend_from_slice(&[0, 0, 0x84, 0, 0, 0, 0, 1, 0, 0, 0, 3]);

        // Answer 1: PTR _googlecast._tcp.local -> MySpeaker._googlecast._tcp.local
        let ptr_name_off = pkt.len(); // 12
        for lbl in ["_googlecast", "_tcp", "local"] {
            pkt.push(lbl.len() as u8);
            pkt.extend_from_slice(lbl.as_bytes());
        }
        pkt.push(0);
        pkt.extend_from_slice(&12u16.to_be_bytes()); // PTR
        pkt.extend_from_slice(&1u16.to_be_bytes()); // IN
        pkt.extend_from_slice(&120u32.to_be_bytes()); // TTL
        let inst_prefix = b"\x09MySpeaker";
        let rdata_len = (inst_prefix.len() + 2) as u16;
        pkt.extend_from_slice(&rdata_len.to_be_bytes());
        let inst_off = pkt.len();
        pkt.extend_from_slice(inst_prefix);
        pkt.extend_from_slice(&((0xC000u16 | ptr_name_off as u16).to_be_bytes()));

        // Additional 1: SRV for MySpeaker._googlecast._tcp.local -> castbox.local:8009
        pkt.extend_from_slice(&((0xC000u16 | inst_off as u16).to_be_bytes()));
        pkt.extend_from_slice(&33u16.to_be_bytes()); // SRV
        pkt.extend_from_slice(&1u16.to_be_bytes());
        pkt.extend_from_slice(&120u32.to_be_bytes());
        let target = b"\x07castbox\x05local\x00";
        pkt.extend_from_slice(&((6 + target.len()) as u16).to_be_bytes());
        pkt.extend_from_slice(&[0, 0, 0, 0]); // prio, weight
        pkt.extend_from_slice(&8009u16.to_be_bytes());
        let target_off = pkt.len();
        pkt.extend_from_slice(target);

        // Additional 2: TXT for MySpeaker._googlecast._tcp.local
        pkt.extend_from_slice(&((0xC000u16 | inst_off as u16).to_be_bytes()));
        pkt.extend_from_slice(&16u16.to_be_bytes()); // TXT
        pkt.extend_from_slice(&1u16.to_be_bytes());
        pkt.extend_from_slice(&120u32.to_be_bytes());
        let txt_items = [b"fn=Kitchen Cast".as_slice(), b"id=abc123", b"md=Nest Audio"];
        let mut txt_raw = Vec::new();
        for item in txt_items {
            txt_raw.push(item.len() as u8);
            txt_raw.extend_from_slice(item);
        }
        pkt.extend_from_slice(&(txt_raw.len() as u16).to_be_bytes());
        pkt.extend_from_slice(&txt_raw);

        // Additional 3: A for castbox.local -> 192.168.1.77
        pkt.extend_from_slice(&((0xC000u16 | target_off as u16).to_be_bytes()));
        pkt.extend_from_slice(&1u16.to_be_bytes()); // A
        pkt.extend_from_slice(&1u16.to_be_bytes());
        pkt.extend_from_slice(&120u32.to_be_bytes());
        pkt.extend_from_slice(&4u16.to_be_bytes());
        pkt.extend_from_slice(&[192, 168, 1, 77]);

        let mut acc = MdnsAccum::default();
        parse_mdns_response(&pkt, None, &mut acc);
        let devs = mdns_accum_to_devices(&acc);
        assert_eq!(devs.len(), 1);
        assert_eq!(devs[0].id, "chromecast:abc123");
        assert_eq!(devs[0].friendly_name, "Kitchen Cast");
        assert_eq!(devs[0].model_name, "Nest Audio");
        assert_eq!(devs[0].host_ip, "192.168.1.77");
        assert_eq!(devs[0].port, 8009);
    }

    #[test]
    fn cast_seek_threshold_respects_250ms() {
        assert!(!should_cast_seek(10_000, 10_000));
        assert!(!should_cast_seek(10_000, 10_250));
        assert!(should_cast_seek(10_000, 10_251));
        assert!(should_cast_seek(1_000, 0));
        assert!(should_cast_seek(0, 300));
    }

    #[tokio::test]
    async fn cast_manager_yield_clear_and_raw_device_type() {
        let mgr = CastManager::new();
        {
            let mut devs = mgr.devices.write().await;
            devs.push(CastDevice {
                id: "chromecast:living".to_string(),
                protocol: CastProtocol::Chromecast,
                friendly_name: "Living Room".to_string(),
                model_name: "Chromecast".to_string(),
                host_ip: "127.0.0.1".to_string(),
                port: 8009,
                av_transport_url: None,
                rendering_control_url: None,
                volume: 0.65,
                is_playing: true,
                track_ids: vec!["101".to_string()],
                current_index: 0,
                entity_id: "pl".to_string(),
                entity_type: "PLAYLIST".to_string(),
                repeat_mode: "NONE".to_string(),
                duration_ms: 180_000,
                progress_ms: 12_000,
                last_poll_ms: 0,
                status_timestamp_ms: 50,
                queue_timestamp_ms: 40,
                volume_timestamp_ms: 30,
            });
        }
        mgr.set_active_device(Some("chromecast:living".to_string()))
            .await;

        let dtos = mgr.to_ynison_devices().await;
        assert_eq!(dtos.len(), 1);
        assert!(dtos[0].is_active);
        assert_eq!(dtos[0].raw_device_type, "CHROMECAST");
        assert_eq!(dtos[0].volume_timestamp_ms, 30);

        let ps = mgr.active_player_state().await.expect("player state");
        assert_eq!(ps.status_timestamp_ms, 50);
        assert_eq!(ps.queue_timestamp_ms, 40);
        assert_eq!(ps.volume_timestamp_ms, 30);
        assert_eq!(ps.status_device_id.as_deref(), Some("chromecast:living"));

        assert_eq!(
            mgr.yield_active_device().await.as_deref(),
            Some("chromecast:living")
        );
        assert_eq!(mgr.active_device_id().await, None);

        mgr.clear().await;
        assert!(mgr.to_ynison_devices().await.is_empty());
    }
}
