use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Emitter};
use tokio::io::AsyncWriteExt;
use tokio::sync::RwLock;
use ym_storage::StorageDb;

const GITHUB_RELEASES_API: &str =
    "https://api.github.com/repos/ikuza47/Genesis/releases?per_page=10";
const GITHUB_LATEST_WEB_URL: &str =
    "https://github.com/ikuza47/Genesis/releases/latest";
const GITHUB_RELEASES_ATOM_URL: &str =
    "https://github.com/ikuza47/Genesis/releases.atom";
const GITHUB_REPO_WEB_BASE: &str = "https://github.com/ikuza47/Genesis";
const KV_AUTO_UPDATE: &str = "auto_update_enabled";
const LOCAL_CHANGELOG: &str = include_str!("../../CHANGELOG.md");

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum UpdateStatus {
    Idle,
    Checking,
    Available,
    Downloading,
    Ready,
    UpToDate,
    Error,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateStateDto {
    pub status: UpdateStatus,
    pub current_version: String,
    pub current_release_notes: Option<String>,
    pub latest_version: Option<String>,
    pub release_notes: Option<String>,
    pub release_url: Option<String>,
    pub download_progress: u8,
    pub downloaded_path: Option<String>,
    pub error: Option<String>,
    pub auto_update_enabled: bool,
}

#[derive(Debug, Deserialize)]
struct GitHubRelease {
    tag_name: String,
    html_url: String,
    body: Option<String>,
    #[serde(default)]
    draft: bool,
    #[serde(default)]
    assets: Vec<GitHubAsset>,
}

#[derive(Debug, Deserialize)]
struct GitHubAsset {
    name: String,
    browser_download_url: String,
}

fn extract_tag_from_release_url(url: &str) -> Option<String> {
    let marker = "/releases/tag/";
    let idx = url.find(marker)?;
    let rest = &url[idx + marker.len()..];
    let tag = rest
        .split(['?', '#', '"', '\'', '<', '>', '/'])
        .next()?
        .trim();
    if tag.is_empty() {
        None
    } else {
        Some(tag.to_string())
    }
}

fn extract_tags_from_atom(xml: &str) -> Vec<String> {
    let mut tags = Vec::new();
    let marker = "/releases/tag/";
    let mut cursor = 0usize;
    while let Some(rel) = xml[cursor..].find(marker) {
        let start = cursor + rel + marker.len();
        let rest = &xml[start..];
        let end = rest
            .find(['"', '\'', '<', '>', '?', '#', ' ', '\r', '\n'])
            .unwrap_or(rest.len());
        let tag = rest[..end].trim().trim_end_matches('/');
        if !tag.is_empty() && !tags.iter().any(|t| t == tag) {
            tags.push(tag.to_string());
        }
        cursor = start + end;
    }
    tags
}

fn build_web_release(tag: String) -> GitHubRelease {
    let html_url = format!("{GITHUB_REPO_WEB_BASE}/releases/tag/{tag}");
    let dl_base = format!("{GITHUB_REPO_WEB_BASE}/releases/download/{tag}");
    GitHubRelease {
        tag_name: tag,
        html_url,
        body: None,
        draft: false,
        assets: vec![
            GitHubAsset {
                name: "yandex-music-genesis-setup.exe".to_string(),
                browser_download_url: format!("{dl_base}/yandex-music-genesis-setup.exe"),
            },
            GitHubAsset {
                name: "yandex-music-genesis-setup.exe.sha256".to_string(),
                browser_download_url: format!("{dl_base}/yandex-music-genesis-setup.exe.sha256"),
            },
            GitHubAsset {
                name: "yandex-music-genesis-signed.apk".to_string(),
                browser_download_url: format!("{dl_base}/yandex-music-genesis-signed.apk"),
            },
            GitHubAsset {
                name: "yandex-music-genesis-signed.apk.sha256".to_string(),
                browser_download_url: format!("{dl_base}/yandex-music-genesis-signed.apk.sha256"),
            },
        ],
    }
}

pub fn parse_core_version(raw: &str) -> Option<(u64, u64, u64)> {
    let trimmed = raw.trim().trim_start_matches(['v', 'V']);
    let core = trimmed
        .split(['-', '+'])
        .next()
        .unwrap_or("")
        .trim();
    let mut parts = core.split('.');
    let major = parts.next()?.parse::<u64>().ok()?;
    let minor = parts.next().unwrap_or("0").parse::<u64>().ok()?;
    let patch = parts.next().unwrap_or("0").parse::<u64>().ok()?;
    Some((major, minor, patch))
}

pub fn is_newer_version(current: &str, candidate: &str) -> bool {
    match (parse_core_version(current), parse_core_version(candidate)) {
        (Some(cur), Some(cand)) => cand > cur,
        _ => false,
    }
}

pub fn extract_changelog_section(changelog: &str, version: &str) -> Option<String> {
    let target = version.trim().trim_start_matches(['v', 'V']);
    if target.is_empty() {
        return None;
    }
    let target_core = target.split(['-', '+']).next().unwrap_or("");
    let lines: Vec<&str> = changelog.lines().collect();

    let parse_heading_token = |line: &str| -> Option<String> {
        let trimmed = line.trim();
        let rest = trimmed.strip_prefix("## ")?.trim();
        let token = if let Some(inner) = rest.strip_prefix('[') {
            inner.split(']').next().unwrap_or("").trim()
        } else {
            rest.split_whitespace().next().unwrap_or("").trim()
        };
        let clean = token.trim_start_matches(['v', 'V']);
        if clean.is_empty() || clean.eq_ignore_ascii_case("unreleased") {
            None
        } else {
            Some(clean.to_string())
        }
    };

    let collect_body = |start_idx: usize| -> Option<String> {
        let mut body = Vec::new();
        for line in &lines[start_idx..] {
            if line.trim_start().starts_with("## ") {
                break;
            }
            body.push(*line);
        }
        let text = body.join("\n").trim().to_string();
        if text.is_empty() {
            None
        } else {
            Some(text)
        }
    };

    // 1. Exact version match first
    for (idx, line) in lines.iter().enumerate() {
        if let Some(token) = parse_heading_token(line) {
            if token == target {
                if let Some(body) = collect_body(idx + 1) {
                    return Some(body);
                }
            }
        }
    }

    // 2. Fallback to core SemVer (a.b.c) match
    if !target_core.is_empty() {
        for (idx, line) in lines.iter().enumerate() {
            if let Some(token) = parse_heading_token(line) {
                let token_core = token.split(['-', '+']).next().unwrap_or("");
                if token_core == target_core {
                    if let Some(body) = collect_body(idx + 1) {
                        return Some(body);
                    }
                }
            }
        }
    }

    None
}

fn sanitize_path_segment(raw: &str) -> String {
    let cleaned: String = raw
        .trim()
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect();
    if cleaned.is_empty() {
        "latest".to_string()
    } else {
        cleaned
    }
}

fn select_platform_asset(assets: &[GitHubAsset]) -> Option<(&GitHubAsset, Option<&GitHubAsset>)> {
    let primary = if cfg!(target_os = "windows") {
        assets
            .iter()
            .find(|a| a.name.eq_ignore_ascii_case("yandex-music-genesis-setup.exe"))
            .or_else(|| {
                assets.iter().find(|a| {
                    let lower = a.name.to_ascii_lowercase();
                    lower.ends_with("-setup.exe") || lower.ends_with("_setup.exe")
                })
            })?
    } else if cfg!(target_os = "android") {
        assets
            .iter()
            .find(|a| a.name.eq_ignore_ascii_case("yandex-music-genesis-signed.apk"))
            .or_else(|| {
                assets
                    .iter()
                    .find(|a| a.name.to_ascii_lowercase().ends_with(".apk"))
            })?
    } else {
        return None;
    };

    let expected_sha_name = format!("{}.sha256", primary.name);
    let sha_asset = assets
        .iter()
        .find(|a| a.name.eq_ignore_ascii_case(&expected_sha_name));

    Some((primary, sha_asset))
}

async fn file_sha256_hex(path: &Path) -> Result<String, String> {
    let bytes = tokio::fs::read(path).await.map_err(|e| e.to_string())?;
    let mut hasher = Sha256::new();
    hasher.update(&bytes);
    Ok(hex::encode(hasher.finalize()))
}

pub struct UpdateManager {
    http: reqwest::Client,
    db: Arc<StorageDb>,
    updates_dir: PathBuf,
    state: RwLock<UpdateStateDto>,
    downloaded_file: RwLock<Option<PathBuf>>,
    download_url: RwLock<Option<String>>,
    busy: AtomicBool,
    pending_install_spawned: AtomicBool,
}

impl UpdateManager {
    pub fn new(db: Arc<StorageDb>, cache_dir: &Path) -> Arc<Self> {
        let auto_update_enabled = db
            .get_json::<bool>(KV_AUTO_UPDATE)
            .ok()
            .flatten()
            .unwrap_or(true);
        let updates_dir = cache_dir.join("updates");
        let _ = std::fs::create_dir_all(&updates_dir);

        let http = reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(10))
            .timeout(Duration::from_secs(300))
            .user_agent(concat!("YandexMusicGenesis/", env!("CARGO_PKG_VERSION")))
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());

        let current_ver = env!("CARGO_PKG_VERSION").to_string();
        let current_release_notes = extract_changelog_section(LOCAL_CHANGELOG, &current_ver);

        Arc::new(Self {
            http,
            db,
            updates_dir,
            state: RwLock::new(UpdateStateDto {
                status: UpdateStatus::Idle,
                current_version: current_ver,
                current_release_notes,
                latest_version: None,
                release_notes: None,
                release_url: None,
                download_progress: 0,
                downloaded_path: None,
                error: None,
                auto_update_enabled,
            }),
            downloaded_file: RwLock::new(None),
            download_url: RwLock::new(None),
            busy: AtomicBool::new(false),
            pending_install_spawned: AtomicBool::new(false),
        })
    }

    pub fn is_auto_update_enabled(&self) -> bool {
        self.db
            .get_json::<bool>(KV_AUTO_UPDATE)
            .ok()
            .flatten()
            .unwrap_or(true)
    }

    pub async fn get_state(&self) -> UpdateStateDto {
        self.state.read().await.clone()
    }

    async fn emit_state(&self, app: &AppHandle) {
        let snap = self.state.read().await.clone();
        let _ = app.emit("updater:state", snap);
    }

    pub async fn set_auto_update_enabled(
        &self,
        app: &AppHandle,
        enabled: bool,
    ) -> Result<UpdateStateDto, String> {
        self.db
            .set_json(KV_AUTO_UPDATE, &enabled)
            .map_err(|e| e.to_string())?;
        {
            let mut st = self.state.write().await;
            st.auto_update_enabled = enabled;
        }
        self.emit_state(app).await;
        Ok(self.state.read().await.clone())
    }

    pub async fn check_for_updates(
        &self,
        app: &AppHandle,
        auto_download: bool,
    ) -> UpdateStateDto {
        if self
            .busy
            .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
            .is_err()
        {
            return self.get_state().await;
        }

        let res = self.run_check_and_download(app, auto_download).await;
        self.busy.store(false, Ordering::SeqCst);
        res
    }

    async fn run_check_and_download(
        &self,
        app: &AppHandle,
        auto_download: bool,
    ) -> UpdateStateDto {
        let current_ver = env!("CARGO_PKG_VERSION").to_string();
        {
            let mut st = self.state.write().await;
            st.status = UpdateStatus::Checking;
            st.error = None;
            st.download_progress = 0;
            st.downloaded_path = None;
        }
        self.emit_state(app).await;

        let releases = match self.fetch_releases().await {
            Ok(list) => list,
            Err(err) => {
                let mut st = self.state.write().await;
                st.status = UpdateStatus::Error;
                st.error = Some(err);
                drop(st);
                self.emit_state(app).await;
                return self.get_state().await;
            }
        };

        let best = releases
            .into_iter()
            .filter(|r| !r.draft && parse_core_version(&r.tag_name).is_some())
            .max_by_key(|r| parse_core_version(&r.tag_name).unwrap_or((0, 0, 0)));

        let Some(release) = best else {
            let mut st = self.state.write().await;
            st.status = UpdateStatus::UpToDate;
            drop(st);
            self.emit_state(app).await;
            return self.get_state().await;
        };

        let latest_ver = release
            .tag_name
            .trim()
            .trim_start_matches(['v', 'V'])
            .to_string();

        let resolved_notes = if let Some(body) = release.body.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            Some(body.to_string())
        } else {
            self.fetch_release_notes(&release.tag_name).await
        };

        if !is_newer_version(&current_ver, &latest_ver) {
            let mut st = self.state.write().await;
            st.status = UpdateStatus::UpToDate;
            st.latest_version = Some(latest_ver);
            st.release_url = Some(release.html_url);
            st.release_notes = resolved_notes;
            drop(st);
            self.emit_state(app).await;
            return self.get_state().await;
        }

        let Some((asset, sha_asset)) = select_platform_asset(&release.assets) else {
            let mut st = self.state.write().await;
            st.status = UpdateStatus::Available;
            st.latest_version = Some(latest_ver);
            st.release_url = Some(release.html_url);
            st.release_notes = resolved_notes;
            st.error = Some("Установочный файл для этой платформы ещё не опубликован".to_string());
            drop(st);
            self.emit_state(app).await;
            return self.get_state().await;
        };

        *self.download_url.write().await = Some(asset.browser_download_url.clone());

        let expected_sha = if let Some(sa) = sha_asset {
            self.fetch_sha256_text(&sa.browser_download_url).await.ok()
        } else {
            None
        };

        let ver_dir = self.updates_dir.join(sanitize_path_segment(&latest_ver));
        let final_path = ver_dir.join(&asset.name);

        if final_path.exists() {
            let cache_valid = match expected_sha.as_deref() {
                Some(exp) => file_sha256_hex(&final_path)
                    .await
                    .map(|actual| actual.eq_ignore_ascii_case(exp))
                    .unwrap_or(false),
                None => true,
            };
            if cache_valid {
                let ready_path = final_path.to_string_lossy().to_string();
                *self.downloaded_file.write().await = Some(final_path);
                let mut st = self.state.write().await;
                st.status = UpdateStatus::Ready;
                st.latest_version = Some(latest_ver);
                st.release_url = Some(release.html_url);
                st.release_notes = resolved_notes;
                st.download_progress = 100;
                st.downloaded_path = Some(ready_path);
                drop(st);
                self.emit_state(app).await;
                return self.get_state().await;
            } else {
                let _ = tokio::fs::remove_file(&final_path).await;
            }
        }

        {
            let mut st = self.state.write().await;
            st.status = if auto_download {
                UpdateStatus::Downloading
            } else {
                UpdateStatus::Available
            };
            st.latest_version = Some(latest_ver.clone());
            st.release_url = Some(release.html_url.clone());
            st.release_notes = resolved_notes;
            st.download_progress = 0;
        }
        self.emit_state(app).await;

        if !auto_download {
            return self.get_state().await;
        }

        match self
            .download_asset(
                app,
                &asset.browser_download_url,
                &ver_dir,
                &final_path,
                expected_sha.as_deref(),
            )
            .await
        {
            Ok(()) => {
                let ready_path = final_path.to_string_lossy().to_string();
                *self.downloaded_file.write().await = Some(final_path);
                let mut st = self.state.write().await;
                st.status = UpdateStatus::Ready;
                st.download_progress = 100;
                st.downloaded_path = Some(ready_path);
                st.error = None;
                drop(st);
                self.emit_state(app).await;
            }
            Err(err) if err.contains("HTTP 404") => {
                let mut st = self.state.write().await;
                st.status = UpdateStatus::Available;
                st.download_progress = 0;
                st.downloaded_path = None;
                st.error = Some("Релиз ещё собирается на GitHub, попробуйте позже".to_string());
                drop(st);
                self.emit_state(app).await;
            }
            Err(err) => {
                let mut st = self.state.write().await;
                st.status = UpdateStatus::Error;
                st.downloaded_path = None;
                st.error = Some(err);
                drop(st);
                self.emit_state(app).await;
            }
        }

        self.get_state().await
    }

    async fn fetch_releases(&self) -> Result<Vec<GitHubRelease>, String> {
        // 1. Primary: GitHub web redirect /releases/latest (no API rate limit)
        if let Ok(no_redir) = reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(10))
            .timeout(Duration::from_secs(15))
            .redirect(reqwest::redirect::Policy::none())
            .user_agent(concat!("YandexMusicGenesis/", env!("CARGO_PKG_VERSION")))
            .build()
        {
            if let Ok(resp) = no_redir.get(GITHUB_LATEST_WEB_URL).send().await {
                if let Some(loc) = resp
                    .headers()
                    .get(reqwest::header::LOCATION)
                    .and_then(|v| v.to_str().ok())
                {
                    if let Some(tag) = extract_tag_from_release_url(loc) {
                        return Ok(vec![build_web_release(tag)]);
                    }
                }
                if let Some(tag) = extract_tag_from_release_url(resp.url().as_str()) {
                    return Ok(vec![build_web_release(tag)]);
                }
            }
        }

        // 2. Fallback 1: GitHub Atom feed /releases.atom (also no API rate limit)
        if let Ok(resp) = self.http.get(GITHUB_RELEASES_ATOM_URL).send().await {
            if resp.status().is_success() {
                if let Ok(xml) = resp.text().await {
                    let tags = extract_tags_from_atom(&xml);
                    if !tags.is_empty() {
                        return Ok(tags.into_iter().map(build_web_release).collect());
                    }
                }
            }
        }

        // 3. Fallback 2: GitHub REST API
        let resp = self
            .http
            .get(GITHUB_RELEASES_API)
            .header("Accept", "application/vnd.github+json")
            .send()
            .await
            .map_err(|e| format!("Ошибка запроса к GitHub: {e}"))?;
        if !resp.status().is_success() {
            return Err(format!("GitHub вернул HTTP {}", resp.status()));
        }
        resp.json::<Vec<GitHubRelease>>()
            .await
            .map_err(|e| format!("Ошибка разбора ответа GitHub: {e}"))
    }

    pub async fn get_release_notes(&self, version: Option<&str>) -> Option<String> {
        let current_ver = env!("CARGO_PKG_VERSION");
        let target = version
            .map(str::trim)
            .filter(|v| !v.is_empty())
            .unwrap_or(current_ver);
        let normalized = target.trim_start_matches(['v', 'V']);

        if normalized == current_ver
            || parse_core_version(normalized) == parse_core_version(current_ver)
        {
            if let Some(local) = extract_changelog_section(LOCAL_CHANGELOG, normalized) {
                return Some(local);
            }
        }

        {
            let st = self.state.read().await;
            if let Some(latest) = st.latest_version.as_deref() {
                if (latest == normalized
                    || parse_core_version(latest) == parse_core_version(normalized))
                    && st.release_notes.is_some()
                {
                    return st.release_notes.clone();
                }
            }
        }

        let tag = if target.starts_with(['v', 'V']) {
            target.to_string()
        } else {
            format!("v{normalized}")
        };
        self.fetch_release_notes(&tag).await
    }

    async fn fetch_release_notes(&self, tag: &str) -> Option<String> {
        let current_ver = env!("CARGO_PKG_VERSION");
        let normalized = tag.trim().trim_start_matches(['v', 'V']);
        if normalized == current_ver
            || parse_core_version(normalized) == parse_core_version(current_ver)
        {
            if let Some(local) = extract_changelog_section(LOCAL_CHANGELOG, normalized) {
                return Some(local);
            }
        }

        let notes_url = format!("{GITHUB_REPO_WEB_BASE}/releases/download/{tag}/release-notes.md");
        if let Ok(resp) = self.http.get(&notes_url).send().await {
            if resp.status().is_success() {
                if let Ok(text) = resp.text().await {
                    let trimmed = text.trim();
                    if !trimmed.is_empty() {
                        return Some(trimmed.to_string());
                    }
                }
            }
        }

        extract_changelog_section(LOCAL_CHANGELOG, normalized)
    }

    async fn fetch_sha256_text(&self, url: &str) -> Result<String, String> {
        let resp = self
            .http
            .get(url)
            .send()
            .await
            .map_err(|e| e.to_string())?;
        if !resp.status().is_success() {
            return Err(format!("SHA256 HTTP {}", resp.status()));
        }
        let text = resp.text().await.map_err(|e| e.to_string())?;
        let token = text
            .split_whitespace()
            .next()
            .unwrap_or("")
            .trim()
            .to_ascii_lowercase();
        if token.len() == 64 && token.chars().all(|c| c.is_ascii_hexdigit()) {
            Ok(token)
        } else {
            Err("Invalid SHA256 format".to_string())
        }
    }

    async fn download_asset(
        &self,
        app: &AppHandle,
        url: &str,
        ver_dir: &Path,
        final_path: &Path,
        expected_sha: Option<&str>,
    ) -> Result<(), String> {
        tokio::fs::create_dir_all(ver_dir)
            .await
            .map_err(|e| format!("Не удалось создать папку обновлений: {e}"))?;

        let resp = self
            .http
            .get(url)
            .send()
            .await
            .map_err(|e| format!("Ошибка загрузки обновления: {e}"))?;
        if !resp.status().is_success() {
            return Err(format!("Ошибка загрузки (HTTP {})", resp.status()));
        }

        let total = resp.content_length().unwrap_or(0);
        let part_path = final_path.with_extension("part");
        let mut file = tokio::fs::File::create(&part_path)
            .await
            .map_err(|e| format!("Ошибка записи файла обновления: {e}"))?;

        let mut hasher = Sha256::new();
        let mut downloaded: u64 = 0;
        let mut last_pct: u8 = 0;
        let mut last_emit = Instant::now();
        let mut stream = resp.bytes_stream();

        while let Some(chunk) = stream.next().await {
            let bytes = match chunk {
                Ok(b) => b,
                Err(e) => {
                    let _ = tokio::fs::remove_file(&part_path).await;
                    return Err(format!("Обрыв загрузки обновления: {e}"));
                }
            };
            hasher.update(&bytes);
            if let Err(e) = file.write_all(&bytes).await {
                let _ = tokio::fs::remove_file(&part_path).await;
                return Err(format!("Ошибка сохранения обновления: {e}"));
            }
            downloaded += bytes.len() as u64;
            if total > 0 {
                let pct = ((downloaded.saturating_mul(100)) / total).min(99) as u8;
                if pct >= last_pct + 2 || last_emit.elapsed() >= Duration::from_millis(200) {
                    last_pct = pct;
                    last_emit = Instant::now();
                    self.state.write().await.download_progress = pct;
                    self.emit_state(app).await;
                }
            }
        }

        let _ = file.flush().await;
        drop(file);

        let actual_sha = hex::encode(hasher.finalize());
        if let Some(exp) = expected_sha {
            if !actual_sha.eq_ignore_ascii_case(exp) {
                let _ = tokio::fs::remove_file(&part_path).await;
                return Err("Контрольная сумма SHA-256 обновления не совпала".to_string());
            }
        }

        if final_path.exists() {
            let _ = tokio::fs::remove_file(final_path).await;
        }
        tokio::fs::rename(&part_path, final_path)
            .await
            .map_err(|e| format!("Не удалось сохранить установщик: {e}"))?;
        Ok(())
    }

    pub async fn install_update(&self, app: &AppHandle, relaunch: bool) -> Result<(), String> {
        #[cfg(target_os = "windows")]
        {
            use tauri::Manager;

            let installer_path = self
                .downloaded_file
                .read()
                .await
                .clone()
                .filter(|p| p.exists())
                .ok_or_else(|| "Файл обновления ещё не скачан".to_string())?;

            if self
                .pending_install_spawned
                .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
                .is_err()
            {
                return Ok(());
            }

            if let Err(err) =
                spawn_windows_installer_script(&self.updates_dir, &installer_path, relaunch)
            {
                self.pending_install_spawned.store(false, Ordering::SeqCst);
                return Err(err);
            }

            if relaunch {
                let tray_state = app.state::<crate::tray::TrayState>();
                tray_state.allow_exit.store(true, Ordering::SeqCst);
                crate::win_media::shutdown();
                app.state::<crate::discord_rpc::DiscordRpcState>()
                    .shutdown();
                if let Some(hud_win) =
                    app.get_webview_window(crate::hotkey_hud::HOTKEY_HUD_WINDOW_LABEL)
                {
                    let _ = hud_win.destroy();
                }
                app.exit(0);
            }
            return Ok(());
        }

        #[cfg(target_os = "android")]
        {
            use tauri_plugin_opener::OpenerExt;
            let _ = relaunch;
            if let Some(path) = self.downloaded_file.read().await.clone().filter(|p| p.exists()) {
                let path_str = path.to_string_lossy().to_string();
                if app.opener().open_path(&path_str, None::<&str>).is_ok() {
                    return Ok(());
                }
            }
            if let Some(url) = self.download_url.read().await.clone() {
                app.opener()
                    .open_url(&url, None::<&str>)
                    .map_err(|e| format!("Не удалось открыть установщик APK: {e}"))?;
                return Ok(());
            }
            return Err("Ссылка на обновление недоступна".to_string());
        }

        #[cfg(not(any(target_os = "windows", target_os = "android")))]
        {
            let _ = (app, relaunch);
            Err("Автообновление поддерживается на Windows и Android".to_string())
        }
    }

    pub fn try_apply_on_exit(&self, _app: &AppHandle) {
        #[cfg(target_os = "windows")]
        {
            let Ok(guard) = self.downloaded_file.try_read() else {
                return;
            };
            let Some(ref path) = *guard else {
                return;
            };
            if !path.exists() {
                return;
            }
            if self
                .pending_install_spawned
                .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
                .is_err()
            {
                return;
            }
            let _ = spawn_windows_installer_script(&self.updates_dir, path, false);
        }
    }
}

