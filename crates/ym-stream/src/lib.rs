use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

use aes::cipher::{KeyIvInit, StreamCipher, StreamCipherSeek};
use axum::body::Body;
use axum::extract::{Path as AxumPath, Query, State};
use axum::http::header::{
    ACCEPT_RANGES, ACCESS_CONTROL_ALLOW_HEADERS, ACCESS_CONTROL_ALLOW_METHODS,
    ACCESS_CONTROL_ALLOW_ORIGIN, ACCESS_CONTROL_EXPOSE_HEADERS, CACHE_CONTROL, CONTENT_LENGTH,
    CONTENT_RANGE, CONTENT_TYPE, RANGE,
};
use axum::http::{HeaderMap, HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::get;
use axum::Router;
use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use thiserror::Error;
use tokio::io::{AsyncReadExt, AsyncSeekExt, AsyncWriteExt};
use tokio::net::TcpListener;
use tokio::sync::{Mutex, RwLock};
use uuid::Uuid;
use ym_api::models::ResolvedAudioStream;
use ym_api::YmClient;

type Aes128Ctr = ctr::Ctr128BE<aes::Aes128>;
const STREAM_CHUNK_SIZE: usize = 64 * 1024;
const RESOLVED_TTL_SECS: u64 = 300;
const FCK_CENSOR_LIST_URL: &str =
    "https://raw.githubusercontent.com/Hazzz895/FckCensorData/refs/heads/main/list.json";
const FCK_CENSOR_CACHE_FILE: &str = "fckcensor_list.json";

#[derive(Debug, Error)]
pub enum StreamError {
    #[error("Stream proxy failed to bind: {0}")]
    Bind(String),

    #[error("Decryption error: {0}")]
    Crypto(String),

    #[error("Upstream API error: {0}")]
    Api(#[from] ym_api::YmApiError),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StreamProxyConfig {
    pub bind_addr: String,
    pub session_secret: String,
    pub max_auto_cache_bytes: u64,
}

impl Default for StreamProxyConfig {
    fn default() -> Self {
        Self {
            bind_addr: "127.0.0.1:0".to_string(),
            session_secret: Uuid::new_v4().to_string(),
            max_auto_cache_bytes: 512 * 1024 * 1024, // 512 MiB cap for rolling queue cache
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PreparedTrackStream {
    pub track_id: String,
    pub stream_url: String,
    pub codec: String,
    pub bitrate: u32,
    pub quality_badge: String,
    pub from_cache: bool,
}

#[derive(Clone)]
struct CachedResolve {
    stream: ResolvedAudioStream,
    quality: String,
    resolved_at: Instant,
}

struct ProxyInner {
    config: StreamProxyConfig,
    cache_dir: PathBuf,
    offline_dir: PathBuf,
    ym_client: Arc<RwLock<YmClient>>,
    resolved_cache: RwLock<HashMap<String, CachedResolve>>,
    local_files: RwLock<HashMap<String, PathBuf>>,
    in_flight_cache: Mutex<HashSet<String>>,
    lan_port: RwLock<Option<u16>>,
    fck_censor_enabled: AtomicBool,
    fck_censor_tracks: RwLock<HashMap<String, String>>,
    http: reqwest::Client,
}

#[derive(Deserialize)]
struct FckCensorListDoc {
    #[serde(default)]
    tracks: HashMap<String, String>,
}

#[derive(Clone)]
pub struct StreamProxyHandle {
    pub port: u16,
    inner: Arc<ProxyInner>,
}

fn normalize_stream_quality(raw: &str) -> &'static str {
    match raw.trim().to_ascii_lowercase().as_str() {
        "low" | "lq" => "low",
        "high" | "nq" => "high",
        _ => "lossless",
    }
}

fn cache_matches_quality(meta: &ResolvedAudioStream, requested: &str) -> bool {
    let is_flac = meta.codec.starts_with("flac") || meta.quality == "lossless";
    match requested {
        "lossless" => is_flac,
        "low" => !is_flac && (meta.quality == "lq" || (meta.bitrate > 0 && meta.bitrate <= 128)),
        _ => !is_flac && meta.quality != "lq" && (meta.bitrate == 0 || meta.bitrate > 128),
    }
}

impl StreamProxyHandle {
    pub async fn start(
        config: StreamProxyConfig,
        cache_dir: PathBuf,
        offline_dir: PathBuf,
        ym_client: Arc<RwLock<YmClient>>,
    ) -> Result<Self, StreamError> {
        let _ = std::fs::create_dir_all(&cache_dir);
        let _ = std::fs::create_dir_all(&offline_dir);

        // Clean up leftover .part files from interrupted runs
        if let Ok(mut rd) = tokio::fs::read_dir(&cache_dir).await {
            while let Ok(Some(entry)) = rd.next_entry().await {
                let p = entry.path();
                if p.extension().and_then(|e| e.to_str()) == Some("part") {
                    let _ = tokio::fs::remove_file(p).await;
                }
            }
        }

        let listener = TcpListener::bind(&config.bind_addr)
            .await
            .map_err(|e| StreamError::Bind(e.to_string()))?;
        let port = listener
            .local_addr()
            .map_err(|e| StreamError::Bind(e.to_string()))?
            .port();

        let http = reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(10))
            .timeout(Duration::from_secs(60))
            .pool_idle_timeout(Duration::from_secs(30))
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());

        let initial_fck = load_fck_censor_from_disk(&cache_dir.join(FCK_CENSOR_CACHE_FILE));

        let inner = Arc::new(ProxyInner {
            config,
            cache_dir,
            offline_dir,
            ym_client,
            resolved_cache: RwLock::new(HashMap::new()),
            local_files: RwLock::new(HashMap::new()),
            in_flight_cache: Mutex::new(HashSet::new()),
            lan_port: RwLock::new(None),
            fck_censor_enabled: AtomicBool::new(true),
            fck_censor_tracks: RwLock::new(initial_fck),
            http,
        });

        let inner_fck = inner.clone();
        tokio::spawn(async move {
            let _ = refresh_fck_censor_inner(&inner_fck).await;
        });

        let app = build_router(inner.clone());

        tokio::spawn(async move {
            let _ = axum::serve(listener, app).await;
        });

        Ok(Self { port, inner })
    }

    pub fn set_fck_censor_enabled(&self, enabled: bool) {
        self.inner
            .fck_censor_enabled
            .store(enabled, Ordering::Relaxed);
    }

    pub async fn fck_censor_track_ids(&self) -> Vec<String> {
        self.inner
            .fck_censor_tracks
            .read()
            .await
            .keys()
            .cloned()
            .collect()
    }

    pub async fn refresh_fck_censor_list(&self) -> Result<usize, String> {
        refresh_fck_censor_inner(&self.inner).await
    }

    /// Pre-resolves the audio stream (or detects disk cache hit) and returns the local proxy URL.
    pub async fn prepare_track(
        &self,
        track_id: &str,
        quality: &str,
    ) -> Result<PreparedTrackStream, StreamError> {
        let req_quality = normalize_stream_quality(quality);
        let safe_id = sanitize_id(track_id);
        let fck_resolved = resolve_fck_censor_stream(&self.inner, track_id).await;
        let is_fck_active = fck_resolved.is_some();

        // 1. Check pinned offline storage first (never evicted, regardless of quality setting)
        let off_audio = self.inner.offline_dir.join(format!("{safe_id}.audio"));
        let off_meta = self.inner.offline_dir.join(format!("{safe_id}.meta.json"));
        if off_audio.exists() {
            if let Ok(raw) = tokio::fs::read_to_string(&off_meta).await {
                if let Ok(meta) = serde_json::from_str::<ResolvedAudioStream>(&raw) {
                    return Ok(PreparedTrackStream {
                        track_id: track_id.to_string(),
                        stream_url: self.build_stream_url(track_id),
                        codec: meta.codec.clone(),
                        bitrate: meta.bitrate,
                        quality_badge: meta.quality_badge(),
                        from_cache: true,
                    });
                }
            }
        }

        // 2. Check rolling queue cache if quality and FckCensor source match
        let cache_audio = self.inner.cache_dir.join(format!("{safe_id}.audio"));
        let cache_meta = self.inner.cache_dir.join(format!("{safe_id}.meta.json"));
        if cache_audio.exists() {
            if let Ok(raw) = tokio::fs::read_to_string(&cache_meta).await {
                if let Ok(meta) = serde_json::from_str::<ResolvedAudioStream>(&raw) {
                    let meta_is_fck = meta.transport == "fckcensor";
                    let matches = if is_fck_active {
                        meta_is_fck
                    } else {
                        !meta_is_fck && cache_matches_quality(&meta, req_quality)
                    };
                    if matches {
                        return Ok(PreparedTrackStream {
                            track_id: track_id.to_string(),
                            stream_url: self.build_stream_url(track_id),
                            codec: meta.codec.clone(),
                            bitrate: meta.bitrate,
                            quality_badge: meta.quality_badge(),
                            from_cache: true,
                        });
                    } else {
                        // Quality or source preference changed: remove mismatched cached variant
                        let _ = tokio::fs::remove_file(&cache_audio).await;
                        let _ = tokio::fs::remove_file(&cache_meta).await;
                    }
                }
            }
        }

        let resolved = if let Some(fck) = fck_resolved {
            fck
        } else {
            let client = self.inner.ym_client.read().await.clone();
            client
                .resolve_audio_stream(track_id, req_quality)
                .await?
        };

        self.inner.resolved_cache.write().await.insert(
            track_id.to_string(),
            CachedResolve {
                stream: resolved.clone(),
                quality: req_quality.to_string(),
                resolved_at: Instant::now(),
            },
        );

        // Background streaming download & decrypt to disk cache so seeks & replay are instant.
        let inner_bg = self.inner.clone();
        let resolved_bg = resolved.clone();
        tokio::spawn(async move {
            let _ = cache_track_in_background(inner_bg, resolved_bg).await;
        });

        Ok(PreparedTrackStream {
            track_id: track_id.to_string(),
            stream_url: self.build_stream_url(track_id),
            codec: resolved.codec.clone(),
            bitrate: resolved.bitrate,
            quality_badge: resolved.quality_badge(),
            from_cache: false,
        })
    }

    pub async fn download_track_offline(
        &self,
        track_id: &str,
        quality: &str,
    ) -> Result<PreparedTrackStream, StreamError> {
        let req_quality = normalize_stream_quality(quality);
        let safe_id = sanitize_id(track_id);
        let off_audio = self.inner.offline_dir.join(format!("{safe_id}.audio"));
        let off_meta = self.inner.offline_dir.join(format!("{safe_id}.meta.json"));

        // Already downloaded offline
        if off_audio.exists() {
            if let Ok(raw) = tokio::fs::read_to_string(&off_meta).await {
                if let Ok(meta) = serde_json::from_str::<ResolvedAudioStream>(&raw) {
                    return Ok(PreparedTrackStream {
                        track_id: track_id.to_string(),
                        stream_url: self.build_stream_url(track_id),
                        codec: meta.codec.clone(),
                        bitrate: meta.bitrate,
                        quality_badge: meta.quality_badge(),
                        from_cache: true,
                    });
                }
            }
        }

        // Fast-path: move from rolling cache into offline app data if quality matches
        let cache_audio = self.inner.cache_dir.join(format!("{safe_id}.audio"));
        let cache_meta = self.inner.cache_dir.join(format!("{safe_id}.meta.json"));
        if cache_audio.exists() && cache_meta.exists() {
            if let Ok(raw) = tokio::fs::read_to_string(&cache_meta).await {
                if let Ok(meta) = serde_json::from_str::<ResolvedAudioStream>(&raw) {
                    if meta.transport == "fckcensor" || cache_matches_quality(&meta, req_quality) {
                        if tokio::fs::rename(&cache_audio, &off_audio).await.is_err() {
                            let _ = tokio::fs::copy(&cache_audio, &off_audio).await;
                            let _ = tokio::fs::remove_file(&cache_audio).await;
                        }
                        if tokio::fs::rename(&cache_meta, &off_meta).await.is_err() {
                            let _ = tokio::fs::copy(&cache_meta, &off_meta).await;
                            let _ = tokio::fs::remove_file(&cache_meta).await;
                        }
                        return Ok(PreparedTrackStream {
                            track_id: track_id.to_string(),
                            stream_url: self.build_stream_url(track_id),
                            codec: meta.codec.clone(),
                            bitrate: meta.bitrate,
                            quality_badge: meta.quality_badge(),
                            from_cache: true,
                        });
                    }
                }
            }
        }

        // Download & decrypt directly into offline_dir via streaming chunks
        let resolved = if let Some(fck) = resolve_fck_censor_stream(&self.inner, track_id).await {
            fck
        } else {
            let client = self.inner.ym_client.read().await.clone();
            client
                .resolve_audio_stream(track_id, req_quality)
                .await?
        };
        let resp = send_with_retry(&self.inner.http, &resolved.url, None)
            .await
            .map_err(StreamError::Bind)?;

        if !resp.status().is_success() {
            return Err(StreamError::Bind(format!(
                "Upstream returned {}",
                resp.status()
            )));
        }

        let tmp = self.inner.offline_dir.join(format!("{safe_id}.audio.tmp"));
        let mut file = tokio::fs::File::create(&tmp)
            .await
            .map_err(|e| StreamError::Bind(e.to_string()))?;

        let mut cipher = build_aes_ctr(resolved.decryption_key_hex.as_deref(), 0)?;

        let mut stream = resp.bytes_stream();
        while let Some(chunk) = stream.next().await {
            let bytes = chunk.map_err(|e| StreamError::Bind(e.to_string()))?;
            if let Some(ref mut c) = cipher {
                let mut buf = bytes.to_vec();
                c.apply_keystream(&mut buf);
                file.write_all(&buf)
                    .await
                    .map_err(|e| StreamError::Bind(e.to_string()))?;
            } else {
                file.write_all(&bytes)
                    .await
                    .map_err(|e| StreamError::Bind(e.to_string()))?;
            }
        }
        let _ = file.flush().await;
        drop(file);

        let _ = tokio::fs::rename(&tmp, &off_audio).await;
        if let Ok(json) = serde_json::to_string(&resolved) {
            let _ = tokio::fs::write(&off_meta, json).await;
        }

        Ok(PreparedTrackStream {
            track_id: track_id.to_string(),
            stream_url: self.build_stream_url(track_id),
            codec: resolved.codec.clone(),
            bitrate: resolved.bitrate,
            quality_badge: resolved.quality_badge(),
            from_cache: true,
        })
    }

    pub async fn register_local_file(&self, local_id: &str, path: PathBuf) {
        self.inner
            .local_files
            .write()
            .await
            .insert(local_id.to_string(), path);
    }

    pub async fn prepare_local_track(&self, local_id: &str) -> Result<PreparedTrackStream, StreamError> {
        let path = self
            .inner
            .local_files
            .read()
            .await
            .get(local_id)
            .cloned()
            .ok_or_else(|| StreamError::Bind("Local file not found".to_string()))?;
        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("mp3")
            .to_lowercase();
        let badge = ext.to_uppercase();
        Ok(PreparedTrackStream {
            track_id: local_id.to_string(),
            stream_url: format!(
                "http://127.0.0.1:{}/local/{}?token={}",
                self.port, local_id, self.inner.config.session_secret
            ),
            codec: ext,
            bitrate: 0,
            quality_badge: badge,
            from_cache: true,
        })
    }

    pub async fn remove_offline_track(&self, track_id: &str) {
        let safe_id = sanitize_id(track_id);
        let _ = tokio::fs::remove_file(self.inner.offline_dir.join(format!("{safe_id}.audio"))).await;
        let _ = tokio::fs::remove_file(self.inner.offline_dir.join(format!("{safe_id}.meta.json"))).await;
    }

    /// Returns a map of track ID stem -> file size in bytes for all offline `.audio` files.
    pub async fn get_offline_track_sizes(&self) -> HashMap<String, u64> {
        let mut sizes = HashMap::new();
        let Ok(mut rd) = tokio::fs::read_dir(&self.inner.offline_dir).await else {
            return sizes;
        };
        while let Ok(Some(entry)) = rd.next_entry().await {
            let path = entry.path();
            if !path.is_file() {
                continue;
            }
            let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
                continue;
            };
            let Some(id_stem) = name.strip_suffix(".audio") else {
                continue;
            };
            if let Ok(meta) = entry.metadata().await {
                sizes.insert(id_stem.to_string(), meta.len());
            }
        }
        sizes
    }

    /// Prunes cached stream files so only non-downloaded tracks in `keep_ids` remain in `cache_dir`.
    pub async fn prune_stream_cache(&self, keep_ids: &[String]) {
        let keep_set: HashSet<String> = keep_ids.iter().map(|id| sanitize_id(id)).collect();
        let in_flight = self.inner.in_flight_cache.lock().await.clone();

        let Ok(mut rd) = tokio::fs::read_dir(&self.inner.cache_dir).await else {
            return;
        };
        while let Ok(Some(entry)) = rd.next_entry().await {
            let path = entry.path();
            if !path.is_file() {
                continue;
            }
            let Some(file_name) = path.file_name().and_then(|n| n.to_str()) else {
                continue;
            };
            let track_stem = if let Some(s) = file_name.strip_suffix(".audio") {
                Some(s)
            } else if let Some(s) = file_name.strip_suffix(".meta.json") {
                Some(s)
            } else {
                None
            };
            let Some(safe_id) = track_stem else {
                continue;
            };
            if in_flight.contains(safe_id) {
                continue;
            }
            let is_offline = self
                .inner
                .offline_dir
                .join(format!("{safe_id}.audio"))
                .exists();
            if is_offline || !keep_set.contains(safe_id) {
                let _ = tokio::fs::remove_file(&path).await;
            }
        }
    }

    fn build_stream_url(&self, track_id: &str) -> String {
        format!(
            "http://127.0.0.1:{}/stream/{}?token={}",
            self.port, track_id, self.inner.config.session_secret
        )
    }

    /// Lazily binds an HTTP listener on 0.0.0.0:0 for LAN streaming (DLNA / Chromecast).
    pub async fn ensure_lan_port(&self) -> Result<u16, StreamError> {
        if let Some(port) = *self.inner.lan_port.read().await {
            return Ok(port);
        }
        let mut guard = self.inner.lan_port.write().await;
        if let Some(port) = *guard {
            return Ok(port);
        }
        let listener = TcpListener::bind("0.0.0.0:0")
            .await
            .map_err(|e| StreamError::Bind(e.to_string()))?;
        let port = listener
            .local_addr()
            .map_err(|e| StreamError::Bind(e.to_string()))?
            .port();
        let app = build_router(self.inner.clone());
        tokio::spawn(async move {
            let _ = axum::serve(listener, app).await;
        });
        *guard = Some(port);
        Ok(port)
    }

    pub fn build_lan_stream_url(
        &self,
        lan_ip: &str,
        lan_port: u16,
        track_id: &str,
        codec: &str,
    ) -> String {
        let ext = extension_for_codec(codec);
        let secret = &self.inner.config.session_secret;
        if track_id.starts_with("local:") {
            format!("http://{lan_ip}:{lan_port}/local/{track_id}/track.{ext}?token={secret}")
        } else {
            format!("http://{lan_ip}:{lan_port}/stream/{track_id}/track.{ext}?token={secret}")
        }
    }
}

pub fn content_type_for_codec(codec: &str) -> &'static str {
    let lower = codec.trim().to_ascii_lowercase();
    if lower.contains("flac") {
        "audio/flac"
    } else if lower.contains("aac") || lower.contains("m4a") || lower.contains("mp4") {
        "audio/mp4"
    } else if lower.contains("ogg") || lower.contains("opus") {
        "audio/ogg"
    } else if lower.contains("wav") {
        "audio/wav"
    } else {
        "audio/mpeg"
    }
}

