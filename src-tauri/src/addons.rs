use std::collections::{HashMap, HashSet};
use std::io::Read;
use std::path::{Component, Path, PathBuf};
use std::sync::Arc;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;
use reqwest::header::{HeaderMap, HeaderName, HeaderValue};
use reqwest::redirect::Policy;
use serde::{Deserialize, Serialize};
use tokio::sync::Mutex;
use url::Url;

use crate::AppState;

const ADDONS_REGISTRY_KEY: &str = "addons:registry";
const ADDON_KV_PREFIX: &str = "addon_kv:";
const MAX_ZIP_BYTES: usize = 20 * 1024 * 1024;
const MAX_ZIP_UNCOMPRESSED_BYTES: u64 = 50 * 1024 * 1024;
const MAX_ZIP_FILES: usize = 200;
const MAX_BUNDLE_FILE_BYTES: usize = 2 * 1024 * 1024;
const MAX_BUNDLE_TOTAL_BYTES: usize = 10 * 1024 * 1024;
const MAX_ICON_BYTES: usize = 256 * 1024;
const MAX_STORAGE_BYTES: usize = 2 * 1024 * 1024;
const MAX_NET_REQ_BODY_BYTES: usize = 2 * 1024 * 1024;
const MAX_NET_RESP_BODY_BYTES: usize = 5 * 1024 * 1024;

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
    // Elevated
    "library.write",
    "ui.css",
    "network",
    "devices.control",
    "lyrics.write",
    "system.openUrl",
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

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AddonManifest {
    pub id: String,
    pub name: String,
    pub version: String,
    #[serde(alias = "api_version")]
    pub api_version: u32,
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
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AddonRegistryState {
    #[serde(default = "default_true")]
    pub global_enabled: bool,
    #[serde(default)]
    pub entries: HashMap<String, AddonRegistryEntry>,
}

fn default_true() -> bool {
    true
}

impl Default for AddonRegistryState {
    fn default() -> Self {
        Self {
            global_enabled: true,
            entries: HashMap::new(),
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

fn permissions_need_approval(manifest: &AddonManifest, entry: &AddonRegistryEntry) -> bool {
    let approved_perms: HashSet<&str> = entry
        .approved_permissions
        .iter()
        .map(|s| s.as_str())
        .collect();
    if manifest
        .permissions
        .iter()
        .any(|p| !approved_perms.contains(p.as_str()))
    {
        return true;
    }

    let approved_domains: Vec<String> = entry
        .approved_network_domains
        .iter()
        .map(|s| s.trim().to_ascii_lowercase())
        .collect();
    for dom in &manifest.network_domains {
        let d = dom.trim().to_ascii_lowercase();
        if !approved_domains.contains(&d) {
            return true;
        }
    }
    false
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

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledAddonDto {
    pub id: String,
    pub folder_name: String,
    pub valid: bool,
    pub error: Option<String>,
    pub manifest: Option<AddonManifest>,
    pub enabled: bool,
    pub approved_permissions: Vec<String>,
    pub approved_network_domains: Vec<String>,
    pub needs_permission_approval: bool,
    pub installed_at: u64,
    pub icon_data_url: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AddonListResponse {
    pub global_enabled: bool,
    pub addons_dir: String,
    pub addons: Vec<InstalledAddonDto>,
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
pub async fn addon_list(state: tauri::State<'_, AppState>) -> Result<AddonListResponse, String> {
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
                    }
                });
                let needs_approval = permissions_need_approval(&manifest, entry);
                let effective_enabled = entry.enabled && !needs_approval;
                if entry.enabled && needs_approval {
                    entry.enabled = false;
                    reg_dirty = true;
                }
                let icon_data_url = read_icon_data_url(&path, manifest.icon.as_deref());
                addons.push(InstalledAddonDto {
                    id: manifest.id.clone(),
                    folder_name,
                    valid: true,
                    error: None,
                    approved_permissions: entry.approved_permissions.clone(),
                    approved_network_domains: entry.approved_network_domains.clone(),
                    needs_permission_approval: needs_approval,
                    enabled: effective_enabled,
                    installed_at: entry.installed_at,
                    icon_data_url,
                    manifest: Some(manifest),
                });
            }
            Err(err) => {
                addons.push(InstalledAddonDto {
                    id: folder_name.clone(),
                    folder_name,
                    valid: false,
                    error: Some(err),
                    manifest: None,
                    enabled: false,
                    approved_permissions: Vec::new(),
                    approved_network_domains: Vec::new(),
                    needs_permission_approval: false,
                    installed_at: 0,
                    icon_data_url: None,
                });
            }
        }
    }

    if reg_dirty {
        save_registry(&state, &reg)?;
    }

    addons.sort_by(|a, b| a.id.cmp(&b.id));

    Ok(AddonListResponse {
        global_enabled: reg.global_enabled,
        addons_dir: root.display().to_string(),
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
    if !reg.global_enabled || !entry.enabled {
        return Err(format!("Addon '{id}' is disabled"));
    }

    let addon_dir = addons_root(&state)?.join(&id);
    let manifest = read_manifest_from_dir(&addon_dir, Some(&id))?;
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

    Ok(AddonBundleDto {
        manifest,
        main_code,
        styles,
        files,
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
    save_registry(&state, &reg)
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
    });

    if enabled {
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

#[tauri::command]
pub async fn addon_install_zip(
    state: tauri::State<'_, AppState>,
    base64_data: String,
) -> Result<InstalledAddonDto, String> {
    if base64_data.len() > (MAX_ZIP_BYTES * 4 / 3) + 64 {
        return Err("Addon archive exceeds 20 MB limit".to_string());
    }
    let bytes = BASE64
        .decode(base64_data.trim())
        .map_err(|e| format!("Invalid archive base64 payload: {e}"))?;
    if bytes.len() > MAX_ZIP_BYTES {
        return Err("Addon archive exceeds 20 MB limit".to_string());
    }

    let root = addons_root(&state)?;
    let tmp_dir = root.join(format!(".tmp-install-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&tmp_dir)
        .map_err(|e| format!("Failed to create temp extract dir: {e}"))?;

    let extract_res = extract_zip_to_temp(&bytes, &tmp_dir);
    if let Err(err) = extract_res {
        let _ = std::fs::remove_dir_all(&tmp_dir);
        return Err(err);
    }

    // Locate addon root inside tmp_dir (either directly at root or inside a single top-level folder)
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

    let _guard = registry_lock().lock().await;
    let target_dir = root.join(&manifest.id);
    if target_dir.exists() {
        if let Err(err) = std::fs::remove_dir_all(&target_dir) {
            let _ = std::fs::remove_dir_all(&tmp_dir);
            return Err(format!("Failed to replace existing addon folder: {err}"));
        }
    }

    if let Err(err) = move_or_copy_dir(&source_dir, &target_dir) {
        let _ = std::fs::remove_dir_all(&tmp_dir);
        return Err(format!("Failed to install addon files: {err}"));
    }
    let _ = std::fs::remove_dir_all(&tmp_dir);

    let mut reg = load_registry(&state)?;
    let entry = reg.entries.entry(manifest.id.clone()).or_insert_with(|| AddonRegistryEntry {
        enabled: false,
        approved_permissions: Vec::new(),
        approved_network_domains: Vec::new(),
        installed_at: now_unix_u64(),
    });
    if entry.installed_at == 0 {
        entry.installed_at = now_unix_u64();
    }
    let needs_approval = permissions_need_approval(&manifest, entry);
    if needs_approval {
        entry.enabled = false;
    }
    let dto = InstalledAddonDto {
        id: manifest.id.clone(),
        folder_name: manifest.id.clone(),
        valid: true,
        error: None,
        enabled: entry.enabled && !needs_approval,
        approved_permissions: entry.approved_permissions.clone(),
        approved_network_domains: entry.approved_network_domains.clone(),
        needs_permission_approval: needs_approval,
        installed_at: entry.installed_at,
        icon_data_url: read_icon_data_url(&target_dir, manifest.icon.as_deref()),
        manifest: Some(manifest),
    };
    save_registry(&state, &reg)?;

    Ok(dto)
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
    state: tauri::State<'_, AppState>,
    id: String,
) -> Result<(), String> {
    if !is_valid_addon_id(&id) {
        return Err("Invalid addon id".to_string());
    }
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
}
