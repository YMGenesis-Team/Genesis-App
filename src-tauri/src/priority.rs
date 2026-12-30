use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};

const FLAG_FILE_NAME: &str = "high_priority_bg.flag";
#[cfg(any(target_os = "windows", target_os = "linux"))]
const APP_IDENTIFIER: &str = "app.genesis.yandexmusic";
#[cfg(any(target_os = "linux", test))]
const LINUX_DMABUF_FLAG_FILE_NAME: &str = "linux_disable_dmabuf.flag";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PriorityStatusDto {
    pub enabled: bool,
    pub boot_flags_enabled: bool,
    pub restart_required: bool,
    pub supported: bool,
}

pub struct PriorityState {
    pub enabled: Arc<AtomicBool>,
    pub boot_flags_enabled: bool,
    pub main_hidden: Arc<AtomicBool>,
}

impl PriorityState {
    pub fn new(boot_flags_enabled: bool) -> Self {
        Self {
            enabled: Arc::new(AtomicBool::new(false)),
            boot_flags_enabled,
            main_hidden: Arc::new(AtomicBool::new(false)),
        }
    }

    pub fn is_enabled(&self) -> bool {
        self.enabled.load(Ordering::Acquire)
    }

    pub fn status(&self) -> PriorityStatusDto {
        let enabled = self.is_enabled();
        let supported = cfg!(target_os = "windows");
        PriorityStatusDto {
            enabled,
            boot_flags_enabled: self.boot_flags_enabled,
            restart_required: supported && (enabled != self.boot_flags_enabled),
            supported,
        }
    }
}

#[derive(Debug, Clone, Default)]
pub struct LinuxDmabufBootInfo {
    pub boot_disabled: bool,
    pub env_override: bool,
    pub auto_reason: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LinuxDmabufStatusDto {
    pub supported: bool,
    pub disabled: bool,
    pub boot_disabled: bool,
    pub restart_required: bool,
    pub env_override: bool,
    pub auto_reason: Option<String>,
}

pub struct LinuxDmabufState {
    pub disabled: Arc<AtomicBool>,
    pub boot_disabled: bool,
    pub env_override: bool,
    pub auto_reason: Option<String>,
}

impl LinuxDmabufState {
    pub fn new(info: LinuxDmabufBootInfo) -> Self {
        Self {
            disabled: Arc::new(AtomicBool::new(info.boot_disabled)),
            boot_disabled: info.boot_disabled,
            env_override: info.env_override,
            auto_reason: info.auto_reason,
        }
    }