fn extension_for_codec(codec: &str) -> &'static str {
    let lower = codec.trim().to_ascii_lowercase();
    if lower.contains("flac") {
        "flac"
    } else if lower.contains("aac") || lower.contains("m4a") || lower.contains("mp4") {
        "m4a"
    } else if lower.contains("ogg") || lower.contains("opus") {
        "ogg"
    } else if lower.contains("wav") {
        "wav"
    } else {
        "mp3"
    }
}

fn build_router(inner: Arc<ProxyInner>) -> Router {
    Router::new()
        .route("/stream/{track_id}", get(handle_stream_request))
        .route(
            "/stream/{track_id}/{_filename}",
            get(handle_stream_request_named),
        )
        .route("/local/{local_id}", get(handle_local_request))
        .route(
            "/local/{local_id}/{_filename}",
            get(handle_local_request_named),
        )
        .with_state(inner)
}

async fn handle_local_request_named(
    AxumPath((local_id, _filename)): AxumPath<(String, String)>,
    query: Query<StreamQuery>,
    req_headers: HeaderMap,
    state: State<Arc<ProxyInner>>,
) -> Response {
    handle_local_request(AxumPath(local_id), query, req_headers, state).await
}

async fn handle_stream_request_named(
    AxumPath((track_id, _filename)): AxumPath<(String, String)>,
    query: Query<StreamQuery>,
    req_headers: HeaderMap,
    state: State<Arc<ProxyInner>>,
) -> Response {
    handle_stream_request(AxumPath(track_id), query, req_headers, state).await
}

