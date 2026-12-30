use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};

const FLAG_FILE_NAME: &str = "high_priority_bg.flag";
#[cfg(target_os = "windows")]
const APP_IDENTIFIER: &str = "app.genesis.yandexmusic";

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

pub fn init_linux_webkit_env_before_builder() {
    #[cfg(target_os = "linux")]
    {
        if std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_none() {
            let has_wayland = std::env::var_os("WAYLAND_DISPLAY")
                .map(|v| !v.is_empty())
                .unwrap_or(false);
            if has_wayland {
                std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
            }
        }
        // Bound GStreamer's PulseAudio/PipeWire ring buffer so pause/resume on Linux
        // doesn't drain ~0.5-1s of stale audio before going silent.
        if std::env::var_os("PULSE_LATENCY_MSEC").is_none() {
            std::env::set_var("PULSE_LATENCY_MSEC", "60");
        }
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
    use super::merge_webview2_browser_args;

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
}
