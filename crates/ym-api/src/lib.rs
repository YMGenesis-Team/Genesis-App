pub mod auth;
pub mod lyrics;
pub mod models;

use std::time::{SystemTime, UNIX_EPOCH};

use base64::Engine;
use hmac::{Hmac, Mac};
use md5::{Digest, Md5};
use reqwest::header::{HeaderMap, HeaderValue, ACCEPT_LANGUAGE, AUTHORIZATION};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use sha2::Sha256;
use thiserror::Error;
use uuid::Uuid;

use crate::models::{
    resolve_cover_url, AccountStatus, Album, AlbumDetailsDto, AlbumSummaryDto, Artist,
    ArtistProfileDto, ArtistRef, ArtistTracksPageDto, ForYouFeedDto, GetFileInfoEnvelope,
    LegacyDownloadInfoItem, LikesTracksEnvelope, PlaylistDetails, PlaylistDto,
    PlaylistSummary, ResolvedAudioStream, RotorFeedbackPayload, RotorSessionResponse,
    RotorTracksResponse, SearchDto, SearchResponse, ShortTrackRef, Track, TrackLyricsDto,
    TrackSummary, UpcomingAlbumDto, WaveBatchDto, WaveSettingsInput, WaveStationDto,
};

const FILE_INFO_HMAC_SECRET: &str = "p93jhgh689SBReK6ghtw62";
const LEGACY_SIGN_SALT: &str = "XGRlBW9FXlekgbPrRHuSiA";

pub const API_BASE_URL: &str = "https://api.music.yandex.net";
pub const DEFAULT_CLIENT_HEADER: &str = "YandexMusicAndroid/24023621";