#[derive(Deserialize)]
struct StreamQuery {
    token: Option<String>,
}

async fn handle_local_request(
    AxumPath(local_id): AxumPath<String>,
    Query(query): Query<StreamQuery>,
    req_headers: HeaderMap,
    State(inner): State<Arc<ProxyInner>>,
) -> Response {
    if query.token.as_deref() != Some(inner.config.session_secret.as_str()) {
        return (StatusCode::FORBIDDEN, "Invalid stream session token").into_response();
    }
    let Some(path) = inner.local_files.read().await.get(&local_id).cloned() else {
        return (StatusCode::NOT_FOUND, "Local track not registered").into_response();
    };
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("mp3")
        .to_lowercase();
    let content_type = match ext.as_str() {
        "flac" => "audio/flac",
        "m4a" | "aac" => "audio/mp4",
        "ogg" => "audio/ogg",
        "wav" => "audio/wav",
        _ => "audio/mpeg",
    };
    match serve_cached_file(&path, content_type, &req_headers).await {
        Ok(resp) => resp,
        Err(_) => (StatusCode::NOT_FOUND, "Failed to read local file").into_response(),
    }
}

async fn handle_stream_request(
    AxumPath(track_id): AxumPath<String>,
    Query(query): Query<StreamQuery>,
    req_headers: HeaderMap,
    State(inner): State<Arc<ProxyInner>>,
) -> Response {
    if query.token.as_deref() != Some(inner.config.session_secret.as_str()) {
        return (StatusCode::FORBIDDEN, "Invalid stream session token").into_response();
    }

    let safe_id = sanitize_id(&track_id);

    // 1. Serve from pinned offline storage first, then local auto-cache (if codec & transport match active resolve)
    let expected = inner
        .resolved_cache
        .read()
        .await
        .get(&track_id)
        .map(|c| (c.stream.codec.clone(), c.stream.transport.clone()));

    for dir in [&inner.offline_dir, &inner.cache_dir] {
        let audio_file = dir.join(format!("{safe_id}.audio"));
        let meta_file = dir.join(format!("{safe_id}.meta.json"));
        if audio_file.exists() {
            let meta_opt = tokio::fs::read_to_string(&meta_file)
                .await
                .ok()
                .and_then(|s| serde_json::from_str::<ResolvedAudioStream>(&s).ok());

            if dir == &inner.cache_dir {
                if let (Some((exp_codec, exp_transport)), Some(meta)) = (&expected, &meta_opt) {
                    if &meta.codec != exp_codec || &meta.transport != exp_transport {
                        continue;
                    }
                }
            }

            let content_type = meta_opt
                .map(|m| m.content_type())
                .unwrap_or("audio/mpeg");

            if let Ok(resp) = serve_cached_file(&audio_file, content_type, &req_headers).await {
                return resp;
            }
        }
    }

    // 2. Otherwise resolve upstream & proxy with on-the-fly AES-128-CTR decryption + Range support
    let mut resolved = match get_or_refresh_resolved(&inner, &track_id, false).await {
        Ok(r) => r,
        Err(e) => return (StatusCode::BAD_GATEWAY, format!("Resolve error: {e}")).into_response(),
    };

    let range_header = req_headers
        .get(RANGE)
        .and_then(|v| v.to_str().ok())
        .map(str::to_string);

    let mut upstream_resp = match send_with_retry(&inner.http, &resolved.url, range_header.as_deref()).await {
        Ok(r) => r,
        Err(e) => return (StatusCode::BAD_GATEWAY, format!("Upstream error: {e}")).into_response(),
    };

    // Re-resolve once if CDN signed URL expired (403/410)
    if matches!(
        upstream_resp.status(),
        reqwest::StatusCode::FORBIDDEN | reqwest::StatusCode::GONE
    ) {
        if let Ok(fresh) = get_or_refresh_resolved(&inner, &track_id, true).await {
            resolved = fresh;
            if let Ok(r) = send_with_retry(&inner.http, &resolved.url, range_header.as_deref()).await {
                upstream_resp = r;
            }
        }
    }

    let (status, actual_start) = if upstream_resp.status() == reqwest::StatusCode::PARTIAL_CONTENT {
        let cr_start = upstream_resp
            .headers()
            .get(CONTENT_RANGE)
            .and_then(|v| v.to_str().ok())
            .and_then(parse_content_range_start);
        let fallback_start = range_header
            .as_deref()
            .and_then(parse_range_start)
            .unwrap_or(0);
        (StatusCode::PARTIAL_CONTENT, cr_start.unwrap_or(fallback_start))
    } else if upstream_resp.status().is_success() {
        (StatusCode::OK, 0)
    } else {
        return (
            StatusCode::BAD_GATEWAY,
            format!("Upstream status: {}", upstream_resp.status()),
        )
            .into_response();
    };

    let mut out_headers = cors_headers();
    out_headers.insert(CONTENT_TYPE, HeaderValue::from_static(resolved.content_type()));
    out_headers.insert(ACCEPT_RANGES, HeaderValue::from_static("bytes"));
    if let Some(cl) = upstream_resp.headers().get(CONTENT_LENGTH) {
        if let Ok(v) = HeaderValue::from_bytes(cl.as_bytes()) {
            out_headers.insert(CONTENT_LENGTH, v);
        }
    }
    if let Some(cr) = upstream_resp.headers().get(CONTENT_RANGE) {
        if let Ok(v) = HeaderValue::from_bytes(cr.as_bytes()) {
            out_headers.insert(CONTENT_RANGE, v);
        }
    }

    let cipher_opt = match build_aes_ctr(resolved.decryption_key_hex.as_deref(), actual_start) {
        Ok(c) => c,
        Err(e) => return (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()).into_response(),
    };

    let stream = upstream_resp.bytes_stream().scan(cipher_opt, |cipher, chunk| {
        let out = match chunk {
            Ok(bytes) => {
                if let Some(c) = cipher.as_mut() {
                    let mut buf = bytes.to_vec();
                    c.apply_keystream(&mut buf);
                    Ok(axum::body::Bytes::from(buf))
                } else {
                    Ok(bytes)
                }
            }
            Err(e) => Err(std::io::Error::other(e)),
        };
        futures_util::future::ready(Some(out))
    });

    (status, out_headers, Body::from_stream(stream)).into_response()
}