#[cfg(target_os = "windows")]
fn spawn_windows_installer_script(
    updates_dir: &Path,
    installer_path: &Path,
    relaunch: bool,
) -> Result<(), String> {
    use std::os::windows::process::CommandExt;

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    let script_path = updates_dir.join("apply-update.ps1");
    let script_body = r#"param([int]$ParentPid, [string]$Installer, [string]$RelaunchExe, [int]$DoRelaunch)
$ErrorActionPreference = 'SilentlyContinue'
for ($i = 0; $i -lt 60; $i++) {
    if (-not (Get-Process -Id $ParentPid -ErrorAction SilentlyContinue)) { break }
    Start-Sleep -Milliseconds 250
}
Start-Process -FilePath $Installer -ArgumentList '/S' -Wait
if ($DoRelaunch -eq 1) {
    $cand1 = Join-Path $env:LOCALAPPDATA 'Genesis\Genesis.exe'
    $cand2 = Join-Path $env:LOCALAPPDATA 'Genesis\yandex-music-genesis.exe'
    $target = if (Test-Path $cand1) { $cand1 } elseif (Test-Path $cand2) { $cand2 } elseif ($RelaunchExe -and (Test-Path $RelaunchExe)) { $RelaunchExe } else { $null }
    if ($target) {
        Start-Process -FilePath $target
    }
}
"#;
    std::fs::write(&script_path, script_body)
        .map_err(|e| format!("Не удалось подготовить скрипт обновления: {e}"))?;

    let current_exe = std::env::current_exe()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default();
    let pid = std::process::id().to_string();
    let installer_str = installer_path.to_string_lossy().to_string();
    let script_str = script_path.to_string_lossy().to_string();
    let relaunch_flag = if relaunch { "1" } else { "0" };

    std::process::Command::new("powershell.exe")
        .args([
            "-NoProfile",
            "-ExecutionPolicy",
            "Bypass",
            "-WindowStyle",
            "Hidden",
            "-File",
            &script_str,
            "-ParentPid",
            &pid,
            "-Installer",
            &installer_str,
            "-RelaunchExe",
            &current_exe,
            "-DoRelaunch",
            relaunch_flag,
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .map_err(|e| format!("Не удалось запустить установщик обновления: {e}"))?;

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_core_semver_with_suffix() {
        assert_eq!(parse_core_version("1.6.2-remote-lyrics-drag-gestures"), Some((1, 6, 2)));
        assert_eq!(parse_core_version("v1.6.3-auto-updater-nsis"), Some((1, 6, 3)));
        assert_eq!(parse_core_version("V2.0.1"), Some((2, 0, 1)));
        assert_eq!(parse_core_version("invalid"), None);
    }

    #[test]
    fn compares_versions_correctly() {
        assert!(is_newer_version(
            "1.6.2-remote-lyrics-drag-gestures",
            "v1.6.3-auto-updater-nsis"
        ));
        assert!(is_newer_version("1.6.3-auto-updater-nsis", "1.7.0-next"));
        assert!(!is_newer_version(
            "1.6.3-auto-updater-nsis",
            "v1.6.3-auto-updater-nsis"
        ));
        assert!(!is_newer_version(
            "1.6.3-auto-updater-nsis",
            "v1.6.2-remote-lyrics-drag-gestures"
        ));
    }

    #[test]
    fn extracts_tag_from_latest_redirect_url() {
        assert_eq!(
            extract_tag_from_release_url(
                "https://github.com/ikuza47/Genesis/releases/tag/v1.6.4-batch-download"
            ).as_deref(),
            Some("v1.6.4-batch-download")
        );
        assert_eq!(
            extract_tag_from_release_url("/ikuza47/Genesis/releases/tag/v1.6.5-fix?foo=1")
                .as_deref(),
            Some("v1.6.5-fix")
        );
        assert_eq!(
            extract_tag_from_release_url("https://github.com/ikuza47/Genesis/releases"),
            None
        );
    }

    #[test]
    fn extracts_tags_from_releases_atom() {
        let atom = r#"<?xml version="1.0" encoding="UTF-8"?>
        <feed xmlns="http://www.w3.org/2005/Atom">
          <entry>
            <id>tag:github.com,2008:Repository/123/v1.6.5-updater-no-rate-limit</id>
            <link rel="alternate" type="text/html" href="https://github.com/ikuza47/Genesis/releases/tag/v1.6.5-updater-no-rate-limit"/>
          </entry>
          <entry>
            <link rel="alternate" type="text/html" href="https://github.com/ikuza47/Genesis/releases/tag/v1.6.4-batch-download"/>
          </entry>
        </feed>"#;
        let tags = extract_tags_from_atom(atom);
        assert_eq!(
            tags,
            vec![
                "v1.6.5-updater-no-rate-limit".to_string(),
                "v1.6.4-batch-download".to_string(),
            ]
        );
    }

    #[test]
    fn extracts_changelog_section_by_exact_or_core_version() {
        let md = r#"# Changelog

## [Unreleased]

## [v1.8.0-wave-dedup-session] - 2026-04-17
- Rotor sessions

## [v1.7.3-fill-bar-android-backup] - 2026-04-16
- Android backup
- Fill seek strip
"#;
        assert_eq!(
            extract_changelog_section(md, "1.8.0-wave-dedup-session").as_deref(),
            Some("- Rotor sessions")
        );
        assert_eq!(
            extract_changelog_section(md, "v1.7.3").as_deref(),
            Some("- Android backup\n- Fill seek strip")
        );
        assert_eq!(extract_changelog_section(md, "9.9.9"), None);
        assert_eq!(extract_changelog_section(md, "Unreleased"), None);
    }
}
