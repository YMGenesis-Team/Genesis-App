use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use serde::{Deserialize, Serialize};
use tauri::AppHandle;
#[cfg(desktop)]
use tauri::Manager;

#[cfg(desktop)]
const KV_WINDOW_STATE: &str = "window_state";

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedWindowState {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
    pub maximized: bool,
}

#[cfg(desktop)]
#[derive(Default)]
struct WindowStateInner {
    current: Option<SavedWindowState>,
    last_saved: Option<SavedWindowState>,
    generation: u64,
    restoring: bool,
    pending_maximize: bool,
}

pub struct WindowStateManager {
    pub enabled: Arc<AtomicBool>,
    #[cfg(desktop)]
    inner: Arc<Mutex<WindowStateInner>>,
}

impl WindowStateManager {
    pub fn new(enabled: bool) -> Self {
        Self {
            enabled: Arc::new(AtomicBool::new(enabled)),
            #[cfg(desktop)]
            inner: Arc::new(Mutex::new(WindowStateInner::default())),
        }
    }
}

#[cfg(desktop)]
fn rect_visible_on_monitors(
    x: i32,
    y: i32,
    width: u32,
    height: u32,
    monitors: &[tauri::Monitor],
) -> bool {
    let win_left = i64::from(x);
    let win_top = i64::from(y);
    let win_right = win_left + i64::from(width);
    let win_bottom = win_top + i64::from(height);

    for monitor in monitors {
        let pos = monitor.position();
        let size = monitor.size();
        let mon_left = i64::from(pos.x);
        let mon_top = i64::from(pos.y);
        let mon_right = mon_left + i64::from(size.width);
        let mon_bottom = mon_top + i64::from(size.height);

        let overlap_w = (win_right.min(mon_right) - win_left.max(mon_left)).max(0);
        let overlap_h = (win_bottom.min(mon_bottom) - win_top.max(mon_top)).max(0);
        if overlap_w >= 100 && overlap_h >= 60 {
            return true;
        }
    }

    false
}

#[cfg(desktop)]
fn capture_window_state(
    window: &tauri::Window,
    prev: Option<&SavedWindowState>,
) -> Option<SavedWindowState> {
    if window.is_minimized().unwrap_or(false)
        || !window.is_visible().unwrap_or(true)
        || window.is_fullscreen().unwrap_or(false)
    {
        return None;
    }

    if window.is_maximized().unwrap_or(false) {
        return prev.cloned().map(|mut state| {
            state.maximized = true;
            state
        });
    }

    let pos = window.outer_position().ok()?;
    let size = window.inner_size().ok()?;
    if size.width < 320 || size.height < 240 {
        return None;
    }

    Some(SavedWindowState {
        x: pos.x,
        y: pos.y,
        width: size.width,
        height: size.height,
        maximized: false,
    })
}

#[cfg(desktop)]
fn persist_if_changed(app: &AppHandle, manager: &WindowStateManager) {
    let to_save = {
        let Ok(guard) = manager.inner.lock() else {
            return;
        };
        match guard.current.as_ref() {
            Some(cur) if guard.last_saved.as_ref() != Some(cur) => Some(cur.clone()),
            _ => None,
        }
    };

    if let Some(state) = to_save {
        if app
            .state::<crate::AppState>()
            .db
            .set_json(KV_WINDOW_STATE, &state)
            .is_ok()
        {
            if let Ok(mut guard) = manager.inner.lock() {
                guard.last_saved = Some(state);
            }
        }
    }
}

#[cfg(desktop)]
pub fn restore_main_window(app: &AppHandle) {
    let Some(manager) = app.try_state::<WindowStateManager>() else {
        return;
    };
    if !manager.enabled.load(Ordering::Acquire) {
        return;
    }
    let Some(win) = app.get_webview_window("main") else {
        return;
    };

    let Ok(Some(saved)) = app
        .state::<crate::AppState>()
        .db
        .get_json::<SavedWindowState>(KV_WINDOW_STATE)
    else {
        return;
    };

    if let Ok(mut guard) = manager.inner.lock() {
        guard.restoring = true;
        guard.current = Some(saved.clone());
        guard.last_saved = Some(saved.clone());
    }

    let scale = win.scale_factor().unwrap_or(1.0).max(0.5);
    let min_w = (920.0 * scale).round() as u32;
    let min_h = (620.0 * scale).round() as u32;
    let mut w = saved.width.max(min_w);
    let mut h = saved.height.max(min_h);

    let monitors = win.available_monitors().unwrap_or_default();
    if rect_visible_on_monitors(saved.x, saved.y, w, h, &monitors) {
        let _ = win.set_size(tauri::PhysicalSize::new(w, h));
        let _ = win.set_position(tauri::PhysicalPosition::new(saved.x, saved.y));
    } else {
        if let Ok(Some(primary)) = win.primary_monitor() {
            let mon_size = primary.size();
            if mon_size.width > 0 {
                w = w.min(mon_size.width).max(min_w.min(mon_size.width));
            }
            if mon_size.height > 0 {
                h = h.min(mon_size.height).max(min_h.min(mon_size.height));
            }
        }
        let _ = win.set_size(tauri::PhysicalSize::new(w, h));
        let _ = win.center();
    }

    if saved.maximized {
        let launched_minimized = std::env::args().any(|a| a == "--minimized");
        let is_visible = win.is_visible().unwrap_or(true);
        if launched_minimized || !is_visible {
            if let Ok(mut guard) = manager.inner.lock() {
                guard.pending_maximize = true;
            }
        } else {
            let _ = win.maximize();
        }
    }

    let app_for_timer = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(std::time::Duration::from_millis(350)).await;
        if let Some(mgr) = app_for_timer.try_state::<WindowStateManager>() {
            if let Ok(mut guard) = mgr.inner.lock() {
                guard.restoring = false;
            }
        }
    });
}

