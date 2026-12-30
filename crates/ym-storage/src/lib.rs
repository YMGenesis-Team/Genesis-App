use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{params, Connection};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use thiserror::Error;
use uuid::Uuid;

const KEYRING_SERVICE: &str = "app.genesis.yandexmusic";
const KEYRING_ACCOUNT: &str = "oauth_token";
const ANDROID_TOKEN_FILE: &str = "auth_token";
const ANDROID_TOKEN_TMP_FILE: &str = "auth_token.tmp";

static TOKEN_STORAGE_DIR: std::sync::OnceLock<PathBuf> = std::sync::OnceLock::new();

#[derive(Debug, Error)]
pub enum StorageError {
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),

    #[error("Serialization error: {0}")]
    Json(#[from] serde_json::Error),

    #[error("SQLite error: {0}")]
    Sqlite(#[from] rusqlite::Error),

    #[error("Keyring error: {0}")]
    Keyring(String),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StoragePaths {
    pub app_data_dir: PathBuf,
    pub cache_dir: PathBuf,
    pub offline_dir: PathBuf,
    pub themes_dir: PathBuf,
    pub db_path: PathBuf,
}

impl StoragePaths {
    pub fn new(app_data_dir: PathBuf, app_cache_dir: PathBuf) -> Self {
        Self {
            cache_dir: app_cache_dir.join("stream"),
            offline_dir: app_data_dir.join("offline"),
            themes_dir: app_data_dir.join("themes"),
            db_path: app_data_dir.join("genesis.sqlite"),
            app_data_dir,
        }
    }

    pub fn from_root(app_data_dir: PathBuf) -> Self {
        let fallback_cache = app_data_dir.join("cache");
        Self::new(app_data_dir, fallback_cache)
    }

    pub fn ensure_dirs(&self) -> Result<(), StorageError> {
        std::fs::create_dir_all(&self.app_data_dir)?;
        std::fs::create_dir_all(&self.cache_dir)?;
        std::fs::create_dir_all(&self.offline_dir)?;
        std::fs::create_dir_all(&self.themes_dir)?;
        Ok(())
    }
}

pub struct StorageDb {
    conn: Mutex<Connection>,
}

impl StorageDb {
    pub fn open(paths: &StoragePaths) -> Result<Self, StorageError> {
        paths.ensure_dirs()?;
        let conn = Connection::open(&paths.db_path)?;
        conn.execute_batch(
            "
            PRAGMA journal_mode = WAL;
            CREATE TABLE IF NOT EXISTS kv (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL,
                updated_at INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS track_cache (
                id TEXT PRIMARY KEY,
                payload TEXT NOT NULL,
                updated_at INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS play_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                track_id TEXT NOT NULL,
                title TEXT NOT NULL,
                artist TEXT NOT NULL,
                album TEXT NOT NULL DEFAULT '',
                cover_url TEXT,
                played_sec INTEGER NOT NULL,
                played_at INTEGER NOT NULL,
                day_key TEXT NOT NULL,
                hour INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_play_events_played_at ON play_events(played_at);
            CREATE INDEX IF NOT EXISTS idx_play_events_day_key ON play_events(day_key);
            CREATE TABLE IF NOT EXISTS sync_peers (
                peer_device_id TEXT PRIMARY KEY,
                peer_name TEXT NOT NULL,
                peer_platform TEXT NOT NULL DEFAULT 'desktop',
                last_addr TEXT NOT NULL DEFAULT '',
                last_sync_at INTEGER NOT NULL DEFAULT 0,
                last_sent_local_id INTEGER NOT NULL DEFAULT 0,
                last_received_remote_id INTEGER NOT NULL DEFAULT 0,
                total_synced_in INTEGER NOT NULL DEFAULT 0,
                total_synced_out INTEGER NOT NULL DEFAULT 0
            );
            ",
        )?;

        // Migrate play_events for cross-device deduplication (event_uid + origin_device_id)
        let mut has_event_uid = false;
        let mut has_origin_device_id = false;
        {
            let mut stmt = conn.prepare("PRAGMA table_info(play_events)")?;
            let cols = stmt.query_map([], |r| r.get::<_, String>(1))?;
            for col in cols.flatten() {
                if col == "event_uid" {
                    has_event_uid = true;
                } else if col == "origin_device_id" {
                    has_origin_device_id = true;
                }
            }
        }
        if !has_event_uid {
            conn.execute("ALTER TABLE play_events ADD COLUMN event_uid TEXT", [])?;
        }
        if !has_origin_device_id {
            conn.execute(
                "ALTER TABLE play_events ADD COLUMN origin_device_id TEXT",
                [],
            )?;
        }

        let dev_id = {
            let existing: Option<String> = {
                let mut stmt = conn.prepare("SELECT value FROM kv WHERE key = 'device_id'")?;
                let mut rows = stmt.query([])?;
                if let Some(row) = rows.next()? {
                    Some(row.get(0)?)
                } else {
                    None
                }
            };
            match existing {
                Some(v) if !v.is_empty() => v,
                _ => {
                    let id = Uuid::new_v4().to_string();
                    conn.execute(
                        "INSERT INTO kv (key, value, updated_at) VALUES ('device_id', ?1, ?2)
                         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
                        params![id, Self::now_unix()],
                    )?;
                    id
                }
            }
        };

        conn.execute(
            "UPDATE play_events
             SET origin_device_id = COALESCE(NULLIF(origin_device_id, ''), ?1),
                 event_uid = ?1 || ':' || id
             WHERE event_uid IS NULL OR event_uid = ''",
            params![dev_id],
        )?;
        conn.execute(
            "CREATE UNIQUE INDEX IF NOT EXISTS idx_play_events_event_uid ON play_events(event_uid)",
            [],
        )?;

        Ok(Self {
            conn: Mutex::new(conn),
        })
    }

    fn now_unix() -> i64 {
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs() as i64)
            .unwrap_or(0)
    }

    pub fn get_kv(&self, key: &str) -> Result<Option<String>, StorageError> {
        let conn = self.conn.lock().expect("sqlite lock poisoned");
        let mut stmt = conn.prepare("SELECT value FROM kv WHERE key = ?1")?;
        let mut rows = stmt.query(params![key])?;
        if let Some(row) = rows.next()? {
            Ok(Some(row.get(0)?))
        } else {
            Ok(None)
        }
    }

    pub fn set_kv(&self, key: &str, value: &str) -> Result<(), StorageError> {
        let conn = self.conn.lock().expect("sqlite lock poisoned");
        conn.execute(
            "INSERT INTO kv (key, value, updated_at) VALUES (?1, ?2, ?3)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
            params![key, value, Self::now_unix()],
        )?;
        Ok(())
    }

    pub fn delete_kv(&self, key: &str) -> Result<(), StorageError> {
        let conn = self.conn.lock().expect("sqlite lock poisoned");
        conn.execute("DELETE FROM kv WHERE key = ?1", params![key])?;
        Ok(())
    }

    pub fn get_json<T: DeserializeOwned>(&self, key: &str) -> Result<Option<T>, StorageError> {
        match self.get_kv(key)? {
            Some(raw) => Ok(Some(serde_json::from_str(&raw)?)),
            None => Ok(None),
        }
    }

    pub fn set_json<T: Serialize>(&self, key: &str, value: &T) -> Result<(), StorageError> {
        let raw = serde_json::to_string(value)?;
        self.set_kv(key, &raw)
    }

    /// Returns a persistent device UUID, generating and saving it on first run.
    pub fn get_or_create_device_id(&self) -> Result<String, StorageError> {
        if let Some(existing) = self.get_kv("device_id")? {
            if !existing.is_empty() {
                return Ok(existing);
            }
        }
        let id = Uuid::new_v4().to_string();
        self.set_kv("device_id", &id)?;
        Ok(id)
    }

    #[allow(clippy::too_many_arguments)]
    pub fn record_play_event(
        &self,
        track_id: &str,
        title: &str,
        artist: &str,
        album: &str,
        cover_url: Option<&str>,
        played_sec: i64,
        day_key: &str,
        hour: i64,
    ) -> Result<(), StorageError> {
        if played_sec < 5 || track_id.is_empty() || track_id == "idle" {
            return Ok(());
        }
        let origin_device_id = self.get_or_create_device_id()?;
        let event_uid = Uuid::new_v4().to_string();
        let conn = self.conn.lock().expect("sqlite lock poisoned");
        conn.execute(
            "INSERT INTO play_events (track_id, title, artist, album, cover_url, played_sec, played_at, day_key, hour, event_uid, origin_device_id)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
            params![
                track_id,
                title,
                artist,
                album,
                cover_url,
                played_sec,
                Self::now_unix(),
                day_key,
                hour.clamp(0, 23),
                event_uid,
                origin_device_id
            ],
        )?;
        Ok(())
    }

    pub fn get_listening_stats(
        &self,
        period: &str,
        sort: Option<&str>,
        today_start_unix: Option<i64>,
        start_unix: Option<i64>,
        end_unix: Option<i64>,
    ) -> Result<ListeningStatsDto, StorageError> {
        let now = Self::now_unix();
        let (since, until, prev_window): (i64, Option<i64>, Option<(i64, i64)>) = match period {
            "custom" => {
                if let (Some(s), Some(e)) = (start_unix, end_unix) {
                    if e > s {
                        let span = e - s;
                        (s, Some(e), Some((s - span, s)))
                    } else {
                        let fallback = today_start_unix
                            .map(|t| t - 29 * 86_400)
                            .unwrap_or(now - 30 * 86_400);
                        (fallback, None, Some((fallback - 30 * 86_400, fallback)))
                    }
                } else {
                    let fallback = today_start_unix
                        .map(|t| t - 29 * 86_400)
                        .unwrap_or(now - 30 * 86_400);
                    (fallback, None, Some((fallback - 30 * 86_400, fallback)))
                }
            }
            "today" => {
                let s = today_start_unix.unwrap_or(now - 86_400);
                (s, None, Some((s - 86_400, s)))
            }
            "week" => {
                let s = today_start_unix
                    .map(|t| t - 6 * 86_400)
                    .unwrap_or(now - 7 * 86_400);
                (s, None, Some((s - 7 * 86_400, s)))
            }
            "month" => {
                let s = today_start_unix
                    .map(|t| t - 29 * 86_400)
                    .unwrap_or(now - 30 * 86_400);
                (s, None, Some((s - 30 * 86_400, s)))
            }
            "year" => {
                let s = today_start_unix
                    .map(|t| t - 364 * 86_400)
                    .unwrap_or(now - 365 * 86_400);
                (s, None, Some((s - 365 * 86_400, s)))
            }
            _ => (0, None, None),
        };
        let until_bound = until.unwrap_or(i64::MAX);

        let order_clause = if sort == Some("plays") {
            "ORDER BY plays DESC, secs DESC"
        } else {
            "ORDER BY secs DESC, plays DESC"
        };

        let conn = self.conn.lock().expect("sqlite lock poisoned");

        let (total_seconds, total_plays, unique_tracks, unique_artists, unique_albums, active_days): (
            i64,
            i64,
            i64,
            i64,
            i64,
            i64,
        ) = conn.query_row(
            "SELECT COALESCE(SUM(played_sec), 0), COUNT(*), COUNT(DISTINCT track_id),
                    COUNT(DISTINCT CASE WHEN artist != '' THEN artist END),
                    COUNT(DISTINCT CASE WHEN album != '' THEN album END),
                    COUNT(DISTINCT day_key)
             FROM play_events WHERE played_at >= ?1 AND played_at < ?2",
            params![since, until_bound],
            |r| {
                Ok((
                    r.get(0)?,
                    r.get(1)?,
                    r.get(2)?,
                    r.get(3)?,
                    r.get(4)?,
                    r.get(5)?,
                ))
            },
        )?;

        let (previous_seconds, previous_plays) = if let Some((ps, pe)) = prev_window {
            let (p_sec, p_plays): (i64, i64) = conn.query_row(
                "SELECT COALESCE(SUM(played_sec), 0), COUNT(*)
                 FROM play_events WHERE played_at >= ?1 AND played_at < ?2",
                params![ps, pe],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )?;
            (Some(p_sec), Some(p_plays))
        } else {
            (None, None)
        };

        // Top 15 tracks
        let mut top_tracks = Vec::new();
        {
            let sql = format!(
                "SELECT track_id, title, artist, MAX(cover_url), COUNT(*) as plays, SUM(played_sec) as secs
                 FROM play_events
                 WHERE played_at >= ?1 AND played_at < ?2
                 GROUP BY track_id
                 {order_clause}
                 LIMIT 15"
            );
            let mut stmt = conn.prepare(&sql)?;
            let rows = stmt.query_map(params![since, until_bound], |r| {
                Ok(StatTopTrack {
                    track_id: r.get(0)?,
                    title: r.get(1)?,
                    artist: r.get(2)?,
                    cover_url: r.get(3)?,
                    plays: r.get(4)?,
                    seconds: r.get(5)?,
                })
            })?;
            for row in rows.flatten() {
                top_tracks.push(row);
            }
        }

        // Top 15 artists
        let mut top_artists = Vec::new();
        {
            let sql = format!(
                "SELECT artist, MAX(cover_url), COUNT(*) as plays, SUM(played_sec) as secs
                 FROM play_events
                 WHERE played_at >= ?1 AND played_at < ?2 AND artist != ''
                 GROUP BY artist
                 {order_clause}
                 LIMIT 15"
            );
            let mut stmt = conn.prepare(&sql)?;
            let rows = stmt.query_map(params![since, until_bound], |r| {
                Ok(StatTopArtist {
                    artist: r.get(0)?,
                    cover_url: r.get(1)?,
                    plays: r.get(2)?,
                    seconds: r.get(3)?,
                })
            })?;
            for row in rows.flatten() {
                top_artists.push(row);
            }
        }

        // Top 15 albums
        let mut top_albums = Vec::new();
        {
            let sql = format!(
                "SELECT album, artist, MAX(cover_url), COUNT(*) as plays, SUM(played_sec) as secs
                 FROM play_events
                 WHERE played_at >= ?1 AND played_at < ?2 AND album != ''
                 GROUP BY album, artist
                 {order_clause}
                 LIMIT 15"
            );
            let mut stmt = conn.prepare(&sql)?;
            let rows = stmt.query_map(params![since, until_bound], |r| {
                Ok(StatTopAlbum {
                    album: r.get(0)?,
                    artist: r.get(1)?,
                    cover_url: r.get(2)?,
                    plays: r.get(3)?,
                    seconds: r.get(4)?,
                })
            })?;
            for row in rows.flatten() {
                top_albums.push(row);
            }
        }

        // Daily activity across selected period (also feeds period-scoped calendar heatmap)
        let mut daily_activity = Vec::new();
        {
            let mut stmt = conn.prepare(
                "SELECT day_key, SUM(played_sec) as secs, COUNT(*) as plays
                 FROM play_events
                 WHERE played_at >= ?1 AND played_at < ?2
                 GROUP BY day_key
                 ORDER BY day_key ASC
                 LIMIT 2000",
            )?;
            let rows = stmt.query_map(params![since, until_bound], |r| {
                Ok(StatDayBucket {
                    day_key: r.get(0)?,
                    seconds: r.get(1)?,
                    plays: r.get(2)?,
                })
            })?;
            for row in rows.flatten() {
                daily_activity.push(row);
            }
        }
        let heatmap_activity = daily_activity.clone();

        // Hourly activity (0..23)
        let mut hour_secs = [0i64; 24];
        {
            let mut stmt = conn.prepare(
                "SELECT hour, SUM(played_sec)
                 FROM play_events
                 WHERE played_at >= ?1 AND played_at < ?2
                 GROUP BY hour",
            )?;
            let rows = stmt.query_map(params![since, until_bound], |r| {
                Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?))
            })?;
            for (h, s) in rows.flatten() {
                if (0..24).contains(&h) {
                    hour_secs[h as usize] = s;
                }
            }
        }
        let hourly_activity: Vec<StatHourBucket> = hour_secs
            .into_iter()
            .enumerate()
            .map(|(h, seconds)| StatHourBucket {
                hour: h as i64,
                seconds,
            })
            .collect();

        // Recent plays (last 20 overall)
        let mut recent_plays = Vec::new();
        {
            let mut stmt = conn.prepare(
                "SELECT track_id, title, artist, album, cover_url, played_sec, played_at
                 FROM play_events
                 ORDER BY played_at DESC, id DESC
                 LIMIT 20",
            )?;
            let rows = stmt.query_map([], |r| {
                Ok(StatRecentPlay {
                    track_id: r.get(0)?,
                    title: r.get(1)?,
                    artist: r.get(2)?,
                    album: r.get(3)?,
                    cover_url: r.get(4)?,
                    played_sec: r.get(5)?,
                    played_at: r.get(6)?,
                })
            })?;
            for row in rows.flatten() {
                recent_plays.push(row);
            }
        }

        // Consecutive listening streak & best streak across all history
        let mut all_days = Vec::new();
        {
            let mut stmt = conn.prepare(
                "SELECT DISTINCT CAST(played_at / 86400 AS INTEGER) as d
                 FROM play_events
                 ORDER BY d DESC",
            )?;
            let rows = stmt.query_map([], |r| r.get::<_, i64>(0))?;
            for d in rows.flatten() {
                all_days.push(d);
            }
        }
        let today_day = now / 86_400;
        let mut streak_days: i64 = 0;
        if let Some(&first) = all_days.first() {
            if first >= today_day - 1 {
                let mut expected = first;
                for &d in &all_days {
                    if d == expected {
                        streak_days += 1;
                        expected -= 1;
                    } else if d < expected {
                        break;
                    }
                }
            }
        }
        let mut best_streak_days: i64 = 0;
        let mut cur_run: i64 = 0;
        let mut prev_day: Option<i64> = None;
        for &d in &all_days {
            if let Some(p) = prev_day {
                if d == p - 1 {
                    cur_run += 1;
                } else if d < p - 1 {
                    cur_run = 1;
                }
            } else {
                cur_run = 1;
            }
            if cur_run > best_streak_days {
                best_streak_days = cur_run;
            }
            prev_day = Some(d);
        }

        let earliest_played_at: Option<i64> = conn
            .query_row("SELECT MIN(played_at) FROM play_events", [], |r| r.get(0))
            .ok()
            .flatten();

        Ok(ListeningStatsDto {
            total_seconds,
            previous_seconds,
            total_plays,
            previous_plays,
            unique_tracks,
            unique_artists,
            unique_albums,
            streak_days,
            best_streak_days,
            active_days,
            earliest_played_at,
            top_tracks,
            top_artists,
            top_albums,
            daily_activity,
            hourly_activity,
            heatmap_activity,
            recent_plays,
        })
    }

    pub fn clear_listening_stats(&self) -> Result<(), StorageError> {
        let conn = self.conn.lock().expect("sqlite lock poisoned");
        conn.execute("DELETE FROM play_events", [])?;
        Ok(())
    }

    pub fn get_top_played_tracks(
        &self,
        period: &str,
        limit: u32,
    ) -> Result<Vec<StatTopTrack>, StorageError> {
        let now = Self::now_unix();
        let since = match period {
            "week" => now - 7 * 86_400,
            "month" => now - 30 * 86_400,
            "year" => now - 365 * 86_400,
            _ => 0,
        };
        let clamped_limit = limit.clamp(1, 500) as i64;
        let conn = self.conn.lock().expect("sqlite lock poisoned");
        let mut stmt = conn.prepare(
            "SELECT track_id, title, artist, MAX(cover_url), COUNT(*) as plays, SUM(played_sec) as secs
             FROM play_events
             WHERE played_at >= ?1
             GROUP BY track_id
             ORDER BY plays DESC, secs DESC
             LIMIT ?2",
        )?;
        let rows = stmt.query_map(params![since, clamped_limit], |r| {
            Ok(StatTopTrack {
                track_id: r.get(0)?,
                title: r.get(1)?,
                artist: r.get(2)?,
                cover_url: r.get(3)?,
                plays: r.get(4)?,
                seconds: r.get(5)?,
            })
        })?;
        let mut out = Vec::new();
        for row in rows.flatten() {
            out.push(row);
        }
        Ok(out)
    }

    pub fn prune_lyrics_cache(&self, keep_track_ids: &[String]) -> Result<(), StorageError> {
        let prefixes: Vec<String> = keep_track_ids
            .iter()
            .filter(|id| !id.is_empty())
            .map(|id| format!("lyrics_v2:{id}:"))
            .collect();
        let conn = self.conn.lock().expect("sqlite lock poisoned");
        let keys: Vec<String> = {
            let mut stmt = conn.prepare("SELECT key FROM kv WHERE key LIKE 'lyrics_v2:%'")?;
            let rows = stmt.query_map([], |r| r.get::<_, String>(0))?;
            rows.flatten().collect()
        };
        for key in keys {
            if !prefixes.iter().any(|p| key.starts_with(p)) {
                conn.execute("DELETE FROM kv WHERE key = ?1", params![key])?;
            }
        }
        Ok(())
    }

    pub fn get_max_play_event_id(&self) -> Result<i64, StorageError> {
        let conn = self.conn.lock().expect("sqlite lock poisoned");
        let max_id: i64 = conn.query_row(
            "SELECT COALESCE(MAX(id), 0) FROM play_events",
            [],
            |r| r.get(0),
        )?;
        Ok(max_id)
    }

    pub fn export_play_events_since(
        &self,
        after_id: i64,
        limit: i64,
    ) -> Result<Vec<PlayEventRecord>, StorageError> {
        let fallback_dev = self.get_or_create_device_id()?;
        let clamped_limit = limit.clamp(1, 5000);
        let conn = self.conn.lock().expect("sqlite lock poisoned");
        let mut stmt = conn.prepare(
            "SELECT id, COALESCE(event_uid, ''), COALESCE(origin_device_id, ?1),
                    track_id, title, artist, album, cover_url, played_sec, played_at, day_key, hour
             FROM play_events
             WHERE id > ?2
             ORDER BY id ASC
             LIMIT ?3",
        )?;
        let rows = stmt.query_map(params![fallback_dev, after_id, clamped_limit], |r| {
            Ok(PlayEventRecord {
                id: r.get(0)?,
                event_uid: r.get(1)?,
                origin_device_id: r.get(2)?,
                track_id: r.get(3)?,
                title: r.get(4)?,
                artist: r.get(5)?,
                album: r.get(6)?,
                cover_url: r.get(7)?,
                played_sec: r.get(8)?,
                played_at: r.get(9)?,
                day_key: r.get(10)?,
                hour: r.get(11)?,
            })
        })?;
        let mut out = Vec::new();
        for row in rows.flatten() {
            if !row.event_uid.is_empty() {
                out.push(row);
            }
        }
        Ok(out)
    }

    pub fn import_play_events(
        &self,
        events: &[PlayEventRecord],
    ) -> Result<(usize, i64), StorageError> {
        if events.is_empty() {
            return Ok((0, 0));
        }
        let mut conn = self.conn.lock().expect("sqlite lock poisoned");
        let tx = conn.transaction()?;
        let mut inserted = 0usize;
        let mut max_remote_id = 0i64;
        {
            let mut stmt = tx.prepare(
                "INSERT OR IGNORE INTO play_events
                 (track_id, title, artist, album, cover_url, played_sec, played_at, day_key, hour, event_uid, origin_device_id)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
            )?;
            for ev in events {
                if ev.id > max_remote_id {
                    max_remote_id = ev.id;
                }
                if ev.event_uid.is_empty() || ev.track_id.is_empty() || ev.played_sec < 5 {
                    continue;
                }
                let changed = stmt.execute(params![
                    ev.track_id,
                    ev.title,
                    ev.artist,
                    ev.album,
                    ev.cover_url,
                    ev.played_sec,
                    ev.played_at,
                    ev.day_key,
                    ev.hour.clamp(0, 23),
                    ev.event_uid,
                    ev.origin_device_id
                ])?;
                inserted += changed;
            }
        }
        tx.commit()?;
        Ok((inserted, max_remote_id))
    }

    pub fn get_sync_peer(
        &self,
        peer_device_id: &str,
    ) -> Result<Option<SyncPeerRecord>, StorageError> {
        let conn = self.conn.lock().expect("sqlite lock poisoned");
        let mut stmt = conn.prepare(
            "SELECT peer_device_id, peer_name, peer_platform, last_addr, last_sync_at,
                    last_sent_local_id, last_received_remote_id, total_synced_in, total_synced_out
             FROM sync_peers WHERE peer_device_id = ?1",
        )?;
        let mut rows = stmt.query(params![peer_device_id])?;
        if let Some(r) = rows.next()? {
            Ok(Some(SyncPeerRecord {
                peer_device_id: r.get(0)?,
                peer_name: r.get(1)?,
                peer_platform: r.get(2)?,
                last_addr: r.get(3)?,
                last_sync_at: r.get(4)?,
                last_sent_local_id: r.get(5)?,
                last_received_remote_id: r.get(6)?,
                total_synced_in: r.get(7)?,
                total_synced_out: r.get(8)?,
            }))
        } else {
            Ok(None)
        }
    }

    pub fn list_sync_peers(&self) -> Result<Vec<SyncPeerRecord>, StorageError> {
        let conn = self.conn.lock().expect("sqlite lock poisoned");
        let mut stmt = conn.prepare(
            "SELECT peer_device_id, peer_name, peer_platform, last_addr, last_sync_at,
                    last_sent_local_id, last_received_remote_id, total_synced_in, total_synced_out
             FROM sync_peers ORDER BY last_sync_at DESC",
        )?;
        let rows = stmt.query_map([], |r| {
            Ok(SyncPeerRecord {
                peer_device_id: r.get(0)?,
                peer_name: r.get(1)?,
                peer_platform: r.get(2)?,
                last_addr: r.get(3)?,
                last_sync_at: r.get(4)?,
                last_sent_local_id: r.get(5)?,
                last_received_remote_id: r.get(6)?,
                total_synced_in: r.get(7)?,
                total_synced_out: r.get(8)?,
            })
        })?;
        Ok(rows.flatten().collect())
    }

    #[allow(clippy::too_many_arguments)]
    pub fn upsert_sync_peer(
        &self,
        peer_device_id: &str,
        peer_name: &str,
        peer_platform: &str,
        last_addr: &str,
        last_sent_local_id: i64,
        last_received_remote_id: i64,
        added_in: i64,
        added_out: i64,
    ) -> Result<SyncPeerRecord, StorageError> {
        let now = Self::now_unix();
        {
            let conn = self.conn.lock().expect("sqlite lock poisoned");
            conn.execute(
                "INSERT INTO sync_peers
                 (peer_device_id, peer_name, peer_platform, last_addr, last_sync_at,
                  last_sent_local_id, last_received_remote_id, total_synced_in, total_synced_out)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
                 ON CONFLICT(peer_device_id) DO UPDATE SET
                    peer_name = excluded.peer_name,
                    peer_platform = excluded.peer_platform,
                    last_addr = CASE WHEN excluded.last_addr != '' THEN excluded.last_addr ELSE sync_peers.last_addr END,
                    last_sync_at = excluded.last_sync_at,
                    last_sent_local_id = MAX(sync_peers.last_sent_local_id, excluded.last_sent_local_id),
                    last_received_remote_id = MAX(sync_peers.last_received_remote_id, excluded.last_received_remote_id),
                    total_synced_in = sync_peers.total_synced_in + excluded.total_synced_in,
                    total_synced_out = sync_peers.total_synced_out + excluded.total_synced_out",
                params![
                    peer_device_id,
                    peer_name,
                    peer_platform,
                    last_addr,
                    now,
                    last_sent_local_id,
                    last_received_remote_id,
                    added_in,
                    added_out
                ],
            )?;
        }
        self.get_sync_peer(peer_device_id)?
            .ok_or_else(|| StorageError::Sqlite(rusqlite::Error::QueryReturnedNoRows))
    }

    pub fn remove_sync_peer(&self, peer_device_id: &str) -> Result<(), StorageError> {
        let conn = self.conn.lock().expect("sqlite lock poisoned");
        conn.execute(
            "DELETE FROM sync_peers WHERE peer_device_id = ?1",
            params![peer_device_id],
        )?;
        Ok(())
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayEventRecord {
    pub id: i64,
    pub event_uid: String,
    pub origin_device_id: String,
    pub track_id: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub cover_url: Option<String>,
    pub played_sec: i64,
    pub played_at: i64,
    pub day_key: String,
    pub hour: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncPeerRecord {
    pub peer_device_id: String,
    pub peer_name: String,
    pub peer_platform: String,
    pub last_addr: String,
    pub last_sync_at: i64,
    pub last_sent_local_id: i64,
    pub last_received_remote_id: i64,
    pub total_synced_in: i64,
    pub total_synced_out: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StatTopTrack {
    pub track_id: String,
    pub title: String,
    pub artist: String,
    pub cover_url: Option<String>,
    pub plays: i64,
    pub seconds: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StatTopArtist {
    pub artist: String,
    pub cover_url: Option<String>,
    pub plays: i64,
    pub seconds: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StatTopAlbum {
    pub album: String,
    pub artist: String,
    pub cover_url: Option<String>,
    pub plays: i64,
    pub seconds: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StatRecentPlay {
    pub track_id: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub cover_url: Option<String>,
    pub played_sec: i64,
    pub played_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StatDayBucket {
    pub day_key: String,
    pub seconds: i64,
    pub plays: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StatHourBucket {
    pub hour: i64,
    pub seconds: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ListeningStatsDto {
    pub total_seconds: i64,
    pub previous_seconds: Option<i64>,
    pub total_plays: i64,
    pub previous_plays: Option<i64>,
    pub unique_tracks: i64,
    pub unique_artists: i64,
    pub unique_albums: i64,
    pub streak_days: i64,
    pub best_streak_days: i64,
    pub active_days: i64,
    pub earliest_played_at: Option<i64>,
    pub top_tracks: Vec<StatTopTrack>,
    pub top_artists: Vec<StatTopArtist>,
    pub top_albums: Vec<StatTopAlbum>,
    pub daily_activity: Vec<StatDayBucket>,
    pub hourly_activity: Vec<StatHourBucket>,
    pub heatmap_activity: Vec<StatDayBucket>,
    pub recent_plays: Vec<StatRecentPlay>,
}

fn save_token_in_dir(dir: &Path, token: &str) -> Result<(), StorageError> {
    use std::io::Write;

    std::fs::create_dir_all(dir)?;
    let tmp_path = dir.join(ANDROID_TOKEN_TMP_FILE);
    let final_path = dir.join(ANDROID_TOKEN_FILE);

    let mut opts = std::fs::OpenOptions::new();
    opts.create(true).write(true).truncate(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        opts.mode(0o600);
    }

    {
        let mut file = opts.open(&tmp_path)?;
        file.write_all(token.as_bytes())?;
        file.sync_all()?;
    }

    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&tmp_path, std::fs::Permissions::from_mode(0o600))?;
    }

    #[cfg(windows)]
    if final_path.exists() {
        let _ = std::fs::remove_file(&final_path);
    }

    std::fs::rename(&tmp_path, &final_path)?;
    Ok(())
}

fn load_token_from_dir(dir: &Path) -> Result<Option<String>, StorageError> {
    let final_path = dir.join(ANDROID_TOKEN_FILE);
    match std::fs::read_to_string(&final_path) {
        Ok(raw) => {
            let trimmed = raw.trim();
            if trimmed.is_empty() {
                Ok(None)
            } else {
                Ok(Some(trimmed.to_string()))
            }
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(StorageError::Io(e)),
    }
}

fn clear_token_in_dir(dir: &Path) -> Result<(), StorageError> {
    for name in [ANDROID_TOKEN_FILE, ANDROID_TOKEN_TMP_FILE] {
        match std::fs::remove_file(dir.join(name)) {
            Ok(()) => {}
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
            Err(e) => return Err(StorageError::Io(e)),
        }
    }
    Ok(())
}

#[cfg(target_os = "linux")]
enum KeyringOutcome<T> {
    Ok(T),
    NoEntry,
    Err(String),
}

#[cfg(target_os = "linux")]
fn run_keyring_with_timeout<T, F>(op: F) -> KeyringOutcome<T>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T, keyring::Error> + Send + 'static,
{
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::time::Duration;

    static KEYRING_TIMED_OUT: AtomicBool = AtomicBool::new(false);

    if KEYRING_TIMED_OUT.load(Ordering::Acquire) {
        return KeyringOutcome::Err("keyring previously timed out".to_string());
    }

    let (tx, rx) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        let _ = tx.send(op());
    });

    match rx.recv_timeout(Duration::from_secs(2)) {
        Ok(Ok(val)) => KeyringOutcome::Ok(val),
        Ok(Err(keyring::Error::NoEntry)) => KeyringOutcome::NoEntry,
        Ok(Err(err)) => KeyringOutcome::Err(err.to_string()),
        Err(_) => {
            KEYRING_TIMED_OUT.store(true, Ordering::Release);
            KeyringOutcome::Err("keyring timed out after 2s".to_string())
        }
    }
}

/// Secure OAuth token store backed by OS Credential Manager / Keychain on Desktop
/// with automatic fallback to a private app-data file (`0600` on Unix) when the OS
/// keyring service is unavailable (e.g. Linux without `org.freedesktop.secrets`).
pub struct TokenStore;

impl TokenStore {
    pub fn init_storage_dir(app_data_dir: &Path) {
        let _ = TOKEN_STORAGE_DIR.set(app_data_dir.to_path_buf());
    }

    #[cfg(target_os = "linux")]
    pub fn save_token(token: &str) -> Result<(), StorageError> {
        let token_owned = token.to_string();
        match run_keyring_with_timeout(move || {
            keyring::Entry::new(KEYRING_SERVICE, KEYRING_ACCOUNT)
                .and_then(|entry| entry.set_password(&token_owned))
        }) {
            KeyringOutcome::Ok(()) => {
                if let Some(dir) = TOKEN_STORAGE_DIR.get() {
                    let _ = clear_token_in_dir(dir);
                }
                Ok(())
            }
            KeyringOutcome::NoEntry | KeyringOutcome::Err(_) => {
                if let Some(dir) = TOKEN_STORAGE_DIR.get() {
                    tracing::warn!(
                        "Linux keyring unavailable or timed out; falling back to private token file"
                    );
                    save_token_in_dir(dir, token)
                } else {
                    Err(StorageError::Keyring(
                        "Linux keyring unavailable and fallback directory is not initialized"
                            .to_string(),
                    ))
                }
            }
        }
    }

    #[cfg(target_os = "linux")]
    pub fn load_token() -> Result<Option<String>, StorageError> {
        match run_keyring_with_timeout(|| {
            keyring::Entry::new(KEYRING_SERVICE, KEYRING_ACCOUNT)
                .and_then(|entry| entry.get_password())
        }) {
            KeyringOutcome::Ok(pw) if !pw.is_empty() => Ok(Some(pw)),
            KeyringOutcome::Ok(_) | KeyringOutcome::NoEntry => {
                if let Some(dir) = TOKEN_STORAGE_DIR.get() {
                    load_token_from_dir(dir)
                } else {
                    Ok(None)
                }
            }
            KeyringOutcome::Err(err) => {
                if let Some(dir) = TOKEN_STORAGE_DIR.get() {
                    tracing::warn!(
                        "Linux keyring unavailable or timed out ({err}); falling back to private token file"
                    );
                    load_token_from_dir(dir)
                } else {
                    Err(StorageError::Keyring(err))
                }
            }
        }
    }

    #[cfg(target_os = "linux")]
    pub fn clear_token() -> Result<(), StorageError> {
        let mut keyring_err: Option<String> = None;
        match run_keyring_with_timeout(|| {
            keyring::Entry::new(KEYRING_SERVICE, KEYRING_ACCOUNT)
                .and_then(|entry| entry.delete_credential())
        }) {
            KeyringOutcome::Ok(()) | KeyringOutcome::NoEntry => {}
            KeyringOutcome::Err(err) => {
                if TOKEN_STORAGE_DIR.get().is_some() {
                    tracing::warn!(
                        "Linux keyring unavailable while clearing token ({err}); clearing fallback file"
                    );
                } else {
                    keyring_err = Some(err);
                }
            }
        }

        if let Some(dir) = TOKEN_STORAGE_DIR.get() {
            clear_token_in_dir(dir)?;
        }

        if let Some(err) = keyring_err {
            return Err(StorageError::Keyring(err));
        }
        Ok(())
    }

    #[cfg(all(not(target_os = "android"), not(target_os = "linux")))]
    pub fn save_token(token: &str) -> Result<(), StorageError> {
        let keyring_res = keyring::Entry::new(KEYRING_SERVICE, KEYRING_ACCOUNT)
            .and_then(|entry| entry.set_password(token));

        match keyring_res {
            Ok(()) => {
                if let Some(dir) = TOKEN_STORAGE_DIR.get() {
                    let _ = clear_token_in_dir(dir);
                }
                Ok(())
            }
            Err(err) => {
                if let Some(dir) = TOKEN_STORAGE_DIR.get() {
                    tracing::warn!(
                        "Keyring unavailable ({err}); falling back to private token file"
                    );
                    save_token_in_dir(dir, token)
                } else {
                    Err(StorageError::Keyring(err.to_string()))
                }
            }
        }
    }

    #[cfg(all(not(target_os = "android"), not(target_os = "linux")))]
    pub fn load_token() -> Result<Option<String>, StorageError> {
        let keyring_res = keyring::Entry::new(KEYRING_SERVICE, KEYRING_ACCOUNT)
            .and_then(|entry| entry.get_password());

        match keyring_res {
            Ok(pw) if !pw.is_empty() => Ok(Some(pw)),
            Ok(_) | Err(keyring::Error::NoEntry) => {
                if let Some(dir) = TOKEN_STORAGE_DIR.get() {
                    load_token_from_dir(dir)
                } else {
                    Ok(None)
                }
            }
            Err(err) => {
                if let Some(dir) = TOKEN_STORAGE_DIR.get() {
                    tracing::warn!(
                        "Keyring unavailable ({err}); falling back to private token file"
                    );
                    load_token_from_dir(dir)
                } else {
                    Err(StorageError::Keyring(err.to_string()))
                }
            }
        }
    }

    #[cfg(all(not(target_os = "android"), not(target_os = "linux")))]
    pub fn clear_token() -> Result<(), StorageError> {
        let keyring_res = keyring::Entry::new(KEYRING_SERVICE, KEYRING_ACCOUNT)
            .and_then(|entry| entry.delete_credential());

        let mut keyring_err: Option<String> = None;
        match keyring_res {
            Ok(()) | Err(keyring::Error::NoEntry) => {}
            Err(err) => {
                if TOKEN_STORAGE_DIR.get().is_some() {
                    tracing::warn!(
                        "Keyring unavailable while clearing token ({err}); clearing fallback file"
                    );
                } else {
                    keyring_err = Some(err.to_string());
                }
            }
        }

        if let Some(dir) = TOKEN_STORAGE_DIR.get() {
            clear_token_in_dir(dir)?;
        }

        if let Some(err) = keyring_err {
            return Err(StorageError::Keyring(err));
        }
        Ok(())
    }

    #[cfg(target_os = "android")]
    pub fn save_token(token: &str) -> Result<(), StorageError> {
        let dir = TOKEN_STORAGE_DIR.get().ok_or_else(|| {
            StorageError::Keyring("Token storage directory not initialized".to_string())
        })?;
        save_token_in_dir(dir, token)
    }

    #[cfg(target_os = "android")]
    pub fn load_token() -> Result<Option<String>, StorageError> {
        let Some(dir) = TOKEN_STORAGE_DIR.get() else {
            return Ok(None);
        };
        load_token_from_dir(dir)
    }

    #[cfg(target_os = "android")]
    pub fn clear_token() -> Result<(), StorageError> {
        let Some(dir) = TOKEN_STORAGE_DIR.get() else {
            return Ok(());
        };
        clear_token_in_dir(dir)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn file_token_store_roundtrip() {
        let dir = std::env::temp_dir().join(format!("ym-storage-test-{}", Uuid::new_v4()));
        assert_eq!(load_token_from_dir(&dir).unwrap(), None);

        save_token_in_dir(&dir, "oauth-token-123").unwrap();
        assert_eq!(
            load_token_from_dir(&dir).unwrap().as_deref(),
            Some("oauth-token-123")
        );

        save_token_in_dir(&dir, "oauth-token-456").unwrap();
        assert_eq!(
            load_token_from_dir(&dir).unwrap().as_deref(),
            Some("oauth-token-456")
        );

        clear_token_in_dir(&dir).unwrap();
        assert_eq!(load_token_from_dir(&dir).unwrap(), None);

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn listening_stats_aggregates_and_periods() {
        let dir = std::env::temp_dir().join(format!("ym-storage-stats-{}", Uuid::new_v4()));
        let paths = StoragePaths::from_root(dir.clone());
        let db = StorageDb::open(&paths).expect("open db");

        db.record_play_event("t1", "Song One", "Artist A", "Album One", None, 120, "2026-12-18", 14)
            .expect("record 1");
        db.record_play_event("t2", "Song Two", "Artist B", "Album Two", None, 40, "2026-12-18", 14)
            .expect("record 2");
        db.record_play_event("t2", "Song Two", "Artist B", "Album Two", None, 40, "2026-12-18", 15)
            .expect("record 3");

        let by_sec = db
            .get_listening_stats("month", None, None, None, None)
            .expect("stats by sec");
        assert_eq!(by_sec.total_seconds, 200);
        assert_eq!(by_sec.total_plays, 3);
        assert_eq!(by_sec.unique_tracks, 2);
        assert_eq!(by_sec.unique_artists, 2);
        assert_eq!(by_sec.unique_albums, 2);
        assert_eq!(by_sec.active_days, 1);
        assert!(by_sec.best_streak_days >= 1);
        assert_eq!(by_sec.top_tracks[0].track_id, "t1");
        assert_eq!(by_sec.top_albums.len(), 2);
        assert_eq!(by_sec.recent_plays.len(), 3);
        assert!(!by_sec.heatmap_activity.is_empty());

        let by_plays = db
            .get_listening_stats("month", Some("plays"), None, None, None)
            .expect("stats by plays");
        assert_eq!(by_plays.top_tracks[0].track_id, "t2");
        assert_eq!(by_plays.top_tracks[0].plays, 2);

        let all_stats = db
            .get_listening_stats("all", None, None, None, None)
            .expect("stats all");
        assert_eq!(all_stats.previous_seconds, None);
        assert_eq!(all_stats.previous_plays, None);

        let empty_custom = db
            .get_listening_stats("custom", None, None, Some(100), Some(200))
            .expect("empty custom range");
        assert_eq!(empty_custom.total_seconds, 0);
        assert_eq!(empty_custom.total_plays, 0);

        let now = StorageDb::now_unix();
        let matching_custom = db
            .get_listening_stats("custom", None, None, Some(now - 60), Some(now + 60))
            .expect("matching custom range");
        assert_eq!(matching_custom.total_seconds, 200);
        assert_eq!(matching_custom.total_plays, 3);

        drop(db);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
