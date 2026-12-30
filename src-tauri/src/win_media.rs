use serde::{Deserialize, Serialize};
use tauri::AppHandle;

#[derive(Debug, Clone)]
pub struct ThumbLabels {
    pub dislike: String,
    pub undislike: String,
    pub prev: String,
    pub play: String,
    pub pause: String,
    pub next: String,
    pub like: String,
    pub unlike: String,
}

impl Default for ThumbLabels {
    fn default() -> Self {
        Self {
            dislike: "Не нравится".to_string(),
            undislike: "Убрать дизлайк".to_string(),
            prev: "Предыдущий трек".to_string(),
            play: "Воспроизвести".to_string(),
            pause: "Пауза".to_string(),
            next: "Следующий трек".to_string(),
            like: "Мне нравится".to_string(),
            unlike: "Убрать из любимых".to_string(),
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowsMediaUpdate {
    pub track_id: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub cover_url: Option<String>,
    pub is_playing: bool,
    pub is_liked: bool,
    pub is_disliked: bool,
    pub position_sec: f64,
    pub duration_sec: f64,
    #[serde(default)]
    pub show_cover_preview: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowsMediaActionEvent {
    pub action: String,
    pub seek_sec: Option<f64>,
}

#[cfg(target_os = "windows")]
mod imp {
    use super::{ThumbLabels, WindowsMediaActionEvent, WindowsMediaUpdate};
    use std::cell::{Cell, RefCell};
    use std::ffi::c_void;
    use std::sync::atomic::{AtomicBool, AtomicIsize, AtomicU32, Ordering};
    use std::sync::{Mutex, OnceLock};
    use tauri::{AppHandle, Emitter, Manager};
    use windows::core::{BOOL, HSTRING, PCWSTR};
    use windows::Foundation::{TimeSpan, TypedEventHandler, Uri};
    use windows::Media::{
        MediaPlaybackStatus, MediaPlaybackType, PlaybackPositionChangeRequestedEventArgs,
        SystemMediaTransportControls, SystemMediaTransportControlsButton,
        SystemMediaTransportControlsButtonPressedEventArgs,
        SystemMediaTransportControlsTimelineProperties,
    };
    use windows::Storage::Streams::RandomAccessStreamReference;
    use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
    use windows::Win32::Graphics::Dwm::{
        DwmInvalidateIconicBitmaps, DwmSetIconicLivePreviewBitmap, DwmSetIconicThumbnail,
        DwmSetWindowAttribute, DWMWA_FORCE_ICONIC_REPRESENTATION, DWMWA_HAS_ICONIC_BITMAP,
    };
    use windows::Win32::Graphics::Gdi::{
        CreateBitmap, CreateDIBSection, DeleteObject, BITMAPINFO, BITMAPINFOHEADER, BI_RGB,
        DIB_RGB_COLORS, HBITMAP, HGDIOBJ,
    };
    use windows::Win32::Graphics::Imaging::{
        CLSID_WICImagingFactory, GUID_WICPixelFormat32bppBGRA, IWICImagingFactory,
        WICBitmapDitherTypeNone, WICBitmapInterpolationModeFant, WICBitmapPaletteTypeCustom,
        WICDecodeMetadataCacheOnLoad,
    };
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED,
    };
    use windows::Win32::System::WinRT::ISystemMediaTransportControlsInterop;
    use windows::Win32::UI::Shell::{
        ITaskbarList3, TaskbarList, THBF_ENABLED, THBN_CLICKED, THB_FLAGS, THB_ICON, THB_TOOLTIP,
        THUMBBUTTON,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        CallWindowProcW, CreateIconIndirect, DestroyIcon, PostMessageW, RegisterWindowMessageW,
        SetWindowLongPtrW, GWLP_WNDPROC, HICON, ICONINFO, WM_APP, WM_COMMAND, WM_DESTROY,
        WM_DWMSENDICONICLIVEPREVIEWBITMAP, WM_DWMSENDICONICTHUMBNAIL, WNDPROC,
    };

    const WM_GENESIS_SYNC_UI: u32 = WM_APP + 42;
    const WM_GENESIS_SHUTDOWN: u32 = WM_APP + 43;
    const BTN_DISLIKE: u32 = 1001;
    const BTN_PREV: u32 = 1002;
    const BTN_PLAY_PAUSE: u32 = 1003;
    const BTN_NEXT: u32 = 1004;
    const BTN_LIKE: u32 = 1005;

    #[derive(Clone, Copy)]
    struct Icons {
        dislike: HICON,
        dislike_active: HICON,
        prev: HICON,
        play: HICON,
        pause: HICON,
        next: HICON,
        like: HICON,
        like_active: HICON,
    }

    // Pure data shared between async Tauri commands / HTTP tasks and the main UI thread.
    // Never holds COM/WinRT objects and is never locked across Win32/COM/WinRT calls.
    struct SharedData {
        app: AppHandle,
        hwnd_raw: isize,
        active_track_id: String,
        last_cover_url: Option<String>,
        cover_bytes: Option<Vec<u8>>,
        is_playing: bool,
        is_liked: bool,
        is_disliked: bool,
        has_track: bool,
        title: String,
        artist: String,
        album: String,
        position_sec: f64,
        duration_sec: f64,
        smtc_meta_dirty: bool,
        status_dirty: bool,
        thumb_dirty: bool,
        cover_updated: bool,
        taskbar_reset_needed: bool,
        show_cover_preview: bool,
        labels: ThumbLabels,
    }

    struct SyncSnapshot {
        app: AppHandle,
        last_cover_url: Option<String>,
        has_cover_bytes: bool,
        is_playing: bool,
        is_liked: bool,
        is_disliked: bool,
        has_track: bool,
        title: String,
        artist: String,
        album: String,
        position_sec: f64,
        duration_sec: f64,
        smtc_meta_dirty: bool,
        status_dirty: bool,
        thumb_dirty: bool,
        cover_updated: bool,
        taskbar_reset_needed: bool,
        show_cover_preview: bool,
        labels: ThumbLabels,
    }

    // Main-UI-thread-only COM/WinRT/GDI state. Never accessed under STATE mutex.
    #[derive(Default)]
    struct UiState {
        taskbar_added: bool,
        taskbar: Option<ITaskbarList3>,
        smtc: Option<SystemMediaTransportControls>,
        icons: Option<Icons>,
        iconic_enabled: bool,
    }

    static ORIG_WNDPROC: AtomicIsize = AtomicIsize::new(0);
    static MSG_TASKBAR_CREATED: AtomicU32 = AtomicU32::new(0);
    static SYNC_POSTED: AtomicBool = AtomicBool::new(false);
    static STATE: OnceLock<Mutex<SharedData>> = OnceLock::new();

    thread_local! {
        static UI_STATE: RefCell<UiState> = RefCell::new(UiState::default());
        static IN_SYNC: Cell<bool> = const { Cell::new(false) };
        static RESYNC_NEEDED: Cell<bool> = const { Cell::new(false) };
    }

    struct SyncGuard;
    impl Drop for SyncGuard {
        fn drop(&mut self) {
            IN_SYNC.with(|c| c.set(false));
        }
    }

    fn post_sync_ui(hwnd: HWND) {
        if !SYNC_POSTED.swap(true, Ordering::AcqRel) {
            unsafe {
                let _ = PostMessageW(Some(hwnd), WM_GENESIS_SYNC_UI, WPARAM(0), LPARAM(0));
            }
        }
    }

    fn emit_action(app: &AppHandle, action: &str, seek_sec: Option<f64>) {
        let _ = app.emit(
            "windows:media-action",
            WindowsMediaActionEvent {
                action: action.to_string(),
                seek_sec,
            },
        );
    }

    pub fn init(app: &AppHandle) {
        let Some(main_win) = app.get_webview_window("main") else {
            return;
        };
        let Ok(hwnd_raw) = main_win.hwnd() else {
            return;
        };
        let hwnd = HWND(hwnd_raw.0);

        unsafe {
            let msg_taskbar_created =
                RegisterWindowMessageW(PCWSTR(windows::core::w!("TaskbarButtonCreated").as_ptr()));
            MSG_TASKBAR_CREATED.store(msg_taskbar_created, Ordering::Release);

            let _ = STATE.set(Mutex::new(SharedData {
                app: app.clone(),
                hwnd_raw: hwnd_raw.0 as isize,
                active_track_id: String::new(),
                last_cover_url: None,
                cover_bytes: None,
                is_playing: false,
                is_liked: false,
                is_disliked: false,
                has_track: false,
                title: String::new(),
                artist: String::new(),
                album: String::new(),
                position_sec: 0.0,
                duration_sec: 0.0,
                smtc_meta_dirty: false,
                status_dirty: true,
                thumb_dirty: true,
                cover_updated: false,
                taskbar_reset_needed: false,
                show_cover_preview: false,
                labels: ThumbLabels::default(),
            }));

            let orig = SetWindowLongPtrW(hwnd, GWLP_WNDPROC, subclass_wndproc as *const () as isize);
            ORIG_WNDPROC.store(orig, Ordering::Release);

            // Kick initial setup on the UI thread
            post_sync_ui(hwnd);
        }
    }

    pub fn update(http: reqwest::Client, upd: WindowsMediaUpdate) {
        let Some(lock) = STATE.get() else {
            return;
        };

        let (hwnd, need_fetch_cover) = {
            let Ok(mut st) = lock.lock() else {
                return;
            };
            let has_track = !upd.track_id.is_empty() && upd.track_id != "idle";
            let meta_changed = st.active_track_id != upd.track_id
                || st.title != upd.title
                || st.artist != upd.artist
                || st.last_cover_url != upd.cover_url;
            let cover_changed = st.last_cover_url != upd.cover_url;
            let status_changed = st.has_track != has_track || st.is_playing != upd.is_playing;
            let thumb_changed = st.is_playing != upd.is_playing
                || st.is_liked != upd.is_liked
                || st.is_disliked != upd.is_disliked;

            st.active_track_id = upd.track_id.clone();
            st.title = upd.title;
            st.artist = upd.artist;
            st.album = upd.album;
            st.is_playing = upd.is_playing;
            st.is_liked = upd.is_liked;
            st.is_disliked = upd.is_disliked;
            st.has_track = has_track;
            st.position_sec = upd.position_sec;
            st.duration_sec = upd.duration_sec;
            st.show_cover_preview = upd.show_cover_preview;
            if meta_changed {
                st.smtc_meta_dirty = true;
            }
            if status_changed {
                st.status_dirty = true;
            }
            if thumb_changed {
                st.thumb_dirty = true;
            }
            if cover_changed {
                st.last_cover_url = upd.cover_url.clone();
                if upd.cover_url.is_none() {
                    st.cover_bytes = None;
                    st.cover_updated = true;
                }
            }

            let fetch_url = if cover_changed { upd.cover_url } else { None };
            (HWND(st.hwnd_raw as *mut c_void), fetch_url)
        };

        post_sync_ui(hwnd);

        if let Some(url) = need_fetch_cover {
            tauri::async_runtime::spawn(async move {
                if let Ok(resp) = http.get(&url).send().await {
                    if resp.status().is_success() {
                        if let Ok(bytes) = resp.bytes().await {
                            if let Some(lock) = STATE.get() {
                                let target_hwnd = {
                                    let Ok(mut st) = lock.lock() else {
                                        return;
                                    };
                                    if st.last_cover_url.as_deref() == Some(url.as_str()) {
                                        st.cover_bytes = Some(bytes.to_vec());
                                        st.cover_updated = true;
                                        Some(HWND(st.hwnd_raw as *mut c_void))
                                    } else {
                                        None
                                    }
                                };
                                if let Some(h) = target_hwnd {
                                    post_sync_ui(h);
                                }
                            }
                        }
                    }
                }
            });
        }
    }

    unsafe extern "system" fn subclass_wndproc(
        hwnd: HWND,
        msg: u32,
        wparam: WPARAM,
        lparam: LPARAM,
    ) -> LRESULT {
        let orig_raw = ORIG_WNDPROC.load(Ordering::Acquire);
        let orig_wndproc: WNDPROC = if orig_raw != 0 {
            Some(std::mem::transmute::<
                isize,
                unsafe extern "system" fn(HWND, u32, WPARAM, LPARAM) -> LRESULT,
            >(orig_raw))
        } else {
            None
        };
        let msg_taskbar_created = MSG_TASKBAR_CREATED.load(Ordering::Acquire);

        if msg_taskbar_created != 0 && msg == msg_taskbar_created {
            if let Some(lock) = STATE.get() {
                if let Ok(mut st) = lock.lock() {
                    st.taskbar_reset_needed = true;
                }
            }
            run_sync_on_main_thread(hwnd);
        } else if msg == WM_GENESIS_SYNC_UI {
            run_sync_on_main_thread(hwnd);
            return LRESULT(0);
        } else if msg == WM_GENESIS_SHUTDOWN {
            cleanup_ui_state_on_main_thread();
            return LRESULT(0);
        } else if msg == WM_DESTROY {
            cleanup_ui_state_on_main_thread();
        } else if msg == WM_COMMAND {
            let hi = ((wparam.0 as u32) >> 16) & 0xFFFF;
            let lo = (wparam.0 as u32) & 0xFFFF;
            if hi == THBN_CLICKED {
                if let Some(app) = STATE
                    .get()
                    .and_then(|l| l.lock().ok())
                    .map(|st| st.app.clone())
                {
                    match lo {
                        BTN_DISLIKE => emit_action(&app, "dislike", None),
                        BTN_PREV => emit_action(&app, "prev", None),
                        BTN_PLAY_PAUSE => emit_action(&app, "play_pause", None),
                        BTN_NEXT => emit_action(&app, "next", None),
                        BTN_LIKE => emit_action(&app, "like", None),
                        _ => {}
                    }
                }
                return LRESULT(0);
            }
        } else if msg == WM_DWMSENDICONICTHUMBNAIL {
            let max_w = (((lparam.0 as u32) >> 16) & 0xFFFF).max(32);
            let max_h = ((lparam.0 as u32) & 0xFFFF).max(32);
            let bytes_opt = STATE
                .get()
                .and_then(|l| l.lock().ok())
                .and_then(|st| st.cover_bytes.clone());
            if let Some(bytes) = bytes_opt {
                let side = max_w.min(max_h).clamp(32, 400);
                if let Some(hbmp) = decode_cover_to_hbitmap(&bytes, side, side) {
                    let _ = DwmSetIconicThumbnail(hwnd, hbmp, 0);
                    let _ = DeleteObject(HGDIOBJ(hbmp.0));
                    return LRESULT(0);
                }
            }
        } else if msg == WM_DWMSENDICONICLIVEPREVIEWBITMAP {
            let bytes_opt = STATE
                .get()
                .and_then(|l| l.lock().ok())
                .and_then(|st| st.cover_bytes.clone());
            if let Some(bytes) = bytes_opt {
                if let Some(hbmp) = decode_cover_to_hbitmap(&bytes, 360, 360) {
                    let _ = DwmSetIconicLivePreviewBitmap(hwnd, hbmp, None, 0);
                    let _ = DeleteObject(HGDIOBJ(hbmp.0));
                    return LRESULT(0);
                }
            }
        }

        CallWindowProcW(orig_wndproc, hwnd, msg, wparam, lparam)
    }

    unsafe fn create_smtc_for_window(
        hwnd: HWND,
        app: &AppHandle,
    ) -> Option<SystemMediaTransportControls> {
        let interop = windows::core::factory::<
            SystemMediaTransportControls,
            ISystemMediaTransportControlsInterop,
        >()
        .ok()?;
        let smtc: SystemMediaTransportControls = interop.GetForWindow(hwnd).ok()?;

        let _ = smtc.SetIsEnabled(true);
        let _ = smtc.SetIsPlayEnabled(true);
        let _ = smtc.SetIsPauseEnabled(true);
        let _ = smtc.SetIsNextEnabled(true);
        let _ = smtc.SetIsPreviousEnabled(true);
        let _ = smtc.SetIsStopEnabled(true);

        let app_btn = app.clone();
        let _ = smtc.ButtonPressed(&TypedEventHandler::<
            SystemMediaTransportControls,
            SystemMediaTransportControlsButtonPressedEventArgs,
        >::new(move |_sender, args| {
            if let Some(a) = args.as_ref() {
                if let Ok(btn) = a.Button() {
                    match btn {
                        SystemMediaTransportControlsButton::Play => {
                            emit_action(&app_btn, "play", None);
                        }
                        SystemMediaTransportControlsButton::Pause => {
                            emit_action(&app_btn, "pause", None);
                        }
                        SystemMediaTransportControlsButton::Stop => {
                            emit_action(&app_btn, "stop", None);
                        }
                        SystemMediaTransportControlsButton::Next => {
                            emit_action(&app_btn, "next", None);
                        }
                        SystemMediaTransportControlsButton::Previous => {
                            emit_action(&app_btn, "prev", None);
                        }
                        _ => {}
                    }
                }
            }
            Ok(())
        }));

        let app_seek = app.clone();
        let _ = smtc.PlaybackPositionChangeRequested(&TypedEventHandler::<
            SystemMediaTransportControls,
            PlaybackPositionChangeRequestedEventArgs,
        >::new(move |_sender, args| {
            if let Some(a) = args.as_ref() {
                if let Ok(ts) = a.RequestedPlaybackPosition() {
                    let sec = (ts.Duration as f64) / 10_000_000.0;
                    if sec.is_finite() && sec >= 0.0 {
                        emit_action(&app_seek, "seek", Some(sec));
                    }
                }
            }
            Ok(())
        }));

        Some(smtc)
    }

    unsafe fn create_taskbar_list() -> Option<ITaskbarList3> {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let tb =
            CoCreateInstance::<_, ITaskbarList3>(&TaskbarList, None, CLSCTX_INPROC_SERVER).ok()?;
        if tb.HrInit().is_ok() {
            Some(tb)
        } else {
            None
        }
    }

    fn write_tooltip(dst: &mut [u16; 260], text: &str) {
        dst.fill(0);
        for (i, unit) in text.encode_utf16().take(259).enumerate() {
            dst[i] = unit;
        }
    }

    fn build_thumb_buttons(snap: &SyncSnapshot, icons: Icons) -> [THUMBBUTTON; 5] {
        let make = |id: u32, icon: HICON, tip: &str| -> THUMBBUTTON {
            let mut btn = THUMBBUTTON {
                dwMask: THB_ICON | THB_TOOLTIP | THB_FLAGS,
                iId: id,
                iBitmap: 0,
                hIcon: icon,
                szTip: [0; 260],
                dwFlags: THBF_ENABLED,
            };
            write_tooltip(&mut btn.szTip, tip);
            btn
        };

        [
            make(
                BTN_DISLIKE,
                if snap.is_disliked {
                    icons.dislike_active
                } else {
                    icons.dislike
                },
                if snap.is_disliked {
                    &snap.labels.undislike
                } else {
                    &snap.labels.dislike
                },
            ),
            make(BTN_PREV, icons.prev, &snap.labels.prev),
            make(
                BTN_PLAY_PAUSE,
                if snap.is_playing {
                    icons.pause
                } else {
                    icons.play
                },
                if snap.is_playing {
                    &snap.labels.pause
                } else {
                    &snap.labels.play
                },
            ),
            make(BTN_NEXT, icons.next, &snap.labels.next),
            make(
                BTN_LIKE,
                if snap.is_liked {
                    icons.like_active
                } else {
                    icons.like
                },
                if snap.is_liked {
                    &snap.labels.unlike
                } else {
                    &snap.labels.like
                },
            ),
        ]
    }

    fn take_sync_snapshot() -> Option<SyncSnapshot> {
        let lock = STATE.get()?;
        let mut st = lock.lock().ok()?;
        let smtc_meta_dirty = st.smtc_meta_dirty;
        st.smtc_meta_dirty = false;
        let status_dirty = st.status_dirty;
        st.status_dirty = false;
        let thumb_dirty = st.thumb_dirty;
        st.thumb_dirty = false;
        let cover_updated = st.cover_updated;
        st.cover_updated = false;
        let taskbar_reset_needed = st.taskbar_reset_needed;
        st.taskbar_reset_needed = false;
        Some(SyncSnapshot {
            app: st.app.clone(),
            last_cover_url: st.last_cover_url.clone(),
            has_cover_bytes: st.cover_bytes.is_some(),
            is_playing: st.is_playing,
            is_liked: st.is_liked,
            is_disliked: st.is_disliked,
            has_track: st.has_track,
            title: st.title.clone(),
            artist: st.artist.clone(),
            album: st.album.clone(),
            position_sec: st.position_sec,
            duration_sec: st.duration_sec,
            smtc_meta_dirty,
            status_dirty,
            thumb_dirty,
            cover_updated,
            taskbar_reset_needed,
            show_cover_preview: st.show_cover_preview,
            labels: st.labels.clone(),
        })
    }

    unsafe fn run_sync_on_main_thread(hwnd: HWND) {
        if IN_SYNC.with(|c| c.get()) {
            RESYNC_NEEDED.with(|c| c.set(true));
            return;
        }
        IN_SYNC.with(|c| c.set(true));
        let _guard = SyncGuard;

        loop {
            RESYNC_NEEDED.with(|c| c.set(false));
            SYNC_POSTED.store(false, Ordering::Release);

            let Some(snap) = take_sync_snapshot() else {
                break;
            };

            // Read existing UI-thread handles with a minimal RefCell borrow
            let (mut smtc_opt, mut tb_opt, mut icons_opt, mut taskbar_added, mut iconic_enabled) =
                UI_STATE.with(|cell| {
                    let mut ui = cell.borrow_mut();
                    if snap.taskbar_reset_needed {
                        ui.taskbar_added = false;
                    }
                    (
                        ui.smtc.clone(),
                        ui.taskbar.clone(),
                        ui.icons,
                        ui.taskbar_added,
                        ui.iconic_enabled,
                    )
                });

            // Lazily create COM/WinRT/GDI handles outside any Mutex or RefCell borrow
            let mut smtc_created = false;
            if smtc_opt.is_none() {
                smtc_opt = create_smtc_for_window(hwnd, &snap.app);
                if let Some(ref s) = smtc_opt {
                    smtc_created = true;
                    UI_STATE.with(|cell| {
                        cell.borrow_mut().smtc = Some(s.clone());
                    });
                }
            }

            // 1. Update native Windows SMTC first so playback status/metadata never waits on Explorer COM calls
            if let Some(smtc) = smtc_opt {
                if smtc_created || snap.status_dirty {
                    let status = if !snap.has_track {
                        MediaPlaybackStatus::Stopped
                    } else if snap.is_playing {
                        MediaPlaybackStatus::Playing
                    } else {
                        MediaPlaybackStatus::Paused
                    };
                    let _ = smtc.SetPlaybackStatus(status);
                }

                if (smtc_created || snap.smtc_meta_dirty) && snap.has_track {
                    if let Ok(updater) = smtc.DisplayUpdater() {
                        let _ = updater.SetType(MediaPlaybackType::Music);
                        if let Ok(props) = updater.MusicProperties() {
                            let _ = props.SetTitle(&HSTRING::from(&snap.title));
                            let _ = props.SetArtist(&HSTRING::from(&snap.artist));
                            let _ = props.SetAlbumTitle(&HSTRING::from(&snap.album));
                        }
                        if let Some(url) = snap.last_cover_url.as_deref() {
                            if let Ok(uri) = Uri::CreateUri(&HSTRING::from(url)) {
                                if let Ok(stream_ref) =
                                    RandomAccessStreamReference::CreateFromUri(&uri)
                                {
                                    let _ = updater.SetThumbnail(&stream_ref);
                                }
                            }
                        }
                        let _ = updater.Update();
                    }
                }

                if snap.has_track && snap.duration_sec > 0.0 {
                    if let Ok(timeline) = SystemMediaTransportControlsTimelineProperties::new() {
                        let to_ticks = |sec: f64| -> TimeSpan {
                            TimeSpan {
                                Duration: (sec.max(0.0) * 10_000_000.0) as i64,
                            }
                        };
                        let _ = timeline.SetStartTime(to_ticks(0.0));
                        let _ = timeline.SetMinSeekTime(to_ticks(0.0));
                        let _ = timeline.SetEndTime(to_ticks(snap.duration_sec));
                        let _ = timeline.SetMaxSeekTime(to_ticks(snap.duration_sec));
                        let _ = timeline
                            .SetPosition(to_ticks(snap.position_sec.min(snap.duration_sec)));
                        let _ = smtc.UpdateTimelineProperties(&timeline);
                    }
                }
            }

            if tb_opt.is_none() {
                tb_opt = create_taskbar_list();
                if let Some(ref tb) = tb_opt {
                    UI_STATE.with(|cell| {
                        cell.borrow_mut().taskbar = Some(tb.clone());
                    });
                }
            }
            if icons_opt.is_none() {
                let created = create_all_icons();
                icons_opt = Some(created);
                UI_STATE.with(|cell| {
                    cell.borrow_mut().icons = Some(created);
                });
            }

            // 2. Update Taskbar ThumbBar buttons only when added or reaction/play state changed
            if let (Some(tb), Some(icons)) = (tb_opt, icons_opt) {
                if !taskbar_added {
                    let buttons = build_thumb_buttons(&snap, icons);
                    if tb.ThumbBarAddButtons(hwnd, &buttons).is_ok() {
                        taskbar_added = true;
                    }
                } else if snap.thumb_dirty {
                    let buttons = build_thumb_buttons(&snap, icons);
                    let _ = tb.ThumbBarUpdateButtons(hwnd, &buttons);
                }
            }

            // 3. Toggle iconic cover thumbnail on taskbar hover
            let want_iconic = snap.show_cover_preview && snap.has_track && snap.has_cover_bytes;
            if want_iconic != iconic_enabled {
                let val = BOOL::from(want_iconic);
                let _ = DwmSetWindowAttribute(
                    hwnd,
                    DWMWA_FORCE_ICONIC_REPRESENTATION,
                    &val as *const BOOL as *const c_void,
                    std::mem::size_of::<BOOL>() as u32,
                );
                let _ = DwmSetWindowAttribute(
                    hwnd,
                    DWMWA_HAS_ICONIC_BITMAP,
                    &val as *const BOOL as *const c_void,
                    std::mem::size_of::<BOOL>() as u32,
                );
                iconic_enabled = want_iconic;
                if want_iconic {
                    let _ = DwmInvalidateIconicBitmaps(hwnd);
                }
            } else if want_iconic && snap.cover_updated {
                let _ = DwmInvalidateIconicBitmaps(hwnd);
            }

            UI_STATE.with(|cell| {
                let mut ui = cell.borrow_mut();
                ui.taskbar_added = taskbar_added;
                ui.iconic_enabled = iconic_enabled;
            });

            if !RESYNC_NEEDED.with(|c| c.get()) {
                break;
            }
        }
    }

    unsafe fn cleanup_ui_state_on_main_thread() {
        let (icons_opt, _tb_opt, _smtc_opt) = UI_STATE.with(|cell| {
            let mut ui = cell.borrow_mut();
            ui.taskbar_added = false;
            ui.iconic_enabled = false;
            (ui.icons.take(), ui.taskbar.take(), ui.smtc.take())
        });
        if let Some(icons) = icons_opt {
            let _ = DestroyIcon(icons.dislike);
            let _ = DestroyIcon(icons.dislike_active);
            let _ = DestroyIcon(icons.prev);
            let _ = DestroyIcon(icons.play);
            let _ = DestroyIcon(icons.pause);
            let _ = DestroyIcon(icons.next);
            let _ = DestroyIcon(icons.like);
            let _ = DestroyIcon(icons.like_active);
        }
    }

    /// Decodes JPEG/PNG/WebP bytes via Windows Imaging Component (WIC) into a 32-bit BGRA HBITMAP.
    unsafe fn decode_cover_to_hbitmap(
        bytes: &[u8],
        target_w: u32,
        target_h: u32,
    ) -> Option<HBITMAP> {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let factory: IWICImagingFactory =
            CoCreateInstance(&CLSID_WICImagingFactory, None, CLSCTX_INPROC_SERVER).ok()?;
        let stream = factory.CreateStream().ok()?;
        stream.InitializeFromMemory(bytes).ok()?;
        let decoder = factory
            .CreateDecoderFromStream(&stream, std::ptr::null(), WICDecodeMetadataCacheOnLoad)
            .ok()?;
        let frame = decoder.GetFrame(0).ok()?;

        let scaler = factory.CreateBitmapScaler().ok()?;
        scaler
            .Initialize(&frame, target_w, target_h, WICBitmapInterpolationModeFant)
            .ok()?;

        let converter = factory.CreateFormatConverter().ok()?;
        converter
            .Initialize(
                &scaler,
                &GUID_WICPixelFormat32bppBGRA,
                WICBitmapDitherTypeNone,
                None,
                0.0,
                WICBitmapPaletteTypeCustom,
            )
            .ok()?;

        let bmi = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: target_w as i32,
                biHeight: -(target_h as i32), // top-down DIB
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                biSizeImage: target_w * target_h * 4,
                biXPelsPerMeter: 0,
                biYPelsPerMeter: 0,
                biClrUsed: 0,
                biClrImportant: 0,
            },
            bmiColors: [Default::default()],
        };

        let mut bits_ptr: *mut c_void = std::ptr::null_mut();
        let hbmp = CreateDIBSection(None, &bmi, DIB_RGB_COLORS, &mut bits_ptr, None, 0).ok()?;
        if bits_ptr.is_null() {
            let _ = DeleteObject(HGDIOBJ(hbmp.0));
            return None;
        }

        let stride = target_w * 4;
        let buf = std::slice::from_raw_parts_mut(bits_ptr as *mut u8, (stride * target_h) as usize);
        if converter.CopyPixels(std::ptr::null(), stride, buf).is_err() {
            let _ = DeleteObject(HGDIOBJ(hbmp.0));
            return None;
        }

        Some(hbmp)
    }

    // --- Procedural crisp 32x32 RGBA vector HICONs for Taskbar ThumbBar ---

    unsafe fn rgba_to_hicon(pixels_bgra: &[u8], size: i32) -> HICON {
        let bmi = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: size,
                biHeight: -size,
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                biSizeImage: (size * size * 4) as u32,
                biXPelsPerMeter: 0,
                biYPelsPerMeter: 0,
                biClrUsed: 0,
                biClrImportant: 0,
            },
            bmiColors: [Default::default()],
        };
        let mut bits_ptr: *mut c_void = std::ptr::null_mut();
        let Ok(hbm_color) =
            CreateDIBSection(None, &bmi, DIB_RGB_COLORS, &mut bits_ptr, None, 0)
        else {
            return HICON::default();
        };
        if !bits_ptr.is_null() {
            let dst = std::slice::from_raw_parts_mut(bits_ptr as *mut u8, pixels_bgra.len());
            dst.copy_from_slice(pixels_bgra);
        }
        let hbm_mask = CreateBitmap(size, size, 1, 1, None);
        let icon_info = ICONINFO {
            fIcon: BOOL(1),
            xHotspot: 0,
            yHotspot: 0,
            hbmMask: hbm_mask,
            hbmColor: hbm_color,
        };
        let hicon = CreateIconIndirect(&icon_info).unwrap_or_default();
        let _ = DeleteObject(HGDIOBJ(hbm_color.0));
        let _ = DeleteObject(HGDIOBJ(hbm_mask.0));
        hicon
    }

    // --- Embedded 32x32 RGBA PNG HICONs generated from app SVGs (public/icons/ui) ---

    const ICON_DISLIKE_PNG: &[u8] = include_bytes!("../icons/thumbbar/dislike.png");
    const ICON_DISLIKE_ACTIVE_PNG: &[u8] = include_bytes!("../icons/thumbbar/dislike_active.png");
    const ICON_PREV_PNG: &[u8] = include_bytes!("../icons/thumbbar/prev.png");
    const ICON_PLAY_PNG: &[u8] = include_bytes!("../icons/thumbbar/play.png");
    const ICON_PAUSE_PNG: &[u8] = include_bytes!("../icons/thumbbar/pause.png");
    const ICON_NEXT_PNG: &[u8] = include_bytes!("../icons/thumbbar/next.png");
    const ICON_LIKE_PNG: &[u8] = include_bytes!("../icons/thumbbar/like.png");
    const ICON_LIKE_ACTIVE_PNG: &[u8] = include_bytes!("../icons/thumbbar/like_active.png");

    unsafe fn png_bytes_to_hicon(bytes: &[u8]) -> HICON {
        const S: u32 = 32;
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let Ok(factory) =
            CoCreateInstance::<_, IWICImagingFactory>(&CLSID_WICImagingFactory, None, CLSCTX_INPROC_SERVER)
        else {
            return HICON::default();
        };
        let Ok(stream) = factory.CreateStream() else {
            return HICON::default();
        };
        if stream.InitializeFromMemory(bytes).is_err() {
            return HICON::default();
        }
        let Ok(decoder) =
            factory.CreateDecoderFromStream(&stream, std::ptr::null(), WICDecodeMetadataCacheOnLoad)
        else {
            return HICON::default();
        };
        let Ok(frame) = decoder.GetFrame(0) else {
            return HICON::default();
        };
        let Ok(converter) = factory.CreateFormatConverter() else {
            return HICON::default();
        };
        if converter
            .Initialize(
                &frame,
                &GUID_WICPixelFormat32bppBGRA,
                WICBitmapDitherTypeNone,
                None,
                0.0,
                WICBitmapPaletteTypeCustom,
            )
            .is_err()
        {
            return HICON::default();
        }
        let stride = S * 4;
        let mut buf = vec![0u8; (stride * S) as usize];
        if converter.CopyPixels(std::ptr::null(), stride, &mut buf).is_err() {
            return HICON::default();
        }
        // Premultiply RGB by alpha for clean Windows taskbar icon compositing
        for px in buf.chunks_exact_mut(4) {
            let a = px[3] as u16;
            px[0] = ((px[0] as u16 * a) / 255) as u8;
            px[1] = ((px[1] as u16 * a) / 255) as u8;
            px[2] = ((px[2] as u16 * a) / 255) as u8;
        }
        rgba_to_hicon(&buf, S as i32)
    }

    fn create_all_icons() -> Icons {
        unsafe {
            Icons {
                dislike: png_bytes_to_hicon(ICON_DISLIKE_PNG),
                dislike_active: png_bytes_to_hicon(ICON_DISLIKE_ACTIVE_PNG),
                prev: png_bytes_to_hicon(ICON_PREV_PNG),
                play: png_bytes_to_hicon(ICON_PLAY_PNG),
                pause: png_bytes_to_hicon(ICON_PAUSE_PNG),
                next: png_bytes_to_hicon(ICON_NEXT_PNG),
                like: png_bytes_to_hicon(ICON_LIKE_PNG),
                like_active: png_bytes_to_hicon(ICON_LIKE_ACTIVE_PNG),
            }
        }
    }

    pub fn update_labels(labels: ThumbLabels) {
        let Some(lock) = STATE.get() else {
            return;
        };
        let hwnd_opt = {
            let Ok(mut st) = lock.lock() else {
                return;
            };
            st.labels = labels;
            st.thumb_dirty = true;
            Some(HWND(st.hwnd_raw as *mut c_void))
        };
        if let Some(hwnd) = hwnd_opt {
            post_sync_ui(hwnd);
        }
    }

    pub fn shutdown() {
        let hwnd_opt = STATE
            .get()
            .and_then(|lock| lock.lock().ok())
            .map(|st| HWND(st.hwnd_raw as *mut c_void));
        if let Some(hwnd) = hwnd_opt {
            unsafe {
                let _ = PostMessageW(Some(hwnd), WM_GENESIS_SHUTDOWN, WPARAM(0), LPARAM(0));
            }
        }
    }
}