#[cfg(not(desktop))]
pub fn restore_main_window(_app: &AppHandle) {}

#[cfg(desktop)]
pub fn apply_pending_maximize(win: &tauri::WebviewWindow) {
    let app = win.app_handle();
    let Some(manager) = app.try_state::<WindowStateManager>() else {
        return;
    };
    let should_maximize = manager
        .inner
        .lock()
        .map(|mut guard| std::mem::take(&mut guard.pending_maximize))
        .unwrap_or(false);
    if should_maximize {
        let _ = win.maximize();
    }
}

#[cfg(not(desktop))]
pub fn apply_pending_maximize(_win: &tauri::WebviewWindow) {}

#[cfg(desktop)]
pub fn on_window_moved_or_resized(window: &tauri::Window) {
    let app = window.app_handle();
    let Some(manager) = app.try_state::<WindowStateManager>() else {
        return;
    };
    if !manager.enabled.load(Ordering::Acquire) {
        return;
    }

    let gen = {
        let Ok(mut guard) = manager.inner.lock() else {
            return;
        };
        if guard.restoring {
            return;
        }
        let Some(next) = capture_window_state(window, guard.current.as_ref()) else {
            return;
        };
        if guard.current.as_ref() == Some(&next) {
            return;
        }
        guard.current = Some(next);
        guard.generation = guard.generation.wrapping_add(1);
        guard.generation
    };

    let app_for_save = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(std::time::Duration::from_millis(350)).await;
        let Some(mgr) = app_for_save.try_state::<WindowStateManager>() else {
            return;
        };
        if !mgr.enabled.load(Ordering::Acquire) {
            return;
        }
        let is_latest = mgr
            .inner
            .lock()
            .map(|guard| guard.generation == gen)
            .unwrap_or(false);
        if is_latest {
            persist_if_changed(&app_for_save, &mgr);
        }
    });
}

#[cfg(not(desktop))]
pub fn on_window_moved_or_resized(_window: &tauri::Window) {}

#[cfg(desktop)]
pub fn save_now(window: &tauri::Window) {
    let app = window.app_handle();
    let Some(manager) = app.try_state::<WindowStateManager>() else {
        return;
    };
    if !manager.enabled.load(Ordering::Acquire) {
        return;
    }

    if let Ok(mut guard) = manager.inner.lock() {
        if !guard.restoring {
            if let Some(next) = capture_window_state(window, guard.current.as_ref()) {
                guard.current = Some(next);
            }
        }
    }

    persist_if_changed(app, &manager);
}

#[cfg(not(desktop))]
pub fn save_now(_window: &tauri::Window) {}

#[cfg(desktop)]
pub fn flush_on_exit(app: &AppHandle) {
    let Some(manager) = app.try_state::<WindowStateManager>() else {
        return;
    };
    if !manager.enabled.load(Ordering::Acquire) {
        return;
    }

    if let Some(win) = app.get_webview_window("main") {
        let base_win = win.as_ref().window();
        if let Ok(mut guard) = manager.inner.lock() {
            if !guard.restoring {
                if let Some(next) = capture_window_state(&base_win, guard.current.as_ref()) {
                    guard.current = Some(next);
                }
            }
        }
    }

    persist_if_changed(app, &manager);
}

#[cfg(not(desktop))]
pub fn flush_on_exit(_app: &AppHandle) {}

#[cfg(desktop)]
#[tauri::command]
pub fn set_remember_window_state(app: AppHandle, enabled: bool) {
    if let Some(manager) = app.try_state::<WindowStateManager>() {
        manager.enabled.store(enabled, Ordering::Release);
        if enabled {
            flush_on_exit(&app);
        }
    }
}

#[cfg(not(desktop))]
#[tauri::command]
pub fn set_remember_window_state(_app: AppHandle, _enabled: bool) {}
