use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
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
    #[serde(default)]
    pub monitor: Option<String>,
    #[serde(default)]
    pub force_show: Option<bool>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HotkeyHudShowEvent {
    pub seq: u64,
    pub payload: HotkeyHudPayload,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MonitorInfoDto {
    pub id: String,
    pub name: String,
    pub width: i32,
    pub height: i32,
    pub x: i32,
    pub y: i32,
    pub scale_factor: f64,
    pub is_primary: bool,
}

pub struct HotkeyHudState {
    pub seq: Arc<AtomicU64>,
    pub latest_event: Arc<Mutex<Option<HotkeyHudShowEvent>>>,
    pub last_rect: Arc<Mutex<Option<(i32, i32, i32, i32)>>>,
    pub is_visible: Arc<AtomicBool>,
}

impl Default for HotkeyHudState {
    fn default() -> Self {
        Self {
            seq: Arc::new(AtomicU64::new(0)),
            latest_event: Arc::new(Mutex::new(None)),
            last_rect: Arc::new(Mutex::new(None)),
            is_visible: Arc::new(AtomicBool::new(false)),
        }
    }
}

#[derive(Debug, Clone)]
struct MonitorRect {
    id: String,
    phys_x: i32,
    phys_y: i32,
    phys_width: i32,
    phys_height: i32,
    work_x: i32,
    work_y: i32,
    work_width: i32,
    work_height: i32,
    scale_factor: f64,
    is_primary: bool,
}

#[cfg(desktop)]
fn build_monitor_dtos(monitors: Vec<MonitorRect>) -> Vec<MonitorInfoDto> {
    monitors
        .into_iter()
        .enumerate()
        .map(|(idx, m)| {
            let num = idx + 1;
            let primary_tag = if m.is_primary { " (Основной)" } else { "" };
            MonitorInfoDto {
                id: m.id,
                name: format!("Монитор {num} · {}×{}{primary_tag}", m.phys_width, m.phys_height),
                width: m.phys_width,
                height: m.phys_height,
                x: m.phys_x,
                y: m.phys_y,
                scale_factor: m.scale_factor,
                is_primary: m.is_primary,
            }
        })
        .collect()
}

#[cfg(target_os = "windows")]
mod win32 {
    use super::MonitorRect;
    use tauri::{AppHandle, Manager, WebviewWindow};
    use windows_sys::core::BOOL;
    use windows_sys::Win32::Foundation::{HWND, LPARAM, POINT, RECT};
    use windows_sys::Win32::Graphics::Gdi::{
        EnumDisplayMonitors, GetMonitorInfoW, MonitorFromPoint, MonitorFromWindow, HDC, HMONITOR,
        MONITORINFO, MONITORINFOEXW, MONITOR_DEFAULTTONEAREST,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        GetCursorPos, GetDesktopWindow, GetForegroundWindow, GetShellWindow, GetWindowLongW,
        GetWindowRect, IsWindowVisible, SetWindowLongW, SetWindowPos, ShowWindowAsync,
        GWL_EXSTYLE, HWND_TOPMOST, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOOWNERZORDER, SWP_NOSIZE,
        SWP_NOZORDER, SWP_SHOWWINDOW, SW_HIDE, WS_EX_LAYERED, WS_EX_NOACTIVATE,
        WS_EX_TOOLWINDOW, WS_EX_TRANSPARENT,
    };

    const MONITORINFOF_PRIMARY: u32 = 1;

    fn decode_sz_device(buf: &[u16]) -> String {
        let len = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
        String::from_utf16_lossy(&buf[..len])
    }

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
            let raw_id = decode_sz_device(&info.szDevice);
            let id = if raw_id.is_empty() {
                format!("mon_{}_{}", m.left, m.top)
            } else {
                raw_id
            };

            let cx = (m.left + m.right) / 2;
            let cy = (m.top + m.bottom) / 2;

            let scale = app
                .available_monitors()
                .ok()
                .and_then(|mons| {
                    mons.iter()
                        .find(|mon| {
                            let p = mon.position();
                            p.x == m.left && p.y == m.top
                        })
                        .or_else(|| {
                            mons.iter().find(|mon| {
                                let p = mon.position();
                                let s = mon.size();
                                cx >= p.x
                                    && cx < p.x + s.width as i32
                                    && cy >= p.y
                                    && cy < p.y + s.height as i32
                            })
                        })
                        .map(|mon| mon.scale_factor())
                })
                .unwrap_or(1.0)
                .clamp(1.0, 3.0);

            Some(MonitorRect {
                id,
                phys_x: m.left,
                phys_y: m.top,
                phys_width: (m.right - m.left).max(1),
                phys_height: (m.bottom - m.top).max(1),
                work_x: w.left,
                work_y: w.top,
                work_width: (w.right - w.left).max(1),
                work_height: (w.bottom - w.top).max(1),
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

    pub fn enumerate_monitors(app: &AppHandle) -> Vec<MonitorRect> {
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
        state.list.sort_by(|a, b| {
            b.is_primary
                .cmp(&a.is_primary)
                .then_with(|| a.phys_x.cmp(&b.phys_x))
                .then_with(|| a.phys_y.cmp(&b.phys_y))
        });
        state.list
    }

    fn is_usable_foreground_window(hwnd: HWND) -> bool {
        if hwnd.is_null() {
            return false;
        }
        unsafe {
            if hwnd == GetDesktopWindow() || hwnd == GetShellWindow() {
                return false;
            }
            if IsWindowVisible(hwnd) == 0 {
                return false;
            }
            let mut rect: RECT = std::mem::zeroed();
            if GetWindowRect(hwnd, &mut rect) == 0 {
                return false;
            }
            (rect.right - rect.left) > 0 && (rect.bottom - rect.top) > 0
        }
    }

    pub fn resolve_monitor(app: &AppHandle, pref: Option<&str>) -> Option<MonitorRect> {
        let monitors = enumerate_monitors(app);
        let primary_fallback = || {
            monitors
                .iter()
                .find(|m| m.is_primary)
                .cloned()
                .or_else(|| monitors.first().cloned())
        };

        let trimmed = pref.map(str::trim).filter(|s| !s.is_empty());
        if let Some(target) = trimmed {
            if target == "primary" {
                return primary_fallback();
            }
            if target != "active" {
                if let Some(found) = monitors.iter().find(|m| m.id == target) {
                    return Some(found.clone());
                }
                return primary_fallback();
            }
        }

        unsafe {
            let fg = GetForegroundWindow();
            if is_usable_foreground_window(fg) {
                let hmon = MonitorFromWindow(fg, MONITOR_DEFAULTTONEAREST);
                if !hmon.is_null() {
                    if let Some(info) = hmonitor_to_rect(app, hmon) {
                        return Some(info);
                    }
                }
            }

            let mut pt = POINT { x: 0, y: 0 };
            if GetCursorPos(&mut pt) != 0 {
                let hmon = MonitorFromPoint(pt, MONITOR_DEFAULTTONEAREST);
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

        primary_fallback()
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

    pub fn show_no_activate(
        window: &WebviewWindow,
        x: i32,
        y: i32,
        width: i32,
        height: i32,
        same_rect: bool,
        already_visible: bool,
    ) {
        let win_clone = window.clone();
        let _ = window.run_on_main_thread(move || {
            if let Ok(hwnd_raw) = win_clone.hwnd() {
                let hwnd = hwnd_raw.0 as HWND;
                unsafe {
                    if !same_rect {
                        // First move/resize on the target monitor so Windows updates DPI if crossing displays,
                        // then show topmost without stealing focus.
                        SetWindowPos(
                            hwnd,
                            std::ptr::null_mut(),
                            x,
                            y,
                            width,
                            height,
                            SWP_NOACTIVATE | SWP_NOOWNERZORDER | SWP_NOZORDER,
                        );
                        SetWindowPos(
                            hwnd,
                            HWND_TOPMOST,
                            x,
                            y,
                            width,
                            height,
                            SWP_NOACTIVATE | SWP_SHOWWINDOW | SWP_NOOWNERZORDER,
                        );
                    } else if already_visible {
                        SetWindowPos(
                            hwnd,
                            HWND_TOPMOST,
                            0,
                            0,
                            0,
                            0,
                            SWP_NOACTIVATE | SWP_NOMOVE | SWP_NOSIZE | SWP_NOOWNERZORDER,
                        );
                    } else {
                        SetWindowPos(
                            hwnd,
                            HWND_TOPMOST,
                            0,
                            0,
                            0,
                            0,
                            SWP_NOACTIVATE
                                | SWP_NOMOVE
                                | SWP_NOSIZE
                                | SWP_SHOWWINDOW
                                | SWP_NOOWNERZORDER,
                        );
                    }
                }
            }
        });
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

    pub fn enumerate_monitors(app: &AppHandle) -> Vec<MonitorRect> {
        let primary = app.primary_monitor().ok().flatten();
        let primary_pos = primary.as_ref().map(|m| *m.position());
        let primary_size = primary.as_ref().map(|m| *m.size());

        let mut list: Vec<MonitorRect> = app
            .available_monitors()
            .unwrap_or_default()
            .into_iter()
            .enumerate()
            .map(|(idx, m)| {
                let pos = m.position();
                let size = m.size();
                let is_primary = primary_pos
                    .zip(primary_size)
                    .map(|(pp, ps)| pp.x == pos.x && pp.y == pos.y && ps.width == size.width && ps.height == size.height)
                    .unwrap_or(idx == 0);
                let id = m
                    .name()
                    .map(|n| n.to_string())
                    .filter(|n| !n.is_empty())
                    .unwrap_or_else(|| format!("mon_{}_{}", pos.x, pos.y));
                MonitorRect {
                    id,
                    phys_x: pos.x,
                    phys_y: pos.y,
                    phys_width: size.width as i32,
                    phys_height: size.height as i32,
                    work_x: pos.x,
                    work_y: pos.y,
                    work_width: size.width as i32,
                    work_height: size.height as i32,
                    scale_factor: m.scale_factor(),
                    is_primary,
                }
            })
            .collect();

        list.sort_by(|a, b| {
            b.is_primary
                .cmp(&a.is_primary)
                .then_with(|| a.phys_x.cmp(&b.phys_x))
                .then_with(|| a.phys_y.cmp(&b.phys_y))
        });
        list
    }

    pub fn resolve_monitor(app: &AppHandle, pref: Option<&str>) -> Option<MonitorRect> {
        let monitors = enumerate_monitors(app);
        let trimmed = pref.map(str::trim).filter(|s| !s.is_empty());
        if let Some(target) = trimmed {
            if target != "active" && target != "primary" {
                if let Some(found) = monitors.iter().find(|m| m.id == target) {
                    return Some(found.clone());
                }
            }
        }
        monitors
            .iter()
            .find(|m| m.is_primary)
            .cloned()
            .or_else(|| monitors.into_iter().next())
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
fn get_or_create_overlay_window(app: &AppHandle) -> Result<(tauri::WebviewWindow, bool), String> {
    if let Some(win) = app.get_webview_window(HOTKEY_HUD_WINDOW_LABEL) {
        return Ok((win, false));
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
    {
        let _ = win.set_ignore_cursor_events(true);
        let _ = win.set_always_on_top(true);
    }

    Ok((win, true))
}

#[cfg(desktop)]
pub fn prewarm(app: &AppHandle) {
    if app.get_webview_window(HOTKEY_HUD_WINDOW_LABEL).is_some() {
        return;
    }
    if let Ok((_, created)) = get_or_create_overlay_window(app) {
        if created {
            crate::priority::reapply_if_enabled(app);
            crate::priority::schedule_reapply_for_children(app);
        }
    }
}

#[tauri::command]
pub fn list_monitors(app: AppHandle) -> Vec<MonitorInfoDto> {
    #[cfg(not(desktop))]
    {
        let _ = app;
        Vec::new()
    }

    #[cfg(target_os = "windows")]
    {
        build_monitor_dtos(win32::enumerate_monitors(&app))
    }

    #[cfg(all(desktop, not(target_os = "windows")))]
    {
        build_monitor_dtos(fallback_desktop::enumerate_monitors(&app))
    }
}

#[tauri::command]
pub async fn hotkey_hud_ready(
    state: tauri::State<'_, HotkeyHudState>,
) -> Result<Option<HotkeyHudShowEvent>, String> {
    let guard = state.latest_event.lock().map_err(|e| e.to_string())?;
    Ok(guard.clone())
}

#[cfg(target_os = "linux")]
fn is_pure_wayland() -> bool {
    let has_wayland = std::env::var_os("WAYLAND_DISPLAY")
        .map(|v| !v.is_empty())
        .unwrap_or(false);
    let has_x11 = std::env::var_os("DISPLAY")
        .map(|v| !v.is_empty())
        .unwrap_or(false);
    has_wayland && !has_x11
}

#[cfg(target_os = "linux")]
fn show_wayland_notification(payload: &HotkeyHudPayload) -> bool {
    let mut parts: Vec<String> = Vec::new();
    if let Some(sub) = payload
        .subtitle
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        parts.push(sub.to_string());
    }
    if let Some(badge) = payload
        .badge
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        parts.push(badge.to_string());
    }
    if let Some(p) = payload.progress {
        if p.is_finite() {
            let pct = (p.clamp(0.0, 1.0) * 100.0).round() as i32;
            parts.push(format!("{pct}%"));
        }
    }
    let body = parts.join(" · ");
    let mut cmd = std::process::Command::new("notify-send");
    cmd.args([
        "-a",
        "Genesis",
        "-t",
        "1500",
        "-h",
        "string:x-canonical-private-synchronous:genesis-hotkey-hud",
        &payload.title,
    ]);
    if !body.is_empty() {
        cmd.arg(&body);
    }
    cmd.spawn().is_ok()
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
        if payload.force_show != Some(true) {
            if let Some(main_win) = app.get_webview_window("main") {
                if main_win.is_focused().unwrap_or(false) {
                    return Ok(false);
                }
            }
        }

        #[cfg(target_os = "linux")]
        if is_pure_wayland() && show_wayland_notification(&payload) {
            return Ok(true);
        }

        let target_monitor = {
            #[cfg(target_os = "windows")]
            {
                win32::resolve_monitor(&app, payload.monitor.as_deref())
            }
            #[cfg(not(target_os = "windows"))]
            {
                fallback_desktop::resolve_monitor(&app, payload.monitor.as_deref())
            }
        };

        let Some(mon) = target_monitor else {
            return Ok(false);
        };

        let (win, created) = get_or_create_overlay_window(&app)?;
        if created {
            crate::priority::reapply_if_enabled(&app);
            crate::priority::schedule_reapply_for_children(&app);
        }
        let (x, y, w, h) = compute_hud_rect(&mon, payload.layout.as_deref(), payload.edge.as_deref());

        let seq = state.seq.fetch_add(1, Ordering::SeqCst) + 1;
        let show_event = HotkeyHudShowEvent { seq, payload };

        if let Ok(mut latest) = state.latest_event.lock() {
            *latest = Some(show_event.clone());
        }

        let _ = win.emit("hotkey-hud:show", &show_event);

        let same_rect = if let Ok(mut rect_guard) = state.last_rect.lock() {
            let matches = *rect_guard == Some((x, y, w, h));
            if !matches {
                *rect_guard = Some((x, y, w, h));
            }
            matches
        } else {
            false
        };
        let already_visible = state.is_visible.swap(true, Ordering::AcqRel);

        #[cfg(target_os = "windows")]
        {
            win32::show_no_activate(&win, x, y, w, h, same_rect, already_visible);
        }

        #[cfg(not(target_os = "windows"))]
        {
            if !same_rect {
                let _ = win.set_size(tauri::PhysicalSize::new(w as u32, h as u32));
                let _ = win.set_position(tauri::PhysicalPosition::new(x, y));
            }
            if !already_visible {
                let _ = win.set_always_on_top(true);
                let _ = win.show();
            }
        }

        let seq_arc = state.seq.clone();
        let latest_arc = state.latest_event.clone();
        let visible_arc = state.is_visible.clone();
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
            visible_arc.store(false, Ordering::Release);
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
        state.is_visible.store(false, Ordering::Release);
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