#[cfg(target_os = "linux")]
mod linux_imp {
    use super::{WindowsMediaActionEvent, WindowsMediaUpdate};
    use souvlaki::{
        MediaControlEvent, MediaControls, MediaMetadata, MediaPlayback, MediaPosition,
        PlatformConfig, SeekDirection,
    };
    use std::sync::atomic::{AtomicU64, Ordering};
    use std::sync::mpsc::{self, Sender};
    use std::sync::{Arc, Mutex, OnceLock};
    use std::time::Duration;
    use tauri::{AppHandle, Emitter};

    enum MediaCmd {
        Update(WindowsMediaUpdate),
        Shutdown,
    }

    static TX: OnceLock<Mutex<Option<Sender<MediaCmd>>>> = OnceLock::new();

    fn emit_action(app: &AppHandle, action: &str, seek_sec: Option<f64>) {
        let _ = app.emit(
            "windows-media:action",
            WindowsMediaActionEvent {
                action: action.to_string(),
                seek_sec,
            },
        );
    }

    pub fn init(app: &AppHandle) {
        let lock = TX.get_or_init(|| Mutex::new(None));
        if let Ok(g) = lock.lock() {
            if g.is_some() {
                return;
            }
        }

        let (tx, rx) = mpsc::channel::<MediaCmd>();
        let app_handle = app.clone();
        let last_pos_ms = Arc::new(AtomicU64::new(0));
        let last_dur_ms = Arc::new(AtomicU64::new(0));

        let pos_cb = Arc::clone(&last_pos_ms);
        let dur_cb = Arc::clone(&last_dur_ms);

        let spawned = std::thread::Builder::new()
            .name("linux-mpris".to_string())
            .spawn(move || {
                let config = PlatformConfig {
                    dbus_name: "app_genesis_yandexmusic",
                    display_name: "Genesis",
                    hwnd: None,
                };
                let mut controls = match MediaControls::new(config) {
                    Ok(c) => c,
                    Err(err) => {
                        tracing::warn!("Failed to initialize Linux MPRIS2 controls: {err:?}");
                        return;
                    }
                };

                let app_ev = app_handle.clone();
                if let Err(err) = controls.attach(move |event: MediaControlEvent| match event {
                    MediaControlEvent::Play => emit_action(&app_ev, "play", None),
                    MediaControlEvent::Pause => emit_action(&app_ev, "pause", None),
                    MediaControlEvent::Toggle => emit_action(&app_ev, "play_pause", None),
                    MediaControlEvent::Stop => emit_action(&app_ev, "stop", None),
                    MediaControlEvent::Next => emit_action(&app_ev, "next", None),
                    MediaControlEvent::Previous => emit_action(&app_ev, "prev", None),
                    MediaControlEvent::SetPosition(MediaPosition(pos)) => {
                        emit_action(&app_ev, "seek", Some(pos.as_secs_f64()));
                    }
                    MediaControlEvent::SeekBy(dir, delta) => {
                        let cur = pos_cb.load(Ordering::Acquire) as i64;
                        let dur = dur_cb.load(Ordering::Acquire) as i64;
                        let d = delta.as_millis() as i64;
                        let next = match dir {
                            SeekDirection::Forward => cur.saturating_add(d),
                            SeekDirection::Backward => cur.saturating_sub(d),
                        };
                        let clamped = if dur > 0 {
                            next.clamp(0, dur)
                        } else {
                            next.max(0)
                        };
                        emit_action(&app_ev, "seek", Some(clamped as f64 / 1000.0));
                    }
                    MediaControlEvent::Raise => {
                        crate::tray::reveal_main_window(&app_ev);
                    }
                    _ => {}
                }) {
                    tracing::warn!("Failed to attach Linux MPRIS2 event handler: {err:?}");
                    return;
                }

                while let Ok(cmd) = rx.recv() {
                    match cmd {
                        MediaCmd::Shutdown => {
                            let _ = controls.set_playback(MediaPlayback::Stopped);
                            let _ = controls.detach();
                            break;
                        }
                        MediaCmd::Update(upd) => {
                            let pos_ms = (upd.position_sec.max(0.0) * 1000.0).round() as u64;
                            let dur_ms = (upd.duration_sec.max(0.0) * 1000.0).round() as u64;
                            last_pos_ms.store(pos_ms, Ordering::Release);
                            last_dur_ms.store(dur_ms, Ordering::Release);

                            if upd.track_id.is_empty() || upd.track_id == "idle" {
                                let _ = controls.set_playback(MediaPlayback::Stopped);
                                continue;
                            }

                            let duration = (upd.duration_sec > 0.0)
                                .then(|| Duration::from_secs_f64(upd.duration_sec));
                            let cover_url = upd
                                .cover_url
                                .as_deref()
                                .map(str::trim)
                                .filter(|s| !s.is_empty());

                            let _ = controls.set_metadata(MediaMetadata {
                                title: Some(&upd.title),
                                artist: Some(&upd.artist),
                                album: Some(&upd.album),
                                cover_url,
                                duration,
                            });

                            let progress =
                                Some(MediaPosition(Duration::from_secs_f64(upd.position_sec.max(0.0))));
                            let playback = if upd.is_playing {
                                MediaPlayback::Playing { progress }
                            } else {
                                MediaPlayback::Paused { progress }
                            };
                            let _ = controls.set_playback(playback);
                        }
                    }
                }
            });

        if spawned.is_ok() {
            if let Ok(mut g) = lock.lock() {
                *g = Some(tx);
            }
        }
    }