async fn send_with_retry(
    http: &reqwest::Client,
    url: &str,
    range_header: Option<&str>,
) -> Result<reqwest::Response, String> {
    let delays = [0u64, 150, 350];
    let mut last_err = String::new();
    for (attempt, delay_ms) in delays.iter().enumerate() {
        if attempt > 0 {
            tokio::time::sleep(Duration::from_millis(*delay_ms)).await;
        }
        let mut req = http.get(url);
        if let Some(rh) = range_header {
            req = req.header(RANGE, rh);
        }
        match req.send().await {
            Ok(resp) => {
                if resp.status().is_server_error() && attempt + 1 < delays.len() {
                    last_err = format!("Upstream {}", resp.status());
                    continue;
                }
                return Ok(resp);
            }
            Err(e) => {
                last_err = e.to_string();
            }
        }
    }
    Err(last_err)
}

async fn resolve_fck_censor_stream(
    inner: &ProxyInner,
    track_id: &str,
) -> Option<ResolvedAudioStream> {
    if !inner.fck_censor_enabled.load(Ordering::Relaxed) {
        return None;
    }
    let clean_id = track_id.split(':').next().unwrap_or(track_id);
    let url = {
        let guard = inner.fck_censor_tracks.read().await;
        guard
            .get(track_id)
            .or_else(|| guard.get(clean_id))
            .cloned()
    }?;
    Some(ResolvedAudioStream {
        track_id: track_id.to_string(),
        url,
        codec: "mp3".to_string(),
        bitrate: 320,
        quality: "fckcensor".to_string(),
        transport: "fckcensor".to_string(),
        decryption_key_hex: None,
    })
}

