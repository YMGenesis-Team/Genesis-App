use std::collections::{HashMap, HashSet};
use std::convert::Infallible;
use std::io::Read;
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, RwLock as StdRwLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use axum::body::Bytes;
use axum::extract::{OriginalUri, State as AxumState};
use axum::http::{HeaderMap as AxumHeaderMap, Method as AxumMethod, StatusCode};
use axum::response::sse::{Event as SseEvent, KeepAlive, Sse};
use axum::response::{IntoResponse, Response as AxumResponse};
use axum::routing::get;
use axum::Router;
use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;
use ed25519_dalek::{Signature, VerifyingKey};
use futures_util::{stream, SinkExt, StreamExt};
use reqwest::header::{HeaderMap, HeaderName, HeaderValue};
use reqwest::redirect::Policy;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tauri::{Emitter, Manager};
use tokio::sync::{broadcast, oneshot, Mutex};
use url::Url;

use crate::AppState;

const ADDONS_REGISTRY_KEY: &str = "addons:registry";
const OFFICIAL_ADDON_PUBKEYS_HEX: &[&str] = &[
    "a0fc960f2c96ca462085ea49fa6f40eee78757fffe04a9b94326e9470d18cb25",
    "656961ccdedf95c2f7aeafb9d722f8b3ee61e0638b0f8c69ba79b1a9a8d40b0a",
];
const OFFICIAL_GITHUB_PREFIX: &str = "https://github.com/YMGenesis-Team/";
const ADDON_SIGNATURE_FILE: &str = "signature.ed25519";
const ADDON_KV_PREFIX: &str = "addon_kv:";
const MAX_ZIP_BYTES: usize = 20 * 1024 * 1024;
const MAX_ZIP_UNCOMPRESSED_BYTES: u64 = 50 * 1024 * 1024;
const MAX_ZIP_FILES: usize = 200;
const MAX_BUNDLE_FILE_BYTES: usize = 2 * 1024 * 1024;
const MAX_BUNDLE_TOTAL_BYTES: usize = 10 * 1024 * 1024;
const MAX_ASSET_FILE_BYTES: usize = 1 * 1024 * 1024;
const MAX_ASSETS_TOTAL_BYTES: usize = 5 * 1024 * 1024;
const MAX_ICON_BYTES: usize = 256 * 1024;
const MAX_STORAGE_BYTES: usize = 2 * 1024 * 1024;
const MAX_NET_REQ_BODY_BYTES: usize = 2 * 1024 * 1024;
const MAX_NET_RESP_BODY_BYTES: usize = 5 * 1024 * 1024;
const MAX_WS_PER_ADDON: usize = 3;
const MAX_WS_MSG_BYTES: usize = 1024 * 1024;
const DEFAULT_OFFICIAL_REGISTRY_URL: &str =
    "https://raw.githubusercontent.com/YMGenesis-Team/Genesis-App/main/docs/addons-registry.json";
const MAX_CUSTOM_REGISTRIES: usize = 10;
const MAX_CATALOG_BYTES: usize = 2 * 1024 * 1024;

const KNOWN_PERMISSIONS: &[&str] = &[
    // Safe
    "player.read",
    "queue.read",
    "library.read",
    "catalog.read",
    "lyrics.read",
    "stats.read",
    "account.read",
    "storage",
    "ui.toast",
    "ui.settings",
    // Standard
    "player.control",
    "queue.write",
    "wave.control",
    "ui.slots",
    "audio.visualizer",
    "eq.control",
    "clipboard.write",
    "lyrics.provider",
    "ui.hotkeys",
    "system.notify",
    // Elevated
    "library.write",
    "ui.css",
    "network",
    "devices.control",
    "lyrics.write",
    "system.openUrl",
    "server.local",
    "hud.window",
    // Dangerous
    "library.delete",
    "stats.clear",
    "network.any",
    "offline.manage",
];

static REGISTRY_LOCK: std::sync::OnceLock<Mutex<()>> = std::sync::OnceLock::new();

fn registry_lock() -> &'static Mutex<()> {
    REGISTRY_LOCK.get_or_init(|| Mutex::new(()))
}

fn now_unix_u64() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

pub fn addons_root(state: &AppState) -> Result<PathBuf, String> {
    let dir = state.storage.app_data_dir.join("addons");
    if !dir.exists() {
        std::fs::create_dir_all(&dir)
            .map_err(|e| format!("Failed to create addons directory: {e}"))?;
    }
    Ok(dir)
}

pub fn is_valid_addon_id(id: &str) -> bool {
    let bytes = id.as_bytes();
    if bytes.len() < 2 || bytes.len() > 48 {
        return false;
    }
    let first = bytes[0];
    if !(first.is_ascii_lowercase() || first.is_ascii_digit()) {
        return false;
    }
    bytes
        .iter()
        .all(|&b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-' || b == b'_')
}

pub fn validate_rel_path(rel: &str) -> Result<PathBuf, String> {
    let trimmed = rel.trim();
    if trimmed.is_empty() {
        return Err("Relative path cannot be empty".to_string());
    }
    if trimmed.contains('\0') || trimmed.contains('\\') || trimmed.contains(':') {
        return Err(format!("Invalid path '{rel}': forbidden character"));
    }
    if trimmed.starts_with('/') {
        return Err(format!("Invalid path '{rel}': must be relative"));
    }
    let p = Path::new(trimmed);
    let mut clean = PathBuf::new();
    for comp in p.components() {
        match comp {
            Component::Normal(seg) => clean.push(seg),
            Component::CurDir => {}
            _ => return Err(format!("Invalid path '{rel}': path traversal not allowed")),
        }
    }
    if clean.as_os_str().is_empty() {
        return Err(format!("Invalid path '{rel}'"));
    }
    Ok(clean)
}

fn resolve_inside_dir(base: &Path, rel: &str) -> Result<PathBuf, String> {
    let clean = validate_rel_path(rel)?;
    let full = base.join(&clean);
    if full.exists() {
        let canon_base = base
            .canonicalize()
            .map_err(|e| format!("Failed to resolve addon dir: {e}"))?;
        let canon_full = full
            .canonicalize()
            .map_err(|e| format!("Failed to resolve path '{rel}': {e}"))?;
        if !canon_full.starts_with(&canon_base) {
            return Err(format!("Path '{rel}' escapes addon directory"));
        }
    }
    Ok(full)
}

pub fn domain_matches(host: &str, pattern: &str) -> bool {
    let h = host.trim().trim_end_matches('.').to_ascii_lowercase();
    let p = pattern.trim().trim_end_matches('.').to_ascii_lowercase();
    if h.is_empty() || p.is_empty() {
        return false;
    }
    if let Some(base) = p.strip_prefix("*.") {
        if base.is_empty() || base.contains('*') {
            return false;
        }
        if h == base {
            return true;
        }
        if h.len() > base.len() + 1 && h.ends_with(base) {
            let prefix_end = h.len() - base.len();
            return h.as_bytes()[prefix_end - 1] == b'.';
        }
        false
    } else {
        !p.contains('*') && h == p
    }
}

pub fn current_addon_platform() -> &'static str {
    #[cfg(target_os = "android")]
    {
        "android"
    }
    #[cfg(not(target_os = "android"))]
    {
        "windows"
    }
}