    pub fn status(&self) -> LinuxDmabufStatusDto {
        let supported = cfg!(target_os = "linux");
        let disabled = self.disabled.load(Ordering::Acquire);
        LinuxDmabufStatusDto {
            supported,
            disabled,
            boot_disabled: self.boot_disabled,
            restart_required: supported && !self.env_override && (disabled != self.boot_disabled),
            env_override: self.env_override,
            auto_reason: self.auto_reason.clone(),
        }
    }
}

#[cfg(any(target_os = "linux", test))]
fn resolve_linux_dmabuf_disable(
    env_val: Option<&str>,
    flag_val: Option<&str>,
    has_wayland: bool,
    is_nvidia: bool,
    is_vm: bool,
) -> (bool, bool, Option<&'static str>) {
    if let Some(v) = env_val.map(str::trim).filter(|s| !s.is_empty()) {
        let disabled = !(v == "0" || v.eq_ignore_ascii_case("false"));
        return (disabled, true, None);
    }
    match flag_val.map(str::trim) {
        Some("1") => return (true, false, None),
        Some("0") => return (false, false, None),
        _ => {}
    }
    if !has_wayland {
        return (false, false, None);
    }
    if is_nvidia {
        return (true, false, Some("nvidia"));
    }
    if is_vm {
        return (true, false, Some("vm"));
    }
    (false, false, None)
}

#[cfg(target_os = "linux")]
fn detect_linux_proprietary_nvidia() -> bool {
    Path::new("/sys/module/nvidia").exists() || Path::new("/dev/nvidiactl").exists()
}

#[cfg(target_os = "linux")]
fn detect_linux_vm() -> bool {
    const VM_MODULES: &[&str] = &["virtio_gpu", "vmwgfx", "vboxvideo", "qxl", "bochs"];
    if VM_MODULES
        .iter()
        .any(|m| Path::new("/sys/module").join(m).exists())
    {
        return true;
    }
    const DMI_PATHS: &[&str] = &[
        "/sys/class/dmi/id/product_name",
        "/sys/class/dmi/id/sys_vendor",
        "/sys/class/dmi/id/board_vendor",
    ];
    const VM_TOKENS: &[&str] = &[
        "qemu",
        "kvm",
        "vmware",
        "virtualbox",
        "vbox",
        "parallels",
        "xen",
        "hyper-v",
        "bochs",
        "bhyve",
        "utm",
    ];
    for path in DMI_PATHS {
        if let Ok(content) = std::fs::read_to_string(path) {
            let lower = content.to_ascii_lowercase();
            if VM_TOKENS.iter().any(|tok| lower.contains(tok)) {
                return true;
            }
        }
    }
    false
}

#[cfg(target_os = "linux")]
fn read_linux_dmabuf_flag() -> Option<String> {
    let base = std::env::var_os("XDG_DATA_HOME")
        .filter(|v| !v.is_empty())
        .map(std::path::PathBuf::from)
        .or_else(|| {
            std::env::var_os("HOME")
                .filter(|v| !v.is_empty())
                .map(|h| std::path::PathBuf::from(h).join(".local").join("share"))
        })?;
    std::fs::read_to_string(
        base.join(APP_IDENTIFIER)
            .join(LINUX_DMABUF_FLAG_FILE_NAME),
    )
    .ok()
}

pub fn sync_linux_dmabuf_flag_file(app_data_dir: &Path, disabled: bool) {
    #[cfg(target_os = "linux")]
    {
        let path = app_data_dir.join(LINUX_DMABUF_FLAG_FILE_NAME);
        let _ = std::fs::create_dir_all(app_data_dir);
        let _ = std::fs::write(&path, if disabled { b"1" } else { b"0" });
    }
    #[cfg(not(target_os = "linux"))]
    {
        let _ = (app_data_dir, disabled);
    }
}

pub fn init_linux_webkit_env_before_builder() -> LinuxDmabufBootInfo {
    #[cfg(target_os = "linux")]
    {
        let env_val = std::env::var("WEBKIT_DISABLE_DMABUF_RENDERER").ok();
        let flag_val = read_linux_dmabuf_flag();
        let has_wayland = std::env::var_os("WAYLAND_DISPLAY")
            .map(|v| !v.is_empty())
            .unwrap_or(false);
        let is_nvidia = detect_linux_proprietary_nvidia();
        let is_vm = detect_linux_vm();
        let (should_disable, env_override, auto_reason) = resolve_linux_dmabuf_disable(
            env_val.as_deref(),
            flag_val.as_deref(),
            has_wayland,
            is_nvidia,
            is_vm,
        );
        if !env_override && should_disable {
            std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
        }
        // Bound GStreamer's PulseAudio/PipeWire ring buffer so pause/resume on Linux
        // doesn't drain ~0.5-1s of stale audio before going silent.
        if std::env::var_os("PULSE_LATENCY_MSEC").is_none() {
            std::env::set_var("PULSE_LATENCY_MSEC", "60");
        }
        return LinuxDmabufBootInfo {
            boot_disabled: should_disable,
            env_override,
            auto_reason: auto_reason.map(str::to_string),
        };
    }
    #[cfg(not(target_os = "linux"))]
    {
        LinuxDmabufBootInfo::default()
    }
}

#[cfg(any(target_os = "windows", test))]
fn merge_webview2_browser_args(
    existing: &str,
    extra_flags: &[&str],
    disabled_features: &[&str],
) -> String {
    let mut other_args: Vec<String> = Vec::new();
    let mut features: Vec<String> = Vec::new();

    for token in existing.split_whitespace() {
        if let Some(list) = token.strip_prefix("--disable-features=") {
            for feat in list.split(',') {
                let feat = feat.trim();
                if !feat.is_empty() && !features.iter().any(|f| f == feat) {
                    features.push(feat.to_string());
                }
            }
        } else {
            other_args.push(token.to_string());
        }
    }

    for &feat in disabled_features {
        if !feat.is_empty() && !features.iter().any(|f| f == feat) {
            features.push(feat.to_string());
        }
    }

    for &flag in extra_flags {
        if !flag.is_empty() && !other_args.iter().any(|a| a == flag) {
            other_args.push(flag.to_string());
        }
    }

    if !features.is_empty() {
        other_args.push(format!("--disable-features={}", features.join(",")));
    }

    other_args.join(" ")
}

pub fn init_webview2_env_before_builder() -> bool {
    #[cfg(target_os = "windows")]
    {
        let high_priority_bg = std::env::var_os("APPDATA")
            .map(|appdata| {
                Path::new(&appdata)
                    .join(APP_IDENTIFIER)
                    .join(FLAG_FILE_NAME)
                    .is_file()
            })
            .unwrap_or(false);

        // Disable WebView2's built-in SMTC integration so Windows media controls
        // only show the native SMTC session managed by `win_media.rs`.
        let (extra_flags, disabled_features): (&[&str], &[&str]) = if high_priority_bg {
            (
                &[
                    "--disable-background-timer-throttling",
                    "--disable-backgrounding-occluded-windows",
                    "--disable-renderer-backgrounding",
                ],
                &[
                    "HardwareMediaKeyHandling",
                    "CalculateNativeWinOcclusion",
                    "IntensiveWakeUpThrottling",
                ],
            )
        } else {
            (&[], &["HardwareMediaKeyHandling"])
        };

        let existing = std::env::var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS").unwrap_or_default();
        let merged = merge_webview2_browser_args(&existing, extra_flags, disabled_features);
        std::env::set_var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", merged);
        return high_priority_bg;
    }

    #[cfg(not(target_os = "windows"))]
    {
        false
    }
}

pub fn sync_flag_file(app_data_dir: &Path, enabled: bool) {
    #[cfg(target_os = "windows")]
    {
        let path = app_data_dir.join(FLAG_FILE_NAME);
        if enabled {
            let _ = std::fs::create_dir_all(app_data_dir);
            let _ = std::fs::write(&path, b"1");
        } else {
            let _ = std::fs::remove_file(&path);
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (app_data_dir, enabled);
    }
}

#[cfg(target_os = "windows")]
mod win_priority {
    use std::collections::{HashMap, HashSet};
    use std::ffi::c_void;
    use windows_sys::Win32::Foundation::{CloseHandle, HANDLE, INVALID_HANDLE_VALUE};
    use windows_sys::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
        TH32CS_SNAPPROCESS,
    };
    use windows_sys::Win32::System::Threading::{
        GetCurrentProcess, GetCurrentProcessId, OpenProcess, ProcessPowerThrottling,
        SetPriorityClass, SetProcessInformation, ABOVE_NORMAL_PRIORITY_CLASS,
        NORMAL_PRIORITY_CLASS, PROCESS_POWER_THROTTLING_CURRENT_VERSION,
        PROCESS_POWER_THROTTLING_EXECUTION_SPEED, PROCESS_POWER_THROTTLING_STATE,
        PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SET_INFORMATION,
    };

    unsafe fn apply_to_handle(handle: HANDLE, enabled: bool) {
        let priority_class = if enabled {
            ABOVE_NORMAL_PRIORITY_CLASS
        } else {
            NORMAL_PRIORITY_CLASS
        };
        let _ = SetPriorityClass(handle, priority_class);

        let state = PROCESS_POWER_THROTTLING_STATE {
            Version: PROCESS_POWER_THROTTLING_CURRENT_VERSION,
            ControlMask: if enabled {
                PROCESS_POWER_THROTTLING_EXECUTION_SPEED
            } else {
                0
            },
            StateMask: 0,
        };
        let _ = SetProcessInformation(
            handle,
            ProcessPowerThrottling,
            &state as *const PROCESS_POWER_THROTTLING_STATE as *const c_void,
            std::mem::size_of::<PROCESS_POWER_THROTTLING_STATE>() as u32,
        );
    }

    unsafe fn collect_descendant_pids(root_pid: u32) -> Vec<u32> {
        let snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if snapshot == INVALID_HANDLE_VALUE {
            return Vec::new();
        }

        let mut children_map: HashMap<u32, Vec<u32>> = HashMap::new();
        let mut entry: PROCESSENTRY32W = std::mem::zeroed();
        entry.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;

        if Process32FirstW(snapshot, &mut entry) != 0 {
            loop {
                children_map
                    .entry(entry.th32ParentProcessID)
                    .or_default()
                    .push(entry.th32ProcessID);
                if Process32NextW(snapshot, &mut entry) == 0 {
                    break;
                }
            }
        }
        let _ = CloseHandle(snapshot);

        let mut result = Vec::new();
        let mut visited = HashSet::new();
        let mut stack = vec![root_pid];
        visited.insert(root_pid);

        while let Some(pid) = stack.pop() {
            if let Some(kids) = children_map.get(&pid) {
                for &kid in kids {
                    if visited.insert(kid) {
                        result.push(kid);
                        stack.push(kid);
                    }
                }
            }
        }
        result
    }

    pub fn apply(enabled: bool) {
        unsafe {
            apply_to_handle(GetCurrentProcess(), enabled);
            let root_pid = GetCurrentProcessId();
            let descendants = collect_descendant_pids(root_pid);
            for pid in descendants {
                let handle = OpenProcess(
                    PROCESS_SET_INFORMATION | PROCESS_QUERY_LIMITED_INFORMATION,
                    0,
                    pid,
                );
                if !handle.is_null() {
                    apply_to_handle(handle, enabled);
                    let _ = CloseHandle(handle);
                }
            }
        }
    }
}

pub fn apply_process_priority(enabled: bool) {
    #[cfg(target_os = "windows")]
    win_priority::apply(enabled);
    #[cfg(not(target_os = "windows"))]
    let _ = enabled;
}

pub fn reapply_if_enabled(app: &AppHandle) {
    if let Some(st) = app.try_state::<PriorityState>() {
        if st.is_enabled() {
            apply_process_priority(true);
        }
    }
}

pub fn emit_window_visibility(app: &AppHandle, hidden: bool) {
    if let Some(st) = app.try_state::<PriorityState>() {
        let prev = st.main_hidden.swap(hidden, Ordering::AcqRel);
        if prev != hidden {
            let _ = app.emit("window:visibility", hidden);
            if !hidden && st.is_enabled() {
                apply_process_priority(true);
            }
        }
    } else {
        let _ = app.emit("window:visibility", hidden);
    }
}

pub fn schedule_reapply_for_children(app: &AppHandle) {
    #[cfg(target_os = "windows")]
    {
        let app_handle = app.clone();
        tauri::async_runtime::spawn(async move {
            for delay_ms in [1500u64, 3500u64] {
                tokio::time::sleep(Duration::from_millis(delay_ms)).await;
                let Some(st) = app_handle.try_state::<PriorityState>() else {
                    return;
                };
                if !st.is_enabled() {
                    return;
                }
                apply_process_priority(true);
            }
        });
    }
    #[cfg(not(target_os = "windows"))]
    let _ = app;
}

#[tauri::command]
pub fn get_priority_status(state: tauri::State<'_, PriorityState>) -> PriorityStatusDto {
    state.status()
}

#[tauri::command]
pub fn get_linux_dmabuf_status(state: tauri::State<'_, LinuxDmabufState>) -> LinuxDmabufStatusDto {
    state.status()
}

#[tauri::command]
pub fn set_linux_disable_dmabuf(
    state: tauri::State<'_, LinuxDmabufState>,
    app_state: tauri::State<'_, crate::AppState>,
    disabled: bool,
) -> LinuxDmabufStatusDto {
    state.disabled.store(disabled, Ordering::Release);
    sync_linux_dmabuf_flag_file(&app_state.storage.app_data_dir, disabled);
    state.status()
}

#[tauri::command]
pub fn set_high_priority_background(
    app: AppHandle,
    state: tauri::State<'_, PriorityState>,
    app_state: tauri::State<'_, crate::AppState>,
    enabled: bool,
) -> PriorityStatusDto {
    state.enabled.store(enabled, Ordering::Release);
    sync_flag_file(&app_state.storage.app_data_dir, enabled);
    apply_process_priority(enabled);
    if enabled {
        schedule_reapply_for_children(&app);
        #[cfg(desktop)]
        {
            let app_hud = app.clone();
            tauri::async_runtime::spawn(async move {
                crate::hotkey_hud::prewarm(&app_hud);
            });
        }
    }
    state.status()
}

#[tauri::command]
pub fn relaunch_app(app: AppHandle) {
    #[cfg(desktop)]
    {
        if let Some(tray_state) = app.try_state::<crate::tray::TrayState>() {
            tray_state.allow_exit.store(true, Ordering::SeqCst);
        }
        crate::win_media::shutdown();
        if let Some(rpc) = app.try_state::<crate::discord_rpc::DiscordRpcState>() {
            rpc.shutdown();
        }
        if let Some(hud_win) =
            app.get_webview_window(crate::hotkey_hud::HOTKEY_HUD_WINDOW_LABEL)
        {
            let _ = hud_win.destroy();
        }
        crate::single_instance::release();
    }
    app.restart();
}

#[cfg(test)]
mod tests {
    use super::{merge_webview2_browser_args, resolve_linux_dmabuf_disable};

