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
    "https://api.github.com/repos/YMGenesis-Team/Genesis-App/releases?per_page=20";
const GITHUB_LATEST_WEB_URL: &str =
    "https://github.com/YMGenesis-Team/Genesis-App/releases/latest";
const GITHUB_RELEASES_ATOM_URL: &str =
    "https://github.com/YMGenesis-Team/Genesis-App/releases.atom";
const GITHUB_REPO_WEB_BASE: &str = "https://github.com/YMGenesis-Team/Genesis-App";
const GITHUB_RAW_BASE: &str = "https://raw.githubusercontent.com/YMGenesis-Team/Genesis-App";
const KV_AUTO_UPDATE: &str = "auto_update_enabled";
const KV_UPDATE_CHANNEL: &str = "update_channel";
const LOCAL_CHANGELOG: &str = include_str!("../../CHANGELOG.md");

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum UpdateChannel {
    Stable,
    Alpha,
}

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
    pub channel: UpdateChannel,
    pub is_downgrade: bool,
}

#[derive(Debug, Deserialize)]
struct GitHubRelease {
    tag_name: String,
    html_url: String,
    body: Option<String>,
    #[serde(default)]
    draft: bool,
    #[serde(default)]
    prerelease: bool,
    #[serde(default)]
    synthetic: bool,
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
    let prerelease = is_alpha_version(&tag);
    let html_url = format!("{GITHUB_REPO_WEB_BASE}/releases/tag/{tag}");
    let dl_base = format!("{GITHUB_REPO_WEB_BASE}/releases/download/{tag}");
    GitHubRelease {
        tag_name: tag,
        html_url,
        body: None,
        draft: false,
        prerelease,
        synthetic: true,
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
            GitHubAsset {
                name: "yandex-music-genesis-linux-x86_64.AppImage".to_string(),
                browser_download_url: format!("{dl_base}/yandex-music-genesis-linux-x86_64.AppImage"),
            },
            GitHubAsset {
                name: "yandex-music-genesis-linux-x86_64.AppImage.sha256".to_string(),
                browser_download_url: format!(
                    "{dl_base}/yandex-music-genesis-linux-x86_64.AppImage.sha256"
                ),
            },
            GitHubAsset {
                name: "yandex-music-genesis-linux-amd64.deb".to_string(),
                browser_download_url: format!("{dl_base}/yandex-music-genesis-linux-amd64.deb"),
            },
            GitHubAsset {
                name: "yandex-music-genesis-linux-amd64.deb.sha256".to_string(),
                browser_download_url: format!(
                    "{dl_base}/yandex-music-genesis-linux-amd64.deb.sha256"
                ),
            },
            GitHubAsset {
                name: "yandex-music-genesis-linux-x86_64.rpm".to_string(),
                browser_download_url: format!("{dl_base}/yandex-music-genesis-linux-x86_64.rpm"),
            },
            GitHubAsset {
                name: "yandex-music-genesis-linux-x86_64.rpm.sha256".to_string(),
                browser_download_url: format!(
                    "{dl_base}/yandex-music-genesis-linux-x86_64.rpm.sha256"
                ),
            },
        ],
    }
}

pub fn is_alpha_version(raw: &str) -> bool {
    let trimmed = raw.trim().trim_start_matches(['v', 'V']);
    let without_build = trimmed.split('+').next().unwrap_or("");
    let Some((_, pre)) = without_build.split_once('-') else {
        return false;
    };
    let pre_lower = pre.trim().to_ascii_lowercase();
    pre_lower == "alpha" || pre_lower.starts_with("alpha.")
}

pub fn parse_core_version(raw: &str) -> Option<(u64, u64, u64)> {
    let trimmed = raw.trim().trim_start_matches(['v', 'V']);
    let core = trimmed
        .split(['-', '+'])
        .next()
        .unwrap_or("")
        .trim();
    if !core.contains('.') {
        return None;
    }
    let mut parts = core.split('.');
    let major = parts.next()?.parse::<u64>().ok()?;
    let minor = parts.next()?.parse::<u64>().ok()?;
    let patch = parts.next().unwrap_or("0").parse::<u64>().ok()?;
    if parts.next().is_some() {
        return None;
    }
    Some((major, minor, patch))
}

pub fn parse_version_key(raw: &str) -> Option<((u64, u64, u64), u8, u64)> {
    let core = parse_core_version(raw)?;
    if is_alpha_version(raw) {
        let trimmed = raw.trim().trim_start_matches(['v', 'V']);
        let without_build = trimmed.split('+').next().unwrap_or("");
        let pre = without_build.split_once('-').map(|(_, p)| p).unwrap_or("");
        let pre_lower = pre.trim().to_ascii_lowercase();
        let alpha_num = pre_lower
            .strip_prefix("alpha.")
            .and_then(|rest| rest.split('.').next())
            .and_then(|n| n.parse::<u64>().ok())
            .unwrap_or(0);
        Some((core, 0, alpha_num))
    } else {
        Some((core, 1, 0))
    }
}

pub fn is_newer_version(current: &str, candidate: &str) -> bool {
    match (parse_version_key(current), parse_version_key(candidate)) {
        (Some(cur), Some(cand)) => cand > cur,
        _ => false,
    }
}

