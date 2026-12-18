#[cfg(windows)]
mod imp {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use std::ptr::null;
    use std::sync::atomic::{AtomicIsize, Ordering};

    use windows_sys::Win32::Foundation::{CloseHandle, GetLastError, ERROR_ALREADY_EXISTS, HANDLE, WAIT_OBJECT_0};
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

    pub fn acquire_or_exit() {
        let mutex_wide = to_wide(MUTEX_NAME);
        let event_wide = to_wide(EVENT_NAME);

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
    }

    pub fn start_reveal_listener(app: tauri::AppHandle) {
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