    #[test]
    fn merge_adds_hardware_media_key_handling_when_empty() {
        assert_eq!(
            merge_webview2_browser_args("", &[], &["HardwareMediaKeyHandling"]),
            "--disable-features=HardwareMediaKeyHandling"
        );
    }

    #[test]
    fn merge_includes_high_priority_flags_and_single_disable_features_switch() {
        let merged = merge_webview2_browser_args(
            "",
            &[
                "--disable-background-timer-throttling",
                "--disable-backgrounding-occluded-windows",
                "--disable-renderer-backgrounding",
            ],
            &[
                "HardwareMediaKeyHandling",
                "CalculateNativeWinOcclusion",
                "IntensiveWakeUpThrottling",
            ],
        );
        assert_eq!(
            merged,
            "--disable-background-timer-throttling --disable-backgrounding-occluded-windows --disable-renderer-backgrounding --disable-features=HardwareMediaKeyHandling,CalculateNativeWinOcclusion,IntensiveWakeUpThrottling"
        );
    }

    #[test]
    fn merge_deduplicates_existing_disable_features_and_preserves_other_flags() {
        let merged = merge_webview2_browser_args(
            "--mute-audio --disable-features=CustomFeature,HardwareMediaKeyHandling",
            &["--disable-renderer-backgrounding"],
            &[
                "HardwareMediaKeyHandling",
                "CalculateNativeWinOcclusion",
                "IntensiveWakeUpThrottling",
            ],
        );
        assert_eq!(
            merged,
            "--mute-audio --disable-renderer-backgrounding --disable-features=CustomFeature,HardwareMediaKeyHandling,CalculateNativeWinOcclusion,IntensiveWakeUpThrottling"
        );
    }