fn load_fck_censor_from_disk(path: &Path) -> HashMap<String, String> {
    let Ok(raw) = std::fs::read_to_string(path) else {
        return HashMap::new();
    };
    serde_json::from_str::<FckCensorListDoc>(&raw)
        .map(|doc| doc.tracks)
        .unwrap_or_default()
}

async fn refresh_fck_censor_inner(inner: &ProxyInner) -> Result<usize, String> {
    let resp = inner
        .http
        .get(FCK_CENSOR_LIST_URL)
        .header("User-Agent", "YandexMusicGenesis/1.0")
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !resp.status().is_success() {
        return Err(format!("FckCensor HTTP {}", resp.status()));
    }
    let raw = resp.text().await.map_err(|e| e.to_string())?;
    let doc: FckCensorListDoc = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
    let count = doc.tracks.len();
    *inner.fck_censor_tracks.write().await = doc.tracks;
    let cache_path = inner.cache_dir.join(FCK_CENSOR_CACHE_FILE);
    let _ = tokio::fs::write(&cache_path, raw.as_bytes()).await;
    Ok(count)
}

async fn get_or_refresh_resolved(
    inner: &ProxyInner,
    track_id: &str,
    force_refresh: bool,
) -> Result<ResolvedAudioStream, StreamError> {
    if let Some(fck) = resolve_fck_censor_stream(inner, track_id).await {
        return Ok(fck);
    }
    let mut stored_quality = "lossless".to_string();
    {
        let cache = inner.resolved_cache.read().await;
        if let Some(entry) = cache.get(track_id) {
            stored_quality = entry.quality.clone();
            if !force_refresh && entry.resolved_at.elapsed() < Duration::from_secs(RESOLVED_TTL_SECS)
            {
                return Ok(entry.stream.clone());
            }
        }
    }
    let client = inner.ym_client.read().await.clone();
    let resolved = client
        .resolve_audio_stream(track_id, &stored_quality)
        .await?;
    inner.resolved_cache.write().await.insert(
        track_id.to_string(),
        CachedResolve {
            stream: resolved.clone(),
            quality: stored_quality,
            resolved_at: Instant::now(),
        },
    );
    Ok(resolved)
}

