use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};

#[cfg(desktop)]
pub struct TrayMenuItems {
    pub play_pause: tauri::menu::MenuItem<tauri::Wry>,
    pub next: tauri::menu::MenuItem<tauri::Wry>,
    pub prev: tauri::menu::MenuItem<tauri::Wry>,
    pub like: tauri::menu::MenuItem<tauri::Wry>,
    pub show: tauri::menu::MenuItem<tauri::Wry>,
    pub quit: tauri::menu::MenuItem<tauri::Wry>,
}

pub struct TrayLabels<'a> {
    pub play_pause: &'a str,
    pub next: &'a str,
    pub prev: &'a str,
    pub like: &'a str,
    pub show: &'a str,
    pub quit: &'a str,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AutostartStatusDto {
    pub enabled: bool,
    pub minimized: bool,
}

pub struct TrayState {
    pub close_to_tray: Arc<AtomicBool>,
    pub allow_exit: Arc<AtomicBool>,
    #[cfg(desktop)]
    pub menu_items: Mutex<Option<TrayMenuItems>>,
}

impl Default for TrayState {
    fn default() -> Self {
        Self {
            close_to_tray: Arc::new(AtomicBool::new(true)),
            allow_exit: Arc::new(AtomicBool::new(false)),
            #[cfg(desktop)]
            menu_items: Mutex::new(None),
        }
    }
}

#[cfg(desktop)]
pub fn init(app: &AppHandle) -> Result<(), String> {
    use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
    use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};

    let play_pause = MenuItem::with_id(app, "tray-play-pause", "Пауза / Играть", true, None::<&str>)
        .map_err(|e| e.to_string())?;
    let next = MenuItem::with_id(app, "tray-next", "Следующий трек", true, None::<&str>)
        .map_err(|e| e.to_string())?;
    let prev = MenuItem::with_id(app, "tray-prev", "Предыдущий трек", true, None::<&str>)
        .map_err(|e| e.to_string())?;
    let like = MenuItem::with_id(app, "tray-like", "Мне нравится", true, None::<&str>)
        .map_err(|e| e.to_string())?;
    let sep = PredefinedMenuItem::separator(app).map_err(|e| e.to_string())?;
    let show = MenuItem::with_id(app, "tray-show", "Открыть Genesis", true, None::<&str>)
        .map_err(|e| e.to_string())?;
    let quit = MenuItem::with_id(app, "tray-quit", "Выход", true, None::<&str>)
        .map_err(|e| e.to_string())?;

    let menu = Menu::with_items(app, &[&play_pause, &next, &prev, &like, &sep, &show, &quit])
        .map_err(|e| e.to_string())?;

    if let Some(tray_state) = app.try_state::<TrayState>() {
        if let Ok(mut guard) = tray_state.menu_items.lock() {
            *guard = Some(TrayMenuItems {
                play_pause: play_pause.clone(),
                next: next.clone(),
                prev: prev.clone(),
                like: like.clone(),
                show: show.clone(),
                quit: quit.clone(),
            });
        }
    }

    let mut builder = TrayIconBuilder::with_id("genesis-tray")
        .menu(&menu)
        .tooltip("Genesis")
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "tray-play-pause" => {
                let _ = app.emit("tray:action", "play_pause");
            }
            "tray-next" => {
                let _ = app.emit("tray:action", "next");
            }
            "tray-prev" => {
                let _ = app.emit("tray:action", "prev");
            }
            "tray-like" => {
                let _ = app.emit("tray:action", "like");
            }
            "tray-show" => {
                reveal_main_window(app);
            }
            "tray-quit" => {
                crate::window_state::flush_on_exit(app);
                let state = app.state::<TrayState>();
                state.allow_exit.store(true, Ordering::SeqCst);
                app.state::<crate::AppState>()
                    .updater
                    .try_apply_on_exit(app);
                crate::win_media::shutdown();
                if let Some(hud_win) =
                    app.get_webview_window(crate::hotkey_hud::HOTKEY_HUD_WINDOW_LABEL)
                {
                    let _ = hud_win.destroy();
                }
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                reveal_main_window(tray.app_handle());
            }
        });

    if let Ok(tray_img) = tauri::image::Image::from_bytes(include_bytes!("../icons/tray-icon.png")) {
        builder = builder.icon(tray_img);
    } else if let Some(icon) = app.default_window_icon().cloned() {
        builder = builder.icon(icon);
    }

    builder.build(app).map_err(|e| e.to_string())?;

    // If launched with --minimized (from Windows autostart), hide main window into tray
    if std::env::args().any(|a| a == "--minimized") {
        if let Some(win) = app.get_webview_window("main") {
            let _ = win.hide();
            crate::priority::emit_window_visibility(app, true);
        }
    }

    Ok(())
}

