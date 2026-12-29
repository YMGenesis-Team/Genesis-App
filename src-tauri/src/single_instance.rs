#[cfg(windows)]
mod imp {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use std::path::PathBuf;
    use std::ptr::null;
    use std::sync::atomic::{AtomicIsize, Ordering};

    use tauri::Emitter;
    use windows_sys::Win32::Foundation::{CloseHandle, GetLastError, ERROR_ALREADY_EXISTS, HANDLE, WAIT_OBJECT_0};
    use windows_sys::Win32::System::Registry::{
        RegCloseKey, RegCreateKeyExW, RegSetValueExW, HKEY, HKEY_CURRENT_USER, KEY_WRITE,
        REG_SZ,
    };
    use windows_sys::Win32::System::Threading::{
        CreateEventW, CreateMutexW, OpenEventW, ReleaseMutex, SetEvent, WaitForSingleObject,
        EVENT_MODIFY_STATE, INFINITE,
    };

    const MUTEX_NAME: &str = "Local\\app.genesis.yandexmusic.single_instance";
    const EVENT_NAME: &str = "Local\\app.genesis.yandexmusic.reveal";

    static MUTEX_HANDLE: AtomicIsize = AtomicIsize::new(0);

    fn to_wide(s: &str) -> Vec<u16> {
        OsStr::new(s).encode_wide().chain(Some(0)).collect()
    }

    fn deeplink_file_path() -> PathBuf {
        std::env::temp_dir().join("genesis-deeplink.txt")
    }

    fn find_deeplink_arg() -> Option<String> {
        std::env::args().skip(1).find(|arg| {
            let low = arg.to_ascii_lowercase();
            low.starts_with("ymgenesis://")
                || low.starts_with("yandexmusic://")
                || low.contains("genesis.ikuza.space/jam")
        })
    }

    fn write_pending_deeplink(url: &str) {
        let _ = std::fs::write(deeplink_file_path(), url.trim());
    }

    fn take_pending_deeplink() -> Option<String> {
        let path = deeplink_file_path();
        let raw = std::fs::read_to_string(&path).ok()?;
        let _ = std::fs::remove_file(&path);
        let trimmed = raw.trim().to_string();
        if trimmed.is_empty() {
            None
        } else {
            Some(trimmed)
        }
    }

    fn reg_set_default_str(subkey: &str, value_name: Option<&str>, data: &str) {
        unsafe {
            let subkey_w = to_wide(subkey);
            let mut hkey: HKEY = std::ptr::null_mut();
            let status = RegCreateKeyExW(
                HKEY_CURRENT_USER,
                subkey_w.as_ptr(),
                0,
                null(),
                0,
                KEY_WRITE,
                null(),
                &mut hkey,
                std::ptr::null_mut(),
            );
            if status != 0 || hkey.is_null() {
                return;
            }
            let name_w = value_name.map(to_wide);
            let name_ptr = name_w.as_ref().map(|v| v.as_ptr()).unwrap_or(null());
            let data_w = to_wide(data);
            let byte_len = (data_w.len() * std::mem::size_of::<u16>()) as u32;
            let _ = RegSetValueExW(
                hkey,
                name_ptr,
                0,
                REG_SZ,
                data_w.as_ptr() as *const u8,
                byte_len,
            );
            let _ = RegCloseKey(hkey);
        }
    }

    pub fn register_protocol_handler() {
        let Ok(exe) = std::env::current_exe() else {
            return;
        };
        let exe_str = exe.to_string_lossy();
        let command = format!("\"{exe_str}\" \"%1\"");
        reg_set_default_str("Software\\Classes\\ymgenesis", None, "URL:Genesis Music Protocol");
        reg_set_default_str("Software\\Classes\\ymgenesis", Some("URL Protocol"), "");
        reg_set_default_str(
            "Software\\Classes\\ymgenesis\\shell\\open\\command",
            None,
            &command,
        );
    }