#[derive(Debug, Error)]
pub enum YmApiError {
    #[error("HTTP request failed: {0}")]
    Http(#[from] reqwest::Error),

    #[error("Unauthorized or expired OAuth token")]
    Unauthorized,

    #[error("API error ({status}): {message}")]
    Api { status: u16, message: String },

    #[error("Missing result payload in API response")]
    EmptyResult,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ClientIdentity {
    pub client_header: String,
    pub device_id: String,
    pub os_name: String,
}

impl ClientIdentity {
    pub fn new(device_id: impl Into<String>, os_name: impl Into<String>) -> Self {
        Self {
            client_header: DEFAULT_CLIENT_HEADER.to_string(),
            device_id: device_id.into(),
            os_name: os_name.into(),
        }
    }

    pub fn generated(os_name: impl Into<String>) -> Self {
        Self::new(Uuid::new_v4().to_string(), os_name)
    }

    pub fn device_header(&self) -> String {
        format!(
            "os={}; os_version=; manufacturer=Genesis; model=Genesis; clid=; device_id={}; uuid={}",
            self.os_name, self.device_id, self.device_id
        )
    }
}

#[derive(Debug, Clone)]
pub struct YmClient {
    http: reqwest::Client,
    identity: ClientIdentity,
    token: Option<String>,
}

impl YmClient {
    pub fn new(identity: ClientIdentity) -> Result<Self, YmApiError> {
        let http = reqwest::Client::builder()
            .user_agent("Yandex-Music-API")
            .build()?;
        Ok(Self {
            http,
            identity,
            token: None,
        })
    }

    pub fn with_token(mut self, token: impl Into<String>) -> Self {
        self.token = Some(token.into());
        self
    }

    pub fn set_token(&mut self, token: Option<String>) {
        self.token = token;
    }

    pub fn token(&self) -> Option<&str> {
        self.token.as_deref()
    }

    pub fn identity(&self) -> &ClientIdentity {
        &self.identity
    }

    pub fn is_authenticated(&self) -> bool {
        self.token.as_deref().is_some_and(|t| !t.is_empty())
    }

    pub fn http(&self) -> &reqwest::Client {
        &self.http
    }

    fn build_headers(&self) -> Result<HeaderMap, YmApiError> {
        let mut headers = HeaderMap::new();
        headers.insert(ACCEPT_LANGUAGE, HeaderValue::from_static("ru"));
        if let Ok(v) = HeaderValue::from_str(&self.identity.client_header) {
            headers.insert("X-Yandex-Music-Client", v);
        }
        if let Ok(v) = HeaderValue::from_str(&self.identity.device_header()) {
            headers.insert("X-Yandex-Music-Device", v);
        }
        if let Some(token) = &self.token {
            let auth_val = format!("OAuth {token}");
            if let Ok(v) = HeaderValue::from_str(&auth_val) {
                headers.insert(AUTHORIZATION, v);
            }
        }
        Ok(headers)
    }

    async fn parse_envelope<T: DeserializeOwned>(
        resp: reqwest::Response,
    ) -> Result<T, YmApiError> {
        let status = resp.status();
        if status.as_u16() == 401 {
            return Err(YmApiError::Unauthorized);
        }
        let body = resp.text().await?;
        if !status.is_success() {
            return Err(YmApiError::Api {
                status: status.as_u16(),
                message: body,
            });
        }
        // Parse into serde_json::Value first so duplicate JSON keys from Yandex's backend
        // (e.g. duplicate `"albums"` in `/search`) are safely deduplicated in Map<String, Value>.
        let root: serde_json::Value =
            serde_json::from_str(&body).map_err(|e| YmApiError::Api {
                status: status.as_u16(),
                message: format!("JSON decode error: {e}"),
            })?;

        if let Some(err_obj) = root.get("error") {
            if !err_obj.is_null() {
                let msg = err_obj
                    .get("message")
                    .or_else(|| err_obj.get("name"))
                    .and_then(|v| v.as_str())
                    .unwrap_or("Unknown API error")
                    .to_string();
                return Err(YmApiError::Api {
                    status: status.as_u16(),
                    message: msg,
                });
            }
        }

        let result_val = root.get("result").cloned().ok_or(YmApiError::EmptyResult)?;
        serde_json::from_value::<T>(result_val).map_err(|e| YmApiError::Api {
            status: status.as_u16(),
            message: format!("Model decode error: {e}"),
        })
    }

    async fn get_json<T: DeserializeOwned>(&self, path: &str) -> Result<T, YmApiError> {
        let url = format!("{API_BASE_URL}{path}");
        let resp = self.http.get(&url).headers(self.build_headers()?).send().await?;
        Self::parse_envelope(resp).await
    }

    async fn get_json_query<T: DeserializeOwned, Q: Serialize + ?Sized>(
        &self,
        path: &str,
        query: &Q,
    ) -> Result<T, YmApiError> {
        let url = format!("{API_BASE_URL}{path}");
        let resp = self
            .http
            .get(&url)
            .headers(self.build_headers()?)
            .query(query)
            .send()
            .await?;
        Self::parse_envelope(resp).await
    }

    async fn post_json<T: DeserializeOwned, B: Serialize + ?Sized>(
        &self,
        path: &str,
        body: &B,
    ) -> Result<T, YmApiError> {
        let url = format!("{API_BASE_URL}{path}");
        let resp = self
            .http
            .post(&url)
            .headers(self.build_headers()?)
            .json(body)
            .send()
            .await?;
        Self::parse_envelope(resp).await
    }

    pub async fn account_status(&self) -> Result<AccountStatus, YmApiError> {
        if !self.is_authenticated() {
            return Err(YmApiError::Unauthorized);
        }
        let mut status: AccountStatus = self.get_json("/account/status").await?;
        if let Some(tok) = self.token.as_deref() {
            if let Ok(resp) = self
                .http
                .get("https://login.yandex.ru/info?format=json")
                .header(AUTHORIZATION, format!("OAuth {tok}"))
                .timeout(std::time::Duration::from_secs(4))
                .send()
                .await
            {
                if resp.status().is_success() {
                    if let Ok(info) = resp.json::<serde_json::Value>().await {
                        let is_empty = info
                            .get("is_avatar_empty")
                            .and_then(|v| v.as_bool())
                            .unwrap_or(false);
                        let avatar_id = info
                            .get("default_avatar_id")
                            .and_then(|v| v.as_str())
                            .map(str::trim)
                            .filter(|s| !s.is_empty());
                        if !is_empty {
                            if let Some(id) = avatar_id {
                                status.account.avatar_url = Some(format!(
                                    "https://avatars.yandex.net/get-yapic/{id}/islands-200"
                                ));
                            }
                        }
                    }
                }
            }
        }
        Ok(status)
    }

    pub async fn liked_track_refs(&self, uid: u64) -> Result<Vec<ShortTrackRef>, YmApiError> {
        let data: LikesTracksEnvelope =
            self.get_json(&format!("/users/{uid}/likes/tracks")).await?;
        Ok(data.library.tracks)
    }

    pub async fn tracks_by_ids(&self, track_ids: &[String]) -> Result<Vec<Track>, YmApiError> {
        if track_ids.is_empty() {
            return Ok(Vec::new());
        }
        let joined = track_ids.join(",");
        let url = format!("{API_BASE_URL}/tracks");
        let resp = self
            .http
            .post(&url)
            .headers(self.build_headers()?)
            .form(&[("track-ids", joined.as_str())])
            .send()
            .await?;
        Self::parse_envelope(resp).await
    }

    /// Resolves short refs into full track summaries, chunking `POST /tracks` by 300 IDs.
    async fn refs_to_summaries(
        &self,
        refs: Vec<ShortTrackRef>,
        limit: Option<usize>,
    ) -> Result<Vec<TrackSummary>, YmApiError> {
        let take = match limit {
            Some(n) if n > 0 => n,
            _ => usize::MAX,
        };
        let ids: Vec<String> = refs
            .into_iter()
            .take(take)
            .map(|r| match r.album_id {
                Some(aid) if !aid.is_empty() => format!("{}:{aid}", r.id),
                _ => r.id,
            })
            .collect();

        const CHUNK_SIZE: usize = 300;
        let mut all_tracks = Vec::with_capacity(ids.len());
        for chunk in ids.chunks(CHUNK_SIZE) {
            let batch = self.tracks_by_ids(chunk).await?;
            all_tracks.extend(batch.iter().map(Track::to_summary));
        }
        Ok(all_tracks)
    }

    pub async fn liked_tracks(&self, uid: u64, limit: Option<usize>) -> Result<Vec<TrackSummary>, YmApiError> {
        let refs = self.liked_track_refs(uid).await?;
        self.refs_to_summaries(refs, limit).await
    }

    pub async fn disliked_track_refs(&self, uid: u64) -> Result<Vec<ShortTrackRef>, YmApiError> {
        let data: LikesTracksEnvelope =
            self.get_json(&format!("/users/{uid}/dislikes/tracks")).await?;
        Ok(data.library.tracks)
    }

    pub async fn disliked_tracks(&self, uid: u64) -> Result<Vec<TrackSummary>, YmApiError> {
        let refs = self.disliked_track_refs(uid).await?;
        self.refs_to_summaries(refs, None).await
    }

    async fn post_form_ok(&self, path: &str, form: &[(&str, &str)]) -> Result<(), YmApiError> {
        let url = format!("{API_BASE_URL}{path}");
        let resp = self
            .http
            .post(&url)
            .headers(self.build_headers()?)
            .form(form)
            .send()
            .await?;
        let status = resp.status();
        if status.as_u16() == 401 {
            return Err(YmApiError::Unauthorized);
        }
        if !status.is_success() {
            let body = resp.text().await.unwrap_or_default();
            return Err(YmApiError::Api {
                status: status.as_u16(),
                message: body,
            });
        }
        Ok(())
    }

    pub async fn set_track_dislike(
        &self,
        uid: u64,
        track_id: &str,
        disliked: bool,
    ) -> Result<(), YmApiError> {
        let action = if disliked { "add-multiple" } else { "remove" };
        self.post_form_ok(
            &format!("/users/{uid}/dislikes/tracks/{action}"),
            &[("track-ids", track_id)],
        )
        .await
    }

    pub async fn dislike_track(&self, uid: u64, track_id: &str) -> Result<(), YmApiError> {
        self.set_track_dislike(uid, track_id, true).await
    }

    /// Reads `/users/{uid}/{likes|dislikes}/artists` and returns artist IDs.
    /// Items may be bare artists or `{ artist: {...} }` wrappers depending on API version.
    async fn artist_reaction_ids(&self, uid: u64, kind: &str) -> Result<Vec<String>, YmApiError> {
        let val: serde_json::Value = self
            .get_json_query(
                &format!("/users/{uid}/{kind}/artists"),
                &[("with-timestamps", "false")],
            )
            .await?;
        let arr = val
            .as_array()
            .cloned()
            .or_else(|| val.get("artists").and_then(|a| a.as_array()).cloned())
            .unwrap_or_default();
        Ok(arr
            .iter()
            .filter_map(|item| {
                let obj = item.get("artist").unwrap_or(item);
                match obj.get("id") {
                    Some(serde_json::Value::String(s)) => Some(s.clone()),
                    Some(serde_json::Value::Number(n)) => Some(n.to_string()),
                    _ => None,
                }
            })
            .collect())
    }

    pub async fn liked_artist_ids(&self, uid: u64) -> Result<Vec<String>, YmApiError> {
        self.artist_reaction_ids(uid, "likes").await
    }

    pub async fn disliked_artist_ids(&self, uid: u64) -> Result<Vec<String>, YmApiError> {
        self.artist_reaction_ids(uid, "dislikes").await
    }

    pub async fn users_presaves_add(
        &self,
        uid: u64,
        album_id: u64,
        like_after_release: bool,
    ) -> Result<(), YmApiError> {
        let album_str = album_id.to_string();
        let like_str = if like_after_release { "true" } else { "false" };
        self.post_form_ok(
            &format!("/users/{uid}/presaves/add"),
            &[
                ("albumId", album_str.as_str()),
                ("likeAfterRelease", like_str),
            ],
        )
        .await
    }

    pub async fn users_presaves_remove(&self, uid: u64, album_id: u64) -> Result<(), YmApiError> {
        let album_str = album_id.to_string();
        self.post_form_ok(
            &format!("/users/{uid}/presaves/remove"),
            &[("albumId", album_str.as_str())],
        )
        .await
    }

    pub async fn set_artist_reaction(
        &self,
        uid: u64,
        artist_id: &str,
        kind: &str,
        enabled: bool,
    ) -> Result<(), YmApiError> {
        let action = if enabled { "add-multiple" } else { "remove" };
        self.post_form_ok(
            &format!("/users/{uid}/{kind}/artists/{action}"),
            &[("artist-ids", artist_id)],
        )
        .await
    }

    pub async fn liked_playlists(&self, uid: u64) -> Result<Vec<PlaylistDto>, YmApiError> {
        let val: serde_json::Value = self
            .get_json(&format!("/users/{uid}/likes/playlists"))
            .await?;
        let arr = val.as_array().cloned().unwrap_or_default();
        Ok(arr
            .iter()
            .filter_map(|item| {
                let obj = item.get("playlist").unwrap_or(item).clone();
                serde_json::from_value::<PlaylistSummary>(obj).ok()
            })
            .filter(|p| p.uid > 0 && p.uid != uid)
            .map(|p| p.to_dto())
            .collect())
    }

    pub async fn liked_albums(&self, uid: u64) -> Result<Vec<AlbumSummaryDto>, YmApiError> {
        let val: serde_json::Value = self
            .get_json_query(&format!("/users/{uid}/likes/albums"), &[("rich", "true")])
            .await?;
        let arr = val.as_array().cloned().unwrap_or_default();
        let mut out = Vec::new();
        let mut pending_ids: Vec<String> = Vec::new();

        for item in &arr {
            let obj = item.get("album").unwrap_or(item);
            if obj.get("title").and_then(|v| v.as_str()).is_some() {
                if let Ok(alb) = serde_json::from_value::<Album>(obj.clone()) {
                    out.push(alb.to_summary());
                    continue;
                }
            }
            if let Some(id_val) = obj.get("id") {
                let id_str = match id_val {
                    serde_json::Value::Number(n) => n.to_string(),
                    serde_json::Value::String(s) => s.clone(),
                    _ => String::new(),
                };
                if !id_str.is_empty() {
                    pending_ids.push(id_str);
                }
            }
        }

        if !pending_ids.is_empty() {
            let url = format!("{API_BASE_URL}/albums");
            for chunk in pending_ids.chunks(50) {
                let joined = chunk.join(",");
                let resp = self
                    .http
                    .post(&url)
                    .headers(self.build_headers()?)
                    .form(&[("album-ids", joined.as_str())])
                    .send()
                    .await?;
                if let Ok(albums) = Self::parse_envelope::<Vec<Album>>(resp).await {
                    out.extend(albums.iter().map(Album::to_summary));
                }
            }
        }
        Ok(out)
    }

    pub async fn artist_tracks_page(
        &self,
        artist_id: &str,
        page: u32,
        page_size: u32,
    ) -> Result<ArtistTracksPageDto, YmApiError> {
        let page_s = page.to_string();
        let size_s = page_size.to_string();
        let val: serde_json::Value = self
            .get_json_query(
                &format!("/artists/{artist_id}/tracks"),
                &[("page", page_s.as_str()), ("page-size", size_s.as_str())],
            )
            .await?;
        let tracks = val
            .get("tracks")
            .and_then(|t| t.as_array())
            .map(|arr| {
                arr.iter()
                    .filter_map(|t| serde_json::from_value::<Track>(t.clone()).ok())
                    .map(|t| t.to_summary())
                    .collect::<Vec<_>>()
            })
            .unwrap_or_default();
        let total = val
            .get("pager")
            .and_then(|p| p.get("total"))
            .and_then(|t| t.as_u64())
            .unwrap_or(tracks.len() as u64);
        Ok(ArtistTracksPageDto {
            tracks,
            total,
            page,
            page_size,
        })
    }

    /// All releases where the artist is the primary performer (`direct-albums`), newest first.
    pub async fn artist_all_albums(&self, artist_id: &str) -> Result<Vec<AlbumSummaryDto>, YmApiError> {
        const PAGE_SIZE: u32 = 100;
        let mut out = Vec::new();
        let mut page: u32 = 0;
        loop {
            let page_s = page.to_string();
            let size_s = PAGE_SIZE.to_string();
            let val: serde_json::Value = self
                .get_json_query(
                    &format!("/artists/{artist_id}/direct-albums"),
                    &[
                        ("page", page_s.as_str()),
                        ("page-size", size_s.as_str()),
                        ("sort-by", "year"),
                    ],
                )
                .await?;
            let batch: Vec<AlbumSummaryDto> = val
                .get("albums")
                .and_then(|a| a.as_array())
                .map(|arr| {
                    arr.iter()
                        .filter_map(|a| serde_json::from_value::<Album>(a.clone()).ok())
                        .map(|a| a.to_summary())
                        .collect()
                })
                .unwrap_or_default();
            let got = batch.len();
            out.extend(batch);
            let total = val
                .get("pager")
                .and_then(|p| p.get("total"))
                .and_then(|t| t.as_u64())
                .unwrap_or(out.len() as u64);
            page += 1;
            if got == 0 || out.len() as u64 >= total || page >= 20 {
                break;
            }
        }
        Ok(out)
    }

    pub async fn artist_similar(&self, artist_id: &str) -> Result<Vec<ArtistRef>, YmApiError> {
        let val: serde_json::Value = self
            .get_json(&format!("/artists/{artist_id}/similar"))
            .await?;
        Ok(val
            .get("similarArtists")
            .and_then(|v| v.as_array())
            .map(|arr| {
                arr.iter()
                    .filter_map(|a| serde_json::from_value::<Artist>(a.clone()).ok())
                    .map(|a| a.to_ref())
                    .filter(|a| !a.id.is_empty() && a.id != "null")
                    .collect()
            })
            .unwrap_or_default())
    }

    /// Albums and singles of artists similar to `artist_id` (round-robin interleaved for variety).
    pub async fn artist_in_style_albums(
        &self,
        artist_id: &str,
    ) -> Result<Vec<AlbumSummaryDto>, YmApiError> {
        let similar = self.artist_similar(artist_id).await?;
        let sim_ids: Vec<String> = similar
            .into_iter()
            .filter(|a| a.id != artist_id)
            .take(12)
            .map(|a| a.id)
            .collect();

        if sim_ids.is_empty() {
            return Ok(Vec::new());
        }

        let fetches = sim_ids.iter().map(|sim_id| async move {
            let val: Result<serde_json::Value, _> = self
                .get_json_query(
                    &format!("/artists/{sim_id}/direct-albums"),
                    &[("page", "0"), ("page-size", "4"), ("sort-by", "rating")],
                )
                .await;
            let Ok(val) = val else {
                return Vec::new();
            };
            val.get("albums")
                .and_then(|a| a.as_array())
                .map(|arr| {
                    arr.iter()
                        .filter_map(|a| serde_json::from_value::<Album>(a.clone()).ok())
                        .filter(|a| {
                            a.id > 0
                                && !a.artists.iter().any(|art| art.id_string() == artist_id)
                        })
                        .map(|a| a.to_summary())
                        .filter(|a| !a.artist.is_empty())
                        .collect::<Vec<_>>()
                })
                .unwrap_or_default()
        });

        let per_artist = futures_util::future::join_all(fetches).await;

        let mut out = Vec::with_capacity(24);
        let mut seen_ids = std::collections::HashSet::new();
        for round in 0..4 {
            for artist_albums in &per_artist {
                if let Some(alb) = artist_albums.get(round) {
                    if seen_ids.insert(alb.id) {
                        out.push(alb.clone());
                        if out.len() >= 24 {
                            return Ok(out);
                        }
                    }
                }
            }
        }
        Ok(out)
    }

    pub async fn user_playlists(&self, uid: u64) -> Result<Vec<PlaylistDto>, YmApiError> {
        let list: Vec<PlaylistSummary> = self
            .get_json(&format!("/users/{uid}/playlists/list"))
            .await?;
        Ok(list.iter().map(PlaylistSummary::to_dto).collect())
    }

    pub async fn playlist_by_owner_kind(
        &self,
        owner: &str,
        kind: u64,
    ) -> Result<PlaylistDto, YmApiError> {
        let pl: PlaylistSummary = self
            .get_json(&format!("/users/{owner}/playlists/{kind}"))
            .await?;
        Ok(pl.to_dto())
    }

    pub async fn playlist_tracks(
        &self,
        uid: u64,
        kind: u64,
    ) -> Result<Vec<TrackSummary>, YmApiError> {
        let details: PlaylistDetails = self
            .get_json(&format!("/users/{uid}/playlists/{kind}"))
            .await?;
        Ok(details
            .tracks
            .into_iter()
            .filter_map(|item| item.track.map(|t| t.to_summary()))
            .collect())
    }

    pub async fn create_playlist(
        &self,
        uid: u64,
        title: &str,
        visibility: &str,
    ) -> Result<PlaylistDto, YmApiError> {
        let vis = if visibility == "public" {
            "public"
        } else {
            "private"
        };
        let url = format!("{API_BASE_URL}/users/{uid}/playlists/create");
        let resp = self
            .http
            .post(&url)
            .headers(self.build_headers()?)
            .form(&[("title", title), ("visibility", vis)])
            .send()
            .await?;
        let summary: PlaylistSummary = Self::parse_envelope(resp).await?;
        Ok(summary.to_dto())
    }

    pub async fn delete_playlist(&self, uid: u64, kind: u64) -> Result<(), YmApiError> {
        let url = format!("{API_BASE_URL}/users/{uid}/playlists/{kind}/delete");
        let resp = self
            .http
            .post(&url)
            .headers(self.build_headers()?)
            .send()
            .await?;
        let status = resp.status();
        if !status.is_success() {
            let body = resp.text().await.unwrap_or_default();
            return Err(YmApiError::Api {
                status: status.as_u16(),
                message: body,
            });
        }
        Ok(())
    }

    pub async fn add_track_to_playlist(
        &self,
        uid: u64,
        kind: u64,
        track_id: &str,
        album_id: Option<u64>,
    ) -> Result<PlaylistDto, YmApiError> {
        let details: PlaylistDetails = self
            .get_json(&format!("/users/{uid}/playlists/{kind}"))
            .await?;

        let track_entry = if let Some(aid) = album_id {
            serde_json::json!({ "id": track_id, "albumId": aid.to_string() })
        } else {
            serde_json::json!({ "id": track_id })
        };
        let diff = serde_json::json!([{
            "op": "insert",
            "at": 0,
            "tracks": [track_entry]
        }])
        .to_string();

        let url = format!("{API_BASE_URL}/users/{uid}/playlists/{kind}/change");
        let kind_str = kind.to_string();
        let rev_str = details.revision.to_string();
        let resp = self
            .http
            .post(&url)
            .headers(self.build_headers()?)
            .form(&[
                ("kind", kind_str.as_str()),
                ("revision", rev_str.as_str()),
                ("diff", diff.as_str()),
            ])
            .send()
            .await?;
        let summary: PlaylistSummary = Self::parse_envelope(resp).await?;
        Ok(summary.to_dto())
    }

    pub async fn remove_track_from_playlist(
        &self,
        uid: u64,
        kind: u64,
        track_id: &str,
        position_hint: Option<usize>,
    ) -> Result<PlaylistDto, YmApiError> {
        let details: PlaylistDetails = self
            .get_json(&format!("/users/{uid}/playlists/{kind}"))
            .await?;

        let idx = position_hint
            .filter(|&i| {
                details
                    .tracks
                    .get(i)
                    .and_then(|item| item.track.as_ref())
                    .map(|t| t.to_summary().id == track_id)
                    .unwrap_or(false)
            })
            .or_else(|| {
                details.tracks.iter().position(|item| {
                    item.track
                        .as_ref()
                        .map(|t| t.to_summary().id == track_id)
                        .unwrap_or(false)
                })
            })
            .ok_or_else(|| YmApiError::Api {
                status: 404,
                message: "Трек не найден в плейлисте".to_string(),
            })?;

        let diff = serde_json::json!([{
            "op": "delete",
            "from": idx,
            "to": idx + 1
        }])
        .to_string();

        let url = format!("{API_BASE_URL}/users/{uid}/playlists/{kind}/change");
        let kind_str = kind.to_string();
        let rev_str = details.revision.to_string();
        let resp = self
            .http
            .post(&url)
            .headers(self.build_headers()?)
            .form(&[
                ("kind", kind_str.as_str()),
                ("revision", rev_str.as_str()),
                ("diff", diff.as_str()),
            ])
            .send()
            .await?;
        let summary: PlaylistSummary = Self::parse_envelope(resp).await?;
        Ok(summary.to_dto())
    }

    pub async fn rename_playlist(
        &self,
        uid: u64,
        kind: u64,
        title: &str,
    ) -> Result<PlaylistDto, YmApiError> {
        let url = format!("{API_BASE_URL}/users/{uid}/playlists/{kind}/name");
        let resp = self
            .http
            .post(&url)
            .headers(self.build_headers()?)
            .form(&[("value", title)])
            .send()
            .await?;
        let summary: PlaylistSummary = Self::parse_envelope(resp).await?;
        Ok(summary.to_dto())
    }

    pub async fn upload_playlist_cover(
        &self,
        uid: u64,
        kind: u64,
        bytes: Vec<u8>,
        mime_type: &str,
    ) -> Result<PlaylistDto, YmApiError> {
        let normalized_mime = match mime_type.trim().to_ascii_lowercase().as_str() {
            "image/png" => "image/png",
            "image/webp" => "image/webp",
            _ => "image/jpeg",
        };
        let filename = match normalized_mime {
            "image/png" => "cover.png",
            "image/webp" => "cover.webp",
            _ => "cover.jpg",
        };
        let part = reqwest::multipart::Part::bytes(bytes)
            .file_name(filename.to_string())
            .mime_str(normalized_mime)
            .map_err(|e| YmApiError::Api {
                status: 400,
                message: e.to_string(),
            })?;
        let form = reqwest::multipart::Form::new().part("image", part);
        let url = format!("{API_BASE_URL}/users/{uid}/playlists/{kind}/cover/upload");
        let resp = self
            .http
            .post(&url)
            .headers(self.build_headers()?)
            .multipart(form)
            .send()
            .await?;

        let status = resp.status();
        if status.as_u16() == 401 {
            return Err(YmApiError::Unauthorized);
        }
        let body = resp.text().await.unwrap_or_default();
        if !status.is_success() {
            return Err(YmApiError::Api {
                status: status.as_u16(),
                message: format!("Не удалось загрузить обложку плейлиста: {body}"),
            });
        }

        if let Some(dto) = Self::parse_playlist_mutation_response(status.as_u16(), &body, kind)? {
            return Ok(dto);
        }

        let summary: PlaylistSummary = self
            .get_json(&format!("/users/{uid}/playlists/{kind}"))
            .await?;
        Ok(summary.to_dto())
    }

    pub async fn clear_playlist_cover(
        &self,
        uid: u64,
        kind: u64,
    ) -> Result<PlaylistDto, YmApiError> {
        let url = format!("{API_BASE_URL}/users/{uid}/playlists/{kind}/cover/clear");
        let resp = self
            .http
            .post(&url)
            .headers(self.build_headers()?)
            .send()
            .await?;

        let status = resp.status();
        if status.as_u16() == 401 {
            return Err(YmApiError::Unauthorized);
        }
        let body = resp.text().await.unwrap_or_default();
        if !status.is_success() {
            return Err(YmApiError::Api {
                status: status.as_u16(),
                message: format!("Не удалось сбросить обложку плейлиста: {body}"),
            });
        }

        if let Some(dto) = Self::parse_playlist_mutation_response(status.as_u16(), &body, kind)? {
            return Ok(dto);
        }

        let summary: PlaylistSummary = self
            .get_json(&format!("/users/{uid}/playlists/{kind}"))
            .await?;
        Ok(summary.to_dto())
    }

    fn parse_playlist_mutation_response(
        status: u16,
        body: &str,
        expected_kind: u64,
    ) -> Result<Option<PlaylistDto>, YmApiError> {
        let Ok(root) = serde_json::from_str::<serde_json::Value>(body) else {
            return Ok(None);
        };
        if let Some(err_obj) = root.get("error") {
            if !err_obj.is_null() {
                let msg = err_obj
                    .get("message")
                    .and_then(|v| v.as_str())
                    .or_else(|| err_obj.get("name").and_then(|v| v.as_str()))
                    .map(str::to_string)
                    .unwrap_or_else(|| err_obj.to_string());
                return Err(YmApiError::Api {
                    status,
                    message: msg,
                });
            }
        }
        if let Some(result) = root.get("result") {
            if let Ok(summary) = serde_json::from_value::<PlaylistSummary>(result.clone()) {
                if summary.kind == expected_kind && summary.uid > 0 {
                    return Ok(Some(summary.to_dto()));
                }
            }
        }
        Ok(None)
    }

    pub async fn move_playlist_track(
        &self,
        uid: u64,
        kind: u64,
        from: usize,
        to: usize,
    ) -> Result<PlaylistDto, YmApiError> {
        let details: PlaylistDetails = self
            .get_json(&format!("/users/{uid}/playlists/{kind}"))
            .await?;
        if from >= details.tracks.len() || to >= details.tracks.len() {
            return Err(YmApiError::Api {
                status: 400,
                message: "Некорректная позиция трека в плейлисте".to_string(),
            });
        }
        let target_track = details.tracks[from]
            .track
            .as_ref()
            .map(|t| t.to_summary())
            .ok_or_else(|| YmApiError::Api {
                status: 404,
                message: "Трек не найден".to_string(),
            })?;

        let track_entry = if let Some(aid) = target_track.album_id {
            serde_json::json!({ "id": target_track.id, "albumId": aid.to_string() })
        } else {
            serde_json::json!({ "id": target_track.id })
        };

        let diff = serde_json::json!([
            { "op": "delete", "from": from, "to": from + 1 },
            { "op": "insert", "at": to, "tracks": [track_entry] }
        ])
        .to_string();

        let url = format!("{API_BASE_URL}/users/{uid}/playlists/{kind}/change");
        let kind_str = kind.to_string();
        let rev_str = details.revision.to_string();
        let resp = self
            .http
            .post(&url)
            .headers(self.build_headers()?)
            .form(&[
                ("kind", kind_str.as_str()),
                ("revision", rev_str.as_str()),
                ("diff", diff.as_str()),
            ])
            .send()
            .await?;
        let summary: PlaylistSummary = Self::parse_envelope(resp).await?;
        Ok(summary.to_dto())
    }

    pub async fn remove_playlist_duplicates(
        &self,
        uid: u64,
        kind: u64,
    ) -> Result<(PlaylistDto, usize), YmApiError> {
        let details: PlaylistDetails = self
            .get_json(&format!("/users/{uid}/playlists/{kind}"))
            .await?;

        let mut seen = std::collections::HashSet::new();
        let mut dup_indices = Vec::new();
        for (idx, item) in details.tracks.iter().enumerate() {
            if let Some(track) = item.track.as_ref() {
                let id = track.to_summary().id;
                if !seen.insert(id) {
                    dup_indices.push(idx);
                }
            }
        }

        if dup_indices.is_empty() {
            let playlists = self.user_playlists(uid).await?;
            let current = playlists
                .into_iter()
                .find(|p| p.kind == kind)
                .unwrap_or(PlaylistDto {
                    uid,
                    kind,
                    title: details.title,
                    description: None,
                    track_count: details.tracks.len() as u32,
                    cover_url: None,
                    likes_count: None,
                });
            return Ok((current, 0));
        }

        // Delete from highest index down so earlier indices remain valid
        dup_indices.sort_unstable_by(|a, b| b.cmp(a));
        let removed_count = dup_indices.len();
        let ops: Vec<serde_json::Value> = dup_indices
            .into_iter()
            .map(|i| serde_json::json!({ "op": "delete", "from": i, "to": i + 1 }))
            .collect();
        let diff = serde_json::Value::Array(ops).to_string();

        let url = format!("{API_BASE_URL}/users/{uid}/playlists/{kind}/change");
        let kind_str = kind.to_string();
        let rev_str = details.revision.to_string();
        let resp = self
            .http
            .post(&url)
            .headers(self.build_headers()?)
            .form(&[
                ("kind", kind_str.as_str()),
                ("revision", rev_str.as_str()),
                ("diff", diff.as_str()),
            ])
            .send()
            .await?;
        let summary: PlaylistSummary = Self::parse_envelope(resp).await?;
        Ok((summary.to_dto(), removed_count))
    }

    pub async fn upload_local_track_to_playlist(
        &self,
        uid: u64,
        kind: u64,
        filename: &str,
        bytes: Vec<u8>,
    ) -> Result<String, YmApiError> {
        let playlist_id = format!("{uid}:{kind}");
        let url = format!("{API_BASE_URL}/loader/upload-url");
        let resp = self
            .http
            .get(&url)
            .headers(self.build_headers()?)
            .query(&[
                ("playlist-id", playlist_id.as_str()),
                ("path", filename),
            ])
            .send()
            .await?;

        let status = resp.status();
        let body = resp.text().await.unwrap_or_default();
        if !status.is_success() {
            return Err(YmApiError::Api {
                status: status.as_u16(),
                message: format!("Не удалось получить ссылку загрузки UGC: {body}"),
            });
        }

        let root: serde_json::Value = serde_json::from_str(&body).map_err(|e| YmApiError::Api {
            status: status.as_u16(),
            message: format!("Ошибка разбора ответа upload-url: {e}"),
        })?;

        let target_node = root.get("result").unwrap_or(&root);
        let post_target = target_node
            .get("post-target")
            .or_else(|| target_node.get("postTarget"))
            .and_then(|v| v.as_str())
            .ok_or_else(|| YmApiError::Api {
                status: status.as_u16(),
                message: "Яндекс Музыка не вернула post-target для загрузки файла".to_string(),
            })?
            .to_string();

        let ugc_track_id = target_node
            .get("ugc-track-id")
            .or_else(|| target_node.get("ugcTrackId"))
            .and_then(|v| v.as_str())
            .unwrap_or("ok")
            .to_string();

        let ext = filename
            .rsplit('.')
            .next()
            .unwrap_or("")
            .to_ascii_lowercase();
        let mime = match ext.as_str() {
            "mp3" => "audio/mpeg",
            "flac" => "audio/flac",
            "wav" => "audio/wav",
            "ogg" | "opus" => "audio/ogg",
            "m4a" | "aac" => "audio/mp4",
            _ => "application/octet-stream",
        };

        let part = reqwest::multipart::Part::bytes(bytes)
            .file_name(filename.to_string())
            .mime_str(mime)
            .map_err(|e| YmApiError::Api {
                status: 400,
                message: e.to_string(),
            })?;
        let form = reqwest::multipart::Form::new().part("file", part);

        let upload_resp = self
            .http
            .post(&post_target)
            .headers(self.build_headers()?)
            .multipart(form)
            .send()
            .await?;

        let up_status = upload_resp.status();
        let up_body = upload_resp.text().await.unwrap_or_default();
        if !up_status.is_success() {
            return Err(YmApiError::Api {
                status: up_status.as_u16(),
                message: format!("Ошибка загрузки аудиофайла: {up_body}"),
            });
        }

        Ok(ugc_track_id)
    }

    pub async fn search(&self, query: &str) -> Result<SearchDto, YmApiError> {
        let data: SearchResponse = self
            .get_json_query("/search", &[("text", query), ("type", "all"), ("page", "0")])
            .await?;

        let tracks = data
            .tracks
            .map(|s| s.results.iter().map(Track::to_summary).collect())
            .unwrap_or_default();
        let albums = data
            .albums
            .map(|s| s.results.iter().map(Album::to_summary).collect())
            .unwrap_or_default();
        let artists = data
            .artists
            .map(|s| {
                s.results
                    .iter()
                    .map(Artist::to_ref)
                    .filter(|a| !a.id.is_empty() && a.id != "null")
                    .collect()
            })
            .unwrap_or_default();
        let playlists = data
            .playlists
            .map(|s| s.results.iter().map(PlaylistSummary::to_dto).collect())
            .unwrap_or_default();

        Ok(SearchDto {
            tracks,
            albums,
            artists,
            playlists,
        })
    }

    pub async fn album_with_tracks(&self, album_id: u64) -> Result<AlbumDetailsDto, YmApiError> {
        let val: serde_json::Value = self
            .get_json(&format!("/albums/{album_id}/with-tracks"))
            .await?;

        let album: Album = serde_json::from_value(val.clone()).map_err(|e| YmApiError::Api {
            status: 200,
            message: format!("Album decode error: {e}"),
        })?;
        let summary = album.to_summary();

        let mut tracks = Vec::new();
        if let Some(volumes) = val.get("volumes").and_then(|v| v.as_array()) {
            for vol in volumes {
                if let Some(arr) = vol.as_array() {
                    for t_val in arr {
                        if let Ok(mut t) = serde_json::from_value::<Track>(t_val.clone()) {
                            if t.albums.is_empty() {
                                t.albums.push(album.clone());
                            }
                            tracks.push(t.to_summary());
                        }
                    }
                }
            }
        }

        let description = val
            .get("description")
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string);

        Ok(AlbumDetailsDto {
            id: summary.id,
            title: summary.title,
            artist: summary.artist,
            artists: summary.artists,
            year: summary.year,
            release_date: summary.release_date,
            genre: album.genre,
            description,
            cover_url: summary.cover_url,
            tracks,
        })
    }

    pub async fn artist_brief_info(&self, artist_id: &str) -> Result<ArtistProfileDto, YmApiError> {
        let val: serde_json::Value = self
            .get_json(&format!("/artists/{artist_id}/brief-info"))
            .await?;

        let artist_obj = val.get("artist").cloned().unwrap_or(serde_json::Value::Null);
        let name = artist_obj
            .get("name")
            .and_then(|v| v.as_str())
            .unwrap_or("Исполнитель")
            .to_string();
        let description = artist_obj
            .get("description")
            .and_then(|d| d.get("text").or(Some(d)))
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string);
        let likes_count = artist_obj.get("likesCount").and_then(|v| v.as_u64());
        let counts = artist_obj.get("counts");
        let tracks_total = counts
            .and_then(|c| c.get("tracks"))
            .and_then(|v| v.as_u64());
        let albums_total = counts
            .and_then(|c| c.get("directAlbums"))
            .and_then(|v| v.as_u64());
        let raw_cover = artist_obj
            .get("cover")
            .and_then(|c| c.get("uri"))
            .and_then(|u| u.as_str())
            .or_else(|| {
                artist_obj
                    .get("ogImage")
                    .and_then(|u| u.as_str())
            });
        let primary_cover = resolve_cover_url(raw_cover, 600);

        let stats_obj = val.get("stats");
        let last_month_listeners = stats_obj
            .and_then(|s| s.get("lastMonthListeners"))
            .and_then(|v| v.as_u64());
        let last_month_listeners_delta = stats_obj
            .and_then(|s| s.get("lastMonthListenersDelta"))
            .and_then(|v| v.as_i64());

        let mut covers: Vec<String> = Vec::new();
        let mut push_cover_uri = |uri: Option<&str>| {
            if let Some(resolved) = resolve_cover_url(uri, 600) {
                if !covers.iter().any(|existing| existing == &resolved) {
                    covers.push(resolved);
                }
            }
        };
        push_cover_uri(raw_cover);
        if let Some(all_covers) = val.get("allCovers").and_then(|v| v.as_array()) {
            for item in all_covers {
                push_cover_uri(item.get("uri").and_then(|u| u.as_str()));
                if let Some(items_uri) = item.get("itemsUri").and_then(|v| v.as_array()) {
                    for sub in items_uri {
                        push_cover_uri(sub.as_str());
                    }
                }
            }
        }

        let last_release_ids: Vec<u64> = val
            .get("lastReleaseIds")
            .and_then(|v| v.as_array())
            .map(|arr| arr.iter().filter_map(|v| v.as_u64()).collect())
            .unwrap_or_default();

        let last_releases: Vec<AlbumSummaryDto> = val
            .get("lastReleases")
            .and_then(|v| v.as_array())
            .map(|arr| {
                arr.iter()
                    .filter_map(|item| serde_json::from_value::<Album>(item.clone()).ok())
                    .map(|alb| alb.to_summary())
                    .collect()
            })
            .unwrap_or_default();

        let upcoming_album = val.get("upcomingAlbum").and_then(|ua| {
            let id = ua.get("id").and_then(|v| v.as_u64())?;
            let title = ua
                .get("title")
                .and_then(|v| v.as_str())
                .map(str::trim)
                .filter(|s| !s.is_empty())?
                .to_string();
            let release_type = ua
                .get("type")
                .and_then(|v| v.as_str())
                .map(str::to_string);
            let release_date = ua
                .get("releaseDate")
                .and_then(|v| v.as_str())
                .map(str::to_string);
            let milliseconds_until_release = ua
                .get("millisecondsUntilRelease")
                .and_then(|v| v.as_u64());
            let cover_url = resolve_cover_url(
                ua.get("coverUri").and_then(|v| v.as_str()),
                600,
            );
            let presaved = ua.get("presaved").and_then(|v| v.as_bool());
            let artists = ua
                .get("artists")
                .and_then(|v| v.as_array())
                .map(|arr| {
                    arr.iter()
                        .filter_map(|item| serde_json::from_value::<Artist>(item.clone()).ok())
                        .map(|a| a.to_ref())
                        .filter(|a| !a.id.is_empty() && a.id != "null")
                        .collect()
                })
                .unwrap_or_default();
            Some(UpcomingAlbumDto {
                id,
                title,
                release_type,
                release_date,
                milliseconds_until_release,
                cover_url,
                presaved,
                artists,
            })
        });

        let popular_tracks = val
            .get("popularTracks")
            .and_then(|v| v.as_array())
            .map(|arr| {
                arr.iter()
                    .filter_map(|item| serde_json::from_value::<Track>(item.clone()).ok())
                    .map(|t| t.to_summary())
                    .collect()
            })
            .unwrap_or_default();

        let mut albums = Vec::new();
        let mut singles = Vec::new();

        if let Some(alb_arr) = val.get("albums").and_then(|v| v.as_array()) {
            for item in alb_arr {
                if let Ok(alb) = serde_json::from_value::<Album>(item.clone()) {
                    if alb.album_type.as_deref() == Some("single") {
                        singles.push(alb.to_summary());
                    } else {
                        albums.push(alb.to_summary());
                    }
                }
            }
        }
        if let Some(also_arr) = val.get("alsoAlbums").and_then(|v| v.as_array()) {
            for item in also_arr {
                if let Ok(alb) = serde_json::from_value::<Album>(item.clone()) {
                    if alb.album_type.as_deref() == Some("single") {
                        singles.push(alb.to_summary());
                    }
                }
            }
        }

        let similar_artists = val
            .get("similarArtists")
            .and_then(|v| v.as_array())
            .map(|arr| {
                arr.iter()
                    .filter_map(|item| serde_json::from_value::<Artist>(item.clone()).ok())
                    .map(|a| a.to_ref())
                    .filter(|a| !a.id.is_empty() && a.id != "null")
                    .take(12)
                    .collect()
            })
            .unwrap_or_default();

        Ok(ArtistProfileDto {
            id: artist_id.to_string(),
            name,
            description,
            cover_url: primary_cover,
            likes_count,
            last_month_listeners,
            last_month_listeners_delta,
            covers,
            last_release_ids,
            last_releases,
            upcoming_album,
            tracks_total,
            albums_total,
            popular_tracks,
            albums,
            singles,
            similar_artists,
        })
    }