#[cfg(desktop)]
pub fn reveal_main_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.show();
        let _ = win.unminimize();
        crate::window_state::apply_pending_maximize(&win);
        let _ = win.set_focus();
        crate::priority::emit_window_visibility(app, false);
    }
}

#[cfg(desktop)]
pub fn update_labels(app: &AppHandle, labels: &TrayLabels<'_>) {
    if let Some(tray_state) = app.try_state::<TrayState>() {
        if let Ok(guard) = tray_state.menu_items.lock() {
            if let Some(items) = guard.as_ref() {
                let _ = items.play_pause.set_text(labels.play_pause);
                let _ = items.next.set_text(labels.next);
                let _ = items.prev.set_text(labels.prev);
                let _ = items.like.set_text(labels.like);
                let _ = items.show.set_text(labels.show);
                let _ = items.quit.set_text(labels.quit);
            }
        }
    }
}

#[cfg(not(desktop))]
pub fn update_labels(_app: &AppHandle, _labels: &TrayLabels<'_>) {}

#[cfg(not(desktop))]
pub fn init(_app: &AppHandle) -> Result<(), String> {
    Ok(())
}

#[cfg(target_os = "windows")]
mod win_autostart {
    use super::AutostartStatusDto;
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::System::Registry::{
        RegCloseKey, RegDeleteValueW, RegOpenKeyExW, RegQueryValueExW, RegSetValueExW,
        HKEY, HKEY_CURRENT_USER, KEY_READ, KEY_WRITE, REG_SZ,
    };

    const RUN_SUBKEY: &str = "Software\\Microsoft\\Windows\\CurrentVersion\\Run";
    const VALUE_NAME: &str = "YandexMusicGenesis";

    fn to_wide(s: &str) -> Vec<u16> {
        OsStr::new(s)
            .encode_wide()
            .chain(std::iter::once(0))
            .collect()
    }

    pub fn get_status() -> AutostartStatusDto {
        unsafe {
            let subkey = to_wide(RUN_SUBKEY);
            let name = to_wide(VALUE_NAME);
            let mut hkey: HKEY = std::ptr::null_mut();
            if RegOpenKeyExW(HKEY_CURRENT_USER, subkey.as_ptr(), 0, KEY_READ, &mut hkey) != 0 {
                return AutostartStatusDto {
                    enabled: false,
                    minimized: false,
                };
            }
            let mut buf = vec![0u16; 512];
            let mut byte_len: u32 = (buf.len() * 2) as u32;
            let mut kind: u32 = 0;
            let res = RegQueryValueExW(
                hkey,
                name.as_ptr(),
                std::ptr::null_mut(),
                &mut kind,
                buf.as_mut_ptr() as *mut u8,
                &mut byte_len,
            );
            RegCloseKey(hkey);
            if res != 0 {
                return AutostartStatusDto {
                    enabled: false,
                    minimized: false,
                };
            }
            let u16_len = (byte_len as usize / 2).min(buf.len());
            let trimmed = buf[..u16_len]
                .iter()
                .position(|&c| c == 0)
                .map(|p| &buf[..p])
                .unwrap_or(&buf[..u16_len]);
            let cmd = String::from_utf16_lossy(trimmed);
            AutostartStatusDto {
                enabled: !cmd.trim().is_empty(),
                minimized: cmd.contains("--minimized"),
            }
        }
    }

    pub fn set_status(enabled: bool, minimized: bool) -> Result<AutostartStatusDto, String> {
        unsafe {
            let subkey = to_wide(RUN_SUBKEY);
            let name = to_wide(VALUE_NAME);
            let mut hkey: HKEY = std::ptr::null_mut();
            let open_res =
                RegOpenKeyExW(HKEY_CURRENT_USER, subkey.as_ptr(), 0, KEY_WRITE, &mut hkey);
            if open_res != 0 {
                return Err(format!("Не удалось открыть реестр автозапуска (код {open_res})"));
            }

            if !enabled {
                let _ = RegDeleteValueW(hkey, name.as_ptr());
                RegCloseKey(hkey);
                return Ok(AutostartStatusDto {
                    enabled: false,
                    minimized,
                });
            }

            let exe = std::env::current_exe()
                .map_err(|e| format!("Не удалось определить путь к exe: {e}"))?;
            let cmd = if minimized {
                format!("\"{}\" --minimized", exe.display())
            } else {
                format!("\"{}\"", exe.display())
            };
            let wide_cmd = to_wide(&cmd);
            let set_res = RegSetValueExW(
                hkey,
                name.as_ptr(),
                0,
                REG_SZ,
                wide_cmd.as_ptr() as *const u8,
                (wide_cmd.len() * 2) as u32,
            );
            RegCloseKey(hkey);
            if set_res != 0 {
                return Err(format!("Не удалось записать автозапуск (код {set_res})"));
            }
            Ok(AutostartStatusDto { enabled, minimized })
        }
    }
}

#[cfg(target_os = "linux")]
mod linux_autostart {
    use super::AutostartStatusDto;
    use std::path::PathBuf;

    const DESKTOP_FILE_NAME: &str = "app.genesis.yandexmusic.desktop";

    fn autostart_path() -> Option<PathBuf> {
        let base = std::env::var_os("XDG_CONFIG_HOME")
            .map(PathBuf::from)
            .or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".config")))?;
        Some(base.join("autostart").join(DESKTOP_FILE_NAME))
    }

    fn resolve_exec_path() -> Result<String, String> {
        if let Ok(appimage) = std::env::var("APPIMAGE") {
            let trimmed = appimage.trim();
            if !trimmed.is_empty() {
                return Ok(trimmed.to_string());
            }
        }
        let exe = std::env::current_exe()
            .map_err(|e| format!("Не удалось определить путь к исполняемому файлу: {e}"))?;
        Ok(exe.display().to_string())
    }

    pub fn get_status() -> AutostartStatusDto {
        let Some(path) = autostart_path() else {
            return AutostartStatusDto {
                enabled: false,
                minimized: false,
            };
        };
        let Ok(content) = std::fs::read_to_string(&path) else {
            return AutostartStatusDto {
                enabled: false,
                minimized: false,
            };
        };
        let hidden = content.lines().any(|line| {
            let t = line.trim();
            t.eq_ignore_ascii_case("Hidden=true")
        });
        if hidden {
            return AutostartStatusDto {
                enabled: false,
                minimized: false,
            };
        }
        let exec_line = content
            .lines()
            .find(|line| line.trim_start().starts_with("Exec="))
            .unwrap_or("");
        AutostartStatusDto {
            enabled: !exec_line.trim().is_empty(),
            minimized: exec_line.contains("--minimized"),
        }
    }

    pub fn set_status(enabled: bool, minimized: bool) -> Result<AutostartStatusDto, String> {
        let path = autostart_path()
            .ok_or_else(|| "Не удалось определить каталог автозапуска XDG".to_string())?;

        if !enabled {
            if let Err(err) = std::fs::remove_file(&path) {
                if err.kind() != std::io::ErrorKind::NotFound {
                    return Err(format!("Не удалось удалить файл автозапуска: {err}"));
                }
            }
            return Ok(AutostartStatusDto {
                enabled: false,
                minimized,
            });
        }

        let exec_path = resolve_exec_path()?;
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)
                .map_err(|e| format!("Не удалось создать каталог автозапуска: {e}"))?;
        }
        let exec_line = if minimized {
            format!("\"{exec_path}\" --minimized")
        } else {
            format!("\"{exec_path}\"")
        };
        let content = format!(
            "[Desktop Entry]\n\
             Type=Application\n\
             Name=Genesis\n\
             Exec={exec_line}\n\
             Terminal=false\n\
             X-GNOME-Autostart-enabled=true\n"
        );
        std::fs::write(&path, content)
            .map_err(|e| format!("Не удалось записать файл автозапуска: {e}"))?;
        Ok(AutostartStatusDto { enabled, minimized })
    }
}

#[tauri::command]
pub async fn set_tray_behavior(
    state: tauri::State<'_, TrayState>,
    close_to_tray: bool,
) -> Result<(), String> {
    state.close_to_tray.store(close_to_tray, Ordering::SeqCst);
    Ok(())
}

#[tauri::command]
pub async fn get_autostart_status() -> Result<AutostartStatusDto, String> {
    #[cfg(target_os = "windows")]
    {
        Ok(win_autostart::get_status())
    }
    #[cfg(target_os = "linux")]
    {
        Ok(linux_autostart::get_status())
    }
    #[cfg(not(any(target_os = "windows", target_os = "linux")))]
    {
        Ok(AutostartStatusDto {
            enabled: false,
            minimized: false,
        })
    }
}

#[tauri::command]
pub async fn set_autostart_status(
    enabled: bool,
    minimized: bool,
) -> Result<AutostartStatusDto, String> {
    #[cfg(target_os = "windows")]
    {
        win_autostart::set_status(enabled, minimized)
    }
    #[cfg(target_os = "linux")]
    {
        linux_autostart::set_status(enabled, minimized)
    }
    #[cfg(not(any(target_os = "windows", target_os = "linux")))]
    {
        Ok(AutostartStatusDto { enabled, minimized })
    }
}
