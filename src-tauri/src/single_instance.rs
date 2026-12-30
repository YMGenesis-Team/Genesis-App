pub fn normalize_gaddon_arg(arg: &str) -> Option<String> {
    let trimmed = arg.trim().trim_matches('"').trim();
    if trimmed.is_empty() || trimmed.starts_with('-') {
        return None;
    }
    let lower = trimmed.to_ascii_lowercase();
    if lower.starts_with("file://") {
        let parsed = url::Url::parse(trimmed).ok()?;
        let path = parsed.to_file_path().ok()?;
        let ext = path.extension()?.to_str()?.to_ascii_lowercase();
        if ext == "gaddon" {
            return Some(path.to_string_lossy().into_owned());
        }
        return None;
    }
    if lower.starts_with("http://")
        || lower.starts_with("https://")
        || lower.starts_with("ymgenesis://")
        || lower.starts_with("yandexmusic://")
    {
        return None;
    }
    if lower.ends_with(".gaddon") {
        return Some(trimmed.to_string());
    }
    None
}

#[cfg(any(windows, target_os = "linux"))]
fn find_gaddon_args() -> Vec<String> {
    let mut out = Vec::new();
    for arg in std::env::args().skip(1) {
        if let Some(p) = normalize_gaddon_arg(&arg) {
            if !out.iter().any(|existing: &String| existing.eq_ignore_ascii_case(&p)) {
                out.push(p);
            }
        }
    }
    out
}

#[cfg(windows)]
mod imp {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use std::path::PathBuf;
    use std::ptr::null;
    use std::sync::atomic::{AtomicIsize, Ordering};
    use std::sync::{Mutex, OnceLock};

    use tauri::Emitter;
    use windows::Win32::UI::Shell::{SHChangeNotify, SHCNE_ASSOCCHANGED, SHCNF_FLUSH};
    use windows_sys::Win32::Foundation::{CloseHandle, GetLastError, ERROR_ALREADY_EXISTS, HANDLE, WAIT_OBJECT_0};
    use windows_sys::Win32::System::Registry::{
        RegCloseKey, RegCreateKeyExW, RegOpenKeyExW, RegQueryValueExW, RegSetValueExW, HKEY,
        HKEY_CURRENT_USER, KEY_READ, KEY_WRITE, REG_SZ,
    };
    use windows_sys::Win32::System::Threading::{
        CreateEventW, CreateMutexW, OpenEventW, ReleaseMutex, SetEvent, WaitForSingleObject,
        EVENT_MODIFY_STATE, INFINITE,
    };

    const MUTEX_NAME: &str = "Local\\app.genesis.yandexmusic.single_instance";
    const EVENT_NAME: &str = "Local\\app.genesis.yandexmusic.reveal";

    static MUTEX_HANDLE: AtomicIsize = AtomicIsize::new(0);
    static PENDING_GADDON_FILES: OnceLock<Mutex<Vec<String>>> = OnceLock::new();

