use serde::{Deserialize, Serialize};
use tauri::AppHandle;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GlobalHotkeyDto {
    pub id: String,
    pub enabled: bool,
    pub ctrl: bool,
    pub alt: bool,
    pub shift: bool,
    pub meta: bool,
    /// Web KeyboardEvent.code (e.g. "KeyK", "F9", "NumpadAdd", "ArrowUp", "Space")
    pub code: String,
    pub action: String,
    #[serde(default)]
    pub value: Option<f64>,
    #[serde(default)]
    pub display_mode: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HotkeyErrorDto {
    pub id: String,
    pub error: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HotkeyTriggeredEvent {
    pub id: String,
    pub action: String,
    pub value: Option<f64>,
    pub display_mode: Option<String>,
}

#[cfg(target_os = "windows")]
mod win32_hotkeys {
    use super::{GlobalHotkeyDto, HotkeyErrorDto, HotkeyTriggeredEvent};
    use std::collections::HashMap;
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::{mpsc, Arc, Mutex};
    use tauri::{AppHandle, Emitter};
    use windows_sys::Win32::System::Threading::GetCurrentThreadId;
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
        RegisterHotKey, UnregisterHotKey, MOD_ALT, MOD_CONTROL, MOD_NOREPEAT, MOD_SHIFT, MOD_WIN,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        GetMessageW, PeekMessageW, PostThreadMessageW, MSG, PM_NOREMOVE, WM_APP, WM_HOTKEY,
    };

    const WM_SYNC_HOTKEYS: u32 = WM_APP + 11;

    struct SyncRequest {
        bindings: Vec<GlobalHotkeyDto>,
        reply: mpsc::Sender<Vec<HotkeyErrorDto>>,
    }

    pub struct HotkeyManager {
        thread_id: u32,
        pending_sync: Arc<Mutex<Option<SyncRequest>>>,
        suspended: Arc<AtomicBool>,
        last_bindings: Arc<Mutex<Vec<GlobalHotkeyDto>>>,
    }

    impl HotkeyManager {
        pub fn start(app: AppHandle) -> Self {
            let pending_sync: Arc<Mutex<Option<SyncRequest>>> = Arc::new(Mutex::new(None));
            let suspended = Arc::new(AtomicBool::new(false));
            let last_bindings: Arc<Mutex<Vec<GlobalHotkeyDto>>> = Arc::new(Mutex::new(Vec::new()));

            let (tid_tx, tid_rx) = mpsc::sync_channel::<u32>(1);
            let pending_clone = pending_sync.clone();
            let suspended_clone = suspended.clone();

            std::thread::spawn(move || unsafe {
                // Force creation of the thread message queue before publishing thread ID
                let mut init_msg: MSG = std::mem::zeroed();
                PeekMessageW(&mut init_msg, std::ptr::null_mut(), 0, 0, PM_NOREMOVE);
                let tid = GetCurrentThreadId();
                let _ = tid_tx.send(tid);

                let mut registered: HashMap<i32, GlobalHotkeyDto> = HashMap::new();
                let mut msg: MSG = std::mem::zeroed();

                while GetMessageW(&mut msg, std::ptr::null_mut(), 0, 0) > 0 {
                    if msg.message == WM_SYNC_HOTKEYS {
                        let req_opt = pending_clone.lock().ok().and_then(|mut g| g.take());
                        if let Some(req) = req_opt {
                            for &hk_id in registered.keys() {
                                UnregisterHotKey(std::ptr::null_mut(), hk_id);
                            }
                            registered.clear();

                            let mut errors = Vec::new();
                            if !suspended_clone.load(Ordering::SeqCst) {
                                let mut next_id: i32 = 1;
                                for bind in req.bindings {
                                    if !bind.enabled || bind.code.trim().is_empty() {
                                        continue;
                                    }
                                    let Some(vk) = code_to_vk(&bind.code) else {
                                        errors.push(HotkeyErrorDto {
                                            id: bind.id.clone(),
                                            error: format!(
                                                "Неподдерживаемая клавиша: {}",
                                                bind.code
                                            ),
                                        });
                                        continue;
                                    };
                                    let mut mods: u32 = 0;
                                    if bind.ctrl {
                                        mods |= MOD_CONTROL;
                                    }
                                    if bind.alt {
                                        mods |= MOD_ALT;
                                    }
                                    if bind.shift {
                                        mods |= MOD_SHIFT;
                                    }
                                    if bind.meta {
                                        mods |= MOD_WIN;
                                    }
                                    // Allow key-repeat for volume step adjustments; prevent double-fire on discrete actions
                                    let allow_repeat = bind.action == "volume_up"
                                        || bind.action == "volume_down";
                                    if !allow_repeat {
                                        mods |= MOD_NOREPEAT;
                                    }

                                    let ok = RegisterHotKey(
                                        std::ptr::null_mut(),
                                        next_id,
                                        mods,
                                        vk,
                                    );
                                    if ok != 0 {
                                        registered.insert(next_id, bind);
                                        next_id += 1;
                                    } else {
                                        errors.push(HotkeyErrorDto {
                                            id: bind.id.clone(),
                                            error: "Сочетание уже занято системой или другой программой"
                                                .to_string(),
                                        });
                                    }
                                }
                            }
                            let _ = req.reply.send(errors);
                        }
                    } else if msg.message == WM_HOTKEY {
                        if !suspended_clone.load(Ordering::SeqCst) {
                            let hk_id = msg.wParam as i32;
                            if let Some(bind) = registered.get(&hk_id) {
                                let _ = app.emit(
                                    "hotkey:triggered",
                                    HotkeyTriggeredEvent {
                                        id: bind.id.clone(),
                                        action: bind.action.clone(),
                                        value: bind.value,
                                        display_mode: bind.display_mode.clone(),
                                    },
                                );
                            }
                        }
                    }
                }

                for &hk_id in registered.keys() {
                    UnregisterHotKey(std::ptr::null_mut(), hk_id);
                }
            });

            let thread_id = tid_rx.recv().unwrap_or(0);
            Self {
                thread_id,
                pending_sync,
                suspended,
                last_bindings,
            }
        }

        pub fn sync(&self, bindings: Vec<GlobalHotkeyDto>) -> Result<Vec<HotkeyErrorDto>, String> {
            if let Ok(mut guard) = self.last_bindings.lock() {
                *guard = bindings.clone();
            }
            self.dispatch_sync(bindings)
        }

        pub fn set_suspended(&self, suspended: bool) -> Result<(), String> {
            self.suspended.store(suspended, Ordering::SeqCst);
            let bindings = self
                .last_bindings
                .lock()
                .map(|g| g.clone())
                .unwrap_or_default();
            let _ = self.dispatch_sync(bindings)?;
            Ok(())
        }

        fn dispatch_sync(
            &self,
            bindings: Vec<GlobalHotkeyDto>,
        ) -> Result<Vec<HotkeyErrorDto>, String> {
            if self.thread_id == 0 {
                return Ok(Vec::new());
            }
            let (tx, rx) = mpsc::channel();
            {
                let mut guard = self
                    .pending_sync
                    .lock()
                    .map_err(|_| "Hotkey lock poisoned".to_string())?;
                *guard = Some(SyncRequest {
                    bindings,
                    reply: tx,
                });
            }
            unsafe {
                PostThreadMessageW(self.thread_id, WM_SYNC_HOTKEYS, 0, 0);
            }
            rx.recv_timeout(std::time::Duration::from_secs(2))
                .map_err(|_| "Таймаут регистрации горячих клавиш".to_string())
        }
    }

    fn code_to_vk(code: &str) -> Option<u32> {
        // Letters KeyA..KeyZ -> 0x41..0x5A
        if let Some(ch) = code.strip_prefix("Key") {
            let mut chars = ch.chars();
            if let (Some(c), None) = (chars.next(), chars.next()) {
                let up = c.to_ascii_uppercase();
                if up.is_ascii_uppercase() {
                    return Some(up as u32);
                }
            }
        }
        // Digits Digit0..Digit9 -> 0x30..0x39
        if let Some(d) = code.strip_prefix("Digit") {
            let mut chars = d.chars();
            if let (Some(c), None) = (chars.next(), chars.next()) {
                if c.is_ascii_digit() {
                    return Some(c as u32);
                }
            }
        }
        // Function keys F1..F24 -> 0x70..0x87
        if let Some(f) = code.strip_prefix('F') {
            if let Ok(num) = f.parse::<u32>() {
                if (1..=24).contains(&num) {
                    return Some(0x70 + (num - 1));
                }
            }
        }
        // Numpad0..Numpad9 -> 0x60..0x69
        if let Some(n) = code.strip_prefix("Numpad") {
            if n.len() == 1 {
                if let Some(c) = n.chars().next() {
                    if c.is_ascii_digit() {
                        return Some(0x60 + (c as u32 - '0' as u32));
                    }
                }
            }
        }

        let vk = match code {
            "NumpadMultiply" => 0x6A,
            "NumpadAdd" => 0x6B,
            "NumpadSubtract" => 0x6D,
            "NumpadDecimal" => 0x6E,
            "NumpadDivide" => 0x6F,
            "NumpadEnter" => 0x0D,

            "Backspace" => 0x08,
            "Tab" => 0x09,
            "Enter" => 0x0D,
            "Pause" => 0x13,
            "CapsLock" => 0x14,
            "Escape" => 0x1B,
            "Space" => 0x20,
            "PageUp" => 0x21,
            "PageDown" => 0x22,
            "End" => 0x23,
            "Home" => 0x24,
            "ArrowLeft" => 0x25,
            "ArrowUp" => 0x26,
            "ArrowRight" => 0x27,
            "ArrowDown" => 0x28,
            "PrintScreen" => 0x2C,
            "Insert" => 0x2D,
            "Delete" => 0x2E,
            "NumLock" => 0x90,
            "ScrollLock" => 0x91,

            "Semicolon" => 0xBA,
            "Equal" => 0xBB,
            "Comma" => 0xBC,
            "Minus" => 0xBD,
            "Period" => 0xBE,
            "Slash" => 0xBF,
            "Backquote" => 0xC0,
            "BracketLeft" => 0xDB,
            "Backslash" => 0xDC,
            "BracketRight" => 0xDD,
            "Quote" => 0xDE,

            "AudioVolumeMute" => 0xAD,
            "AudioVolumeDown" => 0xAE,
            "AudioVolumeUp" => 0xAF,
            "MediaTrackNext" => 0xB0,
            "MediaTrackPrevious" => 0xB1,
            "MediaStop" => 0xB2,
            "MediaPlayPause" => 0xB3,
            _ => return None,
        };
        Some(vk)
    }
}

pub struct HotkeyState {
    #[cfg(target_os = "windows")]
    manager: win32_hotkeys::HotkeyManager,
}

impl HotkeyState {
    pub fn init(app: AppHandle) -> Self {
        #[cfg(target_os = "windows")]
        {
            Self {
                manager: win32_hotkeys::HotkeyManager::start(app),
            }
        }
        #[cfg(not(target_os = "windows"))]
        {
            let _ = app;
            Self {}
        }
    }
}

#[tauri::command]
pub async fn sync_global_hotkeys(
    state: tauri::State<'_, HotkeyState>,
    bindings: Vec<GlobalHotkeyDto>,
) -> Result<Vec<HotkeyErrorDto>, String> {
    #[cfg(target_os = "windows")]
    {
        state.manager.sync(bindings)
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (state, bindings);
        Ok(Vec::new())
    }
}

#[tauri::command]
pub async fn set_global_hotkeys_suspended(
    state: tauri::State<'_, HotkeyState>,
    suspended: bool,
) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        state.manager.set_suspended(suspended)
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (state, suspended);
        Ok(())
    }
}
