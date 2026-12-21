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
                || low.contains("genesis-music.vercel.app/jam")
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

#[cfg(not(windows))]
mod imp {
    pub fn acquire_or_exit() {}
    pub fn start_reveal_listener(_app: tauri::AppHandle) {}
    pub fn release() {}
}

pub use imp::{acquire_or_exit, release, start_reveal_listener};
