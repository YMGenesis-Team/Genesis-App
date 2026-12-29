use serde::Deserialize;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscordRpcUpdate {
    pub enabled: bool,
    pub client_id: Option<String>,
    pub show_button: bool,
    pub track_id: String,
    pub album_id: Option<u64>,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub cover_url: Option<String>,
    pub is_playing: bool,
    pub position_sec: f64,
    pub duration_sec: f64,
}

#[cfg(any(target_os = "windows", target_os = "linux"))]
mod imp {
    use super::DiscordRpcUpdate;
    use std::io::{Read, Write};
    use std::sync::mpsc::{self, Sender};
    use std::time::{SystemTime, UNIX_EPOCH};

    const DEFAULT_CLIENT_ID: &str = "1124055337234858005";
    const OP_HANDSHAKE: u32 = 0;
    const OP_FRAME: u32 = 1;
    const OP_CLOSE: u32 = 2;

    #[cfg(target_os = "windows")]
    type IpcConn = std::fs::File;

    #[cfg(target_os = "linux")]
    type IpcConn = std::os::unix::net::UnixStream;

    enum RpcCmd {
        Update(DiscordRpcUpdate),
        Shutdown,
    }

    pub struct DiscordRpcManager {
        tx: Sender<RpcCmd>,
    }

    impl DiscordRpcManager {
        pub fn start() -> Self {
            let (tx, rx) = mpsc::channel::<RpcCmd>();
            std::thread::spawn(move || {
                let mut pipe: Option<IpcConn> = None;
                let mut active_client_id = String::new();
                let mut nonce_counter: u64 = 1;

                while let Ok(cmd) = rx.recv() {
                    match cmd {
                        RpcCmd::Shutdown => {
                            if let Some(mut f) = pipe.take() {
                                let _ = clear_activity(&mut f, &mut nonce_counter);
                                let _ = write_frame(&mut f, OP_CLOSE, "{}");
                            }
                            break;
                        }
                        RpcCmd::Update(upd) => {
                            let desired_id = upd
                                .client_id
                                .as_deref()
                                .map(str::trim)
                                .filter(|s| !s.is_empty())
                                .unwrap_or(DEFAULT_CLIENT_ID)
                                .to_string();

                            let should_show = upd.enabled
                                && upd.is_playing
                                && !upd.track_id.is_empty()
                                && upd.track_id != "idle";

                            if !should_show {
                                if let Some(ref mut f) = pipe {
                                    if clear_activity(f, &mut nonce_counter).is_err() {
                                        pipe = None;
                                    }
                                }
                                continue;
                            }

                            // Reconnect if client_id changed or pipe not open
                            if pipe.is_none() || active_client_id != desired_id {
                                if let Some(mut old) = pipe.take() {
                                    let _ = clear_activity(&mut old, &mut nonce_counter);
                                    let _ = write_frame(&mut old, OP_CLOSE, "{}");
                                }
                                if let Some(new_pipe) = connect_and_handshake(&desired_id) {
                                    active_client_id = desired_id;
                                    pipe = Some(new_pipe);
                                } else {
                                    continue;
                                }
                            }

                            if let Some(ref mut f) = pipe {
                                if send_activity(f, &upd, &mut nonce_counter).is_err() {
                                    pipe = None;
                                }
                            }
                        }
                    }
                }
            });
            Self { tx }
        }

        pub fn update(&self, upd: DiscordRpcUpdate) {
            let _ = self.tx.send(RpcCmd::Update(upd));
        }

        pub fn shutdown(&self) {
            let _ = self.tx.send(RpcCmd::Shutdown);
        }
    }

    #[cfg(target_os = "windows")]
    fn connect_and_handshake(client_id: &str) -> Option<IpcConn> {
        use std::fs::OpenOptions;
        for idx in 0..10 {
            let path = format!(r"\\.\pipe\discord-ipc-{idx}");
            if let Ok(mut file) = OpenOptions::new().read(true).write(true).open(&path) {
                let handshake = serde_json::json!({
                    "v": 1,
                    "client_id": client_id,
                })
                .to_string();
                if write_frame(&mut file, OP_HANDSHAKE, &handshake).is_ok()
                    && read_frame(&mut file).is_ok()
                {
                    return Some(file);
                }
            }
        }
        None
    }

    #[cfg(target_os = "linux")]
    fn connect_and_handshake(client_id: &str) -> Option<IpcConn> {
        use std::os::unix::net::UnixStream;
        use std::path::PathBuf;
        use std::time::Duration;

        let mut dirs: Vec<PathBuf> = Vec::new();
        if let Some(runtime_dir) = std::env::var_os("XDG_RUNTIME_DIR") {
            let base = PathBuf::from(runtime_dir);
            dirs.push(base.clone());
            // Flatpak Discord IPC path
            dirs.push(base.join("app/com.discordapp.Discord"));
            // Snap Discord IPC path
            dirs.push(base.join("snap.discord"));
        }
        for key in ["TMPDIR", "TMP", "TEMP"] {
            if let Some(val) = std::env::var_os(key) {
                let p = PathBuf::from(val);
                if !dirs.contains(&p) {
                    dirs.push(p);
                }
            }
        }
        let tmp = PathBuf::from("/tmp");
        if !dirs.contains(&tmp) {
            dirs.push(tmp);
        }

        let handshake = serde_json::json!({
            "v": 1,
            "client_id": client_id,
        })
        .to_string();

        for dir in dirs {
            if !dir.is_dir() {
                continue;
            }
            for idx in 0..10 {
                let sock_path = dir.join(format!("discord-ipc-{idx}"));
                if !sock_path.exists() {
                    continue;
                }
                if let Ok(mut stream) = UnixStream::connect(&sock_path) {
                    let _ = stream.set_read_timeout(Some(Duration::from_secs(2)));
                    let _ = stream.set_write_timeout(Some(Duration::from_secs(2)));
                    if write_frame(&mut stream, OP_HANDSHAKE, &handshake).is_ok()
                        && read_frame(&mut stream).is_ok()
                    {
                        return Some(stream);
                    }
                }
            }
        }
        None
    }