    pub async fn for_you_feed(&self) -> Result<ForYouFeedDto, YmApiError> {
        let mut feed = ForYouFeedDto::default();

        // Fetch preview blocks + dedicated full endpoints in parallel
        let (landing_res, chart_res, releases_res, playlists_res, dash_res, list_res) = tokio::join!(
            self.get_json_query::<serde_json::Value, _>(
                "/landing3",
                &[(
                    "blocks",
                    "personalplaylists,new-releases,new-playlists,chart",
                )],
            ),
            self.get_json::<serde_json::Value>("/landing3/chart"),
            self.get_json::<serde_json::Value>("/landing3/new-releases"),
            self.get_json::<serde_json::Value>("/landing3/new-playlists"),
            self.get_json::<serde_json::Value>("/rotor/stations/dashboard"),
            self.get_json_query::<serde_json::Value, _>("/rotor/stations/list", &[("language", "ru")]),
        );

        // 1. Parse /landing3 blocks (personal playlists + fallback previews)
        if let Ok(landing) = landing_res {
            if let Some(blocks) = landing.get("blocks").and_then(|b| b.as_array()) {
                for block in blocks {
                    let btype = block.get("type").and_then(|t| t.as_str()).unwrap_or("");
                    let Some(entities) = block.get("entities").and_then(|e| e.as_array()) else {
                        continue;
                    };
                    match btype {
                        "personal-playlists" => {
                            for ent in entities {
                                let pl_val = ent
                                    .get("data")
                                    .and_then(|d| d.get("data").or(Some(d)))
                                    .cloned()
                                    .unwrap_or(serde_json::Value::Null);
                                if let Ok(mut pl) =
                                    serde_json::from_value::<PlaylistSummary>(pl_val.clone())
                                {
                                    if pl.description.is_none() {
                                        pl.description = ent
                                            .get("data")
                                            .and_then(|d| d.get("description"))
                                            .and_then(|s| s.as_str())
                                            .map(str::to_string);
                                    }
                                    if pl.uid > 0 {
                                        feed.personal_playlists.push(pl.to_dto());
                                    }
                                }
                            }
                        }
                        "new-releases" => {
                            for ent in entities {
                                let alb_val = ent.get("data").cloned().unwrap_or_default();
                                if let Ok(alb) = serde_json::from_value::<Album>(alb_val) {
                                    if alb.id > 0 {
                                        feed.new_releases.push(alb.to_summary());
                                    }
                                }
                            }
                        }
                        "new-playlists" => {
                            for ent in entities {
                                let pl_val = ent.get("data").cloned().unwrap_or_default();
                                if let Ok(pl) = serde_json::from_value::<PlaylistSummary>(pl_val) {
                                    if pl.uid > 0 {
                                        feed.editorial_playlists.push(pl.to_dto());
                                    }
                                }
                            }
                        }
                        "chart" => {
                            for ent in entities {
                                let tr_val = ent
                                    .get("data")
                                    .and_then(|d| d.get("track").or(Some(d)))
                                    .cloned()
                                    .unwrap_or_default();
                                if let Ok(tr) = serde_json::from_value::<Track>(tr_val) {
                                    feed.chart_tracks.push(tr.to_summary());
                                }
                            }
                        }
                        _ => {}
                    }
                }
            }
        }

        // 2. Full Chart (top-100) via /landing3/chart
        if let Ok(chart_val) = chart_res {
            let chart_items = chart_val
                .get("chart")
                .and_then(|c| c.get("tracks"))
                .and_then(|t| t.as_array())
                .or_else(|| chart_val.get("tracks").and_then(|t| t.as_array()));
            if let Some(arr) = chart_items {
                let mut full_chart = Vec::with_capacity(arr.len());
                for item in arr {
                    let tr_val = item.get("track").unwrap_or(item);
                    if let Ok(tr) = serde_json::from_value::<Track>(tr_val.clone()) {
                        full_chart.push(tr.to_summary());
                    }
                }
                if !full_chart.is_empty() {
                    feed.chart_tracks = full_chart;
                }
            }
        }

        // 3. Full New Releases via /landing3/new-releases (or /landing-blocks/new-releases fallback)
        let rel_val_opt = match releases_res {
            Ok(v) => Some(v),
            Err(_) => self
                .get_json::<serde_json::Value>("/landing-blocks/new-releases")
                .await
                .ok(),
        };
        if let Some(rel_val) = rel_val_opt {
            if let Some(ids) = rel_val.get("newReleases").and_then(|v| v.as_array()) {
                let mut direct_albums = Vec::new();
                let mut album_ids: Vec<String> = Vec::new();
                for v in ids.iter().take(100) {
                    if let Some(n) = v.as_u64() {
                        album_ids.push(n.to_string());
                    } else if let Some(s) = v.as_str() {
                        if !s.is_empty() {
                            album_ids.push(s.to_string());
                        }
                    } else if let Ok(alb) = serde_json::from_value::<Album>(v.clone()) {
                        if alb.id > 0 {
                            direct_albums.push(alb.to_summary());
                        }
                    }
                }

                if !album_ids.is_empty() {
                    let mut hydrated = Vec::new();
                    let mut seen_ids = std::collections::HashSet::new();
                    let url = format!("{API_BASE_URL}/albums");
                    for chunk in album_ids.chunks(50) {
                        let joined = chunk.join(",");
                        if let Ok(headers) = self.build_headers() {
                            if let Ok(resp) = self
                                .http
                                .post(&url)
                                .headers(headers)
                                .form(&[("album-ids", joined.as_str())])
                                .send()
                                .await
                            {
                                if let Ok(albs) = Self::parse_envelope::<Vec<Album>>(resp).await {
                                    for alb in albs {
                                        if alb.id > 0 && seen_ids.insert(alb.id) {
                                            hydrated.push(alb.to_summary());
                                        }
                                    }
                                }
                            }
                        }
                    }
                    if !hydrated.is_empty() {
                        feed.new_releases = hydrated;
                    }
                } else if !direct_albums.is_empty() {
                    feed.new_releases = direct_albums;
                }
            }
        }

        // 4. Full Editorial Playlists via /landing3/new-playlists (or /landing-blocks/new-playlists fallback)
        let pl_val_opt = match playlists_res {
            Ok(v) => Some(v),
            Err(_) => self
                .get_json::<serde_json::Value>("/landing-blocks/new-playlists")
                .await
                .ok(),
        };
        if let Some(pl_val) = pl_val_opt {
            if let Some(arr) = pl_val.get("newPlaylists").and_then(|v| v.as_array()) {
                let mut direct_playlists = Vec::new();
                let mut pair_ids: Vec<String> = Vec::new();
                for item in arr.iter().take(100) {
                    if let (Some(uid), Some(kind)) = (
                        item.get("uid").and_then(|u| u.as_u64()),
                        item.get("kind").and_then(|k| k.as_u64()),
                    ) {
                        if item.get("title").is_some() {
                            if let Ok(pl) = serde_json::from_value::<PlaylistSummary>(item.clone()) {
                                if pl.uid > 0 {
                                    direct_playlists.push(pl.to_dto());
                                    continue;
                                }
                            }
                        }
                        if uid > 0 {
                            pair_ids.push(format!("{uid}:{kind}"));
                        }
                    }
                }

                if !pair_ids.is_empty() {
                    let mut hydrated = Vec::new();
                    let mut seen_keys = std::collections::HashSet::new();
                    for pl in direct_playlists {
                        if seen_keys.insert((pl.uid, pl.kind)) {
                            hydrated.push(pl);
                        }
                    }
                    let url = format!("{API_BASE_URL}/playlists/list");
                    for chunk in pair_ids.chunks(50) {
                        let joined = chunk.join(",");
                        if let Ok(headers) = self.build_headers() {
                            if let Ok(resp) = self
                                .http
                                .post(&url)
                                .headers(headers)
                                .form(&[("playlistIds", joined.as_str())])
                                .send()
                                .await
                            {
                                if let Ok(pls) =
                                    Self::parse_envelope::<Vec<PlaylistSummary>>(resp).await
                                {
                                    for pl in pls {
                                        if pl.uid > 0 && seen_keys.insert((pl.uid, pl.kind)) {
                                            hydrated.push(pl.to_dto());
                                        }
                                    }
                                }
                            }
                        }
                    }
                    if !hydrated.is_empty() {
                        feed.editorial_playlists = hydrated;
                    }
                } else if !direct_playlists.is_empty() {
                    feed.editorial_playlists = direct_playlists;
                }
            }
        }

        // 5. Rotor Discovery Stations (dashboard + full list without artificial truncation)
        let mut seen_stations = std::collections::HashSet::new();
        if let Ok(dash) = dash_res {
            if let Some(arr) = dash.get("stations").and_then(|s| s.as_array()) {
                for item in arr {
                    if let Some(st) = parse_station_value(item, "recommended") {
                        if seen_stations.insert(st.id.clone()) {
                            feed.stations.push(st);
                        }
                    }
                }
            }
        }
        if let Ok(list) = list_res {
            if let Some(arr) = list.as_array() {
                for item in arr {
                    if let Some(st) = parse_station_value(item, "catalog") {
                        if seen_stations.insert(st.id.clone()) {
                            feed.stations.push(st);
                        }
                    }
                }
            }
        }

        Ok(feed)
    }