    #[test]
    fn linux_dmabuf_enabled_by_default_on_amd_intel_wayland() {
        assert_eq!(
            resolve_linux_dmabuf_disable(None, None, true, false, false),
            (false, false, None)
        );
    }

    #[test]
    fn linux_dmabuf_auto_disabled_on_nvidia_and_vm_wayland() {
        assert_eq!(
            resolve_linux_dmabuf_disable(None, None, true, true, false),
            (true, false, Some("nvidia"))
        );
        assert_eq!(
            resolve_linux_dmabuf_disable(None, None, true, false, true),
            (true, false, Some("vm"))
        );
    }

    #[test]
    fn linux_dmabuf_not_auto_disabled_on_x11() {
        assert_eq!(
            resolve_linux_dmabuf_disable(None, None, false, true, true),
            (false, false, None)
        );
    }

    #[test]
    fn linux_dmabuf_user_flag_overrides_auto_detection() {
        assert_eq!(
            resolve_linux_dmabuf_disable(None, Some("0"), true, true, true),
            (false, false, None)
        );
        assert_eq!(
            resolve_linux_dmabuf_disable(None, Some("1"), true, false, false),
            (true, false, None)
        );
    }

    #[test]
    fn linux_dmabuf_env_var_overrides_flag_and_auto() {
        assert_eq!(
            resolve_linux_dmabuf_disable(Some("0"), Some("1"), true, true, true),
            (false, true, None)
        );
        assert_eq!(
            resolve_linux_dmabuf_disable(Some("1"), Some("0"), true, false, false),
            (true, true, None)
        );
    }
}