    fn write_frame(conn: &mut impl Write, opcode: u32, payload: &str) -> std::io::Result<()> {
        let bytes = payload.as_bytes();
        let mut header = [0u8; 8];
        header[0..4].copy_from_slice(&opcode.to_le_bytes());
        header[4..8].copy_from_slice(&(bytes.len() as u32).to_le_bytes());
        conn.write_all(&header)?;
        conn.write_all(bytes)?;
        conn.flush()
    }

    fn read_frame(conn: &mut impl Read) -> std::io::Result<String> {
        let mut header = [0u8; 8];
        conn.read_exact(&mut header)?;
        let len = u32::from_le_bytes([header[4], header[5], header[6], header[7]]) as usize;
        let capped = len.min(65536);
        let mut buf = vec![0u8; capped];
        if capped > 0 {
            conn.read_exact(&mut buf)?;
        }
        Ok(String::from_utf8_lossy(&buf).into_owned())
    }

    fn clear_activity(conn: &mut (impl Read + Write), nonce: &mut u64) -> std::io::Result<()> {
        *nonce += 1;
        let payload = serde_json::json!({
            "cmd": "SET_ACTIVITY",
            "args": {
                "pid": std::process::id(),
                "activity": serde_json::Value::Null
            },
            "nonce": format!("genesis-clear-{}", *nonce)
        })
        .to_string();
        write_frame(conn, OP_FRAME, &payload)?;
        let _ = read_frame(conn)?;
        Ok(())
    }

    fn send_activity(
        conn: &mut (impl Read + Write),
        upd: &DiscordRpcUpdate,
        nonce: &mut u64,
    ) -> std::io::Result<()> {
        *nonce += 1;
        let now_ms = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_millis() as i64)
            .unwrap_or(0);

        let pos_ms = (upd.position_sec.max(0.0) * 1000.0) as i64;
        let dur_ms = (upd.duration_sec.max(0.0) * 1000.0) as i64;
        let start_ms = now_ms - pos_ms;

        let mut activity = serde_json::Map::new();
        // ActivityType 2 = Listening
        activity.insert("type".to_string(), serde_json::json!(2));
        activity.insert(
            "details".to_string(),
            serde_json::json!(truncate_str(&upd.title, 120)),
        );
        activity.insert(
            "state".to_string(),
            serde_json::json!(truncate_str(&upd.artist, 120)),
        );

        if dur_ms > 0 {
            activity.insert(
                "timestamps".to_string(),
                serde_json::json!({
                    "start": start_ms,
                    "end": start_ms + dur_ms
                }),
            );
        } else {
            activity.insert(
                "timestamps".to_string(),
                serde_json::json!({ "start": start_ms }),
            );
        }

        if let Some(cover) = upd.cover_url.as_deref().filter(|s| s.starts_with("http")) {
            let large_text = if upd.album.trim().is_empty() {
                "Genesis"
            } else {
                upd.album.as_str()
            };
            activity.insert(
                "assets".to_string(),
                serde_json::json!({
                    "large_image": cover,
                    "large_text": truncate_str(large_text, 120)
                }),
            );
        }

        if upd.show_button && !upd.track_id.starts_with("local:") {
            let track_url = if let Some(aid) = upd.album_id {
                format!("https://music.yandex.ru/album/{aid}/track/{}", upd.track_id)
            } else {
                format!("https://music.yandex.ru/track/{}", upd.track_id)
            };
            activity.insert(
                "buttons".to_string(),
                serde_json::json!([{
                    "label": "Слушать в Яндекс Музыке",
                    "url": track_url
                }]),
            );
        }

        let payload = serde_json::json!({
            "cmd": "SET_ACTIVITY",
            "args": {
                "pid": std::process::id(),
                "activity": serde_json::Value::Object(activity)
            },
            "nonce": format!("genesis-act-{}", *nonce)
        })
        .to_string();

        write_frame(conn, OP_FRAME, &payload)?;
        let _ = read_frame(conn)?;
        Ok(())
    }

    fn truncate_str(s: &str, max_chars: usize) -> String {
        let mut out: String = s.chars().take(max_chars).collect();
        if out.len() < 2 {
            out.push(' ');
        }
        out
    }
}

pub struct DiscordRpcState {
    #[cfg(any(target_os = "windows", target_os = "linux"))]
    manager: imp::DiscordRpcManager,
}

impl Default for DiscordRpcState {
    fn default() -> Self {
        #[cfg(any(target_os = "windows", target_os = "linux"))]
        {
            Self {
                manager: imp::DiscordRpcManager::start(),
            }
        }
        #[cfg(not(any(target_os = "windows", target_os = "linux")))]
        {
            Self {}
        }
    }
}

impl DiscordRpcState {
    pub fn shutdown(&self) {
        #[cfg(any(target_os = "windows", target_os = "linux"))]
        self.manager.shutdown();
    }
}

#[tauri::command]
pub async fn update_discord_rpc(
    state: tauri::State<'_, DiscordRpcState>,
    update: DiscordRpcUpdate,
) -> Result<(), String> {
    #[cfg(any(target_os = "windows", target_os = "linux"))]
    {
        state.manager.update(update);
    }
    #[cfg(not(any(target_os = "windows", target_os = "linux")))]
    {
        let _ = (state, update);
    }
    Ok(())
}