    pub async fn wave_tracks(
        &self,
        station_id: Option<&str>,
        last_track_id: Option<&str>,
    ) -> Result<WaveBatchDto, YmApiError> {
        let station = station_id
            .filter(|s| !s.trim().is_empty())
            .unwrap_or("user:onyourwave");
        let mut params = vec![("settings2", "true")];
        if let Some(q) = last_track_id {
            params.push(("queue", q));
        }
        let data: RotorTracksResponse = self
            .get_json_query(&format!("/rotor/station/{station}/tracks"), &params)
            .await?;

        let tracks = data
            .sequence
            .into_iter()
            .filter_map(|item| item.track.map(|t| t.to_summary()))
            .collect();

        Ok(WaveBatchDto {
            batch_id: data.batch_id,
            radio_session_id: None,
            station_id: station.to_string(),
            tracks,
        })
    }

    /// Starts a stateful Rotor wave session (`POST /rotor/session/new`), falling back to legacy `/rotor/station/{station}/tracks`.
    pub async fn start_wave_session(
        &self,
        station_id: Option<&str>,
        settings: Option<&WaveSettingsInput>,
    ) -> Result<WaveBatchDto, YmApiError> {
        let station = station_id
            .filter(|s| !s.trim().is_empty())
            .unwrap_or("user:onyourwave");
        let seeds = build_rotor_seeds(station, settings);

        let body = serde_json::json!({
            "seeds": seeds,
            "includeTracksInResponse": true,
            "interactive": true,
        });

        let session_res: Result<RotorSessionResponse, YmApiError> =
            self.post_json("/rotor/session/new", &body).await;

        let data = match session_res {
            Ok(res) if !res.sequence.is_empty() => Some(res),
            Ok(res) => {
                tracing::warn!(
                    station = station,
                    "rotor/session/new returned empty sequence (session_id={:?})",
                    res.radio_session_id
                );
                None
            }
            Err(YmApiError::Unauthorized) => return Err(YmApiError::Unauthorized),
            Err(err) => {
                tracing::warn!(
                    station = station,
                    error = %err,
                    "rotor/session/new failed with full seeds"
                );
                if seeds.len() > 1 {
                    let fallback_body = serde_json::json!({
                        "seeds": [station],
                        "includeTracksInResponse": true,
                        "interactive": true,
                    });
                    match self
                        .post_json::<RotorSessionResponse, _>("/rotor/session/new", &fallback_body)
                        .await
                    {
                        Ok(res) if !res.sequence.is_empty() => Some(res),
                        Ok(_) => None,
                        Err(YmApiError::Unauthorized) => return Err(YmApiError::Unauthorized),
                        Err(err2) => {
                            tracing::warn!(
                                station = station,
                                error = %err2,
                                "rotor/session/new retry with base seed failed; falling back to legacy station/tracks"
                            );
                            None
                        }
                    }
                } else {
                    None
                }
            }
        };

        if let Some(res) = data {
            let tracks = res
                .sequence
                .into_iter()
                .filter_map(|item| item.track.map(|t| t.to_summary()))
                .collect::<Vec<_>>();
            if !tracks.is_empty() {
                return Ok(WaveBatchDto {
                    batch_id: res.batch_id,
                    radio_session_id: res.radio_session_id,
                    station_id: station.to_string(),
                    tracks,
                });
            }
        }

        self.wave_tracks(Some(station), None).await
    }