async fn serve_cached_file(
    path: &Path,
    content_type: &'static str,
    req_headers: &HeaderMap,
) -> Result<Response, std::io::Error> {
    let mut file = tokio::fs::File::open(path).await?;
    let total_len = file.metadata().await?.len();

    let mut headers = cors_headers();
    headers.insert(CONTENT_TYPE, HeaderValue::from_static(content_type));
    headers.insert(ACCEPT_RANGES, HeaderValue::from_static("bytes"));

    if let Some(range_str) = req_headers.get(RANGE).and_then(|v| v.to_str().ok()) {
        if let Some((start, end)) = parse_byte_range(range_str, total_len) {
            let chunk_len = end - start + 1;
            file.seek(std::io::SeekFrom::Start(start)).await?;

            headers.insert(
                CONTENT_LENGTH,
                HeaderValue::from_str(&chunk_len.to_string()).unwrap(),
            );
            headers.insert(
                CONTENT_RANGE,
                HeaderValue::from_str(&format!("bytes {start}-{end}/{total_len}")).unwrap(),
            );
            let body = stream_file_range(file, chunk_len);
            return Ok((StatusCode::PARTIAL_CONTENT, headers, body).into_response());
        }
    }

    headers.insert(
        CONTENT_LENGTH,
        HeaderValue::from_str(&total_len.to_string()).unwrap(),
    );
    let body = stream_file_range(file, total_len);
    Ok((StatusCode::OK, headers, body).into_response())
}