    pub fn update(upd: WindowsMediaUpdate) {
        if let Some(tx) = TX
            .get()
            .and_then(|lock| lock.lock().ok())
            .and_then(|g| g.clone())
        {
            let _ = tx.send(MediaCmd::Update(upd));
        }
    }

    pub fn shutdown() {
        if let Some(tx) = TX
            .get()
            .and_then(|lock| lock.lock().ok())
            .and_then(|mut g| g.take())
        {
            let _ = tx.send(MediaCmd::Shutdown);
        }
    }
}

pub fn init(app: &AppHandle) {
    #[cfg(target_os = "windows")]
    imp::init(app);
    #[cfg(target_os = "linux")]
    linux_imp::init(app);
    #[cfg(not(any(target_os = "windows", target_os = "linux")))]
    let _ = app;
}

pub fn update_labels(labels: ThumbLabels) {
    #[cfg(target_os = "windows")]
    imp::update_labels(labels);
    #[cfg(not(target_os = "windows"))]
    let _ = labels;
}

pub fn shutdown() {
    #[cfg(target_os = "windows")]
    imp::shutdown();
    #[cfg(target_os = "linux")]
    linux_imp::shutdown();
}

#[tauri::command]
pub async fn update_windows_media_state(
    state: tauri::State<'_, crate::AppState>,
    update: WindowsMediaUpdate,
) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        let http = state.client.read().await.http().clone();
        imp::update(http, update);
    }
    #[cfg(target_os = "linux")]
    {
        let _ = state;
        linux_imp::update(update);
    }
    #[cfg(not(any(target_os = "windows", target_os = "linux")))]
    {
        let _ = (state, update);
    }
    Ok(())
}