    /// Fetches the next batch from an active Rotor session (`POST /rotor/session/{id}/tracks`),
    /// falling back to legacy `/rotor/station/{station}/tracks` on failure or empty sequence.
    pub async fn next_wave_session_tracks(
        &self,
        session_id: &str,
        station_id: &str,
        queue: &[String],
    ) -> Result<WaveBatchDto, YmApiError> {
        let station = if station_id.trim().is_empty() {
            "user:onyourwave"
        } else {
            station_id
        };
        let tail_queue: Vec<&str> = queue
            .iter()
            .rev()
            .take(20)
            .map(String::as_str)
            .collect::<Vec<_>>()
            .into_iter()
            .rev()
            .collect();
        let body = serde_json::json!({
            "queue": tail_queue,
        });

        match self
            .post_json::<RotorSessionResponse, _>(&format!("/rotor/session/{session_id}/tracks"), &body)
            .await
        {
            Ok(res) => {
                let tracks: Vec<TrackSummary> = res
                    .sequence
                    .into_iter()
                    .filter_map(|item| item.track.map(|t| t.to_summary()))
                    .collect();
                if !tracks.is_empty() {
                    return Ok(WaveBatchDto {
                        batch_id: res.batch_id,
                        radio_session_id: res
                            .radio_session_id
                            .or_else(|| Some(session_id.to_string())),
                        station_id: station.to_string(),
                        tracks,
                    });
                }
                tracing::warn!(
                    session_id = session_id,
                    station = station,
                    "rotor/session/tracks returned empty sequence; falling back to legacy station/tracks"
                );
            }
            Err(YmApiError::Unauthorized) => return Err(YmApiError::Unauthorized),
            Err(err) => {
                tracing::warn!(
                    session_id = session_id,
                    station = station,
                    error = %err,
                    "rotor/session/tracks failed; falling back to legacy station/tracks"
                );
            }
        }

        self.wave_tracks(Some(station), queue.last().map(String::as_str))
            .await
    }