fn stream_file_range(file: tokio::fs::File, remaining: u64) -> Body {
    let stream = futures_util::stream::unfold((file, remaining), |(mut f, rem)| async move {
        if rem == 0 {
            return None;
        }
        let to_read = (rem as usize).min(STREAM_CHUNK_SIZE);
        let mut buf = vec![0u8; to_read];
        match f.read(&mut buf).await {
            Ok(0) => None,
            Ok(n) => {
                buf.truncate(n);
                let bytes = axum::body::Bytes::from(buf);
                Some((Ok::<_, std::io::Error>(bytes), (f, rem - n as u64)))
            }
            Err(e) => Some((Err(e), (f, 0))),
        }
    });
    Body::from_stream(stream)
}

async fn cache_track_in_background(
    inner: Arc<ProxyInner>,
    resolved: ResolvedAudioStream,
) -> Result<(), StreamError> {
    let safe_id = sanitize_id(&resolved.track_id);

    // Do not cache tracks already stored in offline app data
    if inner.offline_dir.join(format!("{safe_id}.audio")).exists() {
        return Ok(());
    }

    let final_path = inner.cache_dir.join(format!("{safe_id}.audio"));
    let part_path = inner.cache_dir.join(format!("{safe_id}.audio.part"));
    let meta_path = inner.cache_dir.join(format!("{safe_id}.meta.json"));

    if final_path.exists() {
        return Ok(());
    }

    {
        let mut guard = inner.in_flight_cache.lock().await;
        if !guard.insert(safe_id.clone()) {
            return Ok(());
        }
    }

    let result = async {
        let resp = send_with_retry(&inner.http, &resolved.url, None)
            .await
            .map_err(StreamError::Bind)?;
        if !resp.status().is_success() {
            return Ok(());
        }

        let mut file = tokio::fs::File::create(&part_path)
            .await
            .map_err(|e| StreamError::Bind(e.to_string()))?;

        let mut cipher = build_aes_ctr(resolved.decryption_key_hex.as_deref(), 0)?;
        let mut stream = resp.bytes_stream();
        while let Some(chunk) = stream.next().await {
            let bytes = match chunk {
                Ok(b) => b,
                Err(e) => {
                    let _ = tokio::fs::remove_file(&part_path).await;
                    return Err(StreamError::Bind(e.to_string()));
                }
            };
            if let Some(ref mut c) = cipher {
                let mut buf = bytes.to_vec();
                c.apply_keystream(&mut buf);
                if let Err(e) = file.write_all(&buf).await {
                    let _ = tokio::fs::remove_file(&part_path).await;
                    return Err(StreamError::Bind(e.to_string()));
                }
            } else if let Err(e) = file.write_all(&bytes).await {
                let _ = tokio::fs::remove_file(&part_path).await;
                return Err(StreamError::Bind(e.to_string()));
            }
        }
        let _ = file.flush().await;
        drop(file);

        let _ = tokio::fs::rename(&part_path, &final_path).await;
        if let Ok(meta_json) = serde_json::to_string(&resolved) {
            let _ = tokio::fs::write(&meta_path, meta_json).await;
        }
        let _ = enforce_lru_limit(&inner.cache_dir, inner.config.max_auto_cache_bytes).await;
        Ok(())
    }
    .await;

    inner.in_flight_cache.lock().await.remove(&safe_id);
    result
}