    pub fn acquire_or_exit() {
        let mutex_wide = to_wide(MUTEX_NAME);
        let event_wide = to_wide(EVENT_NAME);

        if let Some(url) = find_deeplink_arg() {
            write_pending_deeplink(&url);
        }

        unsafe {
            let mutex: HANDLE = CreateMutexW(null(), 1, mutex_wide.as_ptr());
            if GetLastError() == ERROR_ALREADY_EXISTS {
                let ev: HANDLE = OpenEventW(EVENT_MODIFY_STATE, 0, event_wide.as_ptr());
                if !ev.is_null() {
                    SetEvent(ev);
                    CloseHandle(ev);
                }
                if !mutex.is_null() {
                    CloseHandle(mutex);
                }
                std::process::exit(0);
            }
            if !mutex.is_null() {
                MUTEX_HANDLE.store(mutex as isize, Ordering::SeqCst);
            }
        }
        register_protocol_handler();
    }

    pub fn start_reveal_listener(app: tauri::AppHandle) {
        if let Some(url) = take_pending_deeplink() {
            let handle = app.clone();
            let _ = std::thread::Builder::new()
                .name("initial-deeplink".to_string())
                .spawn(move || {
                    std::thread::sleep(std::time::Duration::from_millis(1200));
                    let _ = handle.emit("genesis-deep-link", url);
                });
        }

        let _ = std::thread::Builder::new()
            .name("single-instance-reveal".to_string())
            .spawn(move || {
                let event_wide = to_wide(EVENT_NAME);
                unsafe {
                    let ev: HANDLE = CreateEventW(null(), 0, 0, event_wide.as_ptr());
                    if ev.is_null() {
                        return;
                    }
                    loop {
                        let res = WaitForSingleObject(ev, INFINITE);
                        if res == WAIT_OBJECT_0 {
                            crate::tray::reveal_main_window(&app);
                            if let Some(url) = take_pending_deeplink() {
                                let _ = app.emit("genesis-deep-link", url);
                            }
                        } else {
                            break;
                        }
                    }
                    CloseHandle(ev);
                }
            });
    }

    pub fn release() {
        let h = MUTEX_HANDLE.swap(0, Ordering::SeqCst);
        if h != 0 {
            unsafe {
                ReleaseMutex(h as HANDLE);
                CloseHandle(h as HANDLE);
            }
        }
    }
}

#[cfg(target_os = "linux")]
mod imp {
    use std::io::{BufRead, BufReader, Write};
    use std::os::unix::net::{UnixListener, UnixStream};
    use std::path::PathBuf;
    use std::sync::{Mutex, OnceLock};
    use std::time::Duration;

    use tauri::Emitter;

    const SOCKET_NAME: &str = "app.genesis.yandexmusic.sock";
    const DESKTOP_FILE_NAME: &str = "app.genesis.yandexmusic.desktop";

    static LISTENER: OnceLock<Mutex<Option<UnixListener>>> = OnceLock::new();
    static INITIAL_DEEPLINK: OnceLock<Mutex<Option<String>>> = OnceLock::new();

    fn socket_path() -> PathBuf {
        if let Some(runtime_dir) = std::env::var_os("XDG_RUNTIME_DIR") {
            return PathBuf::from(runtime_dir).join(SOCKET_NAME);
        }
        std::env::temp_dir().join(SOCKET_NAME)
    }

    fn find_deeplink_arg() -> Option<String> {
        std::env::args().skip(1).find(|arg| {
            let low = arg.to_ascii_lowercase();
            low.starts_with("ymgenesis://")
                || low.starts_with("yandexmusic://")
                || low.contains("genesis.ikuza.space/jam")
        })
    }

    fn register_protocol_handler() {
        let appimage_env = std::env::var("APPIMAGE")
            .ok()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());