    /// Updates Rotor station settings2 (language, moodEnergy, diversity).
    pub async fn update_wave_settings(
        &self,
        settings: &WaveSettingsInput,
    ) -> Result<String, YmApiError> {
        let station_id = match settings.activity.as_deref() {
            Some("wake-up") => "activity:wake-up",
            Some("road") => "activity:road",
            Some("work") => "activity:work",
            Some("workout") => "activity:workout",
            Some("sleep") => "activity:sleep",
            _ => "user:onyourwave",
        };

        let body = serde_json::json!({
            "language": settings.language.as_deref().unwrap_or("any"),
            "moodEnergy": settings.mood_energy.as_deref().unwrap_or("all"),
            "diversity": settings.diversity.as_deref().unwrap_or("default"),
        });

        let url = format!("{API_BASE_URL}/rotor/station/{station_id}/settings2");
        let resp = self
            .http
            .post(&url)
            .headers(self.build_headers()?)
            .json(&body)
            .send()
            .await?;
        let status = resp.status();
        if status.as_u16() == 401 {
            return Err(YmApiError::Unauthorized);
        }
        if !status.is_success() {
            let err_body = resp.text().await.unwrap_or_default();
            tracing::warn!(
                station = station_id,
                status = status.as_u16(),
                body = %err_body,
                "rotor/station settings2 failed"
            );
            return Err(YmApiError::Api {
                status: status.as_u16(),
                message: err_body,
            });
        }
        Ok(station_id.to_string())
    }