async fn enforce_lru_limit(cache_dir: &Path, max_bytes: u64) -> std::io::Result<()> {
    let mut entries = Vec::new();
    let mut total: u64 = 0;

    let mut rd = tokio::fs::read_dir(cache_dir).await?;
    while let Some(entry) = rd.next_entry().await? {
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) == Some("audio") {
            if let Ok(meta) = entry.metadata().await {
                let len = meta.len();
                let modified = meta.modified().unwrap_or(std::time::SystemTime::UNIX_EPOCH);
                total += len;
                entries.push((path, len, modified));
            }
        }
    }

    if total <= max_bytes {
        return Ok(());
    }

    entries.sort_by_key(|(_, _, m)| *m);
    for (path, len, _) in entries {
        if total <= max_bytes {
            break;
        }
        let _ = tokio::fs::remove_file(&path).await;
        let meta_path = path.with_extension("meta.json");
        let _ = tokio::fs::remove_file(&meta_path).await;
        total = total.saturating_sub(len);
    }
    Ok(())
}

fn build_aes_ctr(
    key_hex: Option<&str>,
    byte_offset: u64,
) -> Result<Option<Aes128Ctr>, StreamError> {
    let Some(hex_str) = key_hex.map(str::trim).filter(|s| !s.is_empty()) else {
        return Ok(None);
    };
    let key_bytes = hex::decode(hex_str).map_err(|e| StreamError::Crypto(e.to_string()))?;
    if key_bytes.len() != 16 {
        return Err(StreamError::Crypto(format!(
            "Expected 16-byte AES-128 key, got {} bytes",
            key_bytes.len()
        )));
    }
    let iv = [0u8; 16];
    let mut cipher = Aes128Ctr::new(key_bytes.as_slice().into(), &iv.into());
    if byte_offset > 0 {
        cipher.seek(byte_offset);
    }
    Ok(Some(cipher))
}

fn parse_content_range_start(header: &str) -> Option<u64> {
    let rest = header.strip_prefix("bytes ")?;
    let start_str = rest.split('-').next()?.trim();
    start_str.parse::<u64>().ok()
}

fn parse_range_start(header: &str) -> Option<u64> {
    let rest = header.strip_prefix("bytes=")?;
    let start_str = rest.split('-').next()?.trim();
    start_str.parse::<u64>().ok()
}

fn parse_byte_range(header: &str, total: u64) -> Option<(u64, u64)> {
    if total == 0 {
        return None;
    }
    let rest = header.strip_prefix("bytes=")?;
    let mut parts = rest.splitn(2, '-');
    let start = parts.next()?.trim().parse::<u64>().ok()?;
    let end_raw = parts.next()?.trim();
    let end = if end_raw.is_empty() {
        total - 1
    } else {
        end_raw.parse::<u64>().ok()?.min(total - 1)
    };
    if start <= end && start < total {
        Some((start, end))
    } else {
        None
    }
}

fn cors_headers() -> HeaderMap {
    let mut headers = HeaderMap::new();
    headers.insert(ACCESS_CONTROL_ALLOW_ORIGIN, HeaderValue::from_static("*"));
    headers.insert(
        ACCESS_CONTROL_ALLOW_METHODS,
        HeaderValue::from_static("GET, HEAD, OPTIONS"),
    );
    headers.insert(
        ACCESS_CONTROL_ALLOW_HEADERS,
        HeaderValue::from_static("Range, Content-Type"),
    );
    headers.insert(
        ACCESS_CONTROL_EXPOSE_HEADERS,
        HeaderValue::from_static("Content-Range, Content-Length, Accept-Ranges"),
    );
    headers.insert(
        CACHE_CONTROL,
        HeaderValue::from_static("no-store, no-cache, must-revalidate"),
    );
    headers.insert(
        "transferMode.dlna.org",
        HeaderValue::from_static("Streaming"),
    );
    headers.insert(
        "contentFeatures.dlna.org",
        HeaderValue::from_static(
            "DLNA.ORG_OP=01;DLNA.ORG_CI=0;DLNA.ORG_FLAGS=01700000000000000000000000000000",
        ),
    );
    headers
}

fn sanitize_id(id: &str) -> String {
    id.chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '_' })
        .collect()
}