pub fn is_platform_compatible(platform: &str) -> bool {
    platform == "both" || platform == current_addon_platform()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AddonManifest {
    pub id: String,
    pub name: String,
    pub version: String,
    #[serde(alias = "api_version")]
    pub api_version: u32,
    pub platform: String,
    pub main: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub author: String,
    #[serde(default)]
    pub homepage: Option<String>,
    #[serde(default)]
    pub icon: Option<String>,
    #[serde(default)]
    pub permissions: Vec<String>,
    #[serde(default, alias = "network_domains")]
    pub network_domains: Vec<String>,
    #[serde(default)]
    pub styles: Vec<String>,
    #[serde(default, alias = "settings_schema")]
    pub settings_schema: Vec<serde_json::Value>,
    #[serde(default, alias = "settings_page")]
    pub settings_page: Option<String>,
    #[serde(default, alias = "min_app_version")]
    pub min_app_version: Option<String>,
    #[serde(default, alias = "update_url")]
    pub update_url: Option<String>,
}

fn validate_manifest(manifest: &AddonManifest, expected_dir_name: Option<&str>) -> Result<(), String> {
    if !is_valid_addon_id(&manifest.id) {
        return Err(format!(
            "Invalid addon id '{}': must be 2..48 chars [a-z0-9_-], starting with [a-z0-9]",
            manifest.id
        ));
    }
    if let Some(dir_name) = expected_dir_name {
        if manifest.id != dir_name {
            return Err(format!(
                "Addon folder '{}' does not match manifest.id '{}'",
                dir_name, manifest.id
            ));
        }
    }
    if manifest.name.trim().is_empty() || manifest.name.chars().count() > 80 {
        return Err("manifest.name must be 1..80 characters".to_string());
    }
    if manifest.version.trim().is_empty() || manifest.version.chars().count() > 32 {
        return Err("manifest.version must be 1..32 characters".to_string());
    }
    if manifest.api_version != 1 {
        return Err(format!(
            "Unsupported apiVersion {}: only apiVersion 1 is supported",
            manifest.api_version
        ));
    }
    if !matches!(manifest.platform.as_str(), "both" | "android" | "windows") {
        return Err(format!(
            "Invalid manifest.platform '{}': must be 'both', 'android', or 'windows'",
            manifest.platform
        ));
    }
    validate_rel_path(&manifest.main)?;
    for style in &manifest.styles {
        validate_rel_path(style)?;
    }
    if let Some(ref icon) = manifest.icon {
        if !icon.trim().is_empty() {
            validate_rel_path(icon)?;
        }
    }
    if let Some(ref sp) = manifest.settings_page {
        if !sp.trim().is_empty() {
            validate_rel_path(sp)?;
        }
    }
    for perm in &manifest.permissions {
        if !KNOWN_PERMISSIONS.contains(&perm.as_str()) {
            return Err(format!("Unknown permission '{perm}' in manifest"));
        }
    }
    for dom in &manifest.network_domains {
        let d = dom.trim();
        if d.is_empty() || d.contains('/') || d.contains(':') || d.contains(' ') {
            return Err(format!("Invalid networkDomains entry '{dom}'"));
        }
        if let Some(rest) = d.strip_prefix("*.") {
            if rest.is_empty() || rest.contains('*') || !rest.contains('.') {
                return Err(format!("Invalid wildcard domain '{dom}'"));
            }
        } else if d.contains('*') {
            return Err(format!("Wildcard only allowed as '*.' prefix in '{dom}'"));
        }
    }
    if let Some(ref hp) = manifest.homepage {
        let h = hp.trim();
        if !h.is_empty() && !h.starts_with("https://") && !h.starts_with("http://") {
            return Err("manifest.homepage must start with https:// or http://".to_string());
        }
    }
    if let Some(ref upd) = manifest.update_url {
        let u = upd.trim();
        if !u.is_empty() && !u.starts_with("https://") {
            return Err("manifest.updateUrl must start with https://".to_string());
        }
    }
    Ok(())
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct AddonRegistryEntry {
    pub enabled: bool,
    #[serde(default)]
    pub approved_permissions: Vec<String>,
    #[serde(default)]
    pub approved_network_domains: Vec<String>,
    #[serde(default)]
    pub installed_at: u64,
    #[serde(default)]
    pub source_url: Option<String>,
    #[serde(default)]
    pub registry_url: Option<String>,
}

static CLI_SAFE_MODE_OVERRIDDEN: AtomicBool = AtomicBool::new(false);

fn is_cli_safe_mode() -> bool {
    static CLI_FLAG: std::sync::OnceLock<bool> = std::sync::OnceLock::new();
    *CLI_FLAG.get_or_init(|| {
        std::env::args().any(|a| a == "--safe-mode" || a == "--addons-safe-mode")
    })
}

fn is_cli_safe_mode_active() -> bool {
    is_cli_safe_mode() && !CLI_SAFE_MODE_OVERRIDDEN.load(Ordering::Relaxed)
}

pub fn parse_semver_core(raw: &str) -> Option<(u64, u64, u64)> {
    let trimmed = raw.trim();
    let stripped = trimmed
        .strip_prefix('v')
        .or_else(|| trimmed.strip_prefix('V'))
        .unwrap_or(trimmed);
    let core = stripped
        .split(['-', '+'])
        .next()
        .unwrap_or("")
        .trim();
    if core.is_empty() {
        return None;
    }
    let mut parts = core.split('.');
    let major = parts.next()?.parse::<u64>().ok()?;
    let minor = parts.next()?.parse::<u64>().ok()?;
    let patch = match parts.next() {
        Some(p) => p.parse::<u64>().ok()?,
        None => 0,
    };
    if parts.next().is_some() {
        return None;
    }
    Some((major, minor, patch))
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct ParsedAddonVersion {
    core: (u64, u64, u64, u64),
    prerelease: Option<Vec<String>>,
}

fn parse_addon_version(raw: &str) -> Option<ParsedAddonVersion> {
    let trimmed = raw.trim();
    let stripped = trimmed
        .strip_prefix('v')
        .or_else(|| trimmed.strip_prefix('V'))
        .unwrap_or(trimmed);
    let no_build = stripped.split('+').next()?.trim();
    if no_build.is_empty() {
        return None;
    }
    let (core_str, pre_str) = match no_build.split_once('-') {
        Some((c, p)) => (c.trim(), Some(p.trim())),
        None => (no_build, None),
    };
    if core_str.is_empty() {
        return None;
    }
    let mut nums = [0u64; 4];
    let mut count = 0usize;
    for part in core_str.split('.') {
        if count >= 4 {
            return None;
        }
        nums[count] = part.parse::<u64>().ok()?;
        count += 1;
    }
    if count < 2 {
        return None;
    }
    let prerelease = match pre_str {
        Some(p) if !p.is_empty() => Some(
            p.split('.')
                .map(|s| s.to_string())
                .collect::<Vec<_>>(),
        ),
        _ => None,
    };
    Some(ParsedAddonVersion {
        core: (nums[0], nums[1], nums[2], nums[3]),
        prerelease,
    })
}

pub fn compare_addon_versions(a: &str, b: &str) -> Option<std::cmp::Ordering> {
    let pa = parse_addon_version(a)?;
    let pb = parse_addon_version(b)?;
    let core_ord = pa.core.cmp(&pb.core);
    if core_ord != std::cmp::Ordering::Equal {
        return Some(core_ord);
    }
    match (pa.prerelease, pb.prerelease) {
        (None, None) => Some(std::cmp::Ordering::Equal),
        (None, Some(_)) => Some(std::cmp::Ordering::Greater),
        (Some(_), None) => Some(std::cmp::Ordering::Less),
        (Some(pre_a), Some(pre_b)) => {
            let len = pre_a.len().min(pre_b.len());
            for i in 0..len {
                let ia = &pre_a[i];
                let ib = &pre_b[i];
                if ia == ib {
                    continue;
                }
                let na = ia.parse::<u64>().ok();
                let nb = ib.parse::<u64>().ok();
                let ord = match (na, nb) {
                    (Some(x), Some(y)) => x.cmp(&y),
                    (Some(_), None) => std::cmp::Ordering::Less,
                    (None, Some(_)) => std::cmp::Ordering::Greater,
                    (None, None) => ia.as_bytes().cmp(ib.as_bytes()),
                };
                if ord != std::cmp::Ordering::Equal {
                    return Some(ord);
                }
            }
            Some(pre_a.len().cmp(&pre_b.len()))
        }
    }
}

pub fn is_newer_addon_version(current: &str, candidate: &str) -> bool {
    matches!(
        compare_addon_versions(candidate, current),
        Some(std::cmp::Ordering::Greater)
    )
}

pub fn is_min_app_version_satisfied(min_app_version: Option<&str>) -> Result<(), String> {
    let Some(raw) = min_app_version else {
        return Ok(());
    };
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Ok(());
    }
    let req = parse_semver_core(trimmed)
        .ok_or_else(|| format!("Invalid minAppVersion '{trimmed}'"))?;
    let cur_str = env!("CARGO_PKG_VERSION");
    let cur = parse_semver_core(cur_str).unwrap_or((0, 0, 0));
    if cur < req {
        return Err(format!(
            "Requires Genesis v{}.{}.{} or newer (current v{cur_str})",
            req.0, req.1, req.2
        ));
    }
    Ok(())
}

pub fn check_addon_compatibility(manifest: &AddonManifest) -> (bool, Option<String>) {
    if !is_platform_compatible(&manifest.platform) {
        return (
            false,
            Some(format!(
                "Requires platform '{}', current platform is '{}'",
                manifest.platform,
                current_addon_platform()
            )),
        );
    }
    if let Err(err) = is_min_app_version_satisfied(manifest.min_app_version.as_deref()) {
        return (false, Some(err));
    }
    (true, None)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AddonRegistryState {
    #[serde(default = "default_true")]
    pub global_enabled: bool,
    #[serde(default = "default_true")]
    pub auto_update: bool,
    #[serde(default)]
    pub entries: HashMap<String, AddonRegistryEntry>,
    #[serde(default)]
    pub booting_in_progress: bool,
    #[serde(default)]
    pub boot_crash_streak: u8,
    #[serde(default)]
    pub safe_mode_triggered: bool,
    #[serde(default)]
    pub dev_mode: bool,
    #[serde(default)]
    pub custom_registries: Vec<String>,
}

fn default_true() -> bool {
    true
}

impl Default for AddonRegistryState {
    fn default() -> Self {
        Self {
            global_enabled: true,
            auto_update: true,
            entries: HashMap::new(),
            booting_in_progress: false,
            boot_crash_streak: 0,
            safe_mode_triggered: false,
            dev_mode: false,
            custom_registries: Vec::new(),
        }
    }
}

fn load_registry(state: &AppState) -> Result<AddonRegistryState, String> {
    state
        .db
        .get_json::<AddonRegistryState>(ADDONS_REGISTRY_KEY)
        .map_err(|e| format!("Failed to read addons registry: {e}"))
        .map(|opt| opt.unwrap_or_default())
}

fn save_registry(state: &AppState, reg: &AddonRegistryState) -> Result<(), String> {
    state
        .db
        .set_json(ADDONS_REGISTRY_KEY, reg)
        .map_err(|e| format!("Failed to save addons registry: {e}"))
}

fn permissions_list_need_approval(
    perms: &[String],
    domains: &[String],
    entry: &AddonRegistryEntry,
) -> bool {
    let approved_perms: HashSet<&str> = entry
        .approved_permissions
        .iter()
        .map(|s| s.as_str())
        .collect();
    if perms.iter().any(|p| !approved_perms.contains(p.as_str())) {
        return true;
    }

    let approved_domains: Vec<String> = entry
        .approved_network_domains
        .iter()
        .map(|s| s.trim().to_ascii_lowercase())
        .collect();
    for dom in domains {
        let d = dom.trim().to_ascii_lowercase();
        if !approved_domains.contains(&d) {
            return true;
        }
    }
    false
}

fn permissions_need_approval(manifest: &AddonManifest, entry: &AddonRegistryEntry) -> bool {
    permissions_list_need_approval(&manifest.permissions, &manifest.network_domains, entry)
}

fn read_icon_data_url(addon_dir: &Path, icon_rel: Option<&str>) -> Option<String> {
    let rel = icon_rel?.trim();
    if rel.is_empty() {
        return None;
    }
    let path = resolve_inside_dir(addon_dir, rel).ok()?;
    let meta = std::fs::metadata(&path).ok()?;
    if !meta.is_file() || meta.len() as usize > MAX_ICON_BYTES {
        return None;
    }
    let ext = path
        .extension()
        .and_then(|s| s.to_str())
        .map(|s| s.to_ascii_lowercase())?;
    let mime = match ext.as_str() {
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "webp" => "image/webp",
        "jpg" | "jpeg" => "image/jpeg",
        _ => return None,
    };
    let bytes = std::fs::read(&path).ok()?;
    Some(format!("data:{mime};base64,{}", BASE64.encode(&bytes)))
}

fn collect_addon_file_hashes(
    root: &Path,
    dir: &Path,
    out: &mut Vec<(String, String)>,
) -> Result<(), String> {
    let entries = std::fs::read_dir(dir)
        .map_err(|e| format!("Failed to read addon directory: {e}"))?;
    for item in entries {
        let item = item.map_err(|e| format!("Failed to read directory entry: {e}"))?;
        let path = item.path();
        let file_name = match path.file_name().and_then(|s| s.to_str()) {
            Some(s) => s,
            None => continue,
        };
        if matches!(file_name, ".git" | ".DS_Store" | "Thumbs.db" | "__MACOSX") {
            continue;
        }
        let meta = std::fs::symlink_metadata(&path)
            .map_err(|e| format!("Failed to stat addon file: {e}"))?;
        if meta.file_type().is_symlink() {
            continue;
        }
        if meta.is_dir() {
            collect_addon_file_hashes(root, &path, out)?;
        } else if meta.is_file() {
            let rel = path
                .strip_prefix(root)
                .map_err(|e| format!("Failed to compute relative path: {e}"))?;
            let rel_str = rel
                .components()
                .filter_map(|c| match c {
                    Component::Normal(os) => os.to_str(),
                    _ => None,
                })
                .collect::<Vec<_>>()
                .join("/");
            if rel_str.is_empty() || rel_str == ADDON_SIGNATURE_FILE {
                continue;
            }
            let bytes = std::fs::read(&path)
                .map_err(|e| format!("Failed to read addon file '{rel_str}': {e}"))?;
            let hash = hex::encode(Sha256::digest(&bytes));
            out.push((rel_str, hash));
        }
    }
    Ok(())
}

fn build_canonical_addon_payload(addon_dir: &Path) -> Result<Vec<u8>, String> {
    let mut entries = Vec::new();
    collect_addon_file_hashes(addon_dir, addon_dir, &mut entries)?;
    entries.sort_by(|a, b| a.0.as_bytes().cmp(b.0.as_bytes()));
    let mut payload = String::from("GENESIS-ADDON-SIG-V1\n");
    for (rel, hash) in entries {
        payload.push_str(&rel);
        payload.push('\t');
        payload.push_str(&hash);
        payload.push('\n');
    }
    Ok(payload.into_bytes())
}

fn verify_official_addon_signature_with_key(addon_dir: &Path, pubkey_hex: &str) -> bool {
    let sig_path = addon_dir.join(ADDON_SIGNATURE_FILE);
    let sig_text = match std::fs::read_to_string(&sig_path) {
        Ok(s) => s,
        Err(_) => return false,
    };
    let sig_bytes = match BASE64.decode(sig_text.trim()) {
        Ok(b) => b,
        Err(_) => return false,
    };
    let sig = match Signature::from_slice(&sig_bytes) {
        Ok(s) => s,
        Err(_) => return false,
    };
    let pk_bytes = match hex::decode(pubkey_hex.trim()) {
        Ok(b) => b,
        Err(_) => return false,
    };
    let pk_arr: [u8; 32] = match pk_bytes.try_into() {
        Ok(a) => a,
        Err(_) => return false,
    };
    let verifying_key = match VerifyingKey::from_bytes(&pk_arr) {
        Ok(k) => k,
        Err(_) => return false,
    };
    let payload = match build_canonical_addon_payload(addon_dir) {
        Ok(p) => p,
        Err(_) => return false,
    };
    verifying_key.verify_strict(&payload, &sig).is_ok()
}

fn verify_official_addon_signature(addon_dir: &Path) -> bool {
    OFFICIAL_ADDON_PUBKEYS_HEX
        .iter()
        .any(|pubkey_hex| verify_official_addon_signature_with_key(addon_dir, pubkey_hex))
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledAddonDto {
    pub id: String,
    pub folder_name: String,
    pub valid: bool,
    pub compatible: bool,
    pub incompatible_reason: Option<String>,
    pub error: Option<String>,
    pub manifest: Option<AddonManifest>,
    pub enabled: bool,
    pub approved_permissions: Vec<String>,
    pub approved_network_domains: Vec<String>,
    pub needs_permission_approval: bool,
    pub installed_at: u64,
    pub icon_data_url: Option<String>,
    pub source_url: Option<String>,
    pub registry_url: Option<String>,
    #[serde(default)]
    pub official: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AddonListResponse {
    pub global_enabled: bool,
    pub auto_update: bool,
    pub safe_mode: bool,
    pub safe_mode_reason: Option<String>,
    pub dev_mode: bool,
    pub addons_dir: String,
    pub official_registry_url: String,
    pub custom_registries: Vec<String>,
    pub addons: Vec<InstalledAddonDto>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogAddonEntry {
    pub id: String,
    pub name: String,
    pub version: String,
    pub platform: String,
    #[serde(default)]
    pub min_app_version: Option<String>,
    #[serde(default)]
    pub author: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub icon_url: Option<String>,
    pub download_url: String,
    #[serde(default)]
    pub sha256: Option<String>,
    #[serde(default)]
    pub homepage: Option<String>,
    #[serde(default)]
    pub permissions: Vec<String>,
    #[serde(default)]
    pub network_domains: Vec<String>,
    #[serde(default)]
    pub registry_name: String,
    #[serde(default)]
    pub registry_url: String,
    #[serde(default)]
    pub compatible: bool,
    #[serde(default)]
    pub incompatible_reason: Option<String>,
    #[serde(default)]
    pub official: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogRegistryStatus {
    pub url: String,
    pub name: String,
    pub ok: bool,
    pub error: Option<String>,
    pub addon_count: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AddonCatalogResponse {
    pub registries: Vec<CatalogRegistryStatus>,
    pub addons: Vec<CatalogAddonEntry>,
    pub fetched_at: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AddonUpdateInfo {
    pub addon_id: String,
    pub current_version: String,
    pub latest_version: String,
    pub download_url: String,
    pub sha256: Option<String>,
    pub registry_url: Option<String>,
    pub notes: Option<String>,
    #[serde(default)]
    pub requires_permission_approval: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AddonAutoInstallResultDto {
    pub status: String,
    pub addon: Option<InstalledAddonDto>,
    pub reason: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AddonPackResultDto {
    pub file_name: String,
    pub output_path: String,
    pub size_bytes: usize,
    pub sha256: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AddonCreateTemplateRequest {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub author: Option<String>,
    pub platform: String,
    pub template: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AddonBootStartDto {
    pub safe_mode: bool,
    pub reason: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AddonStyleAsset {
    pub path: String,
    pub css: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AddonBundleDto {
    pub manifest: AddonManifest,
    pub main_code: String,
    pub styles: Vec<AddonStyleAsset>,
    pub files: HashMap<String, String>,
    pub assets: HashMap<String, String>,
    pub approved_permissions: Vec<String>,
    pub approved_network_domains: Vec<String>,
}

fn read_manifest_from_dir(dir: &Path, expected_dir_name: Option<&str>) -> Result<AddonManifest, String> {
    let manifest_path = dir.join("manifest.json");
    if !manifest_path.is_file() {
        return Err("Missing manifest.json".to_string());
    }
    let raw = std::fs::read_to_string(&manifest_path)
        .map_err(|e| format!("Failed to read manifest.json: {e}"))?;
    let manifest: AddonManifest =
        serde_json::from_str(&raw).map_err(|e| format!("Invalid manifest.json: {e}"))?;
    validate_manifest(&manifest, expected_dir_name)?;
    let main_path = resolve_inside_dir(dir, &manifest.main)?;
    if !main_path.is_file() {
        return Err(format!("Entry script '{}' not found", manifest.main));
    }
    Ok(manifest)
}

#[tauri::command]
pub async fn addon_list(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
) -> Result<AddonListResponse, String> {
    let _guard = registry_lock().lock().await;
    let root = addons_root(&state)?;
    let mut reg = load_registry(&state)?;
    let mut reg_dirty = false;
    let mut addons = Vec::new();

    let entries = std::fs::read_dir(&root)
        .map_err(|e| format!("Failed to scan addons directory: {e}"))?;

    for item in entries.flatten() {
        let path = item.path();
        if !path.is_dir() {
            continue;
        }
        let folder_name = match path.file_name().and_then(|s| s.to_str()) {
            Some(s) if !s.starts_with('.') => s.to_string(),
            _ => continue,
        };

        match read_manifest_from_dir(&path, Some(&folder_name)) {
            Ok(manifest) => {
                let entry = reg.entries.entry(manifest.id.clone()).or_insert_with(|| {
                    reg_dirty = true;
                    AddonRegistryEntry {
                        enabled: false,
                        approved_permissions: Vec::new(),
                        approved_network_domains: Vec::new(),
                        installed_at: now_unix_u64(),
                        source_url: None,
                        registry_url: None,
                    }
                });
                let (compatible, incompatible_reason) = check_addon_compatibility(&manifest);
                let needs_approval = permissions_need_approval(&manifest, entry);
                let effective_enabled = entry.enabled && compatible && !needs_approval;
                if entry.enabled && (!compatible || needs_approval) {
                    entry.enabled = false;
                    reg_dirty = true;
                }
                let icon_data_url = read_icon_data_url(&path, manifest.icon.as_deref());
                let official = verify_official_addon_signature(&path);
                addons.push(InstalledAddonDto {
                    id: manifest.id.clone(),
                    folder_name,
                    valid: true,
                    compatible,
                    incompatible_reason,
                    error: None,
                    approved_permissions: entry.approved_permissions.clone(),
                    approved_network_domains: entry.approved_network_domains.clone(),
                    needs_permission_approval: needs_approval,
                    enabled: effective_enabled,
                    installed_at: entry.installed_at,
                    icon_data_url,
                    source_url: entry.source_url.clone(),
                    registry_url: entry.registry_url.clone(),
                    official,
                    manifest: Some(manifest),
                });
            }
            Err(err) => {
                addons.push(InstalledAddonDto {
                    id: folder_name.clone(),
                    folder_name,
                    valid: false,
                    compatible: false,
                    incompatible_reason: None,
                    error: Some(err),
                    manifest: None,
                    enabled: false,
                    approved_permissions: Vec::new(),
                    approved_network_domains: Vec::new(),
                    needs_permission_approval: false,
                    installed_at: 0,
                    icon_data_url: None,
                    source_url: None,
                    registry_url: None,
                    official: false,
                });
            }
        }
    }

    if reg_dirty {
        save_registry(&state, &reg)?;
    }

    addons.sort_by(|a, b| a.id.cmp(&b.id));

    let (safe_mode, safe_mode_reason, effective_global_enabled) = if is_cli_safe_mode_active() {
        (true, Some("cli".to_string()), false)
    } else if reg.safe_mode_triggered && !reg.global_enabled {
        (true, Some("crash-guard".to_string()), false)
    } else {
        (false, None, reg.global_enabled)
    };

    if reg.dev_mode {
        ensure_dev_watcher_running(&app, root.clone());
    }

    Ok(AddonListResponse {
        global_enabled: effective_global_enabled,
        auto_update: reg.auto_update,
        safe_mode,
        safe_mode_reason,
        dev_mode: reg.dev_mode,
        addons_dir: root.display().to_string(),
        official_registry_url: DEFAULT_OFFICIAL_REGISTRY_URL.to_string(),
        custom_registries: reg.custom_registries,
        addons,
    })
}

fn collect_bundle_files(
    base: &Path,
    current: &Path,
    files: &mut HashMap<String, String>,
    total_bytes: &mut usize,
) -> Result<(), String> {
    let entries = std::fs::read_dir(current)
        .map_err(|e| format!("Failed to read addon files: {e}"))?;
    for entry in entries.flatten() {
        let path = entry.path();
        let file_name = match path.file_name().and_then(|s| s.to_str()) {
            Some(s) if !s.starts_with('.') => s,
            _ => continue,
        };
        if path.is_dir() {
            if file_name == "node_modules" {
                continue;
            }
            collect_bundle_files(base, &path, files, total_bytes)?;
        } else if path.is_file() {
            let ext = path
                .extension()
                .and_then(|s| s.to_str())
                .map(|s| s.to_ascii_lowercase())
                .unwrap_or_default();
            if !matches!(
                ext.as_str(),
                "js" | "mjs" | "html" | "htm" | "css" | "json" | "svg" | "txt" | "md"
            ) {
                continue;
            }
            let meta = std::fs::metadata(&path).map_err(|e| e.to_string())?;
            if meta.len() as usize > MAX_BUNDLE_FILE_BYTES {
                continue;
            }
            if *total_bytes + (meta.len() as usize) > MAX_BUNDLE_TOTAL_BYTES {
                break;
            }
            if let Ok(content) = std::fs::read_to_string(&path) {
                let rel = path
                    .strip_prefix(base)
                    .map_err(|e| e.to_string())?
                    .to_string_lossy()
                    .replace('\\', "/");
                *total_bytes += content.len();
                files.insert(rel, content);
            }
        }
    }
    Ok(())
}

fn asset_mime_for_ext(ext: &str) -> Option<&'static str> {
    match ext {
        "png" => Some("image/png"),
        "jpg" | "jpeg" => Some("image/jpeg"),
        "webp" => Some("image/webp"),
        "gif" => Some("image/gif"),
        "ico" => Some("image/x-icon"),
        "svg" => Some("image/svg+xml"),
        "woff2" => Some("font/woff2"),
        "woff" => Some("font/woff"),
        "ttf" => Some("font/ttf"),
        "otf" => Some("font/otf"),
        _ => None,
    }
}

fn collect_bundle_assets(
    base: &Path,
    current: &Path,
    assets: &mut HashMap<String, String>,
    total_bytes: &mut usize,
) -> Result<(), String> {
    let entries = std::fs::read_dir(current)
        .map_err(|e| format!("Failed to read addon assets: {e}"))?;
    for entry in entries.flatten() {
        let path = entry.path();
        let file_name = match path.file_name().and_then(|s| s.to_str()) {
            Some(s) if !s.starts_with('.') => s,
            _ => continue,
        };
        if path.is_dir() {
            if file_name == "node_modules" {
                continue;
            }
            collect_bundle_assets(base, &path, assets, total_bytes)?;
        } else if path.is_file() {
            let ext = path
                .extension()
                .and_then(|s| s.to_str())
                .map(|s| s.to_ascii_lowercase())
                .unwrap_or_default();
            let Some(mime) = asset_mime_for_ext(&ext) else {
                continue;
            };
            let meta = std::fs::metadata(&path).map_err(|e| e.to_string())?;
            let size = meta.len() as usize;
            if size > MAX_ASSET_FILE_BYTES {
                continue;
            }
            if *total_bytes + size > MAX_ASSETS_TOTAL_BYTES {
                break;
            }
            if let Ok(bytes) = std::fs::read(&path) {
                let rel = path
                    .strip_prefix(base)
                    .map_err(|e| e.to_string())?
                    .to_string_lossy()
                    .replace('\\', "/");
                *total_bytes += bytes.len();
                assets.insert(rel, format!("data:{mime};base64,{}", BASE64.encode(&bytes)));
            }
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn addon_get_bundle(
    state: tauri::State<'_, AppState>,
    id: String,
) -> Result<AddonBundleDto, String> {
    if !is_valid_addon_id(&id) {
        return Err("Invalid addon id".to_string());
    }
    let _guard = registry_lock().lock().await;
    let reg = load_registry(&state)?;
    let entry = reg
        .entries
        .get(&id)
        .ok_or_else(|| format!("Addon '{id}' is not registered"))?;
    if is_cli_safe_mode_active() || !reg.global_enabled || !entry.enabled {
        return Err(format!("Addon '{id}' is disabled"));
    }

    let addon_dir = addons_root(&state)?.join(&id);
    let manifest = read_manifest_from_dir(&addon_dir, Some(&id))?;
    let (compatible, incompatible_reason) = check_addon_compatibility(&manifest);
    if !compatible {
        return Err(incompatible_reason.unwrap_or_else(|| format!("Addon '{id}' is incompatible")));
    }
    if permissions_need_approval(&manifest, entry) {
        return Err(format!("Addon '{id}' requires permission approval"));
    }

    let main_path = resolve_inside_dir(&addon_dir, &manifest.main)?;
    let main_code = std::fs::read_to_string(&main_path)
        .map_err(|e| format!("Failed to read entry script '{}': {e}", manifest.main))?;
    if main_code.len() > MAX_BUNDLE_FILE_BYTES {
        return Err("Entry script exceeds 2 MB limit".to_string());
    }

    let mut styles = Vec::new();
    for style_rel in &manifest.styles {
        let sp = resolve_inside_dir(&addon_dir, style_rel)?;
        if sp.is_file() {
            if let Ok(css) = std::fs::read_to_string(&sp) {
                if css.len() <= MAX_BUNDLE_FILE_BYTES {
                    styles.push(AddonStyleAsset {
                        path: style_rel.clone(),
                        css,
                    });
                }
            }
        }
    }

    let mut files = HashMap::new();
    let mut total_bytes = 0usize;
    collect_bundle_files(&addon_dir, &addon_dir, &mut files, &mut total_bytes)?;

    let mut assets = HashMap::new();
    let mut asset_bytes = 0usize;
    collect_bundle_assets(&addon_dir, &addon_dir, &mut assets, &mut asset_bytes)?;

    Ok(AddonBundleDto {
        manifest,
        main_code,
        styles,
        files,
        assets,
        approved_permissions: entry.approved_permissions.clone(),
        approved_network_domains: entry.approved_network_domains.clone(),
    })
}

#[tauri::command]
pub async fn addon_set_global_enabled(
    state: tauri::State<'_, AppState>,
    enabled: bool,
) -> Result<(), String> {
    let _guard = registry_lock().lock().await;
    let mut reg = load_registry(&state)?;
    reg.global_enabled = enabled;
    if enabled {
        CLI_SAFE_MODE_OVERRIDDEN.store(true, Ordering::Relaxed);
        reg.safe_mode_triggered = false;
        reg.boot_crash_streak = 0;
        reg.booting_in_progress = false;
    }
    save_registry(&state, &reg)
}

#[tauri::command]
pub async fn addon_set_auto_update(
    state: tauri::State<'_, AppState>,
    enabled: bool,
) -> Result<(), String> {
    let _guard = registry_lock().lock().await;
    let mut reg = load_registry(&state)?;
    reg.auto_update = enabled;
    save_registry(&state, &reg)
}

#[tauri::command]
pub async fn addon_mark_boot_start(
    state: tauri::State<'_, AppState>,
) -> Result<AddonBootStartDto, String> {
    let _guard = registry_lock().lock().await;
    if is_cli_safe_mode_active() {
        return Ok(AddonBootStartDto {
            safe_mode: true,
            reason: Some("cli".to_string()),
        });
    }
    let mut reg = load_registry(&state)?;
    if reg.safe_mode_triggered && !reg.global_enabled {
        return Ok(AddonBootStartDto {
            safe_mode: true,
            reason: Some("crash-guard".to_string()),
        });
    }
    if !reg.global_enabled {
        return Ok(AddonBootStartDto {
            safe_mode: false,
            reason: None,
        });
    }
    if reg.booting_in_progress {
        reg.boot_crash_streak = reg.boot_crash_streak.saturating_add(1);
    }
    if reg.boot_crash_streak >= 2 {
        reg.safe_mode_triggered = true;
        reg.global_enabled = false;
        reg.booting_in_progress = false;
        save_registry(&state, &reg)?;
        return Ok(AddonBootStartDto {
            safe_mode: true,
            reason: Some("crash-guard".to_string()),
        });
    }
    reg.booting_in_progress = true;
    save_registry(&state, &reg)?;
    Ok(AddonBootStartDto {
        safe_mode: false,
        reason: None,
    })
}

#[tauri::command]
pub async fn addon_mark_boot_healthy(state: tauri::State<'_, AppState>) -> Result<(), String> {
    let _guard = registry_lock().lock().await;
    let mut reg = load_registry(&state)?;
    if reg.booting_in_progress || reg.boot_crash_streak > 0 {
        reg.booting_in_progress = false;
        reg.boot_crash_streak = 0;
        save_registry(&state, &reg)?;
    }
    Ok(())
}

#[cfg(not(target_os = "android"))]
fn dev_watcher_slot() -> &'static std::sync::Mutex<Option<oneshot::Sender<()>>> {
    static DEV_WATCHER_STOP: std::sync::OnceLock<std::sync::Mutex<Option<oneshot::Sender<()>>>> =
        std::sync::OnceLock::new();
    DEV_WATCHER_STOP.get_or_init(|| std::sync::Mutex::new(None))
}

#[cfg(not(target_os = "android"))]
fn collect_dir_mtimes(base: &Path, current: &Path, out: &mut Vec<(String, u64, u128)>) {
    let Ok(entries) = std::fs::read_dir(current) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let Some(name) = path.file_name().and_then(|s| s.to_str()) else {
            continue;
        };
        if name.starts_with('.') {
            continue;
        }
        if path.is_dir() {
            if name == "node_modules" {
                continue;
            }
            collect_dir_mtimes(base, &path, out);
        } else if path.is_file() {
            if let Ok(meta) = std::fs::metadata(&path) {
                let rel = path
                    .strip_prefix(base)
                    .map(|p| p.to_string_lossy().replace('\\', "/"))
                    .unwrap_or_default();
                let mtime = meta
                    .modified()
                    .ok()
                    .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                    .map(|d| d.as_nanos())
                    .unwrap_or(0);
                out.push((rel, meta.len(), mtime));
            }
        }
    }
}

#[cfg(not(target_os = "android"))]
fn snapshot_addon_mtimes(root: &Path) -> HashMap<String, Vec<(String, u64, u128)>> {
    let mut map = HashMap::new();
    let Ok(entries) = std::fs::read_dir(root) else {
        return map;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }
        let Some(name) = path.file_name().and_then(|s| s.to_str()) else {
            continue;
        };
        if name.starts_with('.') {
            continue;
        }
        let mut files = Vec::new();
        collect_dir_mtimes(&path, &path, &mut files);
        files.sort();
        map.insert(name.to_string(), files);
    }
    map
}

#[cfg(not(target_os = "android"))]
fn start_dev_watcher(app: tauri::AppHandle, root: PathBuf) {
    stop_dev_watcher();
    let (tx, mut rx) = oneshot::channel::<()>();
    {
        let mut slot = dev_watcher_slot().lock().expect("dev watcher poisoned");
        *slot = Some(tx);
    }
    tauri::async_runtime::spawn(async move {
        let mut prev = snapshot_addon_mtimes(&root);
        let mut interval = tokio::time::interval(Duration::from_millis(750));
        loop {
            tokio::select! {
                _ = &mut rx => break,
                _ = interval.tick() => {
                    let root_clone = root.clone();
                    let next = match tokio::task::spawn_blocking(move || snapshot_addon_mtimes(&root_clone)).await {
                        Ok(s) => s,
                        Err(_) => continue,
                    };
                    let mut changed = Vec::new();
                    for (id, files) in &next {
                        if prev.get(id) != Some(files) {
                            changed.push(id.clone());
                        }
                    }
                    for id in prev.keys() {
                        if !next.contains_key(id) {
                            changed.push(id.clone());
                        }
                    }
                    prev = next;
                    for id in changed {
                        let _ = app.emit_to(
                            "main",
                            "addon:dev-changed",
                            serde_json::json!({ "addonId": id }),
                        );
                    }
                }
            }
        }
    });
}

#[cfg(not(target_os = "android"))]
fn ensure_dev_watcher_running(app: &tauri::AppHandle, root: PathBuf) {
    let running = dev_watcher_slot()
        .lock()
        .map(|s| s.is_some())
        .unwrap_or(false);
    if !running {
        start_dev_watcher(app.clone(), root);
    }
}

#[cfg(not(target_os = "android"))]
fn stop_dev_watcher() {
    if let Ok(mut slot) = dev_watcher_slot().lock() {
        if let Some(tx) = slot.take() {
            let _ = tx.send(());
        }
    }
}

#[cfg(target_os = "android")]
fn start_dev_watcher(_app: tauri::AppHandle, _root: PathBuf) {}

#[cfg(target_os = "android")]
fn ensure_dev_watcher_running(_app: &tauri::AppHandle, _root: PathBuf) {}

#[cfg(target_os = "android")]
fn stop_dev_watcher() {}

#[tauri::command]
pub async fn addon_set_dev_mode(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    enabled: bool,
) -> Result<(), String> {
    let _guard = registry_lock().lock().await;
    let mut reg = load_registry(&state)?;
    reg.dev_mode = enabled;
    save_registry(&state, &reg)?;
    if enabled {
        let root = addons_root(&state)?;
        start_dev_watcher(app, root);
    } else {
        stop_dev_watcher();
    }
    Ok(())
}

fn collect_pack_entries(
    base: &Path,
    current: &Path,
    out: &mut Vec<(String, PathBuf)>,
) -> Result<(), String> {
    let entries = std::fs::read_dir(current)
        .map_err(|e| format!("Failed to read addon directory: {e}"))?;
    for entry in entries.flatten() {
        let path = entry.path();
        let Some(name) = path.file_name().and_then(|s| s.to_str()) else {
            continue;
        };
        if name.starts_with('.') {
            continue;
        }
        let meta = std::fs::symlink_metadata(&path)
            .map_err(|e| format!("Failed to inspect '{name}': {e}"))?;
        if meta.file_type().is_symlink() {
            continue;
        }
        if meta.is_dir() {
            if name == "node_modules" {
                continue;
            }
            collect_pack_entries(base, &path, out)?;
        } else if meta.is_file() {
            if out.len() >= MAX_ZIP_FILES {
                return Err(format!("Addon contains too many files (max {MAX_ZIP_FILES})"));
            }
            let rel = path
                .strip_prefix(base)
                .map_err(|e| e.to_string())?
                .to_string_lossy()
                .replace('\\', "/");
            out.push((rel, path));
        }
    }
    Ok(())
}

pub fn pack_addon_dir_to_bytes(addon_dir: &Path) -> Result<(Vec<u8>, String), String> {
    use std::io::Write;
    let mut entries = Vec::new();
    collect_pack_entries(addon_dir, addon_dir, &mut entries)?;
    entries.sort_by(|a, b| a.0.cmp(&b.0));

    let mut buf = Vec::new();
    {
        let cursor = std::io::Cursor::new(&mut buf);
        let mut zw = zip::ZipWriter::new(cursor);
        let opts = zip::write::SimpleFileOptions::default()
            .compression_method(zip::CompressionMethod::Deflated);
        for (rel, full_path) in entries {
            let data = std::fs::read(&full_path)
                .map_err(|e| format!("Failed to read '{rel}': {e}"))?;
            zw.start_file(&rel, opts)
                .map_err(|e| format!("Failed to add '{rel}' to archive: {e}"))?;
            zw.write_all(&data)
                .map_err(|e| format!("Failed to write '{rel}' to archive: {e}"))?;
        }
        zw.finish()
            .map_err(|e| format!("Failed to finalize .gaddon archive: {e}"))?;
    }
    if buf.len() > MAX_ZIP_BYTES {
        return Err("Packed archive exceeds 20 MB limit".to_string());
    }
    let sha256 = hex::encode(Sha256::digest(&buf));
    Ok((buf, sha256))
}

#[tauri::command]
pub async fn addon_pack_gaddon(
    state: tauri::State<'_, AppState>,
    id: String,
) -> Result<AddonPackResultDto, String> {
    if !is_valid_addon_id(&id) {
        return Err("Invalid addon id".to_string());
    }
    let root = addons_root(&state)?;
    let addon_dir = root.join(&id);
    let manifest = read_manifest_from_dir(&addon_dir, Some(&id))?;
    let (bytes, sha256) = pack_addon_dir_to_bytes(&addon_dir)?;
    let safe_ver: String = manifest
        .version
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect();
    let dist_dir = root.join(".dist");
    std::fs::create_dir_all(&dist_dir)
        .map_err(|e| format!("Failed to create .dist folder: {e}"))?;
    let file_name = format!("{}-{}.gaddon", manifest.id, safe_ver);
    let output_path = dist_dir.join(&file_name);
    std::fs::write(&output_path, &bytes)
        .map_err(|e| format!("Failed to write archive: {e}"))?;
    Ok(AddonPackResultDto {
        file_name,
        output_path: output_path.display().to_string(),
        size_bytes: bytes.len(),
        sha256,
    })
}

#[tauri::command]
pub async fn addon_create_template(
    state: tauri::State<'_, AppState>,
    req: AddonCreateTemplateRequest,
) -> Result<InstalledAddonDto, String> {
    let id = req.id.trim().to_string();
    let name = req.name.trim().to_string();
    let author = req.author.unwrap_or_default().trim().to_string();
    let platform = req.platform.trim().to_string();
    let template = req.template.trim().to_string();

    if !is_valid_addon_id(&id) {
        return Err("Invalid addon id: use 2..48 chars [a-z0-9_-], starting with [a-z0-9]".to_string());
    }
    if name.is_empty() || name.chars().count() > 80 {
        return Err("Addon name must be 1..80 characters".to_string());
    }
    if !matches!(platform.as_str(), "both" | "windows" | "android") {
        return Err("Platform must be 'both', 'windows', or 'android'".to_string());
    }
    if !matches!(template.as_str(), "minimal" | "page" | "visualizer" | "scrobbler") {
        return Err("Unknown addon template".to_string());
    }

    let _guard = registry_lock().lock().await;
    let root = addons_root(&state)?;
    let target_dir = root.join(&id);
    if target_dir.exists() {
        return Err(format!("Addon folder '{id}' already exists"));
    }
    std::fs::create_dir_all(&target_dir)
        .map_err(|e| format!("Failed to create addon folder: {e}"))?;

    let (permissions, description, main_js, extra_file): (
        Vec<&str>,
        &str,
        String,
        Option<(&str, &str)>,
    ) = match template.as_str() {
        "page" => (
            vec!["player.read", "ui.slots", "ui.settings"],
            "Starter addon with a custom sidebar page.",
            r#"genesis.ui.registerPage({
  id: "main",
  title: "My Page",
  icon: "sparkles",
  file: "page.html"
});
console.log("Page addon initialized");
"#
            .to_string(),
            Some((
                "page.html",
                r#"<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    body { padding: 24px; color: var(--fg); }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 18px;
      max-width: 560px;
    }
    .muted { color: var(--muted); font-size: 13px; margin-top: 6px; }
  </style>
</head>
<body>
  <div class="card">
    <h2 id="title" style="margin:0">Nothing playing</h2>
    <div id="artist" class="muted">Play a track in Genesis to update this view.</div>
  </div>
  <script>
    function render(state) {
      var titleEl = document.getElementById("title");
      var artistEl = document.getElementById("artist");
      if (state && state.summary && state.summary.title) {
        titleEl.textContent = state.summary.title;
        artistEl.textContent = state.summary.artist || "";
      }
    }
    genesis.player.getState().then(render);
    genesis.on("track:change", render);
  </script>
</body>
</html>
"#,
            )),
        ),
        "visualizer" => (
            vec!["player.read", "ui.slots", "audio.visualizer"],
            "Starter real-time audio spectrum widget for Now Playing.",
            r#"genesis.ui.registerNowPlayingWidget({
  id: "viz",
  title: "Mini Spectrum",
  icon: "waveform",
  file: "widget.html",
  height: 180
});
console.log("Visualizer addon initialized");
"#
            .to_string(),
            Some((
                "widget.html",
                r##"<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    html, body { height: 100%; overflow: hidden; }
    canvas { width: 100%; height: 100%; display: block; }
  </style>
</head>
<body>
  <canvas id="c"></canvas>
  <script>
    var canvas = document.getElementById("c");
    var ctx = canvas.getContext("2d");
    function resize() {
      canvas.width = window.innerWidth * (window.devicePixelRatio || 1);
      canvas.height = window.innerHeight * (window.devicePixelRatio || 1);
    }
    resize();
    window.addEventListener("resize", resize);
    genesis.on("audio:frame", function(frame) {
      var w = canvas.width, h = canvas.height;
      ctx.clearRect(0, 0, w, h);
      var bins = frame.bins || [];
      var count = Math.min(32, bins.length);
      if (!count) return;
      var gap = 4;
      var bw = (w - gap * (count - 1)) / count;
      var accent = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#ffffff";
      ctx.fillStyle = accent;
      for (var i = 0; i < count; i++) {
        var v = Math.max(0.03, (bins[i] || 0) / 255);
        var bh = v * h * 0.9;
        ctx.fillRect(i * (bw + gap), h - bh, bw, bh);
      }
    });
  </script>
</body>
</html>
"##,
            )),
        ),
        "scrobbler" => (
            vec!["player.read", "storage", "ui.toast", "ui.settings"],
            "Starter track listener & logger addon.",
            r#"var count = 0;
genesis.storage.get("plays", 0).then(function(val) {
  count = Number(val) || 0;
});

genesis.on("track:change", async function(ev) {
  if (!ev || !ev.track) return;
  count += 1;
  await genesis.storage.set("plays", count);
  console.log("Track #" + count + ":", ev.track.title, "-", ev.track.artist);
});
"#
            .to_string(),
            None,
        ),
        _ => (
            vec!["player.read", "ui.toast", "ui.slots"],
            "Minimal starter addon with a PlayerBar button.",
            r#"genesis.ui.registerPlayerBarButton({
  id: "hello",
  title: "Say Hello",
  icon: "sparkles"
});

genesis.on("ui:action", async function(ev) {
  if (ev.kind === "playerBar" && ev.id === "hello") {
    const state = await genesis.player.getState();
    const label = state.hasTrack
      ? state.summary.title + " — " + state.summary.artist
      : "Nothing playing";
    await genesis.ui.toast("Now playing: " + label, "info");
  }
});
"#
            .to_string(),
            None,
        ),
    };

    let manifest_json = serde_json::json!({
        "id": id,
        "name": name,
        "version": "0.1.0",
        "apiVersion": 1,
        "platform": platform,
        "main": "index.js",
        "description": description,
        "author": author,
        "permissions": permissions,
        "settingsSchema": [
            {
                "key": "enabledNote",
                "type": "toggle",
                "label": "Example option",
                "default": true
            }
        ]
    });

    let write_res = (|| -> Result<(), String> {
        let m_str = serde_json::to_string_pretty(&manifest_json)
            .map_err(|e| format!("Failed to serialize manifest: {e}"))?;
        std::fs::write(target_dir.join("manifest.json"), m_str)
            .map_err(|e| format!("Failed to write manifest.json: {e}"))?;
        std::fs::write(target_dir.join("index.js"), main_js)
            .map_err(|e| format!("Failed to write index.js: {e}"))?;
        if let Some((file_name, content)) = extra_file {
            std::fs::write(target_dir.join(file_name), content)
                .map_err(|e| format!("Failed to write {file_name}: {e}"))?;
        }
        Ok(())
    })();

    if let Err(err) = write_res {
        let _ = std::fs::remove_dir_all(&target_dir);
        return Err(err);
    }

    let manifest = read_manifest_from_dir(&target_dir, Some(&id))?;
    let mut reg = load_registry(&state)?;
    let installed_at = now_unix_u64();
    reg.entries.insert(
        manifest.id.clone(),
        AddonRegistryEntry {
            enabled: false,
            approved_permissions: Vec::new(),
            approved_network_domains: Vec::new(),
            installed_at,
            source_url: None,
            registry_url: None,
        },
    );
    save_registry(&state, &reg)?;

    let (compatible, incompatible_reason) = check_addon_compatibility(&manifest);
    Ok(InstalledAddonDto {
        id: manifest.id.clone(),
        folder_name: manifest.id.clone(),
        valid: true,
        compatible,
        incompatible_reason,
        error: None,
        manifest: Some(manifest),
        enabled: false,
        approved_permissions: Vec::new(),
        approved_network_domains: Vec::new(),
        needs_permission_approval: true,
        installed_at,
        icon_data_url: None,
        source_url: None,
        registry_url: None,
        official: false,
    })
}

#[tauri::command]
pub async fn addon_set_enabled(
    state: tauri::State<'_, AppState>,
    id: String,
    enabled: bool,
    approve_permissions: bool,
) -> Result<(), String> {
    if !is_valid_addon_id(&id) {
        return Err("Invalid addon id".to_string());
    }
    let _guard = registry_lock().lock().await;
    let addon_dir = addons_root(&state)?.join(&id);
    let manifest = read_manifest_from_dir(&addon_dir, Some(&id))?;

    let mut reg = load_registry(&state)?;
    let entry = reg.entries.entry(id.clone()).or_insert_with(|| AddonRegistryEntry {
        enabled: false,
        approved_permissions: Vec::new(),
        approved_network_domains: Vec::new(),
        installed_at: now_unix_u64(),
        source_url: None,
        registry_url: None,
    });

    if enabled {
        let (compatible, incompatible_reason) = check_addon_compatibility(&manifest);
        if !compatible {
            return Err(
                incompatible_reason.unwrap_or_else(|| format!("Addon '{id}' is incompatible"))
            );
        }
        if approve_permissions {
            entry.approved_permissions = manifest.permissions.clone();
            entry.approved_network_domains = manifest.network_domains.clone();
        } else if permissions_need_approval(&manifest, entry) {
            return Err("Addon permissions require user approval".to_string());
        }
    }
    entry.enabled = enabled;
    save_registry(&state, &reg)
}

pub fn verify_sha256_hex(bytes: &[u8], expected: Option<&str>) -> Result<(), String> {
    let Some(raw) = expected else {
        return Ok(());
    };
    let want = raw.trim().to_ascii_lowercase();
    if want.is_empty() {
        return Ok(());
    }
    let got = hex::encode(Sha256::digest(bytes));
    if got != want {
        return Err(format!(
            "SHA-256 checksum mismatch (expected {want}, got {got})"
        ));
    }
    Ok(())
}

pub fn parse_github_repo_url(url: &Url) -> Option<(String, String)> {
    let host = url.host_str()?.to_ascii_lowercase();
    if host != "github.com" && host != "www.github.com" {
        return None;
    }
    let segs: Vec<&str> = url
        .path_segments()?
        .filter(|s| !s.is_empty())
        .collect();
    if segs.len() < 2 {
        return None;
    }
    // Only treat repo root or /releases[/latest] URLs as GitHub repo links
    let is_repo_link = match segs.len() {
        2 => true,
        3 => segs[2].eq_ignore_ascii_case("releases"),
        4 => {
            segs[2].eq_ignore_ascii_case("releases")
                && segs[3].eq_ignore_ascii_case("latest")
        }
        _ => false,
    };
    if !is_repo_link {
        return None;
    }
    let owner = segs[0].to_string();
    let repo = segs[1]
        .strip_suffix(".git")
        .unwrap_or(segs[1])
        .to_string();
    if owner.is_empty() || repo.is_empty() {
        return None;
    }
    Some((owner, repo))
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GitHubRepoRef {
    pub owner: String,
    pub repo: String,
    pub asset_hint: Option<String>,
}

const GITHUB_RESERVED_SEGMENTS: &[&str] = &[
    "orgs",
    "users",
    "settings",
    "marketplace",
    "explore",
    "topics",
    "trending",
    "collections",
    "events",
    "sponsors",
    "notifications",
    "login",
    "join",
    "pricing",
    "features",
    "security",
    "about",
    "search",
    "pulls",
    "issues",
    "gist",
    "codespaces",
];

fn is_valid_github_ident(s: &str) -> bool {
    !s.is_empty()
        && s != "."
        && s != ".."
        && s.bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_' || b == b'.')
}

pub fn extract_github_repo_ref(url_str: &str) -> Option<GitHubRepoRef> {
    let parsed = Url::parse(url_str.trim()).ok()?;
    if parsed.scheme() != "https" {
        return None;
    }
    let host = parsed.host_str()?.to_ascii_lowercase();
    if host != "github.com" && host != "www.github.com" {
        return None;
    }
    let segs: Vec<&str> = parsed.path_segments()?.filter(|s| !s.is_empty()).collect();
    if segs.len() < 2 {
        return None;
    }
    let owner = segs[0];
    let repo_raw = segs[1];
    if GITHUB_RESERVED_SEGMENTS
        .iter()
        .any(|r| r.eq_ignore_ascii_case(owner))
    {
        return None;
    }
    let repo = repo_raw.strip_suffix(".git").unwrap_or(repo_raw);
    if !is_valid_github_ident(owner) || !is_valid_github_ident(repo) {
        return None;
    }
    let asset_hint = match segs.len() {
        2 => None,
        _ if segs[2].eq_ignore_ascii_case("tree") => None,
        3 if segs[2].eq_ignore_ascii_case("releases") => None,
        4 if segs[2].eq_ignore_ascii_case("releases")
            && segs[3].eq_ignore_ascii_case("latest") =>
        {
            None
        }
        5 if segs[2].eq_ignore_ascii_case("releases")
            && segs[3].eq_ignore_ascii_case("tag") =>
        {
            None
        }
        6 if segs[2].eq_ignore_ascii_case("releases")
            && segs[3].eq_ignore_ascii_case("latest")
            && segs[4].eq_ignore_ascii_case("download") =>
        {
            Some(segs[5].to_string())
        }
        6 if segs[2].eq_ignore_ascii_case("releases")
            && segs[3].eq_ignore_ascii_case("download") =>
        {
            Some(segs[5].to_string())
        }
        _ => return None,
    };
    Some(GitHubRepoRef {
        owner: owner.to_string(),
        repo: repo.to_string(),
        asset_hint,
    })
}

pub fn extract_tag_from_github_location(url: &str) -> Option<String> {
    let marker = "/releases/tag/";
    let idx = url.find(marker)?;
    let rest = &url[idx + marker.len()..];
    let end = rest
        .find(['?', '#', '"', '\'', '<', '>', '/', ' ', '\r', '\n'])
        .unwrap_or(rest.len());
    let tag = rest[..end].trim();
    if tag.is_empty() {
        None
    } else {
        Some(tag.to_string())
    }
}

pub fn extract_tags_from_github_atom(xml: &str) -> Vec<String> {
    let mut tags = Vec::new();
    let marker = "/releases/tag/";
    let mut cursor = 0usize;
    while let Some(rel) = xml[cursor..].find(marker) {
        let start = cursor + rel + marker.len();
        let rest = &xml[start..];
        let end = rest
            .find(['?', '#', '"', '\'', '<', '>', '/', ' ', '\r', '\n'])
            .unwrap_or(rest.len());
        let tag = rest[..end].trim();
        if !tag.is_empty() && !tags.iter().any(|t| t == tag) {
            tags.push(tag.to_string());
        }
        cursor = start + end;
    }
    tags
}

#[derive(Debug, Clone)]
struct ResolvedGitHubAddonRelease {
    version: String,
    download_url: String,
    sha256: Option<String>,
    manifest: Option<AddonManifest>,
}

fn github_release_cache() -> &'static Mutex<
    HashMap<String, (std::time::Instant, Option<ResolvedGitHubAddonRelease>)>,
> {
    static CACHE: std::sync::OnceLock<
        Mutex<HashMap<String, (std::time::Instant, Option<ResolvedGitHubAddonRelease>)>>,
    > = std::sync::OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

const GITHUB_RELEASE_CACHE_TTL: Duration = Duration::from_secs(60);

async fn download_https_bytes_uncached(
    client: &reqwest::Client,
    url_str: &str,
    stream_proxy_port: u16,
    max_bytes: usize,
) -> Result<Vec<u8>, String> {
    let mut parsed = Url::parse(url_str.trim()).map_err(|e| format!("Invalid URL: {e}"))?;
    if parsed.scheme() != "https" {
        return Err("Only https:// URLs are supported for downloading addons".to_string());
    }
    if let Some(host) = parsed.host_str() {
        let host_lower = host.to_ascii_lowercase();
        if is_loopback_host(&host_lower)
            && parsed.port_or_known_default().unwrap_or(0) == stream_proxy_port
        {
            return Err("Access to Genesis internal stream proxy is forbidden".to_string());
        }
        if host_lower == "raw.githubusercontent.com" && parsed.query().is_none() {
            parsed.set_query(Some(&format!("_cb={}", now_unix_u64())));
        }
    }
    let resp = client
        .get(parsed)
        .header(reqwest::header::CACHE_CONTROL, "no-cache, no-store")
        .header(reqwest::header::PRAGMA, "no-cache")
        .send()
        .await
        .map_err(|e| format!("Download failed: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("HTTP error {}", resp.status()));
    }
    if let Some(len) = resp.content_length() {
        if len > max_bytes as u64 {
            return Err(format!("Remote file exceeds {} MB limit", max_bytes / (1024 * 1024)));
        }
    }
    let bytes = resp
        .bytes()
        .await
        .map_err(|e| format!("Failed to read response body: {e}"))?;
    if bytes.len() > max_bytes {
        return Err(format!("Remote file exceeds {} MB limit", max_bytes / (1024 * 1024)));
    }
    Ok(bytes.to_vec())
}

fn pick_best_github_tag(tags: Vec<String>) -> Option<String> {
    let mut valid: Vec<String> = tags
        .into_iter()
        .filter(|t| compare_addon_versions("0.0.0", t).is_some())
        .collect();
    if valid.is_empty() {
        return None;
    }
    let stable: Vec<String> = valid
        .iter()
        .filter(|t| parse_addon_version(t).is_some_and(|p| p.prerelease.is_none()))
        .cloned()
        .collect();
    let pool = if !stable.is_empty() {
        stable
    } else {
        std::mem::take(&mut valid)
    };
    pool.into_iter().max_by(|a, b| {
        compare_addon_versions(a, b).unwrap_or(std::cmp::Ordering::Equal)
    })
}

async fn resolve_github_latest_tag(
    client: &reqwest::Client,
    no_redir: &reqwest::Client,
    owner: &str,
    repo: &str,
    proxy_port: u16,
) -> Option<String> {
    let latest_url = format!("https://github.com/{owner}/{repo}/releases/latest");
    if let Ok(resp) = no_redir
        .get(&latest_url)
        .header(reqwest::header::CACHE_CONTROL, "no-cache")
        .send()
        .await
    {
        let loc_tag = resp
            .headers()
            .get(reqwest::header::LOCATION)
            .and_then(|v| v.to_str().ok())
            .and_then(extract_tag_from_github_location);
        let candidate = loc_tag.or_else(|| extract_tag_from_github_location(resp.url().as_str()));
        if let Some(tag) = candidate {
            if compare_addon_versions("0.0.0", &tag).is_some() {
                return Some(tag);
            }
        }
    }

    let atom_url = format!("https://github.com/{owner}/{repo}/releases.atom");
    if let Ok(bytes) =
        download_https_bytes_uncached(client, &atom_url, proxy_port, 512 * 1024).await
    {
        if let Ok(xml) = std::str::from_utf8(&bytes) {
            return pick_best_github_tag(extract_tags_from_github_atom(xml));
        }
    }
    None
}

async fn probe_sha256_sidecar(
    client: &reqwest::Client,
    download_url: &str,
    proxy_port: u16,
) -> Option<String> {
    let sha_url = format!("{download_url}.sha256");
    let bytes = download_https_bytes_uncached(client, &sha_url, proxy_port, 1024)
        .await
        .ok()?;
    let text = std::str::from_utf8(&bytes).ok()?;
    let token = text.split_whitespace().next()?.trim().to_ascii_lowercase();
    if token.len() == 64 && token.chars().all(|c| c.is_ascii_hexdigit()) {
        Some(token)
    } else {
        None
    }
}

async fn resolve_github_latest_addon_release(
    addon_id: &str,
    repo_ref: &GitHubRepoRef,
    allow_zip_fallback: bool,
    proxy_port: u16,
    force: bool,
) -> Option<ResolvedGitHubAddonRelease> {
    let cache_key = format!(
        "{}/{}/{}",
        repo_ref.owner.to_ascii_lowercase(),
        repo_ref.repo.to_ascii_lowercase(),
        addon_id
    );
    if !force {
        let cache = github_release_cache().lock().await;
        if let Some((ts, cached)) = cache.get(&cache_key) {
            if ts.elapsed() < GITHUB_RELEASE_CACHE_TTL {
                return cached.clone();
            }
        }
    }

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(8))
        .user_agent("YandexMusicGenesis")
        .build()
        .ok()?;
    let no_redir = reqwest::Client::builder()
        .timeout(Duration::from_secs(8))
        .redirect(Policy::none())
        .user_agent("YandexMusicGenesis")
        .build()
        .ok()?;

    let owner = &repo_ref.owner;
    let repo = &repo_ref.repo;

    let Some(tag) = resolve_github_latest_tag(&client, &no_redir, owner, repo, proxy_port).await
    else {
        let mut cache = github_release_cache().lock().await;
        cache.insert(cache_key, (std::time::Instant::now(), None));
        return None;
    };

    let manifest_url = format!("https://raw.githubusercontent.com/{owner}/{repo}/{tag}/manifest.json");
    let mut manifest: Option<AddonManifest> = None;
    if let Ok(bytes) =
        download_https_bytes_uncached(&client, &manifest_url, proxy_port, 256 * 1024).await
    {
        if let Ok(rm) = serde_json::from_slice::<AddonManifest>(&bytes) {
            if validate_manifest(&rm, None).is_ok() {
                if rm.id != addon_id {
                    let mut cache = github_release_cache().lock().await;
                    cache.insert(cache_key, (std::time::Instant::now(), None));
                    return None;
                }
                manifest = Some(rm);
            }
        }
    }

    let version = manifest
        .as_ref()
        .map(|m| m.version.clone())
        .unwrap_or_else(|| tag.trim().trim_start_matches(['v', 'V']).to_string());

    let mut candidates: Vec<String> = Vec::new();
    let push_unique = |list: &mut Vec<String>, s: String| {
        if !s.is_empty() && !list.contains(&s) {
            list.push(s);
        }
    };
    if let Some(ref hint) = repo_ref.asset_hint {
        push_unique(&mut candidates, hint.clone());
    }
    push_unique(&mut candidates, format!("{addon_id}.gaddon"));
    push_unique(&mut candidates, format!("{addon_id}-{version}.gaddon"));

    let mut download_url: Option<String> = None;
    for name in &candidates {
        let candidate_url =
            format!("https://github.com/{owner}/{repo}/releases/download/{tag}/{name}");
        if let Ok(resp) = no_redir.get(&candidate_url).send().await {
            if resp.status().is_redirection() || resp.status().is_success() {
                download_url = Some(candidate_url);
                break;
            }
        }
    }

    if download_url.is_none()
        && (repo_ref.asset_hint.is_some() || manifest.is_some() || allow_zip_fallback)
    {
        let api_url = format!("https://api.github.com/repos/{owner}/{repo}/releases/tags/{tag}");
        if let Ok(raw_json) =
            download_https_bytes_uncached(&client, &api_url, proxy_port, MAX_CATALOG_BYTES).await
        {
            if let Ok(val) = serde_json::from_slice::<serde_json::Value>(&raw_json) {
                if let Some(assets) = val.get("assets").and_then(|v| v.as_array()) {
                    let allow_zip = manifest.is_some() || allow_zip_fallback;
                    let exts: &[&str] = if allow_zip {
                        &[".gaddon", ".zip"]
                    } else {
                        &[".gaddon"]
                    };
                    'outer: for ext in exts {
                        for asset in assets {
                            let name = asset
                                .get("name")
                                .and_then(|v| v.as_str())
                                .unwrap_or("")
                                .to_ascii_lowercase();
                            if name.ends_with(ext) {
                                if let Some(dl) =
                                    asset.get("browser_download_url").and_then(|v| v.as_str())
                                {
                                    if dl.starts_with("https://") {
                                        download_url = Some(dl.to_string());
                                        break 'outer;
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    let resolved = if let Some(dl) = download_url {
        let sha256 = probe_sha256_sidecar(&client, &dl, proxy_port).await;
        Some(ResolvedGitHubAddonRelease {
            version,
            download_url: dl,
            sha256,
            manifest,
        })
    } else {
        None
    };

    let mut cache = github_release_cache().lock().await;
    cache.insert(cache_key, (std::time::Instant::now(), resolved.clone()));
    resolved
}

fn should_keep_existing_source_url(existing: Option<&str>, incoming: &str) -> bool {
    let Some(existing_str) = existing else {
        return false;
    };
    let Some(existing_ref) = extract_github_repo_ref(existing_str) else {
        return false;
    };
    let Some(incoming_ref) = extract_github_repo_ref(incoming) else {
        return false;
    };
    if !existing_ref.owner.eq_ignore_ascii_case(&incoming_ref.owner)
        || !existing_ref.repo.eq_ignore_ascii_case(&incoming_ref.repo)
    {
        return false;
    }
    let existing_lower = existing_str.to_ascii_lowercase();
    let incoming_lower = incoming.to_ascii_lowercase();
    let existing_is_canonical = !existing_lower.contains("/releases/download/");
    let incoming_is_pinned = incoming_lower.contains("/releases/download/");
    existing_is_canonical && incoming_is_pinned
}

async fn download_https_bytes(
    client: &reqwest::Client,
    url_str: &str,
    stream_proxy_port: u16,
    max_bytes: usize,
) -> Result<Vec<u8>, String> {
    let parsed = Url::parse(url_str.trim()).map_err(|e| format!("Invalid URL: {e}"))?;
    if parsed.scheme() != "https" {
        return Err("Only https:// URLs are supported for downloading addons".to_string());
    }
    if let Some(host) = parsed.host_str() {
        if is_loopback_host(&host.to_ascii_lowercase())
            && parsed.port_or_known_default().unwrap_or(0) == stream_proxy_port
        {
            return Err("Access to Genesis internal stream proxy is forbidden".to_string());
        }
    }
    let resp = client
        .get(parsed)
        .send()
        .await
        .map_err(|e| format!("Download failed: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("HTTP error {}", resp.status()));
    }
    if let Some(len) = resp.content_length() {
        if len > max_bytes as u64 {
            return Err(format!("Remote file exceeds {} MB limit", max_bytes / (1024 * 1024)));
        }
    }
    let bytes = resp
        .bytes()
        .await
        .map_err(|e| format!("Failed to read response body: {e}"))?;
    if bytes.len() > max_bytes {
        return Err(format!("Remote file exceeds {} MB limit", max_bytes / (1024 * 1024)));
    }
    Ok(bytes.to_vec())
}

async fn replace_addon_dir_atomic(
    root: &Path,
    addon_id: &str,
    source_dir: &Path,
    target_dir: &Path,
) -> Result<(), String> {
    if !target_dir.exists() {
        return move_or_copy_dir(source_dir, target_dir)
            .map_err(|e| format!("Failed to install addon files: {e}"));
    }
    let backup_dir = root.join(format!(".backup-{addon_id}-{}", uuid::Uuid::new_v4()));
    std::fs::rename(target_dir, &backup_dir)
        .map_err(|e| format!("Failed to back up existing addon folder: {e}"))?;
    match move_or_copy_dir(source_dir, target_dir) {
        Ok(()) => {
            let _ = std::fs::remove_dir_all(&backup_dir);
            Ok(())
        }
        Err(err) => {
            let _ = std::fs::remove_dir_all(target_dir);
            let _ = std::fs::rename(&backup_dir, target_dir);
            Err(format!("Failed to install addon files: {err}"))
        }
    }
}

async fn install_addon_archive_bytes(
    app: Option<&tauri::AppHandle>,
    state: &AppState,
    bytes: &[u8],
    expected_sha256: Option<&str>,
    source_url: Option<String>,
    registry_url: Option<String>,
) -> Result<InstalledAddonDto, String> {
    if bytes.len() > MAX_ZIP_BYTES {
        return Err("Addon archive exceeds 20 MB limit".to_string());
    }
    verify_sha256_hex(bytes, expected_sha256)?;

    let root = addons_root(state)?;
    let tmp_dir = root.join(format!(".tmp-install-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&tmp_dir)
        .map_err(|e| format!("Failed to create temp extract dir: {e}"))?;

    if let Err(err) = extract_zip_to_temp(bytes, &tmp_dir) {
        let _ = std::fs::remove_dir_all(&tmp_dir);
        return Err(err);
    }

    let source_dir = match locate_extracted_addon_root(&tmp_dir) {
        Ok(dir) => dir,
        Err(err) => {
            let _ = std::fs::remove_dir_all(&tmp_dir);
            return Err(err);
        }
    };

    let manifest = match read_manifest_from_dir(&source_dir, None) {
        Ok(m) => m,
        Err(err) => {
            let _ = std::fs::remove_dir_all(&tmp_dir);
            return Err(err);
        }
    };

    let (compatible, incompatible_reason) = check_addon_compatibility(&manifest);
    let target_dir = root.join(&manifest.id);
    if target_dir.exists() && !compatible {
        let _ = std::fs::remove_dir_all(&tmp_dir);
        return Err(
            incompatible_reason.unwrap_or_else(|| format!("Addon '{}' is incompatible", manifest.id))
        );
    }

    stop_all_servers_for_addon(&manifest.id).await;
    let _ = addon_ws_close_all(manifest.id.clone()).await;
    if let Some(app_handle) = app {
        close_all_huds_for_addon_internal(app_handle, &manifest.id);
    }

    let _guard = registry_lock().lock().await;
    if let Err(err) = replace_addon_dir_atomic(&root, &manifest.id, &source_dir, &target_dir).await {
        let _ = std::fs::remove_dir_all(&tmp_dir);
        return Err(err);
    }
    let _ = std::fs::remove_dir_all(&tmp_dir);

    let mut reg = load_registry(state)?;
    let entry = reg.entries.entry(manifest.id.clone()).or_insert_with(|| AddonRegistryEntry {
        enabled: false,
        approved_permissions: Vec::new(),
        approved_network_domains: Vec::new(),
        installed_at: now_unix_u64(),
        source_url: None,
        registry_url: None,
    });
    if entry.installed_at == 0 {
        entry.installed_at = now_unix_u64();
    }
    if let Some(src) = source_url {
        if !should_keep_existing_source_url(entry.source_url.as_deref(), &src) {
            entry.source_url = Some(src);
        }
    }
    if registry_url.is_some() {
        entry.registry_url = registry_url;
    }
    let needs_approval = permissions_need_approval(&manifest, entry);
    if needs_approval || !compatible {
        entry.enabled = false;
    }
    let dto = InstalledAddonDto {
        id: manifest.id.clone(),
        folder_name: manifest.id.clone(),
        valid: true,
        compatible,
        incompatible_reason,
        error: None,
        enabled: entry.enabled && compatible && !needs_approval,
        approved_permissions: entry.approved_permissions.clone(),
        approved_network_domains: entry.approved_network_domains.clone(),
        needs_permission_approval: needs_approval,
        installed_at: entry.installed_at,
        icon_data_url: read_icon_data_url(&target_dir, manifest.icon.as_deref()),
        source_url: entry.source_url.clone(),
        registry_url: entry.registry_url.clone(),
        official: verify_official_addon_signature(&target_dir),
        manifest: Some(manifest),
    };
    save_registry(state, &reg)?;
    Ok(dto)
}

async fn resolve_download_url_for_install(
    client: &reqwest::Client,
    raw_url: &str,
    parsed: &Url,
    proxy_port: u16,
) -> Result<String, String> {
    if let Some((owner, repo)) = parse_github_repo_url(parsed) {
        let api_url = format!("https://api.github.com/repos/{owner}/{repo}/releases/latest");
        if let Ok(raw_json) =
            download_https_bytes_uncached(client, &api_url, proxy_port, MAX_CATALOG_BYTES).await
        {
            if let Ok(val) = serde_json::from_slice::<serde_json::Value>(&raw_json) {
                if let Some(assets) = val.get("assets").and_then(|v| v.as_array()) {
                    let mut chosen: Option<String> = None;
                    for ext in [".gaddon", ".zip"] {
                        for asset in assets {
                            let name = asset
                                .get("name")
                                .and_then(|v| v.as_str())
                                .unwrap_or("")
                                .to_ascii_lowercase();
                            if name.ends_with(ext) {
                                if let Some(dl) =
                                    asset.get("browser_download_url").and_then(|v| v.as_str())
                                {
                                    chosen = Some(dl.to_string());
                                    break;
                                }
                            }
                        }
                        if chosen.is_some() {
                            break;
                        }
                    }
                    if let Some(url) = chosen {
                        return Ok(url);
                    }
                }
            }
        }

        // Fallback without GitHub REST API rate limits
        let no_redir = reqwest::Client::builder()
            .timeout(Duration::from_secs(10))
            .redirect(Policy::none())
            .user_agent("YandexMusicGenesis")
            .build()
            .map_err(|e| format!("Failed to build HTTP client: {e}"))?;
        if let Some(tag) =
            resolve_github_latest_tag(client, &no_redir, &owner, &repo, proxy_port).await
        {
            let mut candidate_names: Vec<String> = Vec::new();
            let manifest_url =
                format!("https://raw.githubusercontent.com/{owner}/{repo}/{tag}/manifest.json");
            if let Ok(bytes) =
                download_https_bytes_uncached(client, &manifest_url, proxy_port, 256 * 1024).await
            {
                if let Ok(rm) = serde_json::from_slice::<AddonManifest>(&bytes) {
                    if is_valid_addon_id(&rm.id) {
                        candidate_names.push(format!("{}.gaddon", rm.id));
                        candidate_names.push(format!("{}-{}.gaddon", rm.id, rm.version));
                    }
                }
            }
            let repo_lower = repo.to_ascii_lowercase();
            let repo_fallback = format!("{repo_lower}.gaddon");
            if !candidate_names.contains(&repo_fallback) {
                candidate_names.push(repo_fallback);
            }
            for name in candidate_names {
                let candidate_url =
                    format!("https://github.com/{owner}/{repo}/releases/download/{tag}/{name}");
                if let Ok(resp) = no_redir.get(&candidate_url).send().await {
                    if resp.status().is_redirection() || resp.status().is_success() {
                        return Ok(candidate_url);
                    }
                }
            }
        }

        return Err("No .gaddon or .zip asset found in latest GitHub release".to_string());
    }
    Ok(raw_url.to_string())
}

#[tauri::command]
pub async fn addon_install_zip(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    base64_data: String,
) -> Result<InstalledAddonDto, String> {
    if base64_data.len() > (MAX_ZIP_BYTES * 4 / 3) + 64 {
        return Err("Addon archive exceeds 20 MB limit".to_string());
    }
    let bytes = BASE64
        .decode(base64_data.trim())
        .map_err(|e| format!("Invalid archive base64 payload: {e}"))?;
    install_addon_archive_bytes(Some(&app), &state, &bytes, None, None, None).await
}

#[tauri::command]
pub async fn addon_install_from_file(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    file_path: String,
    delete_after_install: Option<bool>,
) -> Result<InstalledAddonDto, String> {
    let raw = file_path.trim().trim_matches('"').trim();
    if raw.is_empty() {
        return Err("File path is empty".to_string());
    }
    let path = PathBuf::from(raw);
    if !path.is_file() {
        return Err(format!("Addon file not found: {raw}"));
    }
    let ext = path
        .extension()
        .and_then(|s| s.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    if ext != "gaddon" && ext != "zip" {
        return Err("Only .gaddon and .zip files are supported".to_string());
    }
    let meta = std::fs::metadata(&path)
        .map_err(|e| format!("Failed to inspect addon file: {e}"))?;
    if meta.len() as usize > MAX_ZIP_BYTES {
        return Err("Addon archive exceeds 20 MB limit".to_string());
    }
    let bytes = std::fs::read(&path)
        .map_err(|e| format!("Failed to read addon file: {e}"))?;

    let dto = install_addon_archive_bytes(Some(&app), &state, &bytes, None, None, None).await?;

    if delete_after_install.unwrap_or(true) {
        let should_skip_delete = addons_root(&state)
            .ok()
            .and_then(|root| {
                let addon_dir = root.join(&dto.id).canonicalize().ok()?;
                let canon_file = path.canonicalize().ok()?;
                Some(canon_file.starts_with(&addon_dir))
            })
            .unwrap_or(false);
        if !should_skip_delete {
            let _ = std::fs::remove_file(&path);
        }
    }

    Ok(dto)
}

#[tauri::command]
pub fn addon_take_pending_open_files() -> Vec<String> {
    crate::single_instance::take_pending_gaddon_files()
}

#[tauri::command]
pub async fn addon_install_from_url(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    url: String,
    expected_sha256: Option<String>,
    registry_url: Option<String>,
) -> Result<InstalledAddonDto, String> {
    let raw_url = url.trim().to_string();
    let parsed = Url::parse(&raw_url).map_err(|e| format!("Invalid URL: {e}"))?;
    if parsed.scheme() != "https" {
        return Err("Only https:// URLs are allowed".to_string());
    }
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(30))
        .user_agent("YandexMusicGenesis")
        .build()
        .map_err(|e| format!("Failed to build HTTP client: {e}"))?;

    let proxy_port = state.stream_proxy.port;
    let download_url = resolve_download_url_for_install(&client, &raw_url, &parsed, proxy_port).await?;
    let bytes = download_https_bytes(&client, &download_url, proxy_port, MAX_ZIP_BYTES).await?;
    install_addon_archive_bytes(
        Some(&app),
        &state,
        &bytes,
        expected_sha256.as_deref(),
        Some(raw_url),
        registry_url,
    )
    .await
}

#[tauri::command]
pub async fn addon_auto_install_update(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    id: String,
    url: String,
    expected_sha256: Option<String>,
    registry_url: Option<String>,
) -> Result<AddonAutoInstallResultDto, String> {
    if !is_valid_addon_id(&id) {
        return Err("Invalid addon id".to_string());
    }
    let raw_url = url.trim().to_string();
    let parsed = Url::parse(&raw_url).map_err(|e| format!("Invalid URL: {e}"))?;
    if parsed.scheme() != "https" {
        return Err("Only https:// URLs are allowed".to_string());
    }

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(30))
        .user_agent("YandexMusicGenesis")
        .build()
        .map_err(|e| format!("Failed to build HTTP client: {e}"))?;
    let proxy_port = state.stream_proxy.port;
    let download_url = resolve_download_url_for_install(&client, &raw_url, &parsed, proxy_port).await?;
    let bytes = download_https_bytes(&client, &download_url, proxy_port, MAX_ZIP_BYTES).await?;

    if bytes.len() > MAX_ZIP_BYTES {
        return Err("Addon archive exceeds 20 MB limit".to_string());
    }
    verify_sha256_hex(&bytes, expected_sha256.as_deref())?;

    let root = addons_root(&state)?;
    let tmp_dir = root.join(format!(".tmp-install-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&tmp_dir)
        .map_err(|e| format!("Failed to create temp extract dir: {e}"))?;

    if let Err(err) = extract_zip_to_temp(&bytes, &tmp_dir) {
        let _ = std::fs::remove_dir_all(&tmp_dir);
        return Err(err);
    }

    let source_dir = match locate_extracted_addon_root(&tmp_dir) {
        Ok(dir) => dir,
        Err(err) => {
            let _ = std::fs::remove_dir_all(&tmp_dir);
            return Err(err);
        }
    };

    let manifest = match read_manifest_from_dir(&source_dir, None) {
        Ok(m) => m,
        Err(err) => {
            let _ = std::fs::remove_dir_all(&tmp_dir);
            return Err(err);
        }
    };

    if manifest.id != id {
        let _ = std::fs::remove_dir_all(&tmp_dir);
        return Err(format!(
            "Downloaded addon id '{}' does not match expected '{}'",
            manifest.id, id
        ));
    }

    let (compatible, incompatible_reason) = check_addon_compatibility(&manifest);
    if !compatible {
        let _ = std::fs::remove_dir_all(&tmp_dir);
        return Ok(AddonAutoInstallResultDto {
            status: "incompatible".to_string(),
            addon: None,
            reason: incompatible_reason,
        });
    }

    let target_dir = root.join(&id);
    {
        let _guard = registry_lock().lock().await;
        let reg = load_registry(&state)?;
        let Some(existing_entry) = reg.entries.get(&id) else {
            let _ = std::fs::remove_dir_all(&tmp_dir);
            return Ok(AddonAutoInstallResultDto {
                status: "uninstalled".to_string(),
                addon: None,
                reason: None,
            });
        };
        if !target_dir.exists() {
            let _ = std::fs::remove_dir_all(&tmp_dir);
            return Ok(AddonAutoInstallResultDto {
                status: "uninstalled".to_string(),
                addon: None,
                reason: None,
            });
        }
        if let Ok(cur_manifest) = read_manifest_from_dir(&target_dir, Some(&id)) {
            if !is_newer_addon_version(&cur_manifest.version, &manifest.version) {
                let _ = std::fs::remove_dir_all(&tmp_dir);
                return Ok(AddonAutoInstallResultDto {
                    status: "already_up_to_date".to_string(),
                    addon: None,
                    reason: None,
                });
            }
        }
        let needs_approval = permissions_need_approval(&manifest, existing_entry);
        if (existing_entry.enabled || !existing_entry.approved_permissions.is_empty())
            && needs_approval
        {
            let _ = std::fs::remove_dir_all(&tmp_dir);
            return Ok(AddonAutoInstallResultDto {
                status: "needs_permission_approval".to_string(),
                addon: None,
                reason: Some("New permissions require user approval".to_string()),
            });
        }
    }

    stop_all_servers_for_addon(&id).await;
    let _ = addon_ws_close_all(id.clone()).await;
    close_all_huds_for_addon_internal(&app, &id);

    let _guard = registry_lock().lock().await;
    let mut reg = load_registry(&state)?;
    let Some(existing_entry) = reg.entries.get_mut(&id) else {
        let _ = std::fs::remove_dir_all(&tmp_dir);
        return Ok(AddonAutoInstallResultDto {
            status: "uninstalled".to_string(),
            addon: None,
            reason: None,
        });
    };
    if !target_dir.exists() {
        let _ = std::fs::remove_dir_all(&tmp_dir);
        return Ok(AddonAutoInstallResultDto {
            status: "uninstalled".to_string(),
            addon: None,
            reason: None,
        });
    }
    let needs_approval = permissions_need_approval(&manifest, existing_entry);
    if (existing_entry.enabled || !existing_entry.approved_permissions.is_empty())
        && needs_approval
    {
        let _ = std::fs::remove_dir_all(&tmp_dir);
        return Ok(AddonAutoInstallResultDto {
            status: "needs_permission_approval".to_string(),
            addon: None,
            reason: Some("New permissions require user approval".to_string()),
        });
    }

    if let Err(err) = replace_addon_dir_atomic(&root, &id, &source_dir, &target_dir).await {
        let _ = std::fs::remove_dir_all(&tmp_dir);
        return Err(err);
    }
    let _ = std::fs::remove_dir_all(&tmp_dir);

    if !should_keep_existing_source_url(existing_entry.source_url.as_deref(), &raw_url) {
        existing_entry.source_url = Some(raw_url);
    }
    if registry_url.is_some() {
        existing_entry.registry_url = registry_url;
    }

    let dto = InstalledAddonDto {
        id: manifest.id.clone(),
        folder_name: manifest.id.clone(),
        valid: true,
        compatible,
        incompatible_reason,
        error: None,
        enabled: existing_entry.enabled && compatible && !needs_approval,
        approved_permissions: existing_entry.approved_permissions.clone(),
        approved_network_domains: existing_entry.approved_network_domains.clone(),
        needs_permission_approval: needs_approval,
        installed_at: existing_entry.installed_at,
        icon_data_url: read_icon_data_url(&target_dir, manifest.icon.as_deref()),
        source_url: existing_entry.source_url.clone(),
        registry_url: existing_entry.registry_url.clone(),
        official: verify_official_addon_signature(&target_dir),
        manifest: Some(manifest),
    };
    save_registry(&state, &reg)?;
    Ok(AddonAutoInstallResultDto {
        status: "updated".to_string(),
        addon: Some(dto),
        reason: None,
    })
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawRegistryDocument {
    #[serde(default)]
    name: String,
    #[serde(default)]
    addons: Vec<RawRegistryAddon>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawRegistryAddon {
    id: String,
    name: String,
    version: String,
    #[serde(default = "default_platform_both")]
    platform: String,
    #[serde(default)]
    min_app_version: Option<String>,
    #[serde(default)]
    author: String,
    #[serde(default)]
    description: String,
    #[serde(default)]
    tags: Vec<String>,
    #[serde(default)]
    icon_url: Option<String>,
    download_url: String,
    #[serde(default)]
    sha256: Option<String>,
    #[serde(default)]
    homepage: Option<String>,
    #[serde(default)]
    permissions: Vec<String>,
    #[serde(default)]
    network_domains: Vec<String>,
}

fn default_platform_both() -> String {
    "both".to_string()
}

async fn fetch_catalog_internal(
    state: &AppState,
    force: bool,
) -> Result<AddonCatalogResponse, String> {
    let custom_urls = {
        let _guard = registry_lock().lock().await;
        load_registry(state)?.custom_registries
    };
    let mut urls: Vec<String> = vec![DEFAULT_OFFICIAL_REGISTRY_URL.to_string()];
    for u in custom_urls {
        let trimmed = u.trim().to_string();
        if !trimmed.is_empty() && !urls.contains(&trimmed) {
            urls.push(trimmed);
        }
    }

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(15))
        .user_agent("YandexMusicGenesis")
        .build()
        .map_err(|e| format!("Failed to build HTTP client: {e}"))?;
    let proxy_port = state.stream_proxy.port;

    let mut statuses = Vec::new();
    let mut by_id: HashMap<String, CatalogAddonEntry> = HashMap::new();

    for reg_url in urls {
        let fallback_name = if reg_url == DEFAULT_OFFICIAL_REGISTRY_URL {
            "Genesis Official".to_string()
        } else {
            reg_url.clone()
        };
        match download_https_bytes_uncached(&client, &reg_url, proxy_port, MAX_CATALOG_BYTES).await {
            Ok(bytes) => match serde_json::from_slice::<RawRegistryDocument>(&bytes) {
                Ok(doc) => {
                    let reg_name = if doc.name.trim().is_empty() {
                        fallback_name
                    } else {
                        doc.name.trim().to_string()
                    };
                    let mut count = 0usize;
                    for item in doc.addons {
                        if !is_valid_addon_id(&item.id) || !item.download_url.starts_with("https://")
                        {
                            continue;
                        }
                        let mut compatible = true;
                        let mut incompatible_reason = None;
                        if !is_platform_compatible(&item.platform) {
                            compatible = false;
                            incompatible_reason = Some(format!(
                                "Requires platform '{}', current is '{}'",
                                item.platform,
                                current_addon_platform()
                            ));
                        } else if let Err(e) =
                            is_min_app_version_satisfied(item.min_app_version.as_deref())
                        {
                            compatible = false;
                            incompatible_reason = Some(e);
                        }
                        let is_official = reg_url == DEFAULT_OFFICIAL_REGISTRY_URL
                            && item.download_url.starts_with(OFFICIAL_GITHUB_PREFIX);
                        let entry = CatalogAddonEntry {
                            id: item.id.clone(),
                            name: item.name,
                            version: item.version.clone(),
                            platform: item.platform,
                            min_app_version: item.min_app_version,
                            author: item.author,
                            description: item.description,
                            tags: item.tags,
                            icon_url: item.icon_url,
                            download_url: item.download_url,
                            sha256: item.sha256,
                            homepage: item.homepage,
                            permissions: item.permissions,
                            network_domains: item.network_domains,
                            registry_name: reg_name.clone(),
                            registry_url: reg_url.clone(),
                            compatible,
                            incompatible_reason,
                            official: is_official,
                        };
                        let replace = match by_id.get(&item.id) {
                            None => true,
                            Some(existing) => {
                                is_newer_addon_version(&existing.version, &entry.version)
                            }
                        };
                        if replace {
                            by_id.insert(item.id, entry);
                        }
                        count += 1;
                    }
                    statuses.push(CatalogRegistryStatus {
                        url: reg_url,
                        name: reg_name,
                        ok: true,
                        error: None,
                        addon_count: count,
                    });
                }
                Err(e) => statuses.push(CatalogRegistryStatus {
                    url: reg_url,
                    name: fallback_name,
                    ok: false,
                    error: Some(format!("Invalid registry JSON: {e}")),
                    addon_count: 0,
                }),
            },
            Err(e) => statuses.push(CatalogRegistryStatus {
                url: reg_url,
                name: fallback_name,
                ok: false,
                error: Some(e),
                addon_count: 0,
            }),
        }
    }

    let mut addons: Vec<CatalogAddonEntry> = by_id.into_values().collect();
    let enrich_futs = addons.iter().map(|entry| {
        let addon_id = entry.id.clone();
        let repo_ref = extract_github_repo_ref(&entry.download_url)
            .or_else(|| entry.homepage.as_deref().and_then(extract_github_repo_ref));
        async move {
            let Some(rr) = repo_ref else {
                return None;
            };
            resolve_github_latest_addon_release(&addon_id, &rr, false, proxy_port, force).await
        }
    });
    let enriched = futures_util::future::join_all(enrich_futs).await;
    for (entry, maybe_gh) in addons.iter_mut().zip(enriched.into_iter()) {
        let Some(gh) = maybe_gh else {
            continue;
        };
        if is_newer_addon_version(&entry.version, &gh.version) {
            entry.version = gh.version;
            entry.download_url = gh.download_url;
            entry.sha256 = gh.sha256;
            if let Some(rm) = gh.manifest {
                entry.platform = rm.platform.clone();
                entry.min_app_version = rm.min_app_version.clone();
                entry.permissions = rm.permissions.clone();
                entry.network_domains = rm.network_domains.clone();
                if !rm.description.trim().is_empty() {
                    entry.description = rm.description.clone();
                }
                let (compatible, incompatible_reason) = check_addon_compatibility(&rm);
                entry.compatible = compatible;
                entry.incompatible_reason = incompatible_reason;
            }
            entry.official = entry.registry_url == DEFAULT_OFFICIAL_REGISTRY_URL
                && entry.download_url.starts_with(OFFICIAL_GITHUB_PREFIX);
        }
    }

    addons.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));

    Ok(AddonCatalogResponse {
        registries: statuses,
        addons,
        fetched_at: now_unix_u64(),
    })
}

#[tauri::command]
pub async fn addon_fetch_catalog(
    state: tauri::State<'_, AppState>,
    force: Option<bool>,
) -> Result<AddonCatalogResponse, String> {
    fetch_catalog_internal(&state, force.unwrap_or(false)).await
}

#[tauri::command]
pub async fn addon_add_registry(
    state: tauri::State<'_, AppState>,
    url: String,
) -> Result<Vec<String>, String> {
    let trimmed = url.trim().to_string();
    let parsed = Url::parse(&trimmed).map_err(|e| format!("Invalid URL: {e}"))?;
    if parsed.scheme() != "https" {
        return Err("Registry URL must start with https://".to_string());
    }
    if trimmed == DEFAULT_OFFICIAL_REGISTRY_URL {
        let _guard = registry_lock().lock().await;
        return Ok(load_registry(&state)?.custom_registries);
    }
    let _guard = registry_lock().lock().await;
    let mut reg = load_registry(&state)?;
    if !reg.custom_registries.contains(&trimmed) {
        if reg.custom_registries.len() >= MAX_CUSTOM_REGISTRIES {
            return Err(format!("Maximum {MAX_CUSTOM_REGISTRIES} custom registries allowed"));
        }
        reg.custom_registries.push(trimmed);
        save_registry(&state, &reg)?;
    }
    Ok(reg.custom_registries)
}

#[tauri::command]
pub async fn addon_remove_registry(
    state: tauri::State<'_, AppState>,
    url: String,
) -> Result<Vec<String>, String> {
    let trimmed = url.trim();
    let _guard = registry_lock().lock().await;
    let mut reg = load_registry(&state)?;
    reg.custom_registries.retain(|u| u.trim() != trimmed);
    save_registry(&state, &reg)?;
    Ok(reg.custom_registries)
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AddonUpdateManifest {
    version: String,
    download_url: String,
    #[serde(default)]
    sha256: Option<String>,
    #[serde(default)]
    notes: Option<String>,
}

#[tauri::command]
pub async fn addon_check_updates(
    state: tauri::State<'_, AppState>,
    force: Option<bool>,
) -> Result<Vec<AddonUpdateInfo>, String> {
    let force = force.unwrap_or(false);
    let root = addons_root(&state)?;
    let mut installed: Vec<AddonManifest> = Vec::new();
    if let Ok(entries) = std::fs::read_dir(&root) {
        for item in entries.flatten() {
            let path = item.path();
            if !path.is_dir() {
                continue;
            }
            let Some(name) = path.file_name().and_then(|s| s.to_str()) else {
                continue;
            };
            if name.starts_with('.') {
                continue;
            }
            if let Ok(m) = read_manifest_from_dir(&path, Some(name)) {
                installed.push(m);
            }
        }
    }
    if installed.is_empty() {
        return Ok(Vec::new());
    }

    let reg_entries = {
        let _guard = registry_lock().lock().await;
        load_registry(&state)?.entries
    };

    let catalog = fetch_catalog_internal(&state, force).await?;
    let cat_map: HashMap<String, CatalogAddonEntry> = catalog
        .addons
        .into_iter()
        .map(|a| (a.id.clone(), a))
        .collect();

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(10))
        .user_agent("YandexMusicGenesis")
        .build()
        .map_err(|e| format!("Failed to build HTTP client: {e}"))?;
    let proxy_port = state.stream_proxy.port;

    let mut updates = Vec::new();
    for m in installed {
        let reg_entry = reg_entries.get(&m.id);
        let has_approved_or_enabled = reg_entry
            .is_some_and(|e| e.enabled || !e.approved_permissions.is_empty());
        let mut best: Option<AddonUpdateInfo> = None;

        if let Some(cat) = cat_map.get(&m.id) {
            if cat.compatible && is_newer_addon_version(&m.version, &cat.version) {
                let requires_perm = match reg_entry {
                    Some(e) if has_approved_or_enabled => {
                        permissions_list_need_approval(&cat.permissions, &cat.network_domains, e)
                    }
                    _ => false,
                };
                best = Some(AddonUpdateInfo {
                    addon_id: m.id.clone(),
                    current_version: m.version.clone(),
                    latest_version: cat.version.clone(),
                    download_url: cat.download_url.clone(),
                    sha256: cat.sha256.clone(),
                    registry_url: Some(cat.registry_url.clone()),
                    notes: None,
                    requires_permission_approval: requires_perm,
                });
            }
        }

        let mut gh_candidates: Vec<(GitHubRepoRef, bool, Option<String>)> = Vec::new();
        let mut seen_repos: HashSet<(String, String)> = HashSet::new();
        let mut push_gh = |url: Option<&str>, is_source: bool, reg_url: Option<String>| {
            let Some(u) = url else { return };
            let Some(rr) = extract_github_repo_ref(u) else {
                return;
            };
            let key = (rr.owner.to_ascii_lowercase(), rr.repo.to_ascii_lowercase());
            if seen_repos.insert(key) {
                gh_candidates.push((rr, is_source, reg_url));
            }
        };
        push_gh(
            reg_entry.and_then(|e| e.source_url.as_deref()),
            true,
            reg_entry.and_then(|e| e.registry_url.clone()),
        );
        if let Some(cat) = cat_map.get(&m.id) {
            push_gh(Some(&cat.download_url), false, Some(cat.registry_url.clone()));
            push_gh(cat.homepage.as_deref(), false, Some(cat.registry_url.clone()));
        }
        push_gh(m.homepage.as_deref(), false, None);

        for (rr, is_from_source, gh_reg_url) in gh_candidates {
            let Some(gh) =
                resolve_github_latest_addon_release(&m.id, &rr, is_from_source, proxy_port, force)
                    .await
            else {
                continue;
            };
            if let Some(ref rm) = gh.manifest {
                if !check_addon_compatibility(rm).0 {
                    continue;
                }
            }
            let best_ver = best
                .as_ref()
                .map(|b| b.latest_version.as_str())
                .unwrap_or(m.version.as_str());
            if is_newer_addon_version(best_ver, &gh.version) {
                let requires_perm = match (gh.manifest.as_ref(), reg_entry) {
                    (Some(rm), Some(e)) if has_approved_or_enabled => {
                        permissions_need_approval(rm, e)
                    }
                    _ => false,
                };
                best = Some(AddonUpdateInfo {
                    addon_id: m.id.clone(),
                    current_version: m.version.clone(),
                    latest_version: gh.version,
                    download_url: gh.download_url,
                    sha256: gh.sha256,
                    registry_url: gh_reg_url,
                    notes: None,
                    requires_permission_approval: requires_perm,
                });
            }
        }

        if let Some(ref upd_url) = m.update_url {
            if upd_url.trim().starts_with("https://") {
                if let Ok(bytes) =
                    download_https_bytes_uncached(&client, upd_url, proxy_port, MAX_CATALOG_BYTES)
                        .await
                {
                    if let Ok(um) = serde_json::from_slice::<AddonUpdateManifest>(&bytes) {
                        if um.download_url.starts_with("https://") {
                            let best_ver = best
                                .as_ref()
                                .map(|b| b.latest_version.as_str())
                                .unwrap_or(m.version.as_str());
                            if is_newer_addon_version(best_ver, &um.version) {
                                best = Some(AddonUpdateInfo {
                                    addon_id: m.id.clone(),
                                    current_version: m.version.clone(),
                                    latest_version: um.version,
                                    download_url: um.download_url,
                                    sha256: um.sha256,
                                    registry_url: None,
                                    notes: um.notes,
                                    requires_permission_approval: false,
                                });
                            }
                        }
                    }
                }
            }
        }

        if let Some(u) = best {
            updates.push(u);
        }
    }

    Ok(updates)
}

fn extract_zip_to_temp(bytes: &[u8], tmp_dir: &Path) -> Result<(), String> {
    let reader = std::io::Cursor::new(bytes);
    let mut archive = zip::ZipArchive::new(reader)
        .map_err(|e| format!("Invalid .zip/.gaddon archive: {e}"))?;

    if archive.len() > MAX_ZIP_FILES {
        return Err(format!("Archive has too many entries (max {MAX_ZIP_FILES})"));
    }

    let mut total_uncompressed: u64 = 0;
    for i in 0..archive.len() {
        let mut file = archive
            .by_index(i)
            .map_err(|e| format!("Corrupt zip entry: {e}"))?;

        let enclosed = match file.enclosed_name() {
            Some(p) => p.to_path_buf(),
            None => return Err("Unsafe file path detected inside archive".to_string()),
        };

        let first_comp = enclosed
            .components()
            .next()
            .and_then(|c| c.as_os_str().to_str())
            .unwrap_or("");
        if first_comp == "__MACOSX" {
            continue;
        }

        if file.is_symlink() {
            return Err("Symlinks are not allowed inside addon archives".to_string());
        }

        let out_path = tmp_dir.join(&enclosed);
        if file.is_dir() {
            std::fs::create_dir_all(&out_path)
                .map_err(|e| format!("Failed to create folder from archive: {e}"))?;
            continue;
        }

        total_uncompressed = total_uncompressed.saturating_add(file.size());
        if total_uncompressed > MAX_ZIP_UNCOMPRESSED_BYTES {
            return Err("Uncompressed archive exceeds 50 MB limit".to_string());
        }

        if let Some(parent) = out_path.parent() {
            std::fs::create_dir_all(parent)
                .map_err(|e| format!("Failed to create parent folder: {e}"))?;
        }

        let mut out_file = std::fs::File::create(&out_path)
            .map_err(|e| format!("Failed to write extracted file: {e}"))?;
        let mut buf = Vec::new();
        let mut limited = (&mut file).take(MAX_ZIP_UNCOMPRESSED_BYTES + 1);
        limited
            .read_to_end(&mut buf)
            .map_err(|e| format!("Failed to read zip entry: {e}"))?;
        if buf.len() as u64 > MAX_ZIP_UNCOMPRESSED_BYTES {
            return Err("Archive entry exceeds size limit".to_string());
        }
        use std::io::Write;
        out_file
            .write_all(&buf)
            .map_err(|e| format!("Failed to flush extracted file: {e}"))?;
    }
    Ok(())
}

fn locate_extracted_addon_root(tmp_dir: &Path) -> Result<PathBuf, String> {
    if tmp_dir.join("manifest.json").is_file() {
        return Ok(tmp_dir.to_path_buf());
    }
    let mut subdirs = Vec::new();
    let mut root_files = 0usize;
    for entry in std::fs::read_dir(tmp_dir).map_err(|e| e.to_string())?.flatten() {
        let p = entry.path();
        let name = p.file_name().and_then(|s| s.to_str()).unwrap_or("");
        if name.starts_with('.') || name == "__MACOSX" {
            continue;
        }
        if p.is_dir() {
            subdirs.push(p);
        } else if p.is_file() {
            root_files += 1;
        }
    }
    if root_files == 0 && subdirs.len() == 1 && subdirs[0].join("manifest.json").is_file() {
        return Ok(subdirs.remove(0));
    }
    Err("Archive must contain manifest.json at root or inside a single top-level folder".to_string())
}

fn move_or_copy_dir(src: &Path, dst: &Path) -> std::io::Result<()> {
    if std::fs::rename(src, dst).is_ok() {
        return Ok(());
    }
    copy_dir_recursive(src, dst)
}

fn copy_dir_recursive(src: &Path, dst: &Path) -> std::io::Result<()> {
    std::fs::create_dir_all(dst)?;
    for entry in std::fs::read_dir(src)?.flatten() {
        let p = entry.path();
        let target = dst.join(entry.file_name());
        if p.is_dir() {
            copy_dir_recursive(&p, &target)?;
        } else if p.is_file() {
            std::fs::copy(&p, &target)?;
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn addon_uninstall(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    id: String,
) -> Result<(), String> {
    if !is_valid_addon_id(&id) {
        return Err("Invalid addon id".to_string());
    }
    stop_all_servers_for_addon(&id).await;
    close_all_huds_for_addon_internal(&app, &id);
    let _guard = registry_lock().lock().await;
    let target_dir = addons_root(&state)?.join(&id);
    if target_dir.exists() {
        std::fs::remove_dir_all(&target_dir)
            .map_err(|e| format!("Failed to remove addon folder: {e}"))?;
    }
    let mut reg = load_registry(&state)?;
    reg.entries.remove(&id);
    save_registry(&state, &reg)?;
    let _ = state.db.delete_kv(&format!("{ADDON_KV_PREFIX}{id}"));
    Ok(())
}

#[tauri::command]
pub async fn addon_open_folder(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
) -> Result<(), String> {
    #[cfg(target_os = "android")]
    {
        let _ = (app, state);
        return Err("Opening folders directly is not supported on Android".to_string());
    }

    #[cfg(not(target_os = "android"))]
    {
        let dir = addons_root(&state)?;
        use tauri_plugin_opener::OpenerExt;
        app.opener()
            .open_path(dir.to_string_lossy().to_string(), None::<&str>)
            .map_err(|e| format!("Failed to open addons folder: {e}"))
    }
}

#[tauri::command]
pub async fn addon_storage_get(
    state: tauri::State<'_, AppState>,
    id: String,
) -> Result<String, String> {
    if !is_valid_addon_id(&id) {
        return Err("Invalid addon id".to_string());
    }
    let key = format!("{ADDON_KV_PREFIX}{id}");
    Ok(state
        .db
        .get_kv(&key)
        .map_err(|e| format!("Failed to read addon storage: {e}"))?
        .unwrap_or_else(|| "{}".to_string()))
}

#[tauri::command]
pub async fn addon_storage_set(
    state: tauri::State<'_, AppState>,
    id: String,
    data_json: String,
) -> Result<(), String> {
    if !is_valid_addon_id(&id) {
        return Err("Invalid addon id".to_string());
    }
    if data_json.len() > MAX_STORAGE_BYTES {
        return Err("Addon storage exceeds 2 MB limit".to_string());
    }
    let parsed: serde_json::Value =
        serde_json::from_str(&data_json).map_err(|e| format!("Invalid storage JSON: {e}"))?;
    if !parsed.is_object() {
        return Err("Addon storage root must be a JSON object".to_string());
    }
    let key = format!("{ADDON_KV_PREFIX}{id}");
    state
        .db
        .set_kv(&key, &data_json)
        .map_err(|e| format!("Failed to save addon storage: {e}"))
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AddonNetFetchRequest {
    pub url: String,
    #[serde(default = "default_get")]
    pub method: String,
    #[serde(default)]
    pub headers: HashMap<String, String>,
    #[serde(default)]
    pub body: Option<String>,
    #[serde(default = "default_text")]
    pub response_type: String,
}

fn default_get() -> String {
    "GET".to_string()
}

fn default_text() -> String {
    "text".to_string()
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AddonNetFetchResponse {
    pub status: u16,
    pub status_text: String,
    pub ok: bool,
    pub url: String,
    pub headers: HashMap<String, String>,
    pub body: String,
    pub is_base64: bool,
}

fn validate_fetch_url(
    url: &Url,
    stream_proxy_port: u16,
    allow_any: bool,
    allowed_domains: &[String],
) -> Result<(), String> {
    let scheme = url.scheme();
    if scheme != "http" && scheme != "https" {
        return Err(format!("Unsupported URL scheme '{scheme}': only http/https allowed"));
    }
    let host = url
        .host_str()
        .ok_or_else(|| "URL must contain a host".to_string())?;
    let host_lower = host.to_ascii_lowercase();
    let effective_port = url.port_or_known_default().unwrap_or(0);
    if effective_port == stream_proxy_port
        && (host_lower == "127.0.0.1"
            || host_lower == "localhost"
            || host_lower == "::1"
            || host_lower == "[::1]")
    {
        return Err("Access to Genesis internal stream proxy is forbidden".to_string());
    }
    if !allow_any && !allowed_domains.iter().any(|p| domain_matches(host, p)) {
        return Err(format!(
            "Network access to '{host}' is not allowed by addon networkDomains"
        ));
    }
    Ok(())
}

#[tauri::command]
pub async fn addon_net_fetch(
    state: tauri::State<'_, AppState>,
    id: String,
    req: AddonNetFetchRequest,
) -> Result<AddonNetFetchResponse, String> {
    if !is_valid_addon_id(&id) {
        return Err("Invalid addon id".to_string());
    }

    let (allow_any, allowed_domains) = {
        let _guard = registry_lock().lock().await;
        let reg = load_registry(&state)?;
        let entry = reg
            .entries
            .get(&id)
            .ok_or_else(|| format!("Addon '{id}' is not registered"))?;
        if !reg.global_enabled || !entry.enabled {
            return Err(format!("Addon '{id}' is disabled"));
        }
        let has_any = entry.approved_permissions.iter().any(|p| p == "network.any");
        let has_net = entry.approved_permissions.iter().any(|p| p == "network");
        if !has_any && !has_net {
            return Err("Permission denied: 'network' or 'network.any' is required".to_string());
        }
        (has_any, entry.approved_network_domains.clone())
    };

    let parsed_url = Url::parse(req.url.trim()).map_err(|e| format!("Invalid URL: {e}"))?;
    let proxy_port = state.stream_proxy.port;
    validate_fetch_url(&parsed_url, proxy_port, allow_any, &allowed_domains)?;

    let method = reqwest::Method::from_bytes(req.method.trim().to_ascii_uppercase().as_bytes())
        .map_err(|e| format!("Invalid HTTP method: {e}"))?;

    if let Some(ref body) = req.body {
        if body.len() > MAX_NET_REQ_BODY_BYTES {
            return Err("Request body exceeds 2 MB limit".to_string());
        }
    }

    let domains_arc = Arc::new(allowed_domains);
    let domains_for_policy = Arc::clone(&domains_arc);
    let policy = Policy::custom(move |attempt| {
        if attempt.previous().len() >= 5 {
            return attempt.error("Too many redirects (max 5)");
        }
        match validate_fetch_url(attempt.url(), proxy_port, allow_any, &domains_for_policy) {
            Ok(()) => attempt.follow(),
            Err(msg) => attempt.error(msg),
        }
    });

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(20))
        .redirect(policy)
        .user_agent("Genesis-Addon-Runtime/1.0")
        .build()
        .map_err(|e| format!("Failed to build HTTP client: {e}"))?;

    let mut header_map = HeaderMap::new();
    for (k, v) in &req.headers {
        let lower = k.trim().to_ascii_lowercase();
        if matches!(lower.as_str(), "host" | "content-length" | "connection") {
            continue;
        }
        if let (Ok(name), Ok(val)) = (
            HeaderName::from_bytes(k.trim().as_bytes()),
            HeaderValue::from_str(v),
        ) {
            header_map.insert(name, val);
        }
    }

    let mut builder = client.request(method, parsed_url).headers(header_map);
    if let Some(body) = req.body {
        builder = builder.body(body);
    }

    let mut resp = builder
        .send()
        .await
        .map_err(|e| format!("Network request failed: {e}"))?;

    let status = resp.status();
    let status_code = status.as_u16();
    let status_text = status.canonical_reason().unwrap_or("").to_string();
    let final_url = resp.url().to_string();
    let mut resp_headers = HashMap::new();
    for (k, v) in resp.headers() {
        if let Ok(s) = v.to_str() {
            resp_headers.insert(k.as_str().to_ascii_lowercase(), s.to_string());
        }
    }

    let mut raw_bytes = Vec::new();
    while let Some(chunk) = resp
        .chunk()
        .await
        .map_err(|e| format!("Failed to read response body: {e}"))?
    {
        if raw_bytes.len() + chunk.len() > MAX_NET_RESP_BODY_BYTES {
            return Err("Response body exceeds 5 MB limit".to_string());
        }
        raw_bytes.extend_from_slice(&chunk);
    }

    let (body, is_base64) = if req.response_type == "base64" {
        (BASE64.encode(&raw_bytes), true)
    } else {
        (String::from_utf8_lossy(&raw_bytes).into_owned(), false)
    };

    Ok(AddonNetFetchResponse {
        status: status_code,
        status_text,
        ok: status.is_success(),
        url: final_url,
        headers: resp_headers,
        body,
        is_base64,
    })
}

// ============================================================================
// Local HTTP Server Runtime (127.0.0.1 only, max 3 per addon)
// ============================================================================

const MAX_SERVERS_PER_ADDON: usize = 3;
const MAX_SERVER_REQ_BODY: usize = 1024 * 1024;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AddonHttpResponsePayload {
    #[serde(default = "default_http_ok")]
    pub status: u16,
    #[serde(default)]
    pub headers: HashMap<String, String>,
    #[serde(default)]
    pub body: String,
}

fn default_http_ok() -> u16 {
    200
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AddonServerInfoDto {
    pub server_id: String,
    pub host: String,
    pub port: u16,
    pub url: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AddonServerStartOptions {
    #[serde(default = "default_server_id")]
    pub server_id: String,
    #[serde(default)]
    pub port: Option<u16>,
    #[serde(default)]
    pub static_dir: Option<String>,
    #[serde(default)]
    pub enable_request_handler: bool,
}

fn default_server_id() -> String {
    "default".to_string()
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct AddonServerIncomingRequestEvent {
    addon_id: String,
    server_id: String,
    request_id: String,
    method: String,
    path: String,
    query: String,
    headers: HashMap<String, String>,
    body: String,
}

#[derive(Clone)]
struct ServerRouterState {
    app: tauri::AppHandle,
    addon_id: String,
    server_id: String,
    static_dir: Option<PathBuf>,
    state_map: Arc<StdRwLock<HashMap<String, serde_json::Value>>>,
    sse_tx: broadcast::Sender<(String, String)>,
    enable_request_handler: bool,
    pending_requests: Arc<Mutex<HashMap<String, oneshot::Sender<AddonHttpResponsePayload>>>>,
}

struct RunningAddonServer {
    addon_id: String,
    state_map: Arc<StdRwLock<HashMap<String, serde_json::Value>>>,
    sse_tx: broadcast::Sender<(String, String)>,
    shutdown_tx: Option<oneshot::Sender<()>>,
    pending_requests: Arc<Mutex<HashMap<String, oneshot::Sender<AddonHttpResponsePayload>>>>,
}

static ADDON_SERVERS: std::sync::OnceLock<Mutex<HashMap<String, RunningAddonServer>>> =
    std::sync::OnceLock::new();

fn server_registry() -> &'static Mutex<HashMap<String, RunningAddonServer>> {
    ADDON_SERVERS.get_or_init(|| Mutex::new(HashMap::new()))
}

fn is_valid_sub_id(id: &str) -> bool {
    let bytes = id.as_bytes();
    !bytes.is_empty()
        && bytes.len() <= 32
        && bytes
            .iter()
            .all(|&b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-' || b == b'_')
}

fn normalize_route_path(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Ok("/".to_string());
    }
    let with_slash = if trimmed.starts_with('/') {
        trimmed.to_string()
    } else {
        format!("/{trimmed}")
    };
    if with_slash == "/events" {
        return Err("Path '/events' is reserved for SSE stream".to_string());
    }
    Ok(with_slash)
}

fn mime_type_for_path(path: &Path) -> &'static str {
    let ext = path
        .extension()
        .and_then(|s| s.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    match ext.as_str() {
        "html" | "htm" => "text/html; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "js" | "mjs" => "application/javascript; charset=utf-8",
        "json" => "application/json; charset=utf-8",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "gif" => "image/gif",
        "woff2" => "font/woff2",
        "txt" | "md" => "text/plain; charset=utf-8",
        _ => "application/octet-stream",
    }
}

fn with_cors(mut resp: AxumResponse) -> AxumResponse {
    let h = resp.headers_mut();
    h.insert(
        axum::http::header::ACCESS_CONTROL_ALLOW_ORIGIN,
        axum::http::HeaderValue::from_static("*"),
    );
    h.insert(
        axum::http::header::ACCESS_CONTROL_ALLOW_METHODS,
        axum::http::HeaderValue::from_static("GET, POST, OPTIONS"),
    );
    h.insert(
        axum::http::header::ACCESS_CONTROL_ALLOW_HEADERS,
        axum::http::HeaderValue::from_static("Content-Type"),
    );
    resp
}

async fn handle_sse_events(
    AxumState(st): AxumState<ServerRouterState>,
) -> AxumResponse {
    let rx = st.sse_tx.subscribe();
    let stream = stream::unfold(rx, |mut rx| async move {
        loop {
            match rx.recv().await {
                Ok((event_name, data)) => {
                    let ev = SseEvent::default().event(event_name).data(data);
                    return Some((Ok::<SseEvent, Infallible>(ev), rx));
                }
                Err(broadcast::error::RecvError::Lagged(_)) => continue,
                Err(broadcast::error::RecvError::Closed) => return None,
            }
        }
    });
    let sse = Sse::new(stream).keep_alive(KeepAlive::new().interval(Duration::from_secs(15)));
    with_cors(sse.into_response())
}

async fn handle_server_fallback(
    AxumState(st): AxumState<ServerRouterState>,
    method: AxumMethod,
    OriginalUri(uri): OriginalUri,
    headers: AxumHeaderMap,
    body_bytes: Bytes,
) -> AxumResponse {
    if method == AxumMethod::OPTIONS {
        return with_cors(StatusCode::NO_CONTENT.into_response());
    }

    let path = uri.path().to_string();
    let query = uri.query().unwrap_or("").to_string();

    if method == AxumMethod::GET {
        if let Ok(guard) = st.state_map.read() {
            if let Some(val) = guard.get(&path) {
                let json = serde_json::to_string(val).unwrap_or_else(|_| "null".to_string());
                return with_cors((
                    StatusCode::OK,
                    [(axum::http::header::CONTENT_TYPE, "application/json; charset=utf-8")],
                    json,
                )
                    .into_response());
            }
        }

        if let Some(ref base_dir) = st.static_dir {
            let trimmed = path.trim_start_matches('/');
            let rel = if trimmed.is_empty() {
                "index.html"
            } else {
                trimmed
            };
            if let Ok(full_path) = resolve_inside_dir(base_dir, rel) {
                let target = if full_path.is_dir() {
                    full_path.join("index.html")
                } else {
                    full_path
                };
                if target.is_file() {
                    if let (Ok(canon_base), Ok(canon_target)) =
                        (base_dir.canonicalize(), target.canonicalize())
                    {
                        if canon_target.starts_with(&canon_base) {
                            if let Ok(bytes) = tokio::fs::read(&canon_target).await {
                                let mime = mime_type_for_path(&canon_target);
                                return with_cors((
                                    StatusCode::OK,
                                    [(axum::http::header::CONTENT_TYPE, mime)],
                                    bytes,
                                )
                                    .into_response());
                            }
                        }
                    }
                }
            }
        }
    }

    if st.enable_request_handler && (method == AxumMethod::GET || method == AxumMethod::POST) {
        if body_bytes.len() > MAX_SERVER_REQ_BODY {
            return with_cors((StatusCode::PAYLOAD_TOO_LARGE, "Request body too large").into_response());
        }
        let req_id = uuid::Uuid::new_v4().to_string();
        let (tx, rx) = oneshot::channel();
        {
            let mut map = st.pending_requests.lock().await;
            map.insert(req_id.clone(), tx);
        }
        let mut hdr_map = HashMap::new();
        for (k, v) in &headers {
            if let Ok(vs) = v.to_str() {
                hdr_map.insert(k.as_str().to_ascii_lowercase(), vs.to_string());
            }
        }
        let ev = AddonServerIncomingRequestEvent {
            addon_id: st.addon_id.clone(),
            server_id: st.server_id.clone(),
            request_id: req_id.clone(),
            method: method.as_str().to_string(),
            path,
            query,
            headers: hdr_map,
            body: String::from_utf8_lossy(&body_bytes).into_owned(),
        };
        let _ = st.app.emit("addon-server:request", ev);

        match tokio::time::timeout(Duration::from_secs(10), rx).await {
            Ok(Ok(res)) => {
                let status = StatusCode::from_u16(res.status).unwrap_or(StatusCode::OK);
                let mut builder = axum::http::Response::builder().status(status);
                for (k, v) in res.headers {
                    if let (Ok(hn), Ok(hv)) = (
                        axum::http::header::HeaderName::from_bytes(k.as_bytes()),
                        axum::http::header::HeaderValue::from_str(&v),
                    ) {
                        builder = builder.header(hn, hv);
                    }
                }
                let resp = builder
                    .body(axum::body::Body::from(res.body))
                    .unwrap_or_else(|_| StatusCode::INTERNAL_SERVER_ERROR.into_response());
                return with_cors(resp);
            }
            _ => {
                st.pending_requests.lock().await.remove(&req_id);
                return with_cors((StatusCode::GATEWAY_TIMEOUT, "Addon request handler timed out").into_response());
            }
        }
    }

    with_cors((StatusCode::NOT_FOUND, "Not Found").into_response())
}

async fn verify_addon_permission(
    state: &AppState,
    id: &str,
    perm: &str,
) -> Result<(), String> {
    if !is_valid_addon_id(id) {
        return Err("Invalid addon id".to_string());
    }
    let _guard = registry_lock().lock().await;
    let reg = load_registry(state)?;
    let entry = reg
        .entries
        .get(id)
        .ok_or_else(|| format!("Addon '{id}' is not registered"))?;
    if !reg.global_enabled || !entry.enabled {
        return Err(format!("Addon '{id}' is disabled"));
    }
    if !entry.approved_permissions.iter().any(|p| p == perm) {
        return Err(format!("Permission denied: '{perm}' is required"));
    }
    Ok(())
}

#[tauri::command]
pub async fn addon_server_start(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    id: String,
    opts: AddonServerStartOptions,
) -> Result<AddonServerInfoDto, String> {
    verify_addon_permission(&state, &id, "server.local").await?;
    if !is_valid_sub_id(&opts.server_id) {
        return Err("Invalid serverId: use 1..32 chars [a-z0-9_-]".to_string());
    }
    let requested_port = opts.port.unwrap_or(0);
    if requested_port != 0 && requested_port < 1024 {
        return Err("Server port must be 0 (auto) or 1024..65535".to_string());
    }
    if requested_port != 0 && requested_port == state.stream_proxy.port {
        return Err("Port conflicts with Genesis internal stream proxy".to_string());
    }

    let addon_dir = addons_root(&state)?.join(&id);
    let static_dir = match opts.static_dir {
        Some(ref rel) if !rel.trim().is_empty() => {
            let p = resolve_inside_dir(&addon_dir, rel)?;
            if !p.is_dir() {
                return Err(format!("staticDir '{}' is not a directory", rel));
            }
            Some(p)
        }
        _ => None,
    };

    let key = format!("{id}:{}", opts.server_id);
    {
        let mut reg = server_registry().lock().await;
        if let Some(mut old) = reg.remove(&key) {
            if let Some(tx) = old.shutdown_tx.take() {
                let _ = tx.send(());
            }
        }
        let active_for_addon = reg.values().filter(|s| s.addon_id == id).count();
        if active_for_addon >= MAX_SERVERS_PER_ADDON {
            return Err(format!(
                "Maximum {MAX_SERVERS_PER_ADDON} active local servers per addon reached"
            ));
        }
    }

    let listener = tokio::net::TcpListener::bind(("127.0.0.1", requested_port))
        .await
        .map_err(|e| format!("Failed to bind 127.0.0.1:{requested_port}: {e}"))?;
    let bound_port = listener
        .local_addr()
        .map_err(|e| format!("Failed to read bound port: {e}"))?
        .port();

    let state_map = Arc::new(StdRwLock::new(HashMap::new()));
    let (sse_tx, _) = broadcast::channel::<(String, String)>(128);
    let pending_requests = Arc::new(Mutex::new(HashMap::new()));
    let (shutdown_tx, shutdown_rx) = oneshot::channel::<()>();

    let router_state = ServerRouterState {
        app,
        addon_id: id.clone(),
        server_id: opts.server_id.clone(),
        static_dir,
        state_map: Arc::clone(&state_map),
        sse_tx: sse_tx.clone(),
        enable_request_handler: opts.enable_request_handler,
        pending_requests: Arc::clone(&pending_requests),
    };

    let router = Router::new()
        .route("/events", get(handle_sse_events))
        .fallback(handle_server_fallback)
        .with_state(router_state);

    tokio::spawn(async move {
        let _ = axum::serve(listener, router)
            .with_graceful_shutdown(async {
                let _ = shutdown_rx.await;
            })
            .await;
    });

    {
        let mut reg = server_registry().lock().await;
        reg.insert(
            key,
            RunningAddonServer {
                addon_id: id,
                state_map,
                sse_tx,
                shutdown_tx: Some(shutdown_tx),
                pending_requests,
            },
        );
    }

    Ok(AddonServerInfoDto {
        server_id: opts.server_id,
        host: "127.0.0.1".to_string(),
        port: bound_port,
        url: format!("http://127.0.0.1:{bound_port}"),
    })
}

#[tauri::command]
pub async fn addon_server_stop(id: String, server_id: String) -> Result<(), String> {
    let key = format!("{id}:{server_id}");
    let mut reg = server_registry().lock().await;
    if let Some(mut srv) = reg.remove(&key) {
        if let Some(tx) = srv.shutdown_tx.take() {
            let _ = tx.send(());
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn addon_server_stop_all(id: String) -> Result<(), String> {
    stop_all_servers_for_addon(&id).await;
    Ok(())
}

pub async fn stop_all_servers_for_addon(id: &str) {
    let mut reg = server_registry().lock().await;
    let keys: Vec<String> = reg
        .iter()
        .filter(|(_, v)| v.addon_id == id)
        .map(|(k, _)| k.clone())
        .collect();
    for k in keys {
        if let Some(mut srv) = reg.remove(&k) {
            if let Some(tx) = srv.shutdown_tx.take() {
                let _ = tx.send(());
            }
        }
    }
}

#[tauri::command]
pub async fn addon_server_set_state(
    id: String,
    server_id: String,
    path: String,
    value_json: serde_json::Value,
) -> Result<(), String> {
    let norm = normalize_route_path(&path)?;
    let key = format!("{id}:{server_id}");
    let reg = server_registry().lock().await;
    let srv = reg
        .get(&key)
        .ok_or_else(|| format!("Server '{server_id}' is not running"))?;
    let mut map = srv
        .state_map
        .write()
        .map_err(|_| "State lock poisoned".to_string())?;
    map.insert(norm, value_json);
    Ok(())
}

#[tauri::command]
pub async fn addon_server_publish(
    id: String,
    server_id: String,
    event: String,
    data_json: String,
) -> Result<(), String> {
    let key = format!("{id}:{server_id}");
    let reg = server_registry().lock().await;
    let srv = reg
        .get(&key)
        .ok_or_else(|| format!("Server '{server_id}' is not running"))?;
    let ev_name = if event.trim().is_empty() {
        "message".to_string()
    } else {
        event.trim().to_string()
    };
    let _ = srv.sse_tx.send((ev_name, data_json));
    Ok(())
}

#[tauri::command]
pub async fn addon_server_respond(
    id: String,
    server_id: String,
    request_id: String,
    response: AddonHttpResponsePayload,
) -> Result<(), String> {
    let key = format!("{id}:{server_id}");
    let pending = {
        let reg = server_registry().lock().await;
        reg.get(&key).map(|s| Arc::clone(&s.pending_requests))
    };
    if let Some(map_arc) = pending {
        if let Some(tx) = map_arc.lock().await.remove(&request_id) {
            let _ = tx.send(response);
        }
    }
    Ok(())
}

// ============================================================================
// External Desktop HUD Window Runtime (max 3 per addon)
// ============================================================================

const MAX_HUDS_PER_ADDON: usize = 3;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AddonHudInitDto {
    pub addon_id: String,
    pub hud_id: String,
    pub label: String,
    pub srcdoc: String,
    pub token: String,
    pub interactive: bool,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AddonHudOpenOptions {
    pub hud_id: String,
    pub srcdoc: String,
    pub token: String,
    pub width: f64,
    pub height: f64,
    #[serde(default)]
    pub x: Option<i32>,
    #[serde(default)]
    pub y: Option<i32>,
    #[serde(default)]
    pub position: Option<String>,
    #[serde(default)]
    pub interactive: bool,
    #[serde(default = "default_true")]
    pub always_on_top: bool,
    #[serde(default = "default_true")]
    pub skip_taskbar: bool,
    #[serde(default)]
    pub resizable: bool,
    #[serde(default)]
    pub auto_hide_ms: Option<u64>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AddonHudUpdatePatch {
    #[serde(default)]
    pub visible: Option<bool>,
    #[serde(default)]
    pub width: Option<f64>,
    #[serde(default)]
    pub height: Option<f64>,
    #[serde(default)]
    pub x: Option<i32>,
    #[serde(default)]
    pub y: Option<i32>,
    #[serde(default)]
    pub always_on_top: Option<bool>,
    #[serde(default)]
    pub interactive: Option<bool>,
    #[serde(default)]
    pub auto_hide_ms: Option<u64>,
    #[serde(default)]
    pub srcdoc: Option<String>,
    #[serde(default)]
    pub token: Option<String>,
}

struct HudEntry {
    init: AddonHudInitDto,
    gen: Arc<AtomicU64>,
}

static ADDON_HUDS: std::sync::OnceLock<std::sync::Mutex<HashMap<String, HudEntry>>> =
    std::sync::OnceLock::new();

fn hud_registry() -> &'static std::sync::Mutex<HashMap<String, HudEntry>> {
    ADDON_HUDS.get_or_init(|| std::sync::Mutex::new(HashMap::new()))
}

fn sanitize_label_part(s: &str) -> String {
    s.chars()
        .map(|c| {
            if c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-' {
                c
            } else {
                '-'
            }
        })
        .collect()
}

fn addon_hud_label(addon_id: &str, hud_id: &str) -> String {
    format!(
        "addon-hud-{}-{}",
        sanitize_label_part(addon_id),
        sanitize_label_part(hud_id)
    )
}

#[cfg(target_os = "windows")]
fn apply_hud_win32_style(win: &tauri::WebviewWindow, interactive: bool, skip_taskbar: bool) {
    use windows_sys::Win32::Foundation::HWND;
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        GetWindowLongW, SetWindowLongW, SetWindowPos, GWL_EXSTYLE, HWND_TOPMOST,
        SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOOWNERZORDER, SWP_NOSIZE, SWP_SHOWWINDOW,
        WS_EX_LAYERED, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_EX_TRANSPARENT,
    };
    if let Ok(raw) = win.hwnd() {
        let hwnd = raw.0 as HWND;
        unsafe {
            let mut ex = GetWindowLongW(hwnd, GWL_EXSTYLE);
            if skip_taskbar {
                ex |= WS_EX_TOOLWINDOW as i32;
            }
            if !interactive {
                ex |= (WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_NOACTIVATE) as i32;
            } else {
                ex &= !((WS_EX_TRANSPARENT | WS_EX_NOACTIVATE) as i32);
            }
            SetWindowLongW(hwnd, GWL_EXSTYLE, ex);
            if !interactive {
                SetWindowPos(
                    hwnd,
                    HWND_TOPMOST,
                    0,
                    0,
                    0,
                    0,
                    SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOOWNERZORDER | SWP_SHOWWINDOW,
                );
            }
        }
    }
}

#[cfg(not(target_os = "android"))]
fn resolve_hud_position(
    app: &tauri::AppHandle,
    width: f64,
    height: f64,
    x: Option<i32>,
    y: Option<i32>,
    position: Option<&str>,
) -> (f64, f64) {
    if let (Some(px), Some(py)) = (x, y) {
        return (px as f64, py as f64);
    }
    let margin = 20.0;
    if let Ok(Some(mon)) = app.primary_monitor() {
        let scale = mon.scale_factor();
        let pos = mon.position();
        let size = mon.size();
        let mx = pos.x as f64 / scale;
        let my = pos.y as f64 / scale;
        let mw = size.width as f64 / scale;
        let mh = size.height as f64 / scale;

        return match position.unwrap_or("top-right") {
            "top-left" => (mx + margin, my + margin),
            "top-center" => (mx + (mw - width) / 2.0, my + margin),
            "bottom-left" => (mx + margin, my + mh - height - margin - 48.0),
            "bottom-center" => (mx + (mw - width) / 2.0, my + mh - height - margin - 48.0),
            "bottom-right" => (mx + mw - width - margin, my + mh - height - margin - 48.0),
            "center" => (mx + (mw - width) / 2.0, my + (mh - height) / 2.0),
            _ => (mx + mw - width - margin, my + margin),
        };
    }
    (40.0, 40.0)
}

#[cfg(not(target_os = "android"))]
fn schedule_hud_autohide(
    app: tauri::AppHandle,
    label: String,
    gen_arc: Arc<AtomicU64>,
    expected_gen: u64,
    auto_hide_ms: Option<u64>,
) {
    let Some(ms) = auto_hide_ms.filter(|&v| v > 0) else {
        return;
    };
    let clamped = ms.min(600_000);
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_millis(clamped)).await;
        if gen_arc.load(Ordering::SeqCst) == expected_gen {
            if let Some(win) = app.get_webview_window(&label) {
                let _ = win.hide();
            }
        }
    });
}

#[tauri::command]
pub async fn addon_hud_open(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    id: String,
    opts: AddonHudOpenOptions,
) -> Result<String, String> {
    #[cfg(target_os = "android")]
    {
        let _ = (app, state, id, opts);
        return Err("HUD windows are only supported on desktop".to_string());
    }

    #[cfg(not(target_os = "android"))]
    {
        verify_addon_permission(&state, &id, "hud.window").await?;
        if !is_valid_sub_id(&opts.hud_id) {
            return Err("Invalid hudId: use 1..32 chars [a-z0-9_-]".to_string());
        }
        let label = addon_hud_label(&id, &opts.hud_id);
        let width = opts.width.clamp(100.0, 1920.0);
        let height = opts.height.clamp(40.0, 1200.0);
        let (px, py) = resolve_hud_position(
            &app,
            width,
            height,
            opts.x,
            opts.y,
            opts.position.as_deref(),
        );

        let gen_arc = {
            let mut reg = hud_registry().lock().expect("hud registry poisoned");
            let count_for_addon = reg
                .values()
                .filter(|e| e.init.addon_id == id && e.init.label != label)
                .count();
            if count_for_addon >= MAX_HUDS_PER_ADDON {
                return Err(format!(
                    "Maximum {MAX_HUDS_PER_ADDON} HUD windows per addon reached"
                ));
            }
            let entry = reg.entry(label.clone()).or_insert_with(|| HudEntry {
                init: AddonHudInitDto {
                    addon_id: id.clone(),
                    hud_id: opts.hud_id.clone(),
                    label: label.clone(),
                    srcdoc: opts.srcdoc.clone(),
                    token: opts.token.clone(),
                    interactive: opts.interactive,
                },
                gen: Arc::new(AtomicU64::new(0)),
            });
            entry.init.srcdoc = opts.srcdoc.clone();
            entry.init.token = opts.token.clone();
            entry.init.interactive = opts.interactive;
            Arc::clone(&entry.gen)
        };
        let next_gen = gen_arc.fetch_add(1, Ordering::SeqCst) + 1;

        if let Some(win) = app.get_webview_window(&label) {
            let _ = win.set_size(tauri::LogicalSize::new(width, height));
            let _ = win.set_position(tauri::LogicalPosition::new(px, py));
            let _ = win.set_always_on_top(opts.always_on_top);
            let _ = win.set_ignore_cursor_events(!opts.interactive);
            let _ = win.emit(
                "addon-hud:reload",
                AddonHudInitDto {
                    addon_id: id,
                    hud_id: opts.hud_id,
                    label: label.clone(),
                    srcdoc: opts.srcdoc,
                    token: opts.token,
                    interactive: opts.interactive,
                },
            );
            #[cfg(target_os = "windows")]
            apply_hud_win32_style(&win, opts.interactive, opts.skip_taskbar);
            if opts.interactive {
                let _ = win.show();
            }
            schedule_hud_autohide(app, label.clone(), gen_arc, next_gen, opts.auto_hide_ms);
            return Ok(label);
        }

        let url = format!("index.html?window=addon-hud&label={label}");
        let win = tauri::WebviewWindowBuilder::new(
            &app,
            &label,
            tauri::WebviewUrl::App(url.into()),
        )
        .title("Genesis Addon HUD")
        .inner_size(width, height)
        .position(px, py)
        .transparent(true)
        .decorations(false)
        .shadow(false)
        .always_on_top(opts.always_on_top)
        .skip_taskbar(opts.skip_taskbar)
        .resizable(opts.resizable)
        .focused(false)
        .visible(opts.interactive)
        .build()
        .map_err(|e| format!("Failed to create HUD window: {e}"))?;

        let _ = win.set_ignore_cursor_events(!opts.interactive);
        #[cfg(target_os = "windows")]
        apply_hud_win32_style(&win, opts.interactive, opts.skip_taskbar);

        schedule_hud_autohide(app, label.clone(), gen_arc, next_gen, opts.auto_hide_ms);
        Ok(label)
    }
}

#[tauri::command]
pub async fn addon_hud_get_init(label: String) -> Result<Option<AddonHudInitDto>, String> {
    let reg = hud_registry().lock().expect("hud registry poisoned");
    Ok(reg.get(&label).map(|e| e.init.clone()))
}

#[tauri::command]
pub async fn addon_hud_update(
    app: tauri::AppHandle,
    id: String,
    hud_id: String,
    patch: AddonHudUpdatePatch,
) -> Result<(), String> {
    #[cfg(target_os = "android")]
    {
        let _ = (app, id, hud_id, patch);
        return Err("HUD windows are only supported on desktop".to_string());
    }

    #[cfg(not(target_os = "android"))]
    {
        let label = addon_hud_label(&id, &hud_id);
        let gen_arc = {
            let mut reg = hud_registry().lock().expect("hud registry poisoned");
            let entry = reg
                .get_mut(&label)
                .ok_or_else(|| format!("HUD '{hud_id}' is not open"))?;
            if let Some(inter) = patch.interactive {
                entry.init.interactive = inter;
            }
            if let Some(ref sd) = patch.srcdoc {
                entry.init.srcdoc = sd.clone();
            }
            if let Some(ref tok) = patch.token {
                entry.init.token = tok.clone();
            }
            Arc::clone(&entry.gen)
        };

        let win = app
            .get_webview_window(&label)
            .ok_or_else(|| format!("HUD window '{hud_id}' not found"))?;

        if let (Some(w), Some(h)) = (patch.width, patch.height) {
            let _ = win.set_size(tauri::LogicalSize::new(
                w.clamp(100.0, 1920.0),
                h.clamp(40.0, 1200.0),
            ));
        }
        if let (Some(x), Some(y)) = (patch.x, patch.y) {
            let _ = win.set_position(tauri::LogicalPosition::new(x as f64, y as f64));
        }
        if let Some(aot) = patch.always_on_top {
            let _ = win.set_always_on_top(aot);
        }
        if let Some(inter) = patch.interactive {
            let _ = win.set_ignore_cursor_events(!inter);
            #[cfg(target_os = "windows")]
            apply_hud_win32_style(&win, inter, true);
        }
        if let Some(vis) = patch.visible {
            if vis {
                let next_gen = gen_arc.fetch_add(1, Ordering::SeqCst) + 1;
                let interactive = {
                    let reg = hud_registry().lock().expect("hud registry poisoned");
                    reg.get(&label).map(|e| e.init.interactive).unwrap_or(false)
                };
                if interactive {
                    let _ = win.show();
                } else {
                    #[cfg(target_os = "windows")]
                    apply_hud_win32_style(&win, false, true);
                    #[cfg(not(target_os = "windows"))]
                    let _ = win.show();
                }
                schedule_hud_autohide(app, label, gen_arc, next_gen, patch.auto_hide_ms);
            } else {
                gen_arc.fetch_add(1, Ordering::SeqCst);
                let _ = win.hide();
            }
        }
        Ok(())
    }
}

#[tauri::command]
pub async fn addon_hud_close(
    app: tauri::AppHandle,
    id: String,
    hud_id: String,
) -> Result<(), String> {
    let label = addon_hud_label(&id, &hud_id);
    hud_registry().lock().expect("hud registry poisoned").remove(&label);
    if let Some(win) = app.get_webview_window(&label) {
        let _ = win.destroy();
    }
    Ok(())
}

pub fn close_all_huds_for_addon_internal(app: &tauri::AppHandle, id: &str) {
    let labels: Vec<String> = {
        let mut reg = hud_registry().lock().expect("hud registry poisoned");
        let keys: Vec<String> = reg
            .iter()
            .filter(|(_, e)| e.init.addon_id == id)
            .map(|(k, _)| k.clone())
            .collect();
        for k in &keys {
            reg.remove(k);
        }
        keys
    };
    for label in labels {
        if let Some(win) = app.get_webview_window(&label) {
            let _ = win.destroy();
        }
    }
}

#[tauri::command]
pub async fn addon_hud_close_all(app: tauri::AppHandle, id: String) -> Result<(), String> {
    close_all_huds_for_addon_internal(&app, &id);
    Ok(())
}

#[tauri::command]
pub async fn addon_hud_relay_to_main(
    app: tauri::AppHandle,
    payload: serde_json::Value,
) -> Result<(), String> {
    let _ = app.emit_to("main", "addon-hud:from-hud", payload);
    Ok(())
}

#[tauri::command]
pub async fn addon_hud_send_to_hud(
    app: tauri::AppHandle,
    label: String,
    payload: serde_json::Value,
) -> Result<(), String> {
    let _ = app.emit_to(&label, "addon-hud:to-hud", payload);
    Ok(())
}

pub fn shutdown_all_runtime(app: &tauri::AppHandle) {
    stop_dev_watcher();
    let labels: Vec<String> = {
        let mut reg = hud_registry().lock().expect("hud registry poisoned");
        let keys: Vec<String> = reg.keys().cloned().collect();
        reg.clear();
        keys
    };
    for label in labels {
        if let Some(win) = app.get_webview_window(&label) {
            let _ = win.destroy();
        }
    }

    if let Ok(mut reg) = server_registry().try_lock() {
        for (_, mut srv) in reg.drain() {
            if let Some(tx) = srv.shutdown_tx.take() {
                let _ = tx.send(());
            }
        }
    }

    close_all_ws_internal();
}

// ============================================================================
// WebSocket Client Proxy (wss:// or loopback ws://)
// ============================================================================

struct AddonWsHandle {
    addon_id: String,
    tx: tokio::sync::mpsc::UnboundedSender<tokio_tungstenite::tungstenite::Message>,
    shutdown_tx: Option<oneshot::Sender<()>>,
}

fn ws_registry() -> &'static std::sync::Mutex<HashMap<String, AddonWsHandle>> {
    static WS_REGISTRY: std::sync::OnceLock<std::sync::Mutex<HashMap<String, AddonWsHandle>>> =
        std::sync::OnceLock::new();
    WS_REGISTRY.get_or_init(|| std::sync::Mutex::new(HashMap::new()))
}

fn is_loopback_host(host_lower: &str) -> bool {
    host_lower == "127.0.0.1"
        || host_lower == "localhost"
        || host_lower == "::1"
        || host_lower == "[::1]"
}

pub fn validate_ws_url(
    url: &Url,
    stream_proxy_port: u16,
    allow_any: bool,
    allowed_domains: &[String],
) -> Result<(), String> {
    let scheme = url.scheme();
    let host = url
        .host_str()
        .ok_or_else(|| "WebSocket URL must contain a host".to_string())?;
    let host_lower = host.to_ascii_lowercase();
    let loopback = is_loopback_host(&host_lower);

    match scheme {
        "wss" => {}
        "ws" => {
            if !loopback {
                return Err("Plain ws:// is only allowed for localhost/127.0.0.1; use wss:// for remote hosts".to_string());
            }
        }
        _ => {
            return Err(format!(
                "Unsupported WebSocket scheme '{scheme}': only wss:// or loopback ws:// allowed"
            ));
        }
    }

    let effective_port = url.port_or_known_default().unwrap_or(0);
    if loopback && effective_port == stream_proxy_port {
        return Err("Access to Genesis internal stream proxy is forbidden".to_string());
    }

    if !allow_any && !allowed_domains.iter().any(|p| domain_matches(host, p)) {
        return Err(format!(
            "WebSocket access to '{host}' is not allowed by addon networkDomains"
        ));
    }
    Ok(())
}

fn close_all_ws_internal() {
    if let Ok(mut reg) = ws_registry().lock() {
        for (_, mut handle) in reg.drain() {
            if let Some(tx) = handle.shutdown_tx.take() {
                let _ = tx.send(());
            }
        }
    }
}

#[tauri::command]
pub async fn addon_ws_connect(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    id: String,
    url: String,
) -> Result<String, String> {
    if !is_valid_addon_id(&id) {
        return Err("Invalid addon id".to_string());
    }

    let (allow_any, allowed_domains) = {
        let _guard = registry_lock().lock().await;
        let reg = load_registry(&state)?;
        let entry = reg
            .entries
            .get(&id)
            .ok_or_else(|| format!("Addon '{id}' is not registered"))?;
        if is_cli_safe_mode_active() || !reg.global_enabled || !entry.enabled {
            return Err(format!("Addon '{id}' is disabled"));
        }
        let has_any = entry.approved_permissions.iter().any(|p| p == "network.any");
        let has_net = entry.approved_permissions.iter().any(|p| p == "network");
        if !has_any && !has_net {
            return Err("Permission denied: 'network' or 'network.any' is required".to_string());
        }
        (has_any, entry.approved_network_domains.clone())
    };

    let parsed_url = Url::parse(url.trim()).map_err(|e| format!("Invalid WebSocket URL: {e}"))?;
    let proxy_port = state.stream_proxy.port;
    validate_ws_url(&parsed_url, proxy_port, allow_any, &allowed_domains)?;

    {
        let reg = ws_registry().lock().expect("ws registry poisoned");
        let count = reg.values().filter(|h| h.addon_id == id).count();
        if count >= MAX_WS_PER_ADDON {
            return Err(format!("Maximum {MAX_WS_PER_ADDON} active WebSockets per addon"));
        }
    }

    let ws_id = uuid::Uuid::new_v4().simple().to_string();
    let reg_key = format!("{id}:{ws_id}");

    let connect_res = tokio::time::timeout(
        Duration::from_secs(15),
        tokio_tungstenite::connect_async(parsed_url.as_str()),
    )
    .await
    .map_err(|_| "WebSocket connection timed out".to_string())?
    .map_err(|e| format!("WebSocket connection failed: {e}"))?;

    let (ws_stream, _resp) = connect_res;
    let (mut sink, mut stream_rx) = ws_stream.split();
    let (msg_tx, mut msg_rx) =
        tokio::sync::mpsc::unbounded_channel::<tokio_tungstenite::tungstenite::Message>();
    let (shutdown_tx, mut shutdown_rx) = oneshot::channel::<()>();

    {
        let mut reg = ws_registry().lock().expect("ws registry poisoned");
        reg.insert(
            reg_key.clone(),
            AddonWsHandle {
                addon_id: id.clone(),
                tx: msg_tx,
                shutdown_tx: Some(shutdown_tx),
            },
        );
    }

    let _ = app.emit_to(
        "main",
        "addon-ws:event",
        serde_json::json!({
            "addonId": id,
            "wsId": ws_id,
            "kind": "open",
        }),
    );

    let app_clone = app.clone();
    let addon_id_clone = id.clone();
    let ws_id_clone = ws_id.clone();
    let reg_key_clone = reg_key.clone();

    tauri::async_runtime::spawn(async move {
        let mut close_code: Option<u16> = None;
        let mut close_reason = String::new();
        loop {
            tokio::select! {
                _ = &mut shutdown_rx => {
                    let _ = sink.send(tokio_tungstenite::tungstenite::Message::Close(None)).await;
                    break;
                }
                outgoing = msg_rx.recv() => {
                    match outgoing {
                        Some(msg) => {
                            if let Err(e) = sink.send(msg).await {
                                let _ = app_clone.emit_to(
                                    "main",
                                    "addon-ws:event",
                                    serde_json::json!({
                                        "addonId": addon_id_clone,
                                        "wsId": ws_id_clone,
                                        "kind": "error",
                                        "error": e.to_string(),
                                    }),
                                );
                                break;
                            }
                        }
                        None => break,
                    }
                }
                incoming = stream_rx.next() => {
                    match incoming {
                        Some(Ok(msg)) => match msg {
                            tokio_tungstenite::tungstenite::Message::Text(text) => {
                                let s = text.to_string();
                                if s.len() <= MAX_WS_MSG_BYTES {
                                    let _ = app_clone.emit_to(
                                        "main",
                                        "addon-ws:event",
                                        serde_json::json!({
                                            "addonId": addon_id_clone,
                                            "wsId": ws_id_clone,
                                            "kind": "message",
                                            "data": s,
                                        }),
                                    );
                                }
                            }
                            tokio_tungstenite::tungstenite::Message::Binary(bin) => {
                                if bin.len() <= MAX_WS_MSG_BYTES {
                                    let _ = app_clone.emit_to(
                                        "main",
                                        "addon-ws:event",
                                        serde_json::json!({
                                            "addonId": addon_id_clone,
                                            "wsId": ws_id_clone,
                                            "kind": "message",
                                            "data": BASE64.encode(&bin),
                                            "isBase64": true,
                                        }),
                                    );
                                }
                            }
                            tokio_tungstenite::tungstenite::Message::Ping(p) => {
                                let _ = sink.send(tokio_tungstenite::tungstenite::Message::Pong(p)).await;
                            }
                            tokio_tungstenite::tungstenite::Message::Close(frame) => {
                                if let Some(f) = frame {
                                    close_code = Some(f.code.into());
                                    close_reason = f.reason.to_string();
                                }
                                break;
                            }
                            _ => {}
                        },
                        Some(Err(e)) => {
                            let _ = app_clone.emit_to(
                                "main",
                                "addon-ws:event",
                                serde_json::json!({
                                    "addonId": addon_id_clone,
                                    "wsId": ws_id_clone,
                                    "kind": "error",
                                    "error": e.to_string(),
                                }),
                            );
                            break;
                        }
                        None => break,
                    }
                }
            }
        }
        if let Ok(mut reg) = ws_registry().lock() {
            reg.remove(&reg_key_clone);
        }
        let _ = app_clone.emit_to(
            "main",
            "addon-ws:event",
            serde_json::json!({
                "addonId": addon_id_clone,
                "wsId": ws_id_clone,
                "kind": "close",
                "code": close_code,
                "reason": close_reason,
            }),
        );
    });

    Ok(ws_id)
}

#[tauri::command]
pub async fn addon_ws_send(id: String, ws_id: String, data: String) -> Result<(), String> {
    if data.len() > MAX_WS_MSG_BYTES {
        return Err("WebSocket message exceeds 1 MB limit".to_string());
    }
    let key = format!("{id}:{ws_id}");
    let tx = {
        let reg = ws_registry().lock().expect("ws registry poisoned");
        reg.get(&key)
            .map(|h| h.tx.clone())
            .ok_or_else(|| "WebSocket is not open".to_string())?
    };
    tx.send(tokio_tungstenite::tungstenite::Message::Text(data.into()))
        .map_err(|_| "WebSocket send failed: connection closed".to_string())
}

#[tauri::command]
pub async fn addon_ws_close(id: String, ws_id: String) -> Result<(), String> {
    let key = format!("{id}:{ws_id}");
    let mut handle = {
        let mut reg = ws_registry().lock().expect("ws registry poisoned");
        reg.remove(&key)
    };
    if let Some(ref mut h) = handle {
        if let Some(tx) = h.shutdown_tx.take() {
            let _ = tx.send(());
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn addon_ws_close_all(id: String) -> Result<(), String> {
    let handles: Vec<AddonWsHandle> = {
        let mut reg = ws_registry().lock().expect("ws registry poisoned");
        let keys: Vec<String> = reg
            .iter()
            .filter(|(_, h)| h.addon_id == id)
            .map(|(k, _)| k.clone())
            .collect();
        keys.into_iter().filter_map(|k| reg.remove(&k)).collect()
    };
    for mut h in handles {
        if let Some(tx) = h.shutdown_tx.take() {
            let _ = tx.send(());
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    #[test]
    fn addon_id_validation() {
        assert!(is_valid_addon_id("now-playing-card"));
        assert!(is_valid_addon_id("a1_b2"));
        assert!(!is_valid_addon_id("a"));
        assert!(!is_valid_addon_id("-bad"));
        assert!(!is_valid_addon_id("BadCase"));
        assert!(!is_valid_addon_id("../escape"));
    }

    #[test]
    fn rel_path_validation_rejects_traversal() {
        assert!(validate_rel_path("index.js").is_ok());
        assert!(validate_rel_path("./ui/panel.html").is_ok());
        assert!(validate_rel_path("../secret").is_err());
        assert!(validate_rel_path("/etc/passwd").is_err());
        assert!(validate_rel_path("a\\b.js").is_err());
        assert!(validate_rel_path("C:/foo.js").is_err());
    }

    #[test]
    fn domain_matching_rules() {
        assert!(domain_matches("api.github.com", "api.github.com"));
        assert!(domain_matches("API.GitHub.COM", "api.github.com"));
        assert!(domain_matches("sub.api.github.com", "*.github.com"));
        assert!(domain_matches("github.com", "*.github.com"));
        assert!(!domain_matches("evilgithub.com", "*.github.com"));
        assert!(!domain_matches("127.0.0.1", "*.github.com"));
    }

    #[test]
    fn zip_slip_entry_is_rejected() {
        let mut buf = Vec::new();
        {
            let cursor = std::io::Cursor::new(&mut buf);
            let mut zw = zip::ZipWriter::new(cursor);
            let opts = zip::write::SimpleFileOptions::default();
            zw.start_file("../../evil.txt", opts).unwrap();
            zw.write_all(b"boom").unwrap();
            zw.finish().unwrap();
        }
        let tmp = std::env::temp_dir().join(format!("genesis-test-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&tmp).unwrap();
        let res = extract_zip_to_temp(&buf, &tmp);
        let _ = std::fs::remove_dir_all(&tmp);
        assert!(res.is_err());
    }

    #[test]
    fn platform_validation_and_compatibility() {
        let base = AddonManifest {
            id: "test-addon".to_string(),
            name: "Test".to_string(),
            version: "1.0.0".to_string(),
            api_version: 1,
            platform: "both".to_string(),
            main: "index.js".to_string(),
            description: String::new(),
            author: String::new(),
            homepage: None,
            icon: None,
            permissions: vec!["server.local".to_string(), "hud.window".to_string()],
            network_domains: vec![],
            styles: vec![],
            settings_schema: vec![],
            settings_page: None,
            min_app_version: None,
            update_url: None,
        };
        assert!(validate_manifest(&base, None).is_ok());

        let mut bad = base.clone();
        bad.platform = "macos".to_string();
        assert!(validate_manifest(&bad, None).is_err());

        assert!(is_platform_compatible("both"));
        assert!(is_platform_compatible(current_addon_platform()));
    }

    #[test]
    fn min_app_version_parsing_and_enforcement() {
        assert_eq!(parse_semver_core("1.0.0"), Some((1, 0, 0)));
        assert_eq!(parse_semver_core("v1.16"), Some((1, 16, 0)));
        assert_eq!(parse_semver_core("1.16.0-alpha.1"), Some((1, 16, 0)));
        assert_eq!(parse_semver_core("2.3.4+build.5"), Some((2, 3, 4)));
        assert_eq!(parse_semver_core("invalid"), None);
        assert_eq!(parse_semver_core("1.2.3.4"), None);

        assert!(is_min_app_version_satisfied(None).is_ok());
        assert!(is_min_app_version_satisfied(Some("")).is_ok());
        assert!(is_min_app_version_satisfied(Some("1.0.0")).is_ok());
        assert!(is_min_app_version_satisfied(Some("v1.0")).is_ok());
        assert!(is_min_app_version_satisfied(Some("99.0.0")).is_err());
        assert!(is_min_app_version_satisfied(Some("1.16.0-alpha.1")).is_ok());
        assert!(is_min_app_version_satisfied(Some("not-a-version")).is_err());
    }

    #[test]
    fn pack_gaddon_roundtrip_and_sha256() {
        let src = std::env::temp_dir().join(format!("genesis-pack-src-{}", uuid::Uuid::new_v4()));
        let dst = std::env::temp_dir().join(format!("genesis-pack-dst-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(src.join("assets")).unwrap();
        std::fs::write(src.join("manifest.json"), r#"{"id":"pack-test"}"#).unwrap();
        std::fs::write(src.join("index.js"), "console.log('hi');").unwrap();
        std::fs::write(src.join("assets/img.png"), [137u8, 80, 78, 71]).unwrap();
        std::fs::write(src.join(".hidden"), "skip").unwrap();

        let (bytes, sha256) = pack_addon_dir_to_bytes(&src).unwrap();
        assert_eq!(sha256.len(), 64);
        assert!(sha256.chars().all(|c| c.is_ascii_hexdigit()));

        std::fs::create_dir_all(&dst).unwrap();
        extract_zip_to_temp(&bytes, &dst).unwrap();
        assert!(dst.join("manifest.json").is_file());
        assert!(dst.join("index.js").is_file());
        assert!(dst.join("assets/img.png").is_file());
        assert!(!dst.join(".hidden").exists());

        let _ = std::fs::remove_dir_all(&src);
        let _ = std::fs::remove_dir_all(&dst);
    }

    #[test]
    fn ws_url_validation_rules() {
        let domains = vec!["ws.example.com".to_string(), "127.0.0.1".to_string(), "localhost".to_string()];
        assert!(validate_ws_url(&Url::parse("wss://ws.example.com/live").unwrap(), 4567, false, &domains).is_ok());
        assert!(validate_ws_url(&Url::parse("wss://evil.example.org/live").unwrap(), 4567, false, &domains).is_err());
        assert!(validate_ws_url(&Url::parse("ws://ws.example.com/live").unwrap(), 4567, true, &domains).is_err());
        assert!(validate_ws_url(&Url::parse("ws://127.0.0.1:9000/sock").unwrap(), 4567, false, &domains).is_ok());
        assert!(validate_ws_url(&Url::parse("ws://127.0.0.1:4567/stream").unwrap(), 4567, true, &domains).is_err());
        assert!(validate_ws_url(&Url::parse("http://ws.example.com").unwrap(), 4567, true, &domains).is_err());
    }

    #[test]
    fn github_repo_url_parsing() {
        assert_eq!(
            parse_github_repo_url(&Url::parse("https://github.com/ikuza47/my-addon").unwrap()),
            Some(("ikuza47".to_string(), "my-addon".to_string()))
        );
        assert_eq!(
            parse_github_repo_url(&Url::parse("https://github.com/ikuza47/my-addon.git").unwrap()),
            Some(("ikuza47".to_string(), "my-addon".to_string()))
        );
        assert_eq!(
            parse_github_repo_url(&Url::parse("https://github.com/ikuza47/my-addon/releases/latest").unwrap()),
            Some(("ikuza47".to_string(), "my-addon".to_string()))
        );
        assert_eq!(
            parse_github_repo_url(&Url::parse("https://github.com/ikuza47/my-addon/releases/download/v1.0/a.gaddon").unwrap()),
            None
        );
        assert_eq!(
            parse_github_repo_url(&Url::parse("https://example.com/a.gaddon").unwrap()),
            None
        );
    }

    #[test]
    fn sha256_verification_rules() {
        let data = b"hello genesis";
        let good = hex::encode(Sha256::digest(data));
        assert!(verify_sha256_hex(data, None).is_ok());
        assert!(verify_sha256_hex(data, Some("")).is_ok());
        assert!(verify_sha256_hex(data, Some(&good)).is_ok());
        assert!(verify_sha256_hex(data, Some(&good.to_ascii_uppercase())).is_ok());
        assert!(verify_sha256_hex(data, Some("deadbeef")).is_err());
    }

    #[test]
    fn official_ed25519_signature_verification() {
        use ed25519_dalek::{Signer, SigningKey};

        let dir = std::env::temp_dir().join(format!("genesis-sig-test-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("manifest.json"), b"{\"id\":\"demo\"}").unwrap();
        std::fs::write(dir.join("main.js"), b"console.log('ok');").unwrap();

        let signing_key = SigningKey::from_bytes(&[7u8; 32]);
        let pubkey_hex = hex::encode(signing_key.verifying_key().to_bytes());
        let payload = build_canonical_addon_payload(&dir).unwrap();
        let sig = signing_key.sign(&payload);
        std::fs::write(dir.join(ADDON_SIGNATURE_FILE), BASE64.encode(sig.to_bytes())).unwrap();

        assert!(verify_official_addon_signature_with_key(&dir, &pubkey_hex));

        // Tampered file invalidates signature
        std::fs::write(dir.join("main.js"), b"console.log('tampered');").unwrap();
        assert!(!verify_official_addon_signature_with_key(&dir, &pubkey_hex));

        // Restoring original file passes again
        std::fs::write(dir.join("main.js"), b"console.log('ok');").unwrap();
        assert!(verify_official_addon_signature_with_key(&dir, &pubkey_hex));

        // Extra un-signed file invalidates signature
        std::fs::write(dir.join("evil.js"), b"alert(1)").unwrap();
        assert!(!verify_official_addon_signature_with_key(&dir, &pubkey_hex));

        // Missing signature fails
        std::fs::remove_file(dir.join("evil.js")).unwrap();
        std::fs::remove_file(dir.join(ADDON_SIGNATURE_FILE)).unwrap();
        assert!(!verify_official_addon_signature_with_key(&dir, &pubkey_hex));

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn addon_version_comparison_semver() {
        use std::cmp::Ordering;

        assert_eq!(compare_addon_versions("1.2.0", "1.2.0"), Some(Ordering::Equal));
        assert_eq!(compare_addon_versions("v1.2", "1.2.0"), Some(Ordering::Equal));
        assert_eq!(compare_addon_versions("1.2.0+build.1", "1.2.0+build.2"), Some(Ordering::Equal));
        assert_eq!(compare_addon_versions("1.2.0.1", "1.2.0"), Some(Ordering::Greater));
        assert_eq!(compare_addon_versions("1.2.0-alpha.1", "1.2.0"), Some(Ordering::Less));
        assert_eq!(compare_addon_versions("1.2.0", "1.2.0-alpha.1"), Some(Ordering::Greater));
        assert_eq!(compare_addon_versions("1.2.0-alpha.2", "1.2.0-alpha.10"), Some(Ordering::Less));
        assert_eq!(compare_addon_versions("1.2.0-1", "1.2.0-alpha"), Some(Ordering::Less));
        assert_eq!(compare_addon_versions("1.2.0-alpha", "1.2.0-alpha.1"), Some(Ordering::Less));
        assert_eq!(compare_addon_versions("1.2.0-beta.1", "1.2.0-alpha.9"), Some(Ordering::Greater));
        assert_eq!(compare_addon_versions("invalid", "1.0.0"), None);
        assert_eq!(compare_addon_versions("1", "1.0.0"), None);

        assert!(is_newer_addon_version("1.1.0", "1.2.0"));
        assert!(is_newer_addon_version("1.2.0-alpha.1", "1.2.0"));
        assert!(!is_newer_addon_version("1.2.0", "1.2.0"));
        assert!(!is_newer_addon_version("1.2.0", "1.2.0-beta.1"));
        assert!(!is_newer_addon_version("1.2.0", "1.1.9"));
        assert!(!is_newer_addon_version("1.2.0", "not-a-version"));
    }

    #[test]
    fn github_repo_ref_extraction() {
        assert_eq!(
            extract_github_repo_ref("https://github.com/YMGenesis-Team/Genesis-OYD"),
            Some(GitHubRepoRef {
                owner: "YMGenesis-Team".to_string(),
                repo: "Genesis-OYD".to_string(),
                asset_hint: None,
            })
        );
        assert_eq!(
            extract_github_repo_ref("https://github.com/YMGenesis-Team/Genesis-OYD/releases/latest/download/oyd.gaddon"),
            Some(GitHubRepoRef {
                owner: "YMGenesis-Team".to_string(),
                repo: "Genesis-OYD".to_string(),
                asset_hint: Some("oyd.gaddon".to_string()),
            })
        );
        assert_eq!(
            extract_github_repo_ref("https://github.com/owner/repo/releases/download/v1.0.0/my-addon.gaddon"),
            Some(GitHubRepoRef {
                owner: "owner".to_string(),
                repo: "repo".to_string(),
                asset_hint: Some("my-addon.gaddon".to_string()),
            })
        );
        assert_eq!(
            extract_github_repo_ref("https://github.com/owner/repo.git"),
            Some(GitHubRepoRef {
                owner: "owner".to_string(),
                repo: "repo".to_string(),
                asset_hint: None,
            })
        );
        assert_eq!(
            extract_github_repo_ref("https://github.com/owner/repo/tree/main/subdir"),
            Some(GitHubRepoRef {
                owner: "owner".to_string(),
                repo: "repo".to_string(),
                asset_hint: None,
            })
        );
        assert_eq!(
            extract_github_repo_ref("https://github.com/orgs/YMGenesis-Team"),
            None
        );
        assert_eq!(
            extract_github_repo_ref("https://github.com/owner/repo/issues/1"),
            None
        );
        assert_eq!(
            extract_github_repo_ref("http://github.com/owner/repo"),
            None
        );
        assert_eq!(
            extract_github_repo_ref("https://example.com/owner/repo"),
            None
        );
    }

    #[test]
    fn github_tag_and_atom_parsing() {
        assert_eq!(
            extract_tag_from_github_location("https://github.com/YMGenesis-Team/Genesis-OYD/releases/tag/v1.2.0"),
            Some("v1.2.0".to_string())
        );
        assert_eq!(
            extract_tag_from_github_location("https://github.com/owner/repo/releases/tag/v1.2.0?ref=abc"),
            Some("v1.2.0".to_string())
        );
        assert_eq!(extract_tag_from_github_location("https://github.com/owner/repo"), None);

        let atom = r#"
          <feed>
            <entry><link href="https://github.com/o/r/releases/tag/v1.1.0"/></entry>
            <entry><link href="https://github.com/o/r/releases/tag/v1.2.0"/></entry>
            <entry><link href="https://github.com/o/r/releases/tag/v1.1.0"/></entry>
            <entry><link href="https://github.com/o/r/releases/tag/v2.0.0-alpha.1"/></entry>
          </feed>
        "#;
        assert_eq!(
            extract_tags_from_github_atom(atom),
            vec!["v1.1.0", "v1.2.0", "v2.0.0-alpha.1"]
        );
        assert_eq!(
            pick_best_github_tag(extract_tags_from_github_atom(atom)),
            Some("v1.2.0".to_string())
        );
    }
}