    pub async fn send_rotor_session_feedback(
        &self,
        session_id: &str,
        batch_id: Option<&str>,
        payload: &RotorFeedbackPayload,
    ) -> Result<(), YmApiError> {
        let url = format!("{API_BASE_URL}/rotor/session/{session_id}/feedback");
        let include_batch = payload.kind != "radioStarted";
        let body = match (include_batch, batch_id.filter(|b| !b.is_empty())) {
            (true, Some(b)) => serde_json::json!({
                "event": payload,
                "batchId": b,
            }),
            _ => serde_json::json!({
                "event": payload,
            }),
        };
        let resp = self
            .http
            .post(&url)
            .headers(self.build_headers()?)
            .json(&body)
            .send()
            .await?;
        let status = resp.status();
        if status.as_u16() == 401 {
            return Err(YmApiError::Unauthorized);
        }
        if !status.is_success() {
            let err_body = resp.text().await.unwrap_or_default();
            tracing::warn!(
                session_id = session_id,
                kind = %payload.kind,
                status = status.as_u16(),
                body = %err_body,
                "rotor session feedback failed"
            );
            return Err(YmApiError::Api {
                status: status.as_u16(),
                message: err_body,
            });
        }
        Ok(())
    }

    pub async fn send_rotor_feedback(
        &self,
        station_id: &str,
        batch_id: Option<&str>,
        payload: &RotorFeedbackPayload,
    ) -> Result<(), YmApiError> {
        let url = format!("{API_BASE_URL}/rotor/station/{station_id}/feedback");
        let mut req = self
            .http
            .post(&url)
            .headers(self.build_headers()?)
            .json(payload);
        if payload.kind != "radioStarted" {
            if let Some(b) = batch_id.filter(|b| !b.is_empty()) {
                req = req.query(&[("batch-id", b)]);
            }
        }
        let resp = req.send().await?;
        let status = resp.status();
        if status.as_u16() == 401 {
            return Err(YmApiError::Unauthorized);
        }
        if !status.is_success() {
            let err_body = resp.text().await.unwrap_or_default();
            tracing::warn!(
                station_id = station_id,
                kind = %payload.kind,
                status = status.as_u16(),
                body = %err_body,
                "rotor station feedback failed"
            );
            return Err(YmApiError::Api {
                status: status.as_u16(),
                message: err_body,
            });
        }
        Ok(())
    }

    pub async fn set_track_like(
        &self,
        uid: u64,
        track_id: &str,
        liked: bool,
    ) -> Result<(), YmApiError> {
        let action = if liked { "add-multiple" } else { "remove" };
        let url = format!("{API_BASE_URL}/users/{uid}/likes/tracks/{action}");
        let resp = self
            .http
            .post(&url)
            .headers(self.build_headers()?)
            .form(&[("track-ids", track_id)])
            .send()
            .await?;
        if resp.status().as_u16() == 401 {
            return Err(YmApiError::Unauthorized);
        }
        Ok(())
    }

    pub async fn track_lyrics(&self, track_id: &str) -> Result<TrackLyricsDto, YmApiError> {
        let ts = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0)
            .to_string();

        type HmacSha256 = Hmac<Sha256>;
        let mut mac = HmacSha256::new_from_slice(FILE_INFO_HMAC_SECRET.as_bytes())
            .expect("HMAC accepts any key size");
        mac.update(format!("{track_id}{ts}").as_bytes());
        let raw_sig = mac.finalize().into_bytes();
        let sign = base64::engine::general_purpose::STANDARD.encode(raw_sig);

        let val: serde_json::Value = self
            .get_json_query(
                &format!("/tracks/{track_id}/lyrics"),
                &[
                    ("format", "LRC"),
                    ("timeStamp", ts.as_str()),
                    ("sign", sign.as_str()),
                ],
            )
            .await?;

        let download_url = val
            .get("downloadUrl")
            .and_then(|v| v.as_str())
            .ok_or(YmApiError::EmptyResult)?;

        let writers: Vec<String> = val
            .get("writers")
            .and_then(|v| v.as_array())
            .map(|arr| {
                arr.iter()
                    .filter_map(|x| x.as_str().map(str::to_string))
                    .collect()
            })
            .unwrap_or_default();

        let source = val
            .get("major")
            .and_then(|m| m.get("prettyName").or_else(|| m.get("name")))
            .and_then(|v| v.as_str())
            .map(str::to_string);

        let raw_text = self.http.get(download_url).send().await?.text().await?;
        let lines = crate::lyrics::parse_lrc_or_elrc(&raw_text);
        let has_sync = !lines.is_empty();
        let has_word_sync = lines.iter().any(|l| !l.words.is_empty());

        let plain_text = if has_sync {
            lines
                .iter()
                .map(|l| l.text.as_str())
                .collect::<Vec<_>>()
                .join("\n")
        } else {
            raw_text.trim().to_string()
        };

        Ok(TrackLyricsDto {
            track_id: track_id.to_string(),
            has_sync,
            has_word_sync,
            lines,
            plain_text,
            writers,
            source: source.or_else(|| Some("Яндекс Музыка".to_string())),
            provider_id: "yandex".to_string(),
        })
    }

    /// Resolves the best available audio stream for `track_id` and requested `quality`
    /// (`"low"` / `"lq"`, `"high"` / `"nq"`, or `"lossless"`).
    /// Tries `/get-file-info` first, then falls back to `/tracks/{id}/download-info`.
    pub async fn resolve_audio_stream(
        &self,
        track_id: &str,
        quality: &str,
    ) -> Result<ResolvedAudioStream, YmApiError> {
        let q = quality.trim().to_ascii_lowercase();
        match q.as_str() {
            "low" | "lq" => {
                if let Ok(stream) = self.fetch_file_info(track_id, "lq", "raw").await {
                    return Ok(stream);
                }
                if let Ok(stream) = self.fetch_file_info(track_id, "lq", "encraw").await {
                    return Ok(stream);
                }
                if let Ok(stream) = self.fetch_legacy_download_stream(track_id, true).await {
                    return Ok(stream);
                }
                if let Ok(stream) = self.fetch_file_info(track_id, "nq", "raw").await {
                    return Ok(stream);
                }
                self.fetch_legacy_download_stream(track_id, false).await
            }
            "high" | "nq" => {
                if let Ok(stream) = self.fetch_file_info(track_id, "nq", "raw").await {
                    return Ok(stream);
                }
                if let Ok(stream) = self.fetch_file_info(track_id, "nq", "encraw").await {
                    return Ok(stream);
                }
                self.fetch_legacy_download_stream(track_id, false).await
            }
            _ => {
                if let Ok(stream) = self.fetch_file_info(track_id, "lossless", "raw").await {
                    return Ok(stream);
                }
                if let Ok(stream) = self.fetch_file_info(track_id, "lossless", "encraw").await {
                    return Ok(stream);
                }
                if let Ok(stream) = self.fetch_file_info(track_id, "nq", "raw").await {
                    return Ok(stream);
                }
                self.fetch_legacy_download_stream(track_id, false).await
            }
        }
    }

    async fn fetch_file_info(
        &self,
        track_id: &str,
        quality: &str,
        transports: &str,
    ) -> Result<ResolvedAudioStream, YmApiError> {
        let ts = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0)
            .to_string();
        let codecs = "flac,flac-mp4,aac,he-aac,mp3";
        let codecs_flat = codecs.replace(',', "");
        let sign_input = format!("{ts}{track_id}{quality}{codecs_flat}{transports}");

        type HmacSha256 = Hmac<Sha256>;
        let mut mac = HmacSha256::new_from_slice(FILE_INFO_HMAC_SECRET.as_bytes())
            .expect("HMAC accepts any key size");
        mac.update(sign_input.as_bytes());
        let raw_sig = mac.finalize().into_bytes();
        let sign = base64::engine::general_purpose::STANDARD_NO_PAD.encode(raw_sig);

        let params = [
            ("ts", ts.as_str()),
            ("trackId", track_id),
            ("quality", quality),
            ("codecs", codecs),
            ("transports", transports),
            ("sign", sign.as_str()),
        ];

        let env: GetFileInfoEnvelope = self.get_json_query("/get-file-info", &params).await?;
        let info = env.download_info;
        let url = info
            .url
            .or_else(|| info.urls.into_iter().next())
            .ok_or(YmApiError::EmptyResult)?;

        Ok(ResolvedAudioStream {
            track_id: track_id.to_string(),
            url,
            codec: info.codec,
            bitrate: info.bitrate,
            quality: info.quality,
            transport: info.transport,
            decryption_key_hex: info.key,
        })
    }

    async fn fetch_legacy_download_stream(
        &self,
        track_id: &str,
        prefer_low: bool,
    ) -> Result<ResolvedAudioStream, YmApiError> {
        let items: Vec<LegacyDownloadInfoItem> = self
            .get_json(&format!("/tracks/{track_id}/download-info"))
            .await?;

        let best = if prefer_low {
            items.into_iter().min_by_key(|i| i.bitrate_in_kbps)
        } else {
            items.into_iter().max_by_key(|i| i.bitrate_in_kbps)
        }
        .ok_or(YmApiError::EmptyResult)?;

        let xml_resp = self
            .http
            .get(&best.download_info_url)
            .headers(self.build_headers()?)
            .send()
            .await?;
        let xml = xml_resp.text().await?;

        let host = extract_xml_tag(&xml, "host").ok_or(YmApiError::EmptyResult)?;
        let path = extract_xml_tag(&xml, "path").ok_or(YmApiError::EmptyResult)?;
        let ts = extract_xml_tag(&xml, "ts").ok_or(YmApiError::EmptyResult)?;
        let s = extract_xml_tag(&xml, "s").ok_or(YmApiError::EmptyResult)?;

        let path_trimmed = path.strip_prefix('/').unwrap_or(&path);
        let mut hasher = Md5::new();
        hasher.update(format!("{LEGACY_SIGN_SALT}{path_trimmed}{s}").as_bytes());
        let sign = hex::encode(hasher.finalize());

        let direct_url = format!("https://{host}/get-{}/{sign}/{ts}{path}", best.codec);

        Ok(ResolvedAudioStream {
            track_id: track_id.to_string(),
            url: direct_url,
            codec: best.codec,
            bitrate: best.bitrate_in_kbps,
            quality: if prefer_low { "lq" } else { "nq" }.to_string(),
            transport: "raw".to_string(),
            decryption_key_hex: None,
        })
    }

    /// Sends playback telemetry (`/play-audio`) so history & recommendations stay accurate.
    pub async fn send_play_audio(
        &self,
        uid: u64,
        track_id: &str,
        album_id: Option<u64>,
        played_seconds: f64,
        total_seconds: f64,
        end_position_seconds: f64,
    ) -> Result<(), YmApiError> {
        let url = format!("{API_BASE_URL}/play-audio");
        let play_id = Uuid::new_v4().to_string();
        let uid_str = uid.to_string();
        let played_str = format!("{played_seconds:.1}");
        let total_str = format!("{total_seconds:.1}");
        let end_str = format!("{end_position_seconds:.1}");
        let album_str = album_id.map(|a| a.to_string()).unwrap_or_default();

        let mut form = vec![
            ("from", "genesis-desktop"),
            ("uid", uid_str.as_str()),
            ("track-id", track_id),
            ("play-id", play_id.as_str()),
            ("from-cache", "false"),
            ("total-played-seconds", played_str.as_str()),
            ("track-length-seconds", total_str.as_str()),
            ("end-position-seconds", end_str.as_str()),
        ];
        if !album_str.is_empty() {
            form.push(("album-id", album_str.as_str()));
        }

        let _ = self
            .http
            .post(&url)
            .headers(self.build_headers()?)
            .form(&form)
            .send()
            .await?;
        Ok(())
    }
}

