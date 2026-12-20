use serde::{Deserialize, Serialize};

#[derive(Debug, Deserialize)]
pub struct ApiEnvelope<T> {
    pub result: Option<T>,
    pub error: Option<ApiErrorBody>,
}

#[derive(Debug, Deserialize)]
pub struct ApiErrorBody {
    pub name: Option<String>,
    pub message: Option<String>,
}

/// Converts a Yandex `coverUri` (containing `%%`) into a full HTTPS URL.
pub fn resolve_cover_url(uri: Option<&str>, size: u32) -> Option<String> {
    let raw = uri?.trim();
    if raw.is_empty() {
        return None;
    }
    let sized = raw.replace("%%", &format!("{size}x{size}"));
    if sized.starts_with("http://") || sized.starts_with("https://") {
        Some(sized)
    } else {
        Some(format!("https://{sized}"))
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct AccountStatus {
    #[serde(default)]
    pub account: UserAccount,
    #[serde(default)]
    pub plus: PlusInfo,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct UserAccount {
    #[serde(default)]
    pub uid: u64,
    #[serde(default)]
    pub login: String,
    #[serde(default)]
    pub display_name: String,
    #[serde(default)]
    pub full_name: String,
    #[serde(default)]
    pub avatar_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct PlusInfo {
    #[serde(default)]
    pub has_plus: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Artist {
    #[serde(default)]
    pub id: serde_json::Value,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub cover: Option<CoverInfo>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CoverInfo {
    pub uri: Option<String>,
    #[serde(default)]
    pub custom: Option<bool>,
    #[serde(default)]
    pub items_uri: Option<Vec<String>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Album {
    #[serde(default)]
    pub id: u64,
    #[serde(default)]
    pub title: String,
    #[serde(rename = "type")]
    pub album_type: Option<String>,
    pub year: Option<u32>,
    #[serde(default)]
    pub release_date: Option<String>,
    pub genre: Option<String>,
    pub cover_uri: Option<String>,
    pub track_count: Option<u32>,
    #[serde(default)]
    pub recent: Option<bool>,
    #[serde(default)]
    pub artists: Vec<Artist>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Track {
    #[serde(default)]
    pub id: serde_json::Value,
    pub real_id: Option<String>,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub available: bool,
    #[serde(default)]
    pub duration_ms: u64,
    pub cover_uri: Option<String>,
    #[serde(default)]
    pub artists: Vec<Artist>,
    #[serde(default)]
    pub albums: Vec<Album>,
    #[serde(default)]
    pub derived_colors: Option<DerivedColors>,
    #[serde(default)]
    pub content_warning: Option<String>,
    #[serde(default)]
    pub disclaimers: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DerivedColors {
    pub average: Option<String>,
    pub accent: Option<String>,
    pub wave_text: Option<String>,
    pub mini_player: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ArtistRef {
    pub id: String,
    pub name: String,
    pub cover_url: Option<String>,
}

impl Artist {
    pub fn id_string(&self) -> String {
        match &self.id {
            serde_json::Value::String(s) => s.clone(),
            serde_json::Value::Number(n) => n.to_string(),
            other => other.to_string().trim_matches('"').to_string(),
        }
    }

    pub fn to_ref(&self) -> ArtistRef {
        let raw_cover = self.cover.as_ref().and_then(|c| c.uri.as_deref());
        ArtistRef {
            id: self.id_string(),
            name: self.name.clone(),
            cover_url: resolve_cover_url(raw_cover, 400),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AlbumSummaryDto {
    pub id: u64,
    pub title: String,
    pub artist: String,
    pub artists: Vec<ArtistRef>,
    pub year: Option<u32>,
    #[serde(default)]
    pub release_date: Option<String>,
    pub release_type: Option<String>,
    pub cover_url: Option<String>,
    pub track_count: Option<u32>,
    #[serde(default)]
    pub recent: Option<bool>,
}

impl Album {
    pub fn to_summary(&self) -> AlbumSummaryDto {
        let artist_refs: Vec<ArtistRef> = self
            .artists
            .iter()
            .map(Artist::to_ref)
            .filter(|a| !a.id.is_empty() && a.id != "null")
            .collect();
        let artist_str = if artist_refs.is_empty() {
            "Разные исполнители".to_string()
        } else {
            artist_refs
                .iter()
                .map(|a| a.name.clone())
                .collect::<Vec<_>>()
                .join(", ")
        };
        AlbumSummaryDto {
            id: self.id,
            title: self.title.clone(),
            artist: artist_str,
            artists: artist_refs,
            year: self.year,
            release_date: self.release_date.clone(),
            release_type: self.album_type.clone(),
            cover_url: resolve_cover_url(self.cover_uri.as_deref(), 400),
            track_count: self.track_count,
            recent: self.recent,
        }
    }
}

impl Track {
    pub fn id_string(&self) -> String {
        match &self.id {
            serde_json::Value::String(s) => s.clone(),
            serde_json::Value::Number(n) => n.to_string(),
            other => other.to_string(),
        }
    }

    pub fn primary_album_id(&self) -> Option<u64> {
        self.albums.first().map(|a| a.id)
    }

    pub fn composite_id(&self) -> String {
        match self.primary_album_id() {
            Some(aid) => format!("{}:{}", self.id_string(), aid),
            None => self.id_string(),
        }
    }

    pub fn to_summary(&self) -> TrackSummary {
        let artist_refs: Vec<ArtistRef> = self
            .artists
            .iter()
            .map(Artist::to_ref)
            .filter(|a| !a.id.is_empty() && a.id != "null")
            .collect();
        let artist_names: Vec<String> = self.artists.iter().map(|a| a.name.clone()).collect();
        let album = self.albums.first();
        let raw_cover = self
            .cover_uri
            .as_deref()
            .or_else(|| album.and_then(|a| a.cover_uri.as_deref()));

        let explicit = self
            .content_warning
            .as_deref()
            .map(|w| w.eq_ignore_ascii_case("explicit"))
            .unwrap_or(false)
            || self
                .disclaimers
                .iter()
                .any(|d| d.eq_ignore_ascii_case("explicit"));

        TrackSummary {
            id: self.id_string(),
            album_id: album.map(|a| a.id),
            title: self.title.clone(),
            artist: if artist_names.is_empty() {
                "Неизвестный исполнитель".to_string()
            } else {
                artist_names.join(", ")
            },
            artists: artist_refs,
            album: album.map(|a| a.title.clone()).unwrap_or_default(),
            duration_ms: self.duration_ms,
            cover_url: resolve_cover_url(raw_cover, 400),
            available: self.available,
            explicit,
            accent_color: self
                .derived_colors
                .as_ref()
                .and_then(|c| c.accent.clone().or_else(|| c.average.clone())),
        }
    }
}

/// Normalized track DTO shared across IPC, SQLite cache, and UI.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrackSummary {
    pub id: String,
    pub album_id: Option<u64>,
    pub title: String,
    pub artist: String,
    #[serde(default)]
    pub artists: Vec<ArtistRef>,
    pub album: String,
    pub duration_ms: u64,
    pub cover_url: Option<String>,
    pub available: bool,
    #[serde(default)]
    pub explicit: bool,
    pub accent_color: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct LikesTracksEnvelope {
    pub library: LikesLibrary,
}

#[derive(Debug, Deserialize)]
pub struct LikesLibrary {
    #[serde(default)]
    pub tracks: Vec<ShortTrackRef>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ShortTrackRef {
    pub id: String,
    pub album_id: Option<String>,
    pub timestamp: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaylistSummary {
    #[serde(default)]
    pub uid: u64,
    #[serde(default)]
    pub kind: u64,
    #[serde(default)]
    pub title: String,
    pub description: Option<String>,
    #[serde(default)]
    pub track_count: u32,
    pub likes_count: Option<u64>,
    pub og_image: Option<String>,
    pub cover: Option<CoverInfo>,
}

impl PlaylistSummary {
    pub fn to_dto(&self) -> PlaylistDto {
        let raw_cover = self
            .cover
            .as_ref()
            .and_then(|c| c.uri.as_deref())
            .or(self.og_image.as_deref())
            .or_else(|| {
                self.cover
                    .as_ref()
                    .and_then(|c| c.items_uri.as_ref())
                    .and_then(|items| items.first())
                    .map(|s| s.as_str())
            });
        PlaylistDto {
            uid: self.uid,
            kind: self.kind,
            title: self.title.clone(),
            description: self.description.clone(),
            track_count: self.track_count,
            likes_count: self.likes_count,
            cover_url: resolve_cover_url(raw_cover, 400),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaylistDto {
    pub uid: u64,
    pub kind: u64,
    pub title: String,
    pub description: Option<String>,
    pub track_count: u32,
    pub likes_count: Option<u64>,
    pub cover_url: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaylistDetails {
    #[serde(default)]
    pub uid: u64,
    #[serde(default)]
    pub kind: u64,
    #[serde(default)]
    pub revision: u64,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub tracks: Vec<PlaylistTrackItem>,
}

#[derive(Debug, Deserialize)]
pub struct PlaylistTrackItem {
    pub track: Option<Track>,
}

#[derive(Debug, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct SearchResponse {
    pub tracks: Option<SearchSection<Track>>,
    pub albums: Option<SearchSection<Album>>,
    pub artists: Option<SearchSection<Artist>>,
    pub playlists: Option<SearchSection<PlaylistSummary>>,
}

#[derive(Debug, Deserialize)]
pub struct SearchSection<T> {
    #[serde(default)]
    pub total: u64,
    #[serde(default = "Vec::new")]
    pub results: Vec<T>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchDto {
    pub tracks: Vec<TrackSummary>,
    pub albums: Vec<AlbumSummaryDto>,
    pub artists: Vec<ArtistRef>,
    pub playlists: Vec<PlaylistDto>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AlbumDetailsDto {
    pub id: u64,
    pub title: String,
    pub artist: String,
    pub artists: Vec<ArtistRef>,
    pub year: Option<u32>,
    #[serde(default)]
    pub release_date: Option<String>,
    pub genre: Option<String>,
    pub description: Option<String>,
    pub cover_url: Option<String>,
    pub tracks: Vec<TrackSummary>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpcomingAlbumDto {
    pub id: u64,
    pub title: String,
    pub release_type: Option<String>,
    #[serde(default)]
    pub release_date: Option<String>,
    #[serde(default)]
    pub milliseconds_until_release: Option<u64>,
    pub cover_url: Option<String>,
    #[serde(default)]
    pub presaved: Option<bool>,
    #[serde(default)]
    pub artists: Vec<ArtistRef>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ArtistProfileDto {
    pub id: String,
    pub name: String,
    pub description: Option<String>,
    pub cover_url: Option<String>,
    pub likes_count: Option<u64>,
    #[serde(default)]
    pub last_month_listeners: Option<u64>,
    #[serde(default)]
    pub last_month_listeners_delta: Option<i64>,
    #[serde(default)]
    pub covers: Vec<String>,
    #[serde(default)]
    pub last_release_ids: Vec<u64>,
    #[serde(default)]
    pub last_releases: Vec<AlbumSummaryDto>,
    #[serde(default)]
    pub upcoming_album: Option<UpcomingAlbumDto>,
    pub tracks_total: Option<u64>,
    pub albums_total: Option<u64>,
    pub popular_tracks: Vec<TrackSummary>,
    pub albums: Vec<AlbumSummaryDto>,
    pub singles: Vec<AlbumSummaryDto>,
    pub similar_artists: Vec<ArtistRef>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ArtistTracksPageDto {
    pub tracks: Vec<TrackSummary>,
    pub total: u64,
    pub page: u32,
    pub page_size: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct LibraryIdsDto {
    pub disliked_track_ids: Vec<String>,
    pub liked_artist_ids: Vec<String>,
    pub disliked_artist_ids: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LyricWordDto {
    pub start_sec: f64,
    pub end_sec: f64,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LyricLineDto {
    pub time_sec: f64,
    #[serde(default)]
    pub end_sec: Option<f64>,
    pub text: String,
    #[serde(default)]
    pub words: Vec<LyricWordDto>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrackLyricsDto {
    pub track_id: String,
    pub has_sync: bool,
    #[serde(default)]
    pub has_word_sync: bool,
    pub lines: Vec<LyricLineDto>,
    pub plain_text: String,
    pub writers: Vec<String>,
    pub source: Option<String>,
    #[serde(default)]
    pub provider_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WaveStationDto {
    pub id: String,
    pub name: String,
    pub category: String,
    pub subtitle: String,
    pub icon_url: Option<String>,
    pub bg_color: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ForYouFeedDto {
    pub personal_playlists: Vec<PlaylistDto>,
    pub new_releases: Vec<AlbumSummaryDto>,
    pub stations: Vec<WaveStationDto>,
    pub chart_tracks: Vec<TrackSummary>,
    pub editorial_playlists: Vec<PlaylistDto>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RotorTracksResponse {
    pub batch_id: Option<String>,
    #[serde(default)]
    pub sequence: Vec<RotorSequenceItem>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RotorSessionResponse {
    pub radio_session_id: Option<String>,
    pub batch_id: Option<String>,
    #[serde(default)]
    pub sequence: Vec<RotorSequenceItem>,
}

#[derive(Debug, Deserialize)]
pub struct RotorSequenceItem {
    pub track: Option<Track>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WaveBatchDto {
    pub batch_id: Option<String>,
    pub radio_session_id: Option<String>,
    pub station_id: String,
    pub tracks: Vec<TrackSummary>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct WaveSettingsInput {
    /// "any" | "russian" | "not-russian" | "without-words"
    pub language: Option<String>,
    /// "all" | "active" | "fun" | "calm" | "sad"
    pub mood_energy: Option<String>,
    /// "default" | "favorite" | "discover" | "popular"
    pub diversity: Option<String>,
    /// None | "wake-up" | "road" | "work" | "workout" | "sleep"
    pub activity: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RotorFeedbackPayload {
    #[serde(rename = "type")]
    pub kind: String,
    pub timestamp: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub track_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub total_played_seconds: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub from: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GetFileInfoEnvelope {
    pub download_info: FileDownloadInfo,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileDownloadInfo {
    #[serde(default)]
    pub quality: String,
    #[serde(default)]
    pub codec: String,
    #[serde(default)]
    pub transport: String,
    #[serde(default)]
    pub bitrate: u32,
    pub size: Option<u64>,
    pub url: Option<String>,
    #[serde(default)]
    pub urls: Vec<String>,
    pub key: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LegacyDownloadInfoItem {
    pub codec: String,
    pub bitrate_in_kbps: u32,
    pub download_info_url: String,
    #[serde(default)]
    pub direct: bool,
}

/// Resolved direct audio source (ready for `ym-stream` proxy).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResolvedAudioStream {
    pub track_id: String,
    pub url: String,
    pub codec: String,
    pub bitrate: u32,
    pub quality: String,
    pub transport: String,
    /// Optional 16-byte AES-128-CTR decryption key (hex-encoded) for `encraw`.
    pub decryption_key_hex: Option<String>,
}

impl ResolvedAudioStream {
    pub fn content_type(&self) -> &'static str {
        match self.codec.as_str() {
            "flac" => "audio/flac",
            "flac-mp4" | "aac-mp4" | "he-aac-mp4" | "aac" | "he-aac" => "audio/mp4",
            "mp3" => "audio/mpeg",
            _ => "application/octet-stream",
        }
    }

    pub fn quality_badge(&self) -> String {
        if self.transport == "fckcensor" || self.quality == "fckcensor" {
            "FckCensor".to_string()
        } else if self.codec.starts_with("flac") || self.quality == "lossless" {
            "FLAC".to_string()
        } else if self.bitrate > 0 {
            format!("{} {}", self.codec.to_uppercase(), self.bitrate)
        } else {
            self.codec.to_uppercase()
        }
    }
}