    fn pending_gaddon_store() -> &'static Mutex<Vec<String>> {
        PENDING_GADDON_FILES.get_or_init(|| Mutex::new(Vec::new()))
    }

    fn to_wide(s: &str) -> Vec<u16> {
        OsStr::new(s).encode_wide().chain(Some(0)).collect()
    }

    fn deeplink_file_path() -> PathBuf {
        std::env::temp_dir().join("genesis-deeplink.txt")
    }

    fn gaddon_file_path() -> PathBuf {
        std::env::temp_dir().join("genesis-open-gaddon.txt")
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

    fn write_pending_gaddon_files(files: &[String]) {
        if files.is_empty() {
            return;
        }
        let path = gaddon_file_path();
        let mut combined: Vec<String> = std::fs::read_to_string(&path)
            .ok()
            .map(|raw| {
                raw.lines()
                    .map(|l| l.trim().to_string())
                    .filter(|l| !l.is_empty())
                    .collect()
            })
            .unwrap_or_default();
        for f in files {
            if !combined.iter().any(|existing| existing.eq_ignore_ascii_case(f)) {
                combined.push(f.clone());
            }
        }
        let _ = std::fs::write(&path, combined.join("\n"));
    }

    fn take_pending_gaddon_files_from_disk() -> Vec<String> {
        let path = gaddon_file_path();
        let Ok(raw) = std::fs::read_to_string(&path) else {
            return Vec::new();
        };
        let _ = std::fs::remove_file(&path);
        raw.lines()
            .filter_map(super::normalize_gaddon_arg)
            .collect()
    }

    fn reg_read_str(subkey: &str, value_name: Option<&str>) -> Option<String> {
        unsafe {
            let subkey_w = to_wide(subkey);
            let mut hkey: HKEY = std::ptr::null_mut();
            let status = RegOpenKeyExW(
                HKEY_CURRENT_USER,
                subkey_w.as_ptr(),
                0,
                KEY_READ,
                &mut hkey,
            );
            if status != 0 || hkey.is_null() {
                return None;
            }
            let name_w = value_name.map(to_wide);
            let name_ptr = name_w.as_ref().map(|v| v.as_ptr()).unwrap_or(null());
            let mut data_type: u32 = 0;
            let mut byte_len: u32 = 0;
            let probe = RegQueryValueExW(
                hkey,
                name_ptr,
                std::ptr::null_mut(),
                &mut data_type,
                std::ptr::null_mut(),
                &mut byte_len,
            );
            if probe != 0 || byte_len == 0 {
                let _ = RegCloseKey(hkey);
                return None;
            }
            let mut buf: Vec<u16> = vec![0u16; (byte_len as usize + 1) / 2];
            let res = RegQueryValueExW(
                hkey,
                name_ptr,
                std::ptr::null_mut(),
                &mut data_type,
                buf.as_mut_ptr() as *mut u8,
                &mut byte_len,
            );
            let _ = RegCloseKey(hkey);
            if res != 0 {
                return None;
            }
            while buf.last() == Some(&0) {
                buf.pop();
            }
            Some(String::from_utf16_lossy(&buf))
        }
    }

    fn reg_set_default_str(subkey: &str, value_name: Option<&str>, data: &str) -> bool {
        if reg_read_str(subkey, value_name).as_deref() == Some(data) {
            return false;
        }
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
                return false;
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
            true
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

    pub fn register_gaddon_file_association() {
        let Ok(exe) = std::env::current_exe() else {
            return;
        };
        let exe_str = exe.to_string_lossy();
        let command = format!("\"{exe_str}\" \"%1\"");
        let icon_value = exe
            .parent()
            .and_then(|dir| {
                let candidate1 = dir.join("icons").join("gaddon.ico");
                if candidate1.is_file() {
                    return Some(candidate1);
                }
                let candidate2 = dir.join("gaddon.ico");
                if candidate2.is_file() {
                    return Some(candidate2);
                }
                None
            })
            .map(|p| p.to_string_lossy().into_owned())
            .unwrap_or_else(|| format!("\"{exe_str}\",0"));

        let mut changed = false;
        changed |= reg_set_default_str("Software\\Classes\\.gaddon", None, "Genesis.Addon");
        changed |= reg_set_default_str(
            "Software\\Classes\\.gaddon",
            Some("Content Type"),
            "application/x-genesis-addon",
        );
        changed |= reg_set_default_str(
            "Software\\Classes\\.gaddon\\OpenWithProgids",
            Some("Genesis.Addon"),
            "",
        );
        changed |= reg_set_default_str(
            "Software\\Classes\\Genesis.Addon",
            None,
            "Genesis Addon Package",
        );
        changed |= reg_set_default_str(
            "Software\\Classes\\Genesis.Addon\\DefaultIcon",
            None,
            &icon_value,
        );
        changed |= reg_set_default_str(
            "Software\\Classes\\Genesis.Addon\\shell",
            None,
            "open",
        );
        changed |= reg_set_default_str(
            "Software\\Classes\\Genesis.Addon\\shell\\open",
            None,
            "Open with Genesis",
        );
        changed |= reg_set_default_str(
            "Software\\Classes\\Genesis.Addon\\shell\\open\\command",
            None,
            &command,
        );

        if changed {
            unsafe {
                SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_FLUSH, None, None);
            }
        }
    }

    pub fn acquire_or_exit() {
        let mutex_wide = to_wide(MUTEX_NAME);
        let event_wide = to_wide(EVENT_NAME);

        if let Some(url) = find_deeplink_arg() {
            write_pending_deeplink(&url);
        }
        let gaddon_files = super::find_gaddon_args();
        if !gaddon_files.is_empty() {
            write_pending_gaddon_files(&gaddon_files);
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
        register_gaddon_file_association();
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

        let initial_files = take_pending_gaddon_files_from_disk();
        if !initial_files.is_empty() {
            if let Ok(mut guard) = pending_gaddon_store().lock() {
                for f in initial_files {
                    if !guard.iter().any(|existing| existing.eq_ignore_ascii_case(&f)) {
                        guard.push(f);
                    }
                }
            }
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
                            for file_path in take_pending_gaddon_files_from_disk() {
                                let _ = app.emit("genesis-open-gaddon", file_path);
                            }
                        } else {
                            break;
                        }
                    }
                    CloseHandle(ev);
                }
            });
    }

    pub fn take_pending_gaddon_files() -> Vec<String> {
        let mut out = Vec::new();
        if let Ok(mut guard) = pending_gaddon_store().lock() {
            out.extend(guard.drain(..));
        }
        for f in take_pending_gaddon_files_from_disk() {
            if !out.iter().any(|existing| existing.eq_ignore_ascii_case(&f)) {
                out.push(f);
            }
        }
        out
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
    const MIME_XML_NAME: &str = "app.genesis.yandexmusic-gaddon.xml";

    static LISTENER: OnceLock<Mutex<Option<UnixListener>>> = OnceLock::new();
    static INITIAL_DEEPLINK: OnceLock<Mutex<Option<String>>> = OnceLock::new();
    static PENDING_GADDON_FILES: OnceLock<Mutex<Vec<String>>> = OnceLock::new();

    fn pending_gaddon_store() -> &'static Mutex<Vec<String>> {
        PENDING_GADDON_FILES.get_or_init(|| Mutex::new(Vec::new()))
    }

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

        let mime_icon_path = data_dir
            .join("icons")
            .join("hicolor")
            .join("256x256")
            .join("mimetypes")
            .join("application-x-genesis-addon.png");
        if let Ok(exe) = std::env::current_exe() {
            if let Some(exe_dir) = exe.parent() {
                let candidates = [
                    exe_dir.join("icons").join("gaddon.png"),
                    exe_dir.join("gaddon.png"),
                    exe_dir.join("..").join("share").join("icons").join("gaddon.png"),
                    exe_dir
                        .join("..")
                        .join("lib")
                        .join("Genesis")
                        .join("icons")
                        .join("gaddon.png"),
                ];
                if let Some(src_icon) = candidates.iter().find(|p| p.is_file()) {
                    if let Some(parent) = mime_icon_path.parent() {
                        if std::fs::create_dir_all(parent).is_ok() {
                            if let Ok(bytes) = std::fs::read(src_icon) {
                                let existing = std::fs::read(&mime_icon_path).ok();
                                if existing.as_deref() != Some(bytes.as_slice()) {
                                    let _ = std::fs::write(&mime_icon_path, &bytes);
                                }
                            }
                        }
                    }
                }
            }
        }

        let mime_dir = data_dir.join("mime").join("packages");
        let mime_xml_path = mime_dir.join(MIME_XML_NAME);
        if std::fs::create_dir_all(&mime_dir).is_ok() {
            let xml = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n\
                       <mime-info xmlns=\"http://www.freedesktop.org/standards/shared-mime-info\">\n\
                         <mime-type type=\"application/x-genesis-addon\">\n\
                           <comment>Genesis Addon Package</comment>\n\
                           <icon name=\"application-x-genesis-addon\"/>\n\
                           <glob pattern=\"*.gaddon\"/>\n\
                         </mime-type>\n\
                       </mime-info>\n";
            let needs_mime_update = std::fs::read_to_string(&mime_xml_path).ok().as_deref() != Some(xml);
            if needs_mime_update && std::fs::write(&mime_xml_path, xml).is_ok() {
                let _ = std::process::Command::new("update-mime-database")
                    .arg(data_dir.join("mime"))
                    .status();
            }
        }

        let apps_dir = data_dir.join("applications");
        let desktop_path = apps_dir.join(DESKTOP_FILE_NAME);

        // Only create/update handler when running from AppImage or when missing / missing gaddon mime.
        let needs_desktop = if appimage_env.is_some() || !desktop_path.exists() {
            true
        } else {
            std::fs::read_to_string(&desktop_path)
                .ok()
                .map(|c| !c.contains("application/x-genesis-addon"))
                .unwrap_or(true)
        };
        if !needs_desktop {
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
             Exec=\"{exec_path}\" %U\n\
             Terminal=false\n\
             Categories=AudioVideo;Audio;Player;\n\
             MimeType=x-scheme-handler/ymgenesis;application/x-genesis-addon;\n\
             StartupWMClass=Genesis\n"
        );
        if std::fs::write(&desktop_path, content).is_ok() {
            let _ = std::process::Command::new("xdg-mime")
                .args(["default", DESKTOP_FILE_NAME, "x-scheme-handler/ymgenesis"])
                .status();
            let _ = std::process::Command::new("xdg-mime")
                .args(["default", DESKTOP_FILE_NAME, "application/x-genesis-addon"])
                .status();
        }
    }

    pub fn acquire_or_exit() {
        let path = socket_path();
        let deeplink = find_deeplink_arg();
        let gaddon_files = super::find_gaddon_args();

        if let Ok(mut stream) = UnixStream::connect(&path) {
            let _ = stream.set_write_timeout(Some(Duration::from_secs(2)));
            if let Some(url) = deeplink {
                let _ = stream.write_all(format!("LINK:{}\n", url.trim()).as_bytes());
            } else if gaddon_files.is_empty() {
                let _ = stream.write_all(b"REVEAL\n");
            }
            for f in gaddon_files {
                let _ = stream.write_all(format!("GADDON:{}\n", f.trim()).as_bytes());
            }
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
        if !gaddon_files.is_empty() {
            if let Ok(mut guard) = pending_gaddon_store().lock() {
                guard.extend(gaddon_files);
            }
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
                    let reader = BufReader::new(stream);
                    crate::tray::reveal_main_window(&app);
                    for line in reader.lines().flatten() {
                        let trimmed = line.trim();
                        if let Some(raw_url) = trimmed.strip_prefix("LINK:") {
                            let url = raw_url.trim();
                            if !url.is_empty() {
                                let _ = app.emit("genesis-deep-link", url.to_string());
                            }
                        } else if let Some(raw_path) = trimmed.strip_prefix("GADDON:") {
                            if let Some(norm) = super::normalize_gaddon_arg(raw_path) {
                                let _ = app.emit("genesis-open-gaddon", norm);
                            }
                        }
                    }
                }
            });
    }

    pub fn take_pending_gaddon_files() -> Vec<String> {
        let mut out = Vec::new();
        if let Ok(mut guard) = pending_gaddon_store().lock() {
            out.extend(guard.drain(..));
        }
        out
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
    pub fn take_pending_gaddon_files() -> Vec<String> {
        Vec::new()
    }
    pub fn release() {}
}

