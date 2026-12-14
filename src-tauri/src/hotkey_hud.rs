use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};

pub const HOTKEY_HUD_WINDOW_LABEL: &str = "hotkey-hud";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HotkeyHudPayload {
    pub kind: String,
    pub title: String,
    pub subtitle: Option<String>,
    pub badge: Option<String>,
    pub progress: Option<f64>,
    pub cover_url: Option<String>,
    pub accent_rgb: Option<String>,
    pub theme: Option<String>,
    #[serde(default)]
    pub layout: Option<String>,
    #[serde(default)]
    pub edge: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HotkeyHudShowEvent {
    pub seq: u64,
    pub payload: HotkeyHudPayload,
}

pub struct HotkeyHudState {
    pub seq: Arc<AtomicU64>,
    pub latest_event: Arc<Mutex<Option<HotkeyHudShowEvent>>>,
}

impl Default for HotkeyHudState {
    fn default() -> Self {
        Self {
            seq: Arc::new(AtomicU64::new(0)),
            latest_event: Arc::new(Mutex::new(None)),
        }
    }
}

#[derive(Debug, Clone)]
struct MonitorRect {
    work_x: i32,
    work_y: i32,
    work_width: i32,
    work_height: i32,
    scale_factor: f64,
    is_primary: bool,
}

#[cfg(target_os = "windows")]
mod win32 {
    use super::MonitorRect;
    use tauri::{AppHandle, Manager, WebviewWindow};
    use windows_sys::core::BOOL;
    use windows_sys::Win32::Foundation::{HWND, LPARAM, RECT};
    use windows_sys::Win32::Graphics::Gdi::{
        EnumDisplayMonitors, GetMonitorInfoW, MonitorFromWindow, HDC, HMONITOR, MONITORINFO,
        MONITORINFOEXW, MONITOR_DEFAULTTONEAREST,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        GetForegroundWindow, GetWindowLongW, SetWindowLongW, SetWindowPos, ShowWindowAsync,
        GWL_EXSTYLE, HWND_TOPMOST, SWP_ASYNCWINDOWPOS, SWP_NOACTIVATE, SWP_NOOWNERZORDER,
        SWP_SHOWWINDOW, SW_HIDE, WS_EX_LAYERED, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW,
        WS_EX_TRANSPARENT,
    };

    const MONITORINFOF_PRIMARY: u32 = 1;

    fn hmonitor_to_rect(app: &AppHandle, hmon: HMONITOR) -> Option<MonitorRect> {
        unsafe {
            let mut info: MONITORINFOEXW = std::mem::zeroed();
            info.monitorInfo.cbSize = std::mem::size_of::<MONITORINFOEXW>() as u32;
            if GetMonitorInfoW(hmon, &mut info as *mut MONITORINFOEXW as *mut MONITORINFO) == 0 {
                return None;
            }
            let w = info.monitorInfo.rcWork;
            let m = info.monitorInfo.rcMonitor;
            let is_primary = (info.monitorInfo.dwFlags & MONITORINFOF_PRIMARY) != 0;

            let scale = app
                .available_monitors()
                .ok()
                .and_then(|mons| {
                    mons.into_iter().find(|mon| {
                        let p = mon.position();
                        p.x == m.left && p.y == m.top
                    })
                })
                .map(|mon| mon.scale_factor())
                .unwrap_or(1.0)
                .clamp(1.0, 3.0);

            Some(MonitorRect {
                work_x: w.left,
                work_y: w.top,
                work_width: w.right - w.left,
                work_height: w.bottom - w.top,
                scale_factor: scale,
                is_primary,
            })
        }
    }

    struct EnumState<'a> {
        app: &'a AppHandle,
        list: Vec<MonitorRect>,
    }

    unsafe extern "system" fn enum_proc(
        hmon: HMONITOR,
        _hdc: HDC,
        _rect: *mut RECT,
        data: LPARAM,
    ) -> BOOL {
        let state = &mut *(data as *mut EnumState<'_>);
        if let Some(info) = hmonitor_to_rect(state.app, hmon) {
            state.list.push(info);
        }
        1
    }

    pub fn resolve_active_monitor(app: &AppHandle) -> Option<MonitorRect> {
        unsafe {
            let fg = GetForegroundWindow();
            if !fg.is_null() {
                let hmon = MonitorFromWindow(fg, MONITOR_DEFAULTTONEAREST);
                if !hmon.is_null() {
                    if let Some(info) = hmonitor_to_rect(app, hmon) {
                        return Some(info);
                    }
                }
            }
        }
        if let Some(main_win) = app.get_webview_window("main") {
            if let Ok(hwnd_raw) = main_win.hwnd() {
                let hmon = unsafe {
                    MonitorFromWindow(hwnd_raw.0 as HWND, MONITOR_DEFAULTTONEAREST)
                };
                if !hmon.is_null() {
                    if let Some(info) = hmonitor_to_rect(app, hmon) {
                        return Some(info);
                    }
                }
            }
        }
        let mut state = EnumState {
            app,
            list: Vec::new(),
        };
        unsafe {
            EnumDisplayMonitors(
                std::ptr::null_mut(),
                std::ptr::null(),
                Some(enum_proc),
                &mut state as *mut EnumState<'_> as LPARAM,
            );
        }
        state
            .list
            .iter()
            .find(|m| m.is_primary)
            .cloned()
            .or_else(|| state.list.into_iter().next())
    }

    pub fn apply_overlay_styles(window: &WebviewWindow) {
        let win_clone = window.clone();
        let _ = window.run_on_main_thread(move || {
            let _ = win_clone.set_ignore_cursor_events(true);
            if let Ok(hwnd_raw) = win_clone.hwnd() {
                let hwnd = hwnd_raw.0 as HWND;
                unsafe {
                    let mut ex = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
                    ex |= WS_EX_NOACTIVATE
                        | WS_EX_TOOLWINDOW
                        | WS_EX_TRANSPARENT
                        | WS_EX_LAYERED;
                    SetWindowLongW(hwnd, GWL_EXSTYLE, ex as i32);
                }
            }
        });
    }

    pub fn show_no_activate(window: &WebviewWindow, x: i32, y: i32, width: i32, height: i32) {
        if let Ok(hwnd_raw) = window.hwnd() {
            let hwnd = hwnd_raw.0 as HWND;
            unsafe {
                SetWindowPos(
                    hwnd,
                    HWND_TOPMOST,
                    x,
                    y,
                    width,
                    height,
                    SWP_NOACTIVATE | SWP_SHOWWINDOW | SWP_NOOWNERZORDER | SWP_ASYNCWINDOWPOS,
                );
            }
        }
    }

    pub fn hide_window(window: &WebviewWindow) {
        if let Ok(hwnd_raw) = window.hwnd() {
            let hwnd = hwnd_raw.0 as HWND;
            unsafe {
                ShowWindowAsync(hwnd, SW_HIDE);
            }
        } else {
            let _ = window.hide();
        }
    }
}

#[cfg(all(desktop, not(target_os = "windows")))]
mod fallback_desktop {
    use super::MonitorRect;
    use tauri::AppHandle;

    pub fn resolve_active_monitor(app: &AppHandle) -> Option<MonitorRect> {
        let m = app
            .primary_monitor()
            .ok()
            .flatten()
            .or_else(|| app.available_monitors().ok().and_then(|v| v.into_iter().next()))?;
        let pos = m.position();
        let size = m.size();
        Some(MonitorRect {
            work_x: pos.x,
            work_y: pos.y,
            work_width: size.width as i32,
            work_height: size.height as i32,
            scale_factor: m.scale_factor(),
            is_primary: true,
        })
    }
}

#[cfg(desktop)]
fn compute_hud_rect(
    mon: &MonitorRect,
    layout: Option<&str>,
    edge: Option<&str>,
) -> (i32, i32, i32, i32) {
    let scale = mon.scale_factor.clamp(1.0, 3.0);

    if layout == Some("edge_vertical") {
        let logical_w = 104.0;
        let logical_h = 300.0;
        let w = (logical_w * scale).round() as i32;
        let h = (logical_h * scale).round() as i32;
        let margin = (12.0 * scale).round() as i32;
        let y = mon.work_y + (mon.work_height - h) / 2;
        let x = if edge == Some("left") {
            mon.work_x + margin
        } else {
            mon.work_x + mon.work_width - w - margin
        };
        return (x, y, w, h);
    }

    let logical_w = 348.0;
    let logical_h = 96.0;

    let w = (logical_w * scale).round() as i32;
    let h = (logical_h * scale).round() as i32;
    let x = mon.work_x + (mon.work_width - w) / 2;
    let y = mon.work_y + (mon.work_height - h) / 2;

    (x, y, w, h)
}

#[cfg(desktop)]
fn get_or_create_overlay_window(app: &AppHandle) -> Result<tauri::WebviewWindow, String> {
    if let Some(win) = app.get_webview_window(HOTKEY_HUD_WINDOW_LABEL) {
        #[cfg(target_os = "windows")]
        win32::apply_overlay_styles(&win);
        #[cfg(not(target_os = "windows"))]
        {
            let _ = win.set_ignore_cursor_events(true);
            let _ = win.set_always_on_top(true);
        }
        return Ok(win);
    }

    let win = tauri::WebviewWindowBuilder::new(
        app,
        HOTKEY_HUD_WINDOW_LABEL,
        tauri::WebviewUrl::App("index.html?window=hotkey-hud".into()),
    )
    .title("Genesis Hotkey HUD")
    .inner_size(348.0, 96.0)
    .transparent(true)
    .decorations(false)
    .shadow(false)
    .always_on_top(true)
    .skip_taskbar(true)
    .resizable(false)
    .focused(false)
    .visible(false)
    .build()
    .map_err(|e| format!("Не удалось создать окно HUD: {e}"))?;

    #[cfg(target_os = "windows")]
    win32::apply_overlay_styles(&win);

    #[cfg(not(target_os = "windows"))]
    let _ = win.set_ignore_cursor_events(true);

    Ok(win)
}

#[tauri::command]
pub async fn hotkey_hud_ready(
    state: tauri::State<'_, HotkeyHudState>,
) -> Result<Option<HotkeyHudShowEvent>, String> {
    let guard = state.latest_event.lock().map_err(|e| e.to_string())?;
    Ok(guard.clone())
}

#[tauri::command]
pub async fn show_global_hotkey_hud(
    app: AppHandle,
    state: tauri::State<'_, HotkeyHudState>,
    payload: HotkeyHudPayload,
) -> Result<bool, String> {
    #[cfg(not(desktop))]
    {
        let _ = (app, state, payload);
        return Ok(false);
    }

    #[cfg(desktop)]
    {
        if let Some(main_win) = app.get_webview_window("main") {
            if main_win.is_focused().unwrap_or(false) {
                return Ok(false);
            }
        }

        let target_monitor = {
            #[cfg(target_os = "windows")]
            {
                win32::resolve_active_monitor(&app)
            }
            #[cfg(not(target_os = "windows"))]
            {
                fallback_desktop::resolve_active_monitor(&app)
            }
        };

        let Some(mon) = target_monitor else {
            return Ok(false);
        };

        let win = get_or_create_overlay_window(&app)?;
        let (x, y, w, h) = compute_hud_rect(&mon, payload.layout.as_deref(), payload.edge.as_deref());

        let seq = state.seq.fetch_add(1, Ordering::SeqCst) + 1;
        let show_event = HotkeyHudShowEvent { seq, payload };

        if let Ok(mut latest) = state.latest_event.lock() {
            *latest = Some(show_event.clone());
        }

        let _ = win.emit("hotkey-hud:show", &show_event);

        #[cfg(target_os = "windows")]
        {
            win32::show_no_activate(&win, x, y, w, h);
        }

        #[cfg(not(target_os = "windows"))]
        {
            let _ = win.set_size(tauri::PhysicalSize::new(w as u32, h as u32));
            let _ = win.set_position(tauri::PhysicalPosition::new(x, y));
            let _ = win.set_always_on_top(true);
            let _ = win.show();
        }

        let seq_arc = state.seq.clone();
        let latest_arc = state.latest_event.clone();
        let app_handle = app.clone();
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(Duration::from_millis(1500)).await;
            if seq_arc.load(Ordering::SeqCst) != seq {
                return;
            }
            if let Some(hud_win) = app_handle.get_webview_window(HOTKEY_HUD_WINDOW_LABEL) {
                let _ = hud_win.emit("hotkey-hud:hide", seq);
            }
            tokio::time::sleep(Duration::from_millis(240)).await;
            if seq_arc.load(Ordering::SeqCst) != seq {
                return;
            }
            if let Ok(mut latest) = latest_arc.lock() {
                if latest.as_ref().map(|e| e.seq) == Some(seq) {
                    *latest = None;
                }
            }
            if let Some(hud_win) = app_handle.get_webview_window(HOTKEY_HUD_WINDOW_LABEL) {
                #[cfg(target_os = "windows")]
                win32::hide_window(&hud_win);
                #[cfg(not(target_os = "windows"))]
                let _ = hud_win.hide();
            }
        });

        Ok(true)
    }
}

#[tauri::command]
pub async fn hide_global_hotkey_hud(
    app: AppHandle,
    state: tauri::State<'_, HotkeyHudState>,
) -> Result<(), String> {
    #[cfg(desktop)]
    {
        state.seq.fetch_add(1, Ordering::SeqCst);
        if let Ok(mut latest) = state.latest_event.lock() {
            *latest = None;
        }
        if let Some(win) = app.get_webview_window(HOTKEY_HUD_WINDOW_LABEL) {
            #[cfg(target_os = "windows")]
            win32::hide_window(&win);
            #[cfg(not(target_os = "windows"))]
            let _ = win.hide();
        }
    }
    #[cfg(not(desktop))]
    {
        let _ = (app, state);
    }
    Ok(())
}