pub fn is_older_version(current: &str, candidate: &str) -> bool {
    match (parse_version_key(current), parse_version_key(candidate)) {
        (Some(cur), Some(cand)) => cand < cur,
        _ => false,
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ChangelogEntry {
    pub version: String,
    pub header_line: Option<String>,
    pub categories: Vec<(String, Vec<String>)>,
}

fn parse_h1_version_token(line: &str) -> Option<String> {
    let trimmed = line.trim();
    let rest = trimmed.strip_prefix("# ")?.trim();
    let token = if let Some(inner) = rest.strip_prefix('[') {
        inner.split(']').next().unwrap_or("").trim()
    } else {
        rest.split_whitespace().next().unwrap_or("").trim()
    };
    let clean = token.trim_start_matches(['v', 'V']);
    if clean.is_empty()
        || clean.eq_ignore_ascii_case("unreleased")
        || clean.eq_ignore_ascii_case("changelog")
        || parse_core_version(clean).is_none()
    {
        None
    } else {
        Some(clean.to_string())
    }
}

fn append_category_item(categories: &mut Vec<(String, Vec<String>)>, cat: &str, item: String) {
    if let Some((_, items)) = categories.iter_mut().find(|(name, _)| name == cat) {
        items.push(item);
    } else {
        categories.push((cat.to_string(), vec![item]));
    }
}

pub fn parse_changelog_entries(changelog: &str) -> Vec<ChangelogEntry> {
    let mut entries = Vec::new();
    let mut current: Option<ChangelogEntry> = None;
    let mut current_category = String::new();

    for raw_line in changelog.lines() {
        let trimmed = raw_line.trim();

        if let Some(version) = parse_h1_version_token(trimmed) {
            if let Some(entry) = current.take() {
                entries.push(entry);
            }
            current = Some(ChangelogEntry {
                version,
                header_line: None,
                categories: Vec::new(),
            });
            current_category.clear();
            continue;
        }

        if trimmed.starts_with("# ") {
            if let Some(entry) = current.take() {
                entries.push(entry);
            }
            current_category.clear();
            continue;
        }

        let Some(entry) = current.as_mut() else {
            continue;
        };

        if trimmed.is_empty() {
            continue;
        }

        if let Some(h2) = trimmed.strip_prefix("## ") {
            if entry.header_line.is_none() {
                let h2_clean = h2.trim();
                if !h2_clean.is_empty() {
                    entry.header_line = Some(format!("## {h2_clean}"));
                }
            }
            continue;
        }

        if let Some(h3) = trimmed.strip_prefix("### ") {
            current_category = h3.trim().to_string();
            continue;
        }

        let is_indented = raw_line.starts_with(' ') || raw_line.starts_with('\t');
        if !is_indented && (trimmed.starts_with("- ") || trimmed.starts_with("* ")) {
            append_category_item(
                &mut entry.categories,
                &current_category,
                raw_line.trim_end().to_string(),
            );
        } else if is_indented {
            if let Some((_, items)) = entry
                .categories
                .iter_mut()
                .find(|(name, _)| name == &current_category)
            {
                if let Some(last) = items.last_mut() {
                    last.push('\n');
                    last.push_str(raw_line.trim_end());
                    continue;
                }
            }
            if trimmed.starts_with("- ") || trimmed.starts_with("* ") {
                append_category_item(
                    &mut entry.categories,
                    &current_category,
                    trimmed.to_string(),
                );
            }
        }
    }

    if let Some(entry) = current.take() {
        entries.push(entry);
    }

    entries
}

fn format_single_entry(entry: &ChangelogEntry) -> Option<String> {
    let mut blocks = Vec::new();
    if let Some(header) = &entry.header_line {
        blocks.push(header.clone());
    }
    for (cat, items) in &entry.categories {
        if items.is_empty() {
            continue;
        }
        let body = items.join("\n");
        if cat.is_empty() {
            blocks.push(body);
        } else {
            blocks.push(format!("### {cat}\n{body}"));
        }
    }
    if blocks.is_empty() {
        None
    } else {
        Some(blocks.join("\n\n"))
    }
}

pub fn extract_changelog_section(changelog: &str, version: &str) -> Option<String> {
    let target = version.trim().trim_start_matches(['v', 'V']);
    if target.is_empty() || target.eq_ignore_ascii_case("unreleased") {
        return None;
    }

    let entries = parse_changelog_entries(changelog);

    // 1. Exact version match first
    if let Some(entry) = entries.iter().find(|e| e.version == target) {
        if let Some(formatted) = format_single_entry(entry) {
            return Some(formatted);
        }
    }

    // 2. Fallback to core SemVer (a.b.c) match for non-alpha versions
    if !is_alpha_version(target) {
        if let Some(target_core) = parse_core_version(target) {
            if let Some(entry) = entries.iter().find(|e| {
                !is_alpha_version(&e.version) && parse_core_version(&e.version) == Some(target_core)
            }) {
                if let Some(formatted) = format_single_entry(entry) {
                    return Some(formatted);
                }
            }
        }
    }

    None
}

pub fn extract_changelog_range(
    changelog: &str,
    from_version: &str,
    to_version: &str,
) -> Option<String> {
    let Some(from_key) = parse_version_key(from_version) else {
        return extract_changelog_section(changelog, to_version);
    };
    let Some(to_key) = parse_version_key(to_version) else {
        return extract_changelog_section(changelog, to_version);
    };
    if from_key >= to_key {
        return extract_changelog_section(changelog, to_version);
    }

    let entries = parse_changelog_entries(changelog);
    let matched: Vec<&ChangelogEntry> = entries
        .iter()
        .filter(|e| {
            parse_version_key(&e.version)
                .is_some_and(|ver| ver > from_key && ver <= to_key)
        })
        .collect();

    if matched.is_empty() {
        return extract_changelog_section(changelog, to_version);
    }
    if matched.len() == 1 {
        return format_single_entry(matched[0]);
    }

    let canonical_order = ["Добавлено", "Изменено", "Исправлено", "Удалено"];
    let mut merged: Vec<(String, Vec<String>)> = Vec::new();

    for entry in matched {
        for (cat, items) in &entry.categories {
            for item in items {
                append_category_item(&mut merged, cat, item.clone());
            }
        }
    }

    let mut ordered_blocks = Vec::new();
    for canonical in canonical_order {
        if let Some((_, items)) = merged.iter().find(|(name, _)| name == canonical) {
            if !items.is_empty() {
                ordered_blocks.push(format!("### {canonical}\n{}", items.join("\n")));
            }
        }
    }

    for (name, items) in &merged {
        if items.is_empty() || name.is_empty() || canonical_order.contains(&name.as_str()) {
            continue;
        }
        ordered_blocks.push(format!("### {name}\n{}", items.join("\n")));
    }

    if let Some((_, items)) = merged.iter().find(|(name, _)| name.is_empty()) {
        if !items.is_empty() {
            ordered_blocks.push(items.join("\n"));
        }
    }

    if ordered_blocks.is_empty() {
        None
    } else {
        Some(ordered_blocks.join("\n\n"))
    }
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

fn pick_linux_asset(
    assets: &[GitHubAsset],
    prefer_appimage: bool,
    has_dpkg: bool,
    has_rpm: bool,
) -> Option<&GitHubAsset> {
    let find_appimage = || {
        assets
            .iter()
            .find(|a| a.name.eq_ignore_ascii_case("yandex-music-genesis-linux-x86_64.AppImage"))
            .or_else(|| {
                assets
                    .iter()
                    .find(|a| a.name.to_ascii_lowercase().ends_with(".appimage"))
            })
    };
    let find_deb = || {
        assets
            .iter()
            .find(|a| a.name.eq_ignore_ascii_case("yandex-music-genesis-linux-amd64.deb"))
            .or_else(|| {
                assets
                    .iter()
                    .find(|a| a.name.to_ascii_lowercase().ends_with(".deb"))
            })
    };
    let find_rpm = || {
        assets
            .iter()
            .find(|a| a.name.eq_ignore_ascii_case("yandex-music-genesis-linux-x86_64.rpm"))
            .or_else(|| {
                assets
                    .iter()
                    .find(|a| a.name.to_ascii_lowercase().ends_with(".rpm"))
            })
    };

    if prefer_appimage {
        if let Some(a) = find_appimage() {
            return Some(a);
        }
    } else if has_dpkg {
        if let Some(a) = find_deb() {
            return Some(a);
        }
    } else if has_rpm {
        if let Some(a) = find_rpm() {
            return Some(a);
        }
    }

    find_appimage().or_else(find_deb).or_else(find_rpm)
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
    } else if cfg!(target_os = "linux") {
        let prefer_appimage = std::env::var("APPIMAGE")
            .ok()
            .map(|s| !s.trim().is_empty())
            .unwrap_or(false);
        let has_dpkg = Path::new("/usr/bin/dpkg").exists();
        let has_rpm = Path::new("/usr/bin/rpm").exists();
        pick_linux_asset(assets, prefer_appimage, has_dpkg, has_rpm)?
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

fn pick_best_release(
    mut candidates: Vec<GitHubRelease>,
    current_ver: &str,
    force: bool,
) -> Option<GitHubRelease> {
    candidates.sort_by(|a, b| parse_version_key(&b.tag_name).cmp(&parse_version_key(&a.tag_name)));
    if candidates.is_empty() {
        return None;
    }

    let current_clean = current_ver.trim().trim_start_matches(['v', 'V']);
    let newest_is_newer = {
        let newest_ver = candidates[0].tag_name.trim().trim_start_matches(['v', 'V']);
        is_newer_version(current_ver, newest_ver)
    };

    if let Some(ready_idx) = candidates
        .iter()
        .position(|r| select_platform_asset(&r.assets).is_some())
    {
        let ready_ver = candidates[ready_idx]
            .tag_name
            .trim()
            .trim_start_matches(['v', 'V']);
        let same_exact = current_clean.eq_ignore_ascii_case(ready_ver);
        let newer = is_newer_version(current_ver, ready_ver);

        if newer || (force && !same_exact) {
            return Some(candidates.remove(ready_idx));
        }

        // The newest ready release is already installed (or older): if a newer
        // release is still building, surface that building release to the user.
        if newest_is_newer {
            return candidates.into_iter().next();
        }
        return Some(candidates.remove(ready_idx));
    }

    candidates.into_iter().next()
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
        let channel = db
            .get_json::<UpdateChannel>(KV_UPDATE_CHANNEL)
            .ok()
            .flatten()
            .unwrap_or_else(|| {
                if is_alpha_version(&current_ver) {
                    UpdateChannel::Alpha
                } else {
                    UpdateChannel::Stable
                }
            });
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
                channel,
                is_downgrade: false,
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

    pub async fn set_update_channel(
        &self,
        app: &AppHandle,
        channel: UpdateChannel,
    ) -> Result<UpdateStateDto, String> {
        self.db
            .set_json(KV_UPDATE_CHANNEL, &channel)
            .map_err(|e| e.to_string())?;
        *self.downloaded_file.write().await = None;
        *self.download_url.write().await = None;
        {
            let mut st = self.state.write().await;
            st.channel = channel;
            st.downloaded_path = None;
            st.download_progress = 0;
            st.error = None;
            st.is_downgrade = false;
        }
        self.emit_state(app).await;
        Ok(self.check_for_updates_with_options(app, true, true).await)
    }

    pub async fn check_for_updates(
        &self,
        app: &AppHandle,
        auto_download: bool,
    ) -> UpdateStateDto {
        self.check_for_updates_with_options(app, auto_download, false)
            .await
    }

    async fn check_for_updates_with_options(
        &self,
        app: &AppHandle,
        auto_download: bool,
        force: bool,
    ) -> UpdateStateDto {
        if self
            .busy
            .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
            .is_err()
        {
            return self.get_state().await;
        }

        let res = self
            .run_check_and_download(app, auto_download, force)
            .await;
        self.busy.store(false, Ordering::SeqCst);
        res
    }

    async fn run_check_and_download(
        &self,
        app: &AppHandle,
        auto_download: bool,
        force: bool,
    ) -> UpdateStateDto {
        let current_ver = env!("CARGO_PKG_VERSION").to_string();
        let channel = {
            let mut st = self.state.write().await;
            st.status = UpdateStatus::Checking;
            st.error = None;
            st.download_progress = 0;
            st.downloaded_path = None;
            st.is_downgrade = false;
            st.channel
        };
        self.emit_state(app).await;

        let releases = match self.fetch_releases(channel).await {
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

        let candidates: Vec<GitHubRelease> = releases
            .into_iter()
            .filter(|r| {
                !r.draft
                    && parse_version_key(&r.tag_name).is_some()
                    && (channel == UpdateChannel::Alpha
                        || (!r.prerelease && !is_alpha_version(&r.tag_name)))
            })
            .collect();

        let best = pick_best_release(candidates, &current_ver, force);

        let Some(release) = best else {
            let mut st = self.state.write().await;
            st.status = UpdateStatus::UpToDate;
            st.is_downgrade = false;
            drop(st);
            self.emit_state(app).await;
            return self.get_state().await;
        };

        let latest_ver = release
            .tag_name
            .trim()
            .trim_start_matches(['v', 'V'])
            .to_string();

        let current_clean = current_ver.trim().trim_start_matches(['v', 'V']);
        let same_exact = current_clean.eq_ignore_ascii_case(&latest_ver);
        let newer = is_newer_version(&current_ver, &latest_ver);
        let downgrade = is_older_version(&current_ver, &latest_ver);

        if !(newer || (force && !same_exact)) {
            let resolved_notes = if let Some(body) = release
                .body
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
            {
                Some(body.to_string())
            } else {
                self.fetch_release_notes_range(None, &release.tag_name)
                    .await
            };
            let mut st = self.state.write().await;
            st.status = UpdateStatus::UpToDate;
            st.latest_version = Some(latest_ver);
            st.release_url = Some(release.html_url);
            st.release_notes = resolved_notes;
            st.is_downgrade = false;
            drop(st);
            self.emit_state(app).await;
            return self.get_state().await;
        }

        let resolved_notes = match self
            .fetch_release_notes_range(Some(&current_ver), &release.tag_name)
            .await
        {
            Some(notes) => Some(notes),
            None => release
                .body
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(str::to_string),
        };

        let Some((asset, sha_asset)) = select_platform_asset(&release.assets) else {
            let mut st = self.state.write().await;
            st.status = UpdateStatus::Available;
            st.latest_version = Some(latest_ver);
            st.release_url = Some(release.html_url);
            st.release_notes = resolved_notes;
            st.is_downgrade = downgrade;
            st.error = Some("Релиз ещё собирается для вашей платформы, попробуйте позже".to_string());
            drop(st);
            self.emit_state(app).await;
            return self.get_state().await;
        };

        *self.download_url.write().await = Some(asset.browser_download_url.clone());

        if !auto_download && release.synthetic {
            if let Ok(resp) = self.http.head(&asset.browser_download_url).send().await {
                if resp.status() == reqwest::StatusCode::NOT_FOUND {
                    let mut st = self.state.write().await;
                    st.status = UpdateStatus::Available;
                    st.latest_version = Some(latest_ver);
                    st.release_url = Some(release.html_url);
                    st.release_notes = resolved_notes;
                    st.is_downgrade = downgrade;
                    st.error = Some(
                        "Релиз ещё собирается для вашей платформы, попробуйте позже".to_string(),
                    );
                    drop(st);
                    self.emit_state(app).await;
                    return self.get_state().await;
                }
            }
        }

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
                st.is_downgrade = downgrade;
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
            st.is_downgrade = downgrade;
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
                st.is_downgrade = downgrade;
                drop(st);
                self.emit_state(app).await;
            }
            Err(err) if err.contains("HTTP 404") => {
                let mut st = self.state.write().await;
                st.status = UpdateStatus::Available;
                st.download_progress = 0;
                st.downloaded_path = None;
                st.is_downgrade = downgrade;
                st.error = Some(
                    "Релиз ещё собирается для вашей платформы, попробуйте позже".to_string(),
                );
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

    async fn fetch_latest_web_release(&self) -> Option<GitHubRelease> {
        let no_redir = reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(10))
            .timeout(Duration::from_secs(15))
            .redirect(reqwest::redirect::Policy::none())
            .user_agent(concat!("YandexMusicGenesis/", env!("CARGO_PKG_VERSION")))
            .build()
            .ok()?;
        let resp = no_redir.get(GITHUB_LATEST_WEB_URL).send().await.ok()?;
        if let Some(loc) = resp
            .headers()
            .get(reqwest::header::LOCATION)
            .and_then(|v| v.to_str().ok())
        {
            if let Some(tag) = extract_tag_from_release_url(loc) {
                return Some(build_web_release(tag));
            }
        }
        extract_tag_from_release_url(resp.url().as_str()).map(build_web_release)
    }

    async fn fetch_atom_releases(&self) -> Option<Vec<GitHubRelease>> {
        let resp = self.http.get(GITHUB_RELEASES_ATOM_URL).send().await.ok()?;
        if !resp.status().is_success() {
            return None;
        }
        let xml = resp.text().await.ok()?;
        let tags = extract_tags_from_atom(&xml);
        if tags.is_empty() {
            None
        } else {
            Some(tags.into_iter().map(build_web_release).collect())
        }
    }

    async fn fetch_releases(&self, channel: UpdateChannel) -> Result<Vec<GitHubRelease>, String> {
        match channel {
            UpdateChannel::Stable => {
                // 1. Primary: GitHub web redirect /releases/latest (non-prerelease, no API rate limit)
                if let Some(rel) = self.fetch_latest_web_release().await {
                    if !is_alpha_version(&rel.tag_name) {
                        return Ok(vec![rel]);
                    }
                }

                // 2. Fallback 1: GitHub Atom feed filtered to stable tags
                if let Some(list) = self.fetch_atom_releases().await {
                    let stable: Vec<GitHubRelease> = list
                        .into_iter()
                        .filter(|r| !is_alpha_version(&r.tag_name))
                        .collect();
                    if !stable.is_empty() {
                        return Ok(stable);
                    }
                }
            }
            UpdateChannel::Alpha => {
                // 1. Primary: GitHub Atom feed (includes both alpha pre-releases and stable releases)
                if let Some(list) = self.fetch_atom_releases().await {
                    return Ok(list);
                }
            }
        }

        // Fallback: GitHub REST API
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
        let list = resp
            .json::<Vec<GitHubRelease>>()
            .await
            .map_err(|e| format!("Ошибка разбора ответа GitHub: {e}"))?;

        if channel == UpdateChannel::Alpha {
            if !list.is_empty() {
                return Ok(list);
            }
            if let Some(rel) = self.fetch_latest_web_release().await {
                return Ok(vec![rel]);
            }
        }

        Ok(list)
    }

    pub async fn get_release_notes(
        &self,
        version: Option<&str>,
        from_version: Option<&str>,
    ) -> Option<String> {
        let current_ver = env!("CARGO_PKG_VERSION");
        let target = version
            .map(str::trim)
            .filter(|v| !v.is_empty())
            .unwrap_or(current_ver);
        let normalized = target.trim_start_matches(['v', 'V']);
        let from_clean = from_version.map(str::trim).filter(|v| !v.is_empty());

        let is_local_or_older = normalized == current_ver
            || matches!(
                (parse_version_key(normalized), parse_version_key(current_ver)),
                (Some(t), Some(c)) if t <= c
            );

        if is_local_or_older {
            let local = match from_clean {
                Some(from) => extract_changelog_range(LOCAL_CHANGELOG, from, normalized),
                None => extract_changelog_section(LOCAL_CHANGELOG, normalized),
            };
            if let Some(notes) = local {
                return Some(notes);
            }
        }

        {
            let st = self.state.read().await;
            if let Some(latest) = st.latest_version.as_deref() {
                let matches_latest = latest == normalized
                    || parse_version_key(latest) == parse_version_key(normalized);
                let matches_from = from_clean.is_none()
                    || from_clean.is_some_and(|f| {
                        f == current_ver || parse_version_key(f) == parse_version_key(current_ver)
                    });
                if matches_latest && matches_from && st.release_notes.is_some() {
                    return st.release_notes.clone();
                }
            }
        }

        let tag = if target.starts_with(['v', 'V']) {
            target.to_string()
        } else {
            format!("v{normalized}")
        };
        self.fetch_release_notes_range(from_clean, &tag).await
    }

    async fn fetch_remote_changelog(&self, tag: &str) -> Option<String> {
        let candidates = [
            format!("{GITHUB_REPO_WEB_BASE}/releases/download/{tag}/changelog.md"),
            format!("{GITHUB_RAW_BASE}/{tag}/CHANGELOG.md"),
        ];
        for url in candidates {
            if let Ok(resp) = self.http.get(&url).send().await {
                if resp.status().is_success() {
                    if let Ok(text) = resp.text().await {
                        let trimmed = text.trim();
                        if !trimmed.is_empty() {
                            return Some(trimmed.to_string());
                        }
                    }
                }
            }
        }
        None
    }

    async fn fetch_release_notes_range(
        &self,
        from_version: Option<&str>,
        tag: &str,
    ) -> Option<String> {
        let current_ver = env!("CARGO_PKG_VERSION");
        let normalized = tag.trim().trim_start_matches(['v', 'V']);
        let extract_from = |md: &str| -> Option<String> {
            match from_version.map(str::trim).filter(|v| !v.is_empty()) {
                Some(from) => extract_changelog_range(md, from, normalized),
                None => extract_changelog_section(md, normalized),
            }
        };

        let is_local_or_older = normalized == current_ver
            || matches!(
                (parse_version_key(normalized), parse_version_key(current_ver)),
                (Some(t), Some(c)) if t <= c
            );

        if is_local_or_older {
            if let Some(local) = extract_from(LOCAL_CHANGELOG) {
                return Some(local);
            }
        }

        if let Some(remote_changelog) = self.fetch_remote_changelog(tag).await {
            if let Some(notes) = extract_from(&remote_changelog) {
                return Some(notes);
            }
        }

        self.fetch_release_notes(tag).await
    }

    async fn fetch_release_notes(&self, tag: &str) -> Option<String> {
        let current_ver = env!("CARGO_PKG_VERSION");
        let normalized = tag.trim().trim_start_matches(['v', 'V']);
        if normalized == current_ver
            || parse_version_key(normalized) == parse_version_key(current_ver)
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
            let is_downgrade = self.state.read().await.is_downgrade;
            if !is_downgrade {
                if let Some(path) = self.downloaded_file.read().await.clone().filter(|p| p.exists()) {
                    let path_str = path.to_string_lossy().to_string();
                    if app.opener().open_path(&path_str, None::<&str>).is_ok() {
                        return Ok(());
                    }
                }
            }
            if let Some(url) = self.download_url.read().await.clone() {
                app.opener()
                    .open_url(&url, None::<&str>)
                    .map_err(|e| format!("Не удалось открыть установщик APK: {e}"))?;
                return Ok(());
            }
            if let Some(url) = self.state.read().await.release_url.clone() {
                app.opener()
                    .open_url(&url, None::<&str>)
                    .map_err(|e| format!("Не удалось открыть страницу релиза: {e}"))?;
                return Ok(());
            }
            return Err("Ссылка на обновление недоступна".to_string());
        }

        #[cfg(target_os = "linux")]
        {
            use std::os::unix::fs::PermissionsExt;
            use tauri::Manager;
            use tauri_plugin_opener::OpenerExt;

            let downloaded = self.downloaded_file.read().await.clone().filter(|p| p.exists());
            let appimage_target = std::env::var("APPIMAGE")
                .ok()
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty());

            if let (Some(new_path), Some(target_appimage)) = (downloaded.as_ref(), appimage_target) {
                let is_appimage_file = new_path
                    .extension()
                    .and_then(|e| e.to_str())
                    .map(|e| e.eq_ignore_ascii_case("appimage"))
                    .unwrap_or(false);
                if is_appimage_file {
                    if let Ok(meta) = std::fs::metadata(new_path) {
                        let mut perms = meta.permissions();
                        perms.set_mode(0o755);
                        let _ = std::fs::set_permissions(new_path, perms);
                    }
                    if self
                        .pending_install_spawned
                        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
                        .is_err()
                    {
                        return Ok(());
                    }
                    if let Err(err) =
                        spawn_linux_appimage_updater(new_path, Path::new(&target_appimage), relaunch)
                    {
                        self.pending_install_spawned.store(false, Ordering::SeqCst);
                        return Err(err);
                    }
                    if relaunch {
                        let tray_state = app.state::<crate::tray::TrayState>();
                        tray_state.allow_exit.store(true, Ordering::SeqCst);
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
            }

            if let Some(path) = downloaded {
                let path_str = path.to_string_lossy().to_string();
                if app.opener().open_path(&path_str, None::<&str>).is_ok() {
                    return Ok(());
                }
            }
            if let Some(url) = self.download_url.read().await.clone() {
                app.opener()
                    .open_url(&url, None::<&str>)
                    .map_err(|e| format!("Не удалось открыть файл обновления: {e}"))?;
                return Ok(());
            }
            if let Some(url) = self.state.read().await.release_url.clone() {
                app.opener()
                    .open_url(&url, None::<&str>)
                    .map_err(|e| format!("Не удалось открыть страницу релиза: {e}"))?;
                return Ok(());
            }
            return Err("Ссылка на обновление недоступна".to_string());
        }

        #[cfg(not(any(target_os = "windows", target_os = "android", target_os = "linux")))]
        {
            let _ = (app, relaunch);
            Err("Автообновление поддерживается на Windows, Linux и Android".to_string())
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

        #[cfg(target_os = "linux")]
        {
            let Ok(appimage_target) = std::env::var("APPIMAGE") else {
                return;
            };
            let target = appimage_target.trim();
            if target.is_empty() {
                return;
            }
            let Ok(guard) = self.downloaded_file.try_read() else {
                return;
            };
            let Some(ref path) = *guard else {
                return;
            };
            if !path.exists() {
                return;
            }
            let is_appimage_file = path
                .extension()
                .and_then(|e| e.to_str())
                .map(|e| e.eq_ignore_ascii_case("appimage"))
                .unwrap_or(false);
            if !is_appimage_file {
                return;
            }
            if self
                .pending_install_spawned
                .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
                .is_err()
            {
                return;
            }
            let _ = spawn_linux_appimage_updater(path, Path::new(target), false);
        }
    }
}

#[cfg(target_os = "linux")]
fn spawn_linux_appimage_updater(
    new_file: &Path,
    target_appimage: &Path,
    relaunch: bool,
) -> Result<(), String> {
    use std::os::unix::fs::PermissionsExt;

    if let Ok(meta) = std::fs::metadata(new_file) {
        let mut perms = meta.permissions();
        perms.set_mode(0o755);
        let _ = std::fs::set_permissions(new_file, perms);
    }

    let pid = std::process::id();
    let relaunch_flag = if relaunch { "1" } else { "0" };
    let script = r#"
PID="$1"
SRC="$2"
DST="$3"
RELAUNCH="$4"
i=0
while kill -0 "$PID" 2>/dev/null && [ "$i" -lt 60 ]; do
  sleep 0.25
  i=$((i + 1))
done
if mv -f "$SRC" "$DST" 2>/dev/null; then
  chmod +x "$DST" 2>/dev/null || true
elif cp -f "$SRC" "$DST" 2>/dev/null; then
  chmod +x "$DST" 2>/dev/null || true
  rm -f "$SRC" 2>/dev/null || true
fi
if [ "$RELAUNCH" = "1" ]; then
  nohup "$DST" >/dev/null 2>&1 &
fi
"#;

    std::process::Command::new("sh")
        .arg("-c")
        .arg(script)
        .arg("genesis-updater")
        .arg(pid.to_string())
        .arg(new_file)
        .arg(target_appimage)
        .arg(relaunch_flag)
        .spawn()
        .map_err(|e| format!("Не удалось запустить обновление AppImage: {e}"))?;
    Ok(())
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
        assert_eq!(parse_core_version("1.11"), Some((1, 11, 0)));
        assert_eq!(parse_core_version("2026-12-18"), None);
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
    fn detects_alpha_and_orders_prereleases() {
        assert!(is_alpha_version("1.14.2-alpha.1"));
        assert!(is_alpha_version("v1.14.2-alpha.10"));
        assert!(is_alpha_version("1.14.2-alpha"));
        assert!(!is_alpha_version("1.14.2"));
        assert!(!is_alpha_version("1.10.0-offline-fallback-and-priority"));

        assert!(is_newer_version("1.14.1", "1.14.2-alpha.1"));
        assert!(is_newer_version("1.14.2-alpha.1", "1.14.2-alpha.2"));
        assert!(is_newer_version("1.14.2-alpha.2", "1.14.2-alpha.10"));
        assert!(is_newer_version("1.14.2-alpha.10", "1.14.2"));
        assert!(!is_newer_version("1.14.2", "1.14.2-alpha.1"));

        assert!(is_older_version("1.14.2-alpha.1", "1.14.1"));
        assert!(is_older_version("1.14.2", "1.14.2-alpha.3"));
        assert!(!is_older_version("1.14.2-alpha.1", "1.14.2-alpha.1"));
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
        let md = r#"# v1.8.0-wave-dedup-session
## 2026-04-17 — Волна и сессии
### Добавлено
- Rotor sessions
  - Подпункт сессии

# v1.7.3-fill-bar-android-backup
## 2026-04-16 — Прогресс-бар и Android
### Добавлено
- Android backup
- Fill seek strip
"#;
        assert_eq!(
            extract_changelog_section(md, "1.8.0-wave-dedup-session").as_deref(),
            Some("## 2026-04-17 — Волна и сессии\n\n### Добавлено\n- Rotor sessions\n  - Подпункт сессии")
        );
        assert_eq!(
            extract_changelog_section(md, "v1.7.3").as_deref(),
            Some("## 2026-04-16 — Прогресс-бар и Android\n\n### Добавлено\n- Android backup\n- Fill seek strip")
        );
        assert_eq!(extract_changelog_section(md, "9.9.9"), None);
        assert_eq!(extract_changelog_section(md, "2026-04-17"), None);
        assert_eq!(extract_changelog_section(md, "Unreleased"), None);
    }

    #[test]
    fn extracts_and_merges_changelog_range_by_category() {
        let md = r#"# v1.11.0
## 2026-12-18 — Локализация
### Добавлено
- Поддержка языков
### Дополнительно
- Проверка локалей

# v1.10.1
## 2026-12-18 — Страница артиста
### Изменено
- Улучшена карточка артиста
### Исправлено
- Мелкий баг на странице

# v1.10.0-offline-fallback
## 2026-12-18 — Офлайн-режим
### Добавлено
- Офлайн-замена трека
### Удалено
- Старый fallback

# v1.9.4
## 2026-12-17 — Android OAuth
### Исправлено
- Токен на Android
"#;

        let merged = extract_changelog_range(md, "1.9.4", "1.11.0").unwrap();
        assert_eq!(
            merged,
            concat!(
                "### Добавлено\n- Поддержка языков\n- Офлайн-замена трека\n\n",
                "### Изменено\n- Улучшена карточка артиста\n\n",
                "### Исправлено\n- Мелкий баг на странице\n\n",
                "### Удалено\n- Старый fallback\n\n",
                "### Дополнительно\n- Проверка локалей"
            )
        );
        assert!(!merged.contains("Токен на Android"));

        // Single-version range keeps H2 header
        assert_eq!(
            extract_changelog_range(md, "1.10.1", "1.11.0").as_deref(),
            Some("## 2026-12-18 — Локализация\n\n### Добавлено\n- Поддержка языков\n\n### Дополнительно\n- Проверка локалей")
        );

        // Equal/reversed range returns target version section
        assert_eq!(
            extract_changelog_range(md, "1.11.0", "1.11.0"),
            extract_changelog_section(md, "1.11.0")
        );
    }

    fn mock_release(tag: &str, with_assets: bool) -> GitHubRelease {
        let assets = if with_assets {
            vec![
                GitHubAsset {
                    name: "yandex-music-genesis-setup.exe".to_string(),
                    browser_download_url: format!("https://example.com/{tag}.exe"),
                },
                GitHubAsset {
                    name: "yandex-music-genesis-signed.apk".to_string(),
                    browser_download_url: format!("https://example.com/{tag}.apk"),
                },
                GitHubAsset {
                    name: "yandex-music-genesis-linux-x86_64.AppImage".to_string(),
                    browser_download_url: format!("https://example.com/{tag}.AppImage"),
                },
                GitHubAsset {
                    name: "yandex-music-genesis-linux-amd64.deb".to_string(),
                    browser_download_url: format!("https://example.com/{tag}.deb"),
                },
                GitHubAsset {
                    name: "yandex-music-genesis-linux-x86_64.rpm".to_string(),
                    browser_download_url: format!("https://example.com/{tag}.rpm"),
                },
            ]
        } else {
            Vec::new()
        };
        GitHubRelease {
            tag_name: tag.to_string(),
            html_url: format!("https://example.com/releases/{tag}"),
            body: None,
            draft: false,
            prerelease: is_alpha_version(tag),
            synthetic: false,
            assets,
        }
    }

    #[test]
    fn pick_best_release_falls_back_to_previous_ready_newer_release() {
        let candidates = vec![
            mock_release("v1.19.1-alpha.8", false),
            mock_release("v1.19.1-alpha.7", true),
            mock_release("v1.19.1-alpha.6", true),
        ];
        let picked = pick_best_release(candidates, "1.19.1-alpha.5", false).unwrap();
        assert_eq!(picked.tag_name, "v1.19.1-alpha.7");
    }

    #[test]
    fn pick_best_release_keeps_building_release_when_previous_is_installed() {
        let candidates = vec![
            mock_release("v1.19.1-alpha.8", false),
            mock_release("v1.19.1-alpha.7", true),
        ];
        let picked = pick_best_release(candidates, "1.19.1-alpha.7", false).unwrap();
        assert_eq!(picked.tag_name, "v1.19.1-alpha.8");
    }

    #[test]
    fn pick_best_release_skips_multiple_building_releases() {
        let candidates = vec![
            mock_release("v1.19.1-alpha.9", false),
            mock_release("v1.19.1-alpha.8", false),
            mock_release("v1.19.1-alpha.7", true),
        ];
        let picked = pick_best_release(candidates, "1.19.1-alpha.5", false).unwrap();
        assert_eq!(picked.tag_name, "v1.19.1-alpha.7");
    }

    #[test]
    fn pick_best_release_prefers_latest_when_ready() {
        let candidates = vec![
            mock_release("v1.19.1-alpha.8", true),
            mock_release("v1.19.1-alpha.7", true),
        ];
        let picked = pick_best_release(candidates, "1.19.1-alpha.5", false).unwrap();
        assert_eq!(picked.tag_name, "v1.19.1-alpha.8");
    }

    #[test]
    fn pick_best_release_supports_force_channel_downgrade_fallback() {
        let candidates = vec![
            mock_release("v1.19.1-alpha.8", false),
            mock_release("v1.19.1-alpha.7", true),
        ];
        let picked = pick_best_release(candidates, "1.20.0", true).unwrap();
        assert_eq!(picked.tag_name, "v1.19.1-alpha.7");
    }

    fn mock_linux_assets() -> Vec<GitHubAsset> {
        vec![
            GitHubAsset {
                name: "yandex-music-genesis-linux-x86_64.AppImage".to_string(),
                browser_download_url: "https://example.com/app.AppImage".to_string(),
            },
            GitHubAsset {
                name: "yandex-music-genesis-linux-amd64.deb".to_string(),
                browser_download_url: "https://example.com/app.deb".to_string(),
            },
            GitHubAsset {
                name: "yandex-music-genesis-linux-x86_64.rpm".to_string(),
                browser_download_url: "https://example.com/app.rpm".to_string(),
            },
        ]
    }

    #[test]
    fn pick_linux_asset_prefers_appimage_when_running_as_appimage() {
        let assets = mock_linux_assets();
        let picked = pick_linux_asset(&assets, true, true, true).unwrap();
        assert_eq!(picked.name, "yandex-music-genesis-linux-x86_64.AppImage");
    }

    #[test]
    fn pick_linux_asset_prefers_deb_when_dpkg_present() {
        let assets = mock_linux_assets();
        let picked = pick_linux_asset(&assets, false, true, false).unwrap();
        assert_eq!(picked.name, "yandex-music-genesis-linux-amd64.deb");
    }

    #[test]
    fn pick_linux_asset_prefers_rpm_when_rpm_present() {
        let assets = mock_linux_assets();
        let picked = pick_linux_asset(&assets, false, false, true).unwrap();
        assert_eq!(picked.name, "yandex-music-genesis-linux-x86_64.rpm");
    }

    #[test]
    fn pick_linux_asset_falls_back_to_available_format() {
        let only_deb = vec![GitHubAsset {
            name: "Genesis_1.22.0_amd64.deb".to_string(),
            browser_download_url: "https://example.com/app.deb".to_string(),
        }];
        let picked = pick_linux_asset(&only_deb, true, false, false).unwrap();
        assert_eq!(picked.name, "Genesis_1.22.0_amd64.deb");
    }
}