pub use imp::{acquire_or_exit, release, start_reveal_listener, take_pending_gaddon_files};

#[cfg(test)]
mod tests {
    use super::normalize_gaddon_arg;

    #[test]
    fn normalizes_gaddon_cli_args() {
        assert_eq!(
            normalize_gaddon_arg(r#"C:\Users\me\Downloads\oyd.gaddon"#),
            Some(r#"C:\Users\me\Downloads\oyd.gaddon"#.to_string())
        );
        assert_eq!(
            normalize_gaddon_arg(r#""C:\My Addons\betterify.GADDON""#),
            Some(r#"C:\My Addons\betterify.GADDON"#.to_string())
        );
        assert_eq!(normalize_gaddon_arg("--safe-mode"), None);
        assert_eq!(normalize_gaddon_arg("ymgenesis://addon/genius/oauth"), None);
        assert_eq!(normalize_gaddon_arg("https://example.com/a.gaddon"), None);
        assert_eq!(normalize_gaddon_arg(r#"C:\Users\me\Downloads\archive.zip"#), None);
        assert_eq!(normalize_gaddon_arg("   "), None);
    }

    #[cfg(windows)]
    #[test]
    fn normalizes_file_url_gaddon_windows() {
        let got = normalize_gaddon_arg("file:///C:/Users/me/Downloads/my%20addon.gaddon");
        assert_eq!(got, Some(r#"C:\Users\me\Downloads\my addon.gaddon"#.to_string()));
    }
}