fn extract_xml_tag(xml: &str, tag: &str) -> Option<String> {
    let open = format!("<{tag}>");
    let close = format!("</{tag}>");
    let start = xml.find(&open)? + open.len();
    let end = xml[start..].find(&close)? + start;
    Some(xml[start..end].to_string())
}

fn parse_station_value(item: &serde_json::Value, default_cat: &str) -> Option<WaveStationDto> {
    let st = item.get("station").unwrap_or(item);
    let id_obj = st.get("id")?;
    let st_type = id_obj.get("type")?.as_str()?;
    let tag = id_obj.get("tag")?.as_str()?;
    if st_type == "user" {
        return None;
    }
    let name = st.get("name")?.as_str()?.to_string();
    let bg_color = st
        .get("icon")
        .and_then(|i| i.get("backgroundColor"))
        .and_then(|c| c.as_str())
        .map(str::to_string);
    let raw_icon = st
        .get("fullImageUrl")
        .and_then(|u| u.as_str())
        .or_else(|| {
            st.get("icon")
                .and_then(|i| i.get("imageUrl"))
                .and_then(|u| u.as_str())
        });

    let (category, subtitle) = match st_type {
        "genre" => ("genre", "Моя волна по жанру"),
        "mood" => ("mood", "Моя волна под настроение"),
        "activity" => ("activity", "Моя волна под занятие"),
        "epoch" => ("epoch", "Моя волна по эпохе"),
        "language" | "local-language" => ("language", "Моя волна по языку"),
        "editorial" => ("recommended", "Подборка волны"),
        _ => (default_cat, "Моя волна"),
    };

    Some(WaveStationDto {
        id: format!("{st_type}:{tag}"),
        name,
        category: category.to_string(),
        subtitle: subtitle.to_string(),
        icon_url: resolve_cover_url(raw_icon, 200),
        bg_color,
    })
}

/// Formats a Unix timestamp in seconds into UTC ISO-8601 (`YYYY-MM-DDTHH:MM:SS.000Z`).
pub fn format_utc_iso8601_from_unix_secs(unix_secs: u64) -> String {
    let days = (unix_secs / 86_400) as i64;
    let secs_of_day = unix_secs % 86_400;
    let hour = secs_of_day / 3_600;
    let minute = (secs_of_day % 3_600) / 60;
    let second = secs_of_day % 60;

    // Howard Hinnant civil-from-days algorithm (days since 1970-01-01)
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let y = (yoe as i64) + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = y + if m <= 2 { 1 } else { 0 };

    format!("{year:04}-{m:02}-{d:02}T{hour:02}:{minute:02}:{second:02}.000Z")
}

/// Formats the current system time into UTC ISO-8601 (`YYYY-MM-DDTHH:MM:SS.000Z`).
pub fn format_utc_iso8601_now() -> String {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    format_utc_iso8601_from_unix_secs(secs)
}

/// Builds Rotor session seeds from a station ID and optional My Wave filter settings.
pub fn build_rotor_seeds(station_id: &str, settings: Option<&WaveSettingsInput>) -> Vec<String> {
    let base = if station_id.trim().is_empty() {
        "user:onyourwave"
    } else {
        station_id.trim()
    };
    let mut seeds = vec![base.to_string()];

    if (base == "user:onyourwave" || base.starts_with("activity:")) && settings.is_some() {
        let s = settings.expect("checked is_some");
        if let Some(mood) = s.mood_energy.as_deref().filter(|v| !v.is_empty() && *v != "all") {
            seeds.push(format!("moodEnergy:{mood}"));
        }
        if let Some(div) = s.diversity.as_deref().filter(|v| !v.is_empty() && *v != "default") {
            seeds.push(format!("diversity:{div}"));
        }
        if let Some(lang) = s.language.as_deref().filter(|v| !v.is_empty() && *v != "any") {
            seeds.push(format!("language:{lang}"));
        }
    }

    seeds
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn utc_iso8601_formats_known_epochs() {
        assert_eq!(format_utc_iso8601_from_unix_secs(0), "1970-01-01T00:00:00.000Z");
        assert_eq!(
            format_utc_iso8601_from_unix_secs(1_700_000_000),
            "2023-11-14T22:13:20.000Z"
        );
        assert_eq!(
            format_utc_iso8601_from_unix_secs(1_709_164_800),
            "2024-02-29T00:00:00.000Z"
        );
        let now = format_utc_iso8601_now();
        assert!(now.ends_with(".000Z"));
        assert_eq!(now.len(), 24);
    }

    #[test]
    fn rotor_seeds_include_filters_only_for_wave_and_activity() {
        let settings = WaveSettingsInput {
            language: Some("russian".to_string()),
            mood_energy: Some("active".to_string()),
            diversity: Some("discover".to_string()),
            activity: None,
        };
        assert_eq!(
            build_rotor_seeds("user:onyourwave", Some(&settings)),
            vec![
                "user:onyourwave",
                "moodEnergy:active",
                "diversity:discover",
                "language:russian"
            ]
        );
        assert_eq!(
            build_rotor_seeds("artist:12345", Some(&settings)),
            vec!["artist:12345"]
        );
        let defaults = WaveSettingsInput {
            language: Some("any".to_string()),
            mood_energy: Some("all".to_string()),
            diversity: Some("default".to_string()),
            activity: None,
        };
        assert_eq!(
            build_rotor_seeds("activity:work", Some(&defaults)),
            vec!["activity:work"]
        );
    }

    #[test]
    fn parse_playlist_mutation_response_handles_errors_and_summaries() {
        let err_body = r#"{"error":{"name":"validate","message":"Invalid image"}}"#;
        let err = YmClient::parse_playlist_mutation_response(200, err_body, 1001).unwrap_err();
        match err {
            YmApiError::Api { status, message } => {
                assert_eq!(status, 200);
                assert_eq!(message, "Invalid image");
            }
            other => panic!("expected Api error, got {other:?}"),
        }

        let ok_minimal = r#"{"result":"ok"}"#;
        assert!(YmClient::parse_playlist_mutation_response(200, ok_minimal, 1001)
            .unwrap()
            .is_none());

        let ok_full = r#"{"result":{"uid":42,"kind":1001,"title":"Mix","trackCount":5,"revision":3,"cover":{"uri":"avatars.yandex.net/get-music/1/%%","custom":true}}}"#;
        let dto = YmClient::parse_playlist_mutation_response(200, ok_full, 1001)
            .unwrap()
            .expect("expected PlaylistDto");
        assert_eq!(dto.uid, 42);
        assert_eq!(dto.kind, 1001);
        assert_eq!(dto.title, "Mix");
        assert!(dto.cover_url.as_deref().unwrap_or("").contains("400x400"));
    }
}