        let Some(data_dir) = std::env::var_os("XDG_DATA_HOME")
            .map(PathBuf::from)
            .or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".local/share")))
        else {
            return;
        };

        let apps_dir = data_dir.join("applications");
        let desktop_path = apps_dir.join(DESKTOP_FILE_NAME);

        // Only create/update handler when running from AppImage or when missing.
        if appimage_env.is_none() && desktop_path.exists() {
            return;
        }

        let exec_path = if let Some(appimage) = appimage_env {
            appimage
        } else if let Ok(exe) = std::env::current_exe() {
            exe.to_string_lossy().into_owned()
        } else {
            return;
        };

        if std::fs::create_dir_all(&apps_dir).is_err() {
            return;
        }

        let content = format!(
            "[Desktop Entry]\n\
             Type=Application\n\
             Name=Genesis\n\
             Exec=\"{exec_path}\" %u\n\
             Terminal=false\n\
             Categories=AudioVideo;Audio;Player;\n\
             MimeType=x-scheme-handler/ymgenesis;\n\
             StartupWMClass=Genesis\n"
        );
        if std::fs::write(&desktop_path, content).is_ok() {
            let _ = std::process::Command::new("xdg-mime")
                .args(["default", DESKTOP_FILE_NAME, "x-scheme-handler/ymgenesis"])
                .status();
        }
    }

    pub fn acquire_or_exit() {
        let path = socket_path();
        let deeplink = find_deeplink_arg();

        if let Ok(mut stream) = UnixStream::connect(&path) {
            let _ = stream.set_write_timeout(Some(Duration::from_secs(2)));
            let msg = match deeplink {
                Some(url) => format!("LINK:{}\n", url.trim()),
                None => "REVEAL\n".to_string(),
            };
            let _ = stream.write_all(msg.as_bytes());
            let _ = stream.flush();
            std::process::exit(0);
        }

        // Remove stale socket file if previous instance crashed.
        if let Err(err) = std::fs::remove_file(&path) {
            if err.kind() != std::io::ErrorKind::NotFound {
                return;
            }
        }

        if let Ok(listener) = UnixListener::bind(&path) {
            let _ = LISTENER.set(Mutex::new(Some(listener)));
        }
        if let Some(url) = deeplink {
            let _ = INITIAL_DEEPLINK.set(Mutex::new(Some(url)));
        }

        register_protocol_handler();
    }

    pub fn start_reveal_listener(app: tauri::AppHandle) {
        if let Some(initial) = INITIAL_DEEPLINK
            .get()
            .and_then(|m| m.lock().ok())
            .and_then(|mut g| g.take())
        {
            let handle = app.clone();
            let _ = std::thread::Builder::new()
                .name("initial-deeplink".to_string())
                .spawn(move || {
                    std::thread::sleep(Duration::from_millis(1200));
                    let _ = handle.emit("genesis-deep-link", initial);
                });
        }

        let listener_opt = LISTENER
            .get()
            .and_then(|m| m.lock().ok())
            .and_then(|mut g| g.take());

        let Some(listener) = listener_opt else {
            return;
        };

        let _ = std::thread::Builder::new()
            .name("single-instance-reveal".to_string())
            .spawn(move || {
                for stream in listener.incoming().flatten() {
                    let _ = stream.set_read_timeout(Some(Duration::from_secs(2)));
                    let mut reader = BufReader::new(stream);
                    let mut line = String::new();
                    let _ = reader.read_line(&mut line);
                    crate::tray::reveal_main_window(&app);
                    if let Some(raw_url) = line.trim().strip_prefix("LINK:") {
                        let url = raw_url.trim();
                        if !url.is_empty() {
                            let _ = app.emit("genesis-deep-link", url.to_string());
                        }
                    }
                }
            });
    }

    pub fn release() {
        let path = socket_path();
        let _ = std::fs::remove_file(path);
    }
}

#[cfg(not(any(windows, target_os = "linux")))]
mod imp {
    pub fn acquire_or_exit() {}
    pub fn start_reveal_listener(_app: tauri::AppHandle) {}
    pub fn release() {}
}

pub use imp::{acquire_or_exit, release, start_reveal_listener};
