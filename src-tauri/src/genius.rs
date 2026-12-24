use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::Value;

const USER_AGENT: &str =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GeniusSearchHit {
    pub id: u64,
    pub kind: String,
    pub title: String,
    pub subtitle: String,
    pub image_url: Option<String>,
    pub url: String,
    pub path: String,
    pub pageviews: Option<u64>,
    pub verified: bool,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GeniusSearchResult {
    pub songs: Vec<GeniusSearchHit>,
    pub artists: Vec<GeniusSearchHit>,
    pub albums: Vec<GeniusSearchHit>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GeniusAuthor {
    pub name: String,
    pub iq: Option<u64>,
    pub is_verified_artist: bool,
    pub avatar_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GeniusReferent {
    pub id: u64,
    pub fragment: String,
    pub url: String,
    pub classification: String,
    pub verified: bool,
    pub votes_total: i64,
    pub body: String,
    pub authors: Vec<GeniusAuthor>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GeniusCreditGroup {
    pub label: String,
    pub artists: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GeniusRelatedSong {
    pub id: u64,
    pub title: String,
    pub artist: String,
    pub cover_url: Option<String>,
    pub url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GeniusRelationship {
    pub rel_type: String,
    pub songs: Vec<GeniusRelatedSong>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GeniusMediaLink {
    pub provider: String,
    pub url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GeniusSongDetails {
    pub id: u64,
    pub title: String,
    pub full_title: String,
    pub artist: String,
    pub artist_id: Option<u64>,
    pub url: String,
    pub path: String,
    pub cover_url: Option<String>,
    pub header_image_url: Option<String>,
    pub release_date: Option<String>,
    pub recording_location: Option<String>,
    pub description: String,
    pub lyrics_state: String,
    pub pageviews: Option<u64>,
    pub pyongs_count: Option<u64>,
    pub hot: bool,
    pub verified_annotations_count: u64,
    pub contributors_count: u64,
    pub producers: Vec<String>,
    pub writers: Vec<String>,
    pub featured_artists: Vec<String>,
    pub custom_performances: Vec<GeniusCreditGroup>,
    pub relationships: Vec<GeniusRelationship>,
    pub media: Vec<GeniusMediaLink>,
    pub album_id: Option<u64>,
    pub album_name: Option<String>,
    pub album_url: Option<String>,
    pub album_cover_url: Option<String>,
    pub lyrics: Option<String>,
    pub lyrics_error: Option<String>,
    pub referents: Vec<GeniusReferent>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GeniusArtistSong {
    pub id: u64,
    pub title: String,
    pub full_title: String,
    pub cover_url: Option<String>,
    pub url: String,
    pub pageviews: Option<u64>,
    pub release_date: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GeniusArtistDetails {
    pub id: u64,
    pub name: String,
    pub alternate_names: Vec<String>,
    pub description: String,
    pub image_url: Option<String>,
    pub header_image_url: Option<String>,
    pub url: String,
    pub iq: Option<u64>,
    pub followers_count: Option<u64>,
    pub is_verified: bool,
    pub is_meme_verified: bool,
    pub instagram_name: Option<String>,
    pub twitter_name: Option<String>,
    pub facebook_name: Option<String>,
    pub top_songs: Vec<GeniusArtistSong>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GeniusAlbumTrack {
    pub number: Option<u32>,
    pub id: u64,
    pub title: String,
    pub artist: String,
    pub url: String,
    pub pageviews: Option<u64>,
    pub lyrics_state: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GeniusAlbumDetails {
    pub id: u64,
    pub name: String,
    pub full_title: String,
    pub artist: String,
    pub artist_id: Option<u64>,
    pub release_date: Option<String>,
    pub cover_url: Option<String>,
    pub url: String,
    pub description: String,
    pub song_pageviews: Option<u64>,
    pub tracks: Vec<GeniusAlbumTrack>,
}

fn build_http() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(12))
        .user_agent(USER_AGENT)
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))
}

fn clean_token(api_token: Option<&str>) -> Option<&str> {
    api_token
        .map(str::trim)
        .filter(|s| !s.is_empty())
}

async fn fetch_json(
    http: &reqwest::Client,
    url: &str,
    query: &[(&str, String)],
    bearer: Option<&str>,
) -> Result<Value, String> {
    let mut req = http
        .get(url)
        .header("Accept", "application/json")
        .header("Accept-Language", "en-US,en;q=0.9,ru;q=0.8")
        .query(query);
    if let Some(tok) = bearer {
        req = req.bearer_auth(tok);
    }
    let resp = req
        .send()
        .await
        .map_err(|e| format!("Genius request failed: {e}"))?;
    let status = resp.status();
    if !status.is_success() {
        return Err(format!("Genius HTTP {status}"));
    }
    let text = resp
        .text()
        .await
        .map_err(|e| format!("Genius read error: {e}"))?;
    serde_json::from_str::<Value>(&text).map_err(|e| format!("Genius JSON error: {e}"))
}

/// Dual-mode fetch: tries official `api.genius.com` with Bearer token when provided,
/// then falls back to public `genius.com/api` endpoint.
async fn fetch_genius_api(
    http: &reqwest::Client,
    path: &str,
    query: &[(&str, String)],
    api_token: Option<&str>,
) -> Result<Value, String> {
    let mut last_err = String::new();
    if let Some(tok) = clean_token(api_token) {
        let auth_url = format!("https://api.genius.com{path}");
        match fetch_json(http, &auth_url, query, Some(tok)).await {
            Ok(v) => return Ok(v),
            Err(e) => last_err = e,
        }
    }
    let pub_url = format!("https://genius.com/api{path}");
    match fetch_json(http, &pub_url, query, None).await {
        Ok(v) => Ok(v),
        Err(e) => {
            if !last_err.is_empty() {
                Err(format!("{e} (auth: {last_err})"))
            } else {
                Err(e)
            }
        }
    }
}

pub fn normalize_for_match(input: &str) -> String {
    let mut s = input.to_lowercase();
    // Strip common parenthetical suffixes like (feat. ...), (remastered ...), (deluxe)
    for (open, close) in [('(', ')'), ('[', ']')] {
        while let Some(start) = s.find(open) {
            if let Some(rel_end) = s[start..].find(close) {
                let inner = &s[start + 1..start + rel_end];
                if inner.contains("feat")
                    || inner.contains("ft.")
                    || inner.contains("remaster")
                    || inner.contains("deluxe")
                    || inner.contains("bonus")
                    || inner.contains("explicit")
                    || inner.contains("clean")
                    || inner.contains("version")
                    || inner.contains("edit")
                {
                    s.replace_range(start..=start + rel_end, " ");
                } else {
                    break;
                }
            } else {
                break;
            }
        }
    }
    let mut out = String::with_capacity(s.len());
    let mut prev_space = true;
    for ch in s.chars() {
        if ch.is_alphanumeric() {
            out.push(ch);
            prev_space = false;
        } else if !prev_space {
            out.push(' ');
            prev_space = true;
        }
    }
    out.trim().to_string()
}

fn token_overlap_score(a: &str, b: &str) -> i32 {
    if a.is_empty() || b.is_empty() {
        return 0;
    }
    if a == b {
        return 100;
    }
    if a.contains(b) || b.contains(a) {
        return 70;
    }
    let a_tokens: Vec<&str> = a.split_whitespace().collect();
    let b_tokens: Vec<&str> = b.split_whitespace().collect();
    if a_tokens.is_empty() || b_tokens.is_empty() {
        return 0;
    }
    let matches = a_tokens
        .iter()
        .filter(|t| b_tokens.iter().any(|u| u == *t))
        .count();
    ((matches as f64 / a_tokens.len().max(b_tokens.len()) as f64) * 60.0).round() as i32
}

pub fn score_song_match(
    want_title: &str,
    want_artist: &str,
    hit_title: &str,
    hit_artist: &str,
) -> i32 {
    let wt = normalize_for_match(want_title);
    let ht = normalize_for_match(hit_title);
    let wa = normalize_for_match(want_artist);
    let ha = normalize_for_match(hit_artist);
    token_overlap_score(&wt, &ht) * 2 + token_overlap_score(&wa, &ha)
}

pub fn score_artist_match(want_name: &str, hit_name: &str, verified: bool) -> i32 {
    let wn = normalize_for_match(want_name);
    let hn = normalize_for_match(hit_name);
    token_overlap_score(&wn, &hn) * 2 + if verified { 15 } else { 0 }
}

pub fn score_album_match(
    want_title: &str,
    want_artist: &str,
    hit_title: &str,
    hit_artist: &str,
) -> i32 {
    let wt = normalize_for_match(want_title);
    let ht = normalize_for_match(hit_title);
    let wa = normalize_for_match(want_artist);
    let ha = normalize_for_match(hit_artist);
    token_overlap_score(&wt, &ht) * 2 + token_overlap_score(&wa, &ha)
}

fn non_empty_str(v: Option<&Value>) -> Option<String> {
    v.and_then(|x| x.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty() && *s != "?")
        .map(str::to_string)
}

fn sanitize_url(url: Option<&str>) -> Option<String> {
    let raw = url?.trim();
    if raw.starts_with("http://") || raw.starts_with("https://") {
        Some(raw.to_string())
    } else if raw.starts_with('/') {
        Some(format!("https://genius.com{raw}"))
    } else {
        None
    }
}

fn parse_song_hit(result: &Value) -> Option<GeniusSearchHit> {
    let id = result.get("id").and_then(|v| v.as_u64())?;
    let title = non_empty_str(result.get("title"))?;
    let artist = non_empty_str(result.get("artist_names"))
        .or_else(|| non_empty_str(result.pointer("/primary_artist/name")))
        .unwrap_or_default();
    let url = sanitize_url(result.get("url").and_then(|v| v.as_str()))?;
    let path = non_empty_str(result.get("path")).unwrap_or_default();
    let image_url = sanitize_url(
        result
            .get("song_art_image_thumbnail_url")
            .or_else(|| result.get("song_art_image_url"))
            .or_else(|| result.get("header_image_thumbnail_url"))
            .and_then(|v| v.as_str()),
    );
    let pageviews = result.pointer("/stats/pageviews").and_then(|v| v.as_u64());
    let verified = result
        .pointer("/primary_artist/is_verified")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    Some(GeniusSearchHit {
        id,
        kind: "song".to_string(),
        title,
        subtitle: artist,
        image_url,
        url,
        path,
        pageviews,
        verified,
    })
}

fn parse_artist_hit(result: &Value) -> Option<GeniusSearchHit> {
    let id = result.get("id").and_then(|v| v.as_u64())?;
    let name = non_empty_str(result.get("name"))?;
    let url = sanitize_url(result.get("url").and_then(|v| v.as_str()))?;
    let path = non_empty_str(result.get("path")).unwrap_or_default();
    let image_url = sanitize_url(result.get("image_url").and_then(|v| v.as_str()));
    let verified = result
        .get("is_verified")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    let iq = result.get("iq").and_then(|v| v.as_u64());
    let subtitle = iq.map(|v| format!("IQ {v}")).unwrap_or_default();
    Some(GeniusSearchHit {
        id,
        kind: "artist".to_string(),
        title: name,
        subtitle,
        image_url,
        url,
        path,
        pageviews: None,
        verified,
    })
}

fn parse_album_hit(result: &Value) -> Option<GeniusSearchHit> {
    let id = result.get("id").and_then(|v| v.as_u64())?;
    let name = non_empty_str(result.get("name"))?;
    let artist = non_empty_str(result.pointer("/artist/name")).unwrap_or_default();
    let url = sanitize_url(result.get("url").and_then(|v| v.as_str()))?;
    let path = non_empty_str(result.get("path")).unwrap_or_default();
    let image_url = sanitize_url(result.get("cover_art_url").and_then(|v| v.as_str()));
    let release_year = result
        .pointer("/release_date_components/year")
        .and_then(|v| v.as_u64());
    let subtitle = match (artist.is_empty(), release_year) {
        (false, Some(y)) => format!("{artist} · {y}"),
        (false, None) => artist,
        (true, Some(y)) => y.to_string(),
        (true, None) => String::new(),
    };
    Some(GeniusSearchHit {
        id,
        kind: "album".to_string(),
        title: name,
        subtitle,
        image_url,
        url,
        path,
        pageviews: None,
        verified: false,
    })
}

pub async fn search_multi(
    query: &str,
    api_token: Option<&str>,
) -> Result<GeniusSearchResult, String> {
    let trimmed = query.trim();
    if trimmed.is_empty() {
        return Ok(GeniusSearchResult::default());
    }
    let http = build_http()?;
    let mut result = GeniusSearchResult::default();

    // Public multi-search returns songs, artists, and albums together
    let multi_url = "https://genius.com/api/search/multi";
    if let Ok(val) = fetch_json(&http, multi_url, &[("q", trimmed.to_string())], None).await {
        if let Some(sections) = val.pointer("/response/sections").and_then(|v| v.as_array()) {
            for section in sections {
                let sec_type = section.get("type").and_then(|v| v.as_str()).unwrap_or("");
                let Some(hits) = section.get("hits").and_then(|v| v.as_array()) else {
                    continue;
                };
                for hit in hits {
                    let Some(r) = hit.get("result") else {
                        continue;
                    };
                    match sec_type {
                        "song" => {
                            if let Some(h) = parse_song_hit(r) {
                                if !result.songs.iter().any(|x| x.id == h.id) {
                                    result.songs.push(h);
                                }
                            }
                        }
                        "artist" => {
                            if let Some(h) = parse_artist_hit(r) {
                                if !result.artists.iter().any(|x| x.id == h.id) {
                                    result.artists.push(h);
                                }
                            }
                        }
                        "album" => {
                            if let Some(h) = parse_album_hit(r) {
                                if !result.albums.iter().any(|x| x.id == h.id) {
                                    result.albums.push(h);
                                }
                            }
                        }
                        "top_hit" => match hit.get("type").and_then(|v| v.as_str()).unwrap_or("") {
                            "song" => {
                                if let Some(h) = parse_song_hit(r) {
                                    if !result.songs.iter().any(|x| x.id == h.id) {
                                        result.songs.insert(0, h);
                                    }
                                }
                            }
                            "artist" => {
                                if let Some(h) = parse_artist_hit(r) {
                                    if !result.artists.iter().any(|x| x.id == h.id) {
                                        result.artists.insert(0, h);
                                    }
                                }
                            }
                            "album" => {
                                if let Some(h) = parse_album_hit(r) {
                                    if !result.albums.iter().any(|x| x.id == h.id) {
                                        result.albums.insert(0, h);
                                    }
                                }
                            }
                            _ => {}
                        },
                        _ => {}
                    }
                }
            }
        }
    }

    // Fallback or supplement songs via /search (uses api.genius.com Bearer token if provided)
    if result.songs.is_empty() {
        let val =
            fetch_genius_api(&http, "/search", &[("q", trimmed.to_string())], api_token).await?;
        if let Some(hits) = val.pointer("/response/hits").and_then(|v| v.as_array()) {
            for hit in hits {
                if let Some(r) = hit.get("result") {
                    if let Some(h) = parse_song_hit(r) {
                        if !result.songs.iter().any(|x| x.id == h.id) {
                            result.songs.push(h);
                        }
                    }
                }
            }
        }
    }

    Ok(result)
}

fn flatten_genius_dom(node: &Value, out: &mut String) {
    match node {
        Value::String(s) => out.push_str(s),
        Value::Array(arr) => {
            for item in arr {
                flatten_genius_dom(item, out);
            }
        }
        Value::Object(map) => {
            let tag = map.get("tag").and_then(|v| v.as_str()).unwrap_or("");
            if tag == "br" {
                out.push('\n');
                return;
            }
            if tag == "img" {
                return;
            }
            let is_block = matches!(tag, "p" | "div" | "blockquote" | "li" | "h1" | "h2" | "h3");
            if is_block && !out.is_empty() && !out.ends_with('\n') {
                out.push('\n');
            }
            if let Some(children) = map.get("children") {
                flatten_genius_dom(children, out);
            }
            if is_block && !out.ends_with('\n') {
                out.push('\n');
            }
        }
        _ => {}
    }
}

fn extract_description_plain(node: Option<&Value>) -> String {
    let Some(v) = node else {
        return String::new();
    };
    if let Some(s) = v.get("plain").and_then(|x| x.as_str()) {
        return s.trim().to_string();
    }
    if let Some(dom) = v.get("dom") {
        let mut out = String::new();
        flatten_genius_dom(dom, &mut out);
        return normalize_blank_lines(&out);
    }
    String::new()
}

fn normalize_blank_lines(input: &str) -> String {
    let mut lines: Vec<String> = Vec::new();
    let mut blank_run = 0usize;
    for raw in input.lines() {
        let trimmed = raw.trim_end();
        if trimmed.trim().is_empty() {
            blank_run += 1;
            if blank_run <= 1 && !lines.is_empty() {
                lines.push(String::new());
            }
        } else {
            blank_run = 0;
            lines.push(trimmed.to_string());
        }
    }
    while lines.last().is_some_and(|l| l.is_empty()) {
        lines.pop();
    }
    lines.join("\n")
}

fn decode_html_entities(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut rest = input;
    while let Some(amp) = rest.find('&') {
        out.push_str(&rest[..amp]);
        let after = &rest[amp..];
        if let Some(semi) = after.find(';').filter(|&i| i <= 10) {
            let entity = &after[1..semi];
            let decoded: Option<String> = match entity {
                "amp" => Some("&".to_string()),
                "lt" => Some("<".to_string()),
                "gt" => Some(">".to_string()),
                "quot" => Some("\"".to_string()),
                "apos" => Some("'".to_string()),
                "nbsp" => Some(" ".to_string()),
                s if s.starts_with("#x") || s.starts_with("#X") => {
                    u32::from_str_radix(&s[2..], 16)
                        .ok()
                        .and_then(char::from_u32)
                        .map(|c| c.to_string())
                }
                s if s.starts_with('#') => s[1..]
                    .parse::<u32>()
                    .ok()
                    .and_then(char::from_u32)
                    .map(|c| c.to_string()),
                _ => None,
            };
            if let Some(d) = decoded {
                out.push_str(&d);
                rest = &after[semi + 1..];
                continue;
            }
        }
        out.push('&');
        rest = &after[1..];
    }
    out.push_str(rest);
    out
}

/// Finds the matching closing `</div>` index (byte offset of `>` end) starting after an opening `<div ...>`.
fn find_matching_div_close(html: &str, start_after_open: usize) -> Option<(usize, usize)> {
    let bytes = html.as_bytes();
    let mut i = start_after_open;
    let mut depth = 1usize;
    while i < bytes.len() {
        let rel = html[i..].find('<')?;
        let pos = i + rel;
        let tail = &html[pos..];
        if tail.starts_with("<div") {
            let next_ch = tail.as_bytes().get(4).copied().unwrap_or(b' ');
            if next_ch == b'>' || next_ch.is_ascii_whitespace() {
                if let Some(gt) = tail.find('>') {
                    let is_self_closing = gt > 0 && tail.as_bytes()[gt - 1] == b'/';
                    if !is_self_closing {
                        depth += 1;
                    }
                    i = pos + gt + 1;
                    continue;
                }
            }
        } else if tail.starts_with("</div") {
            if let Some(gt) = tail.find('>') {
                depth = depth.saturating_sub(1);
                if depth == 0 {
                    return Some((pos, pos + gt + 1));
                }
                i = pos + gt + 1;
                continue;
            }
        }
        i = pos + 1;
    }
    None
}

fn remove_excluded_divs(mut html: String) -> String {
    let marker = "data-exclude-from-selection=\"true\"";
    while let Some(idx) = html.find(marker) {
        let Some(open_start) = html[..idx].rfind("<div") else {
            break;
        };
        let Some(open_rel_end) = html[open_start..].find('>') else {
            break;
        };
        let content_start = open_start + open_rel_end + 1;
        let Some((_close_start, close_end)) = find_matching_div_close(&html, content_start) else {
            break;
        };
        html.replace_range(open_start..close_end, "");
    }
    html
}

fn html_fragment_to_text(fragment: &str) -> String {
    let cleaned = remove_excluded_divs(fragment.to_string());
    let mut out = String::with_capacity(cleaned.len());
    let mut i = 0usize;
    let bytes = cleaned.as_bytes();
    while i < bytes.len() {
        if bytes[i] == b'<' {
            let Some(rel_gt) = cleaned[i..].find('>') else {
                break;
            };
            let tag_raw = &cleaned[i + 1..i + rel_gt];
            let tag_lc = tag_raw.trim().to_ascii_lowercase();
            if tag_lc.starts_with("br")
                && tag_lc
                    .as_bytes()
                    .get(2)
                    .is_none_or(|b| *b == b'/' || b.is_ascii_whitespace())
            {
                out.push('\n');
            }
            i += rel_gt + 1;
        } else {
            let next_lt = cleaned[i..].find('<').map(|r| i + r).unwrap_or(cleaned.len());
            out.push_str(&cleaned[i..next_lt]);
            i = next_lt;
        }
    }
    decode_html_entities(&out)
}

pub fn extract_lyrics_from_html(html: &str) -> Option<String> {
    let marker = "data-lyrics-container=\"true\"";
    let mut search_from = 0usize;
    let mut blocks: Vec<String> = Vec::new();

    while let Some(rel) = html[search_from..].find(marker) {
        let marker_pos = search_from + rel;
        let Some(open_start) = html[..marker_pos].rfind("<div") else {
            search_from = marker_pos + marker.len();
            continue;
        };
        let Some(open_rel_end) = html[open_start..].find('>') else {
            break;
        };
        let content_start = open_start + open_rel_end + 1;
        let Some((close_start, close_end)) = find_matching_div_close(html, content_start) else {
            break;
        };
        let text = html_fragment_to_text(&html[content_start..close_start]);
        let trimmed = text.trim();
        if !trimmed.is_empty() {
            blocks.push(trimmed.to_string());
        }
        search_from = close_end;
    }

    if blocks.is_empty() {
        return None;
    }
    let joined = normalize_blank_lines(&blocks.join("\n"));
    if joined.is_empty() {
        None
    } else {
        Some(joined)
    }
}

async fn fetch_lyrics_html(http: &reqwest::Client, url: &str) -> Result<String, String> {
    let resp = http
        .get(url)
        .header(
            "Accept",
            "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        )
        .header("Accept-Language", "en-US,en;q=0.9,ru;q=0.8")
        .send()
        .await
        .map_err(|e| format!("Genius page request failed: {e}"))?;
    let status = resp.status();
    if !status.is_success() {
        return Err(format!("Genius page HTTP {status}"));
    }
    let html = resp
        .text()
        .await
        .map_err(|e| format!("Genius page read error: {e}"))?;
    extract_lyrics_from_html(&html)
        .ok_or_else(|| "Lyrics container not found on Genius page".to_string())
}

fn parse_artist_names(arr: Option<&Value>) -> Vec<String> {
    let Some(list) = arr.and_then(|v| v.as_array()) else {
        return Vec::new();
    };
    list.iter()
        .filter_map(|a| non_empty_str(a.get("name")))
        .collect()
}

fn parse_referents(val: &Value) -> Vec<GeniusReferent> {
    let Some(list) = val.pointer("/response/referents").and_then(|v| v.as_array()) else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for item in list {
        let Some(id) = item.get("id").and_then(|v| v.as_u64()) else {
            continue;
        };
        let fragment = non_empty_str(item.get("fragment")).unwrap_or_default();
        if fragment.is_empty() {
            continue;
        }
        let url = sanitize_url(item.get("url").and_then(|v| v.as_str())).unwrap_or_default();
        let classification =
            non_empty_str(item.get("classification")).unwrap_or_else(|| "accepted".to_string());
        let Some(annotations) = item.get("annotations").and_then(|v| v.as_array()) else {
            continue;
        };
        let Some(ann) = annotations.first() else {
            continue;
        };
        let body = extract_description_plain(ann.get("body"));
        if body.is_empty() {
            continue;
        }
        let verified = ann
            .get("verified")
            .and_then(|v| v.as_bool())
            .unwrap_or(false)
            || classification == "verified";
        let votes_total = ann.get("votes_total").and_then(|v| v.as_i64()).unwrap_or(0);
        let mut authors = Vec::new();
        if let Some(a_list) = ann.get("authors").and_then(|v| v.as_array()) {
            for a in a_list {
                let Some(user) = a.get("user") else {
                    continue;
                };
                let Some(name) = non_empty_str(user.get("name")) else {
                    continue;
                };
                let iq = user.get("iq").and_then(|v| v.as_u64());
                let is_verified_artist = user
                    .get("role_for_display")
                    .and_then(|v| v.as_str())
                    .is_some_and(|r| r.eq_ignore_ascii_case("verified_artist"));
                let avatar_url =
                    sanitize_url(user.pointer("/avatar/thumb/url").and_then(|v| v.as_str()));
                authors.push(GeniusAuthor {
                    name,
                    iq,
                    is_verified_artist,
                    avatar_url,
                });
            }
        }
        out.push(GeniusReferent {
            id,
            fragment,
            url,
            classification,
            verified,
            votes_total,
            body,
            authors,
        });
    }
    out
}

pub async fn get_song_details(
    song_id: u64,
    include_lyrics: bool,
    api_token: Option<&str>,
) -> Result<GeniusSongDetails, String> {
    let http = build_http()?;
    let song_path = format!("/songs/{song_id}");
    let val = fetch_genius_api(
        &http,
        &song_path,
        &[("text_format", "plain,dom".to_string())],
        api_token,
    )
    .await?;
    let song = val
        .pointer("/response/song")
        .ok_or_else(|| "Song not found in Genius response".to_string())?;

    let id = song.get("id").and_then(|v| v.as_u64()).unwrap_or(song_id);
    let title = non_empty_str(song.get("title")).unwrap_or_default();
    let full_title = non_empty_str(song.get("full_title")).unwrap_or_else(|| title.clone());
    let artist = non_empty_str(song.get("artist_names"))
        .or_else(|| non_empty_str(song.pointer("/primary_artist/name")))
        .unwrap_or_default();
    let artist_id = song.pointer("/primary_artist/id").and_then(|v| v.as_u64());
    let url = sanitize_url(song.get("url").and_then(|v| v.as_str())).unwrap_or_default();
    let path = non_empty_str(song.get("path")).unwrap_or_default();
    let cover_url = sanitize_url(
        song.get("song_art_image_url")
            .or_else(|| song.get("song_art_image_thumbnail_url"))
            .and_then(|v| v.as_str()),
    );
    let header_image_url =
        sanitize_url(song.get("header_image_url").and_then(|v| v.as_str()));
    let release_date = non_empty_str(song.get("release_date_for_display"))
        .or_else(|| non_empty_str(song.get("release_date")));
    let recording_location = non_empty_str(song.get("recording_location"));
    let description = extract_description_plain(song.get("description"));
    let lyrics_state = non_empty_str(song.get("lyrics_state")).unwrap_or_default();
    let pageviews = song.pointer("/stats/pageviews").and_then(|v| v.as_u64());
    let pyongs_count = song.get("pyongs_count").and_then(|v| v.as_u64());
    let hot = song
        .pointer("/stats/hot")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    let verified_annotations_count = song
        .get("verified_annotations_count")
        .and_then(|v| v.as_u64())
        .unwrap_or(0);
    let contributors_count = song
        .pointer("/stats/contributors")
        .and_then(|v| v.as_u64())
        .unwrap_or(0);

    let producers = parse_artist_names(song.get("producer_artists"));
    let writers = parse_artist_names(song.get("writer_artists"));
    let featured_artists = parse_artist_names(song.get("featured_artists"));

    let mut custom_performances = Vec::new();
    if let Some(list) = song.get("custom_performances").and_then(|v| v.as_array()) {
        for group in list {
            let Some(label) = non_empty_str(group.get("label")) else {
                continue;
            };
            let artists = parse_artist_names(group.get("artists"));
            if !artists.is_empty() {
                custom_performances.push(GeniusCreditGroup { label, artists });
            }
        }
    }

    let mut relationships = Vec::new();
    if let Some(list) = song.get("song_relationships").and_then(|v| v.as_array()) {
        for rel in list {
            let rel_type = non_empty_str(rel.get("relationship_type"))
                .or_else(|| non_empty_str(rel.get("type")))
                .unwrap_or_default();
            let Some(songs_arr) = rel.get("songs").and_then(|v| v.as_array()) else {
                continue;
            };
            let mut rel_songs = Vec::new();
            for rs in songs_arr {
                let Some(rid) = rs.get("id").and_then(|v| v.as_u64()) else {
                    continue;
                };
                let Some(rtitle) = non_empty_str(rs.get("title")) else {
                    continue;
                };
                let rartist = non_empty_str(rs.get("artist_names"))
                    .or_else(|| non_empty_str(rs.pointer("/primary_artist/name")))
                    .unwrap_or_default();
                let rcover = sanitize_url(
                    rs.get("song_art_image_thumbnail_url")
                        .and_then(|v| v.as_str()),
                );
                let rurl =
                    sanitize_url(rs.get("url").and_then(|v| v.as_str())).unwrap_or_default();
                rel_songs.push(GeniusRelatedSong {
                    id: rid,
                    title: rtitle,
                    artist: rartist,
                    cover_url: rcover,
                    url: rurl,
                });
            }
            if !rel_type.is_empty() && !rel_songs.is_empty() {
                relationships.push(GeniusRelationship {
                    rel_type,
                    songs: rel_songs,
                });
            }
        }
    }

    let mut media = Vec::new();
    if let Some(list) = song.get("media").and_then(|v| v.as_array()) {
        for m in list {
            let Some(provider) = non_empty_str(m.get("provider")) else {
                continue;
            };
            let Some(murl) = sanitize_url(m.get("url").and_then(|v| v.as_str())) else {
                continue;
            };
            media.push(GeniusMediaLink {
                provider,
                url: murl,
            });
        }
    }

    let album_id = song.pointer("/album/id").and_then(|v| v.as_u64());
    let album_name = non_empty_str(song.pointer("/album/name"));
    let album_url = sanitize_url(song.pointer("/album/url").and_then(|v| v.as_str()));
    let album_cover_url =
        sanitize_url(song.pointer("/album/cover_art_url").and_then(|v| v.as_str()));

    let referents = match fetch_genius_api(
        &http,
        "/referents",
        &[
            ("song_id", id.to_string()),
            ("text_format", "plain,dom".to_string()),
            ("per_page", "50".to_string()),
        ],
        api_token,
    )
    .await
    {
        Ok(rval) => parse_referents(&rval),
        Err(_) => Vec::new(),
    };

    let (lyrics, lyrics_error) = if include_lyrics && !url.is_empty() {
        match fetch_lyrics_html(&http, &url).await {
            Ok(text) => (Some(text), None),
            Err(err) => (None, Some(err)),
        }
    } else {
        (None, None)
    };

    Ok(GeniusSongDetails {
        id,
        title,
        full_title,
        artist,
        artist_id,
        url,
        path,
        cover_url,
        header_image_url,
        release_date,
        recording_location,
        description,
        lyrics_state,
        pageviews,
        pyongs_count,
        hot,
        verified_annotations_count,
        contributors_count,
        producers,
        writers,
        featured_artists,
        custom_performances,
        relationships,
        media,
        album_id,
        album_name,
        album_url,
        album_cover_url,
        lyrics,
        lyrics_error,
        referents,
    })
}

pub async fn resolve_track(
    title: &str,
    artist: &str,
    include_lyrics: bool,
    api_token: Option<&str>,
) -> Result<GeniusSongDetails, String> {
    let query = format!("{} {}", artist.trim(), title.trim())
        .trim()
        .to_string();
    let res = search_multi(&query, api_token).await?;
    let best = res
        .songs
        .iter()
        .max_by_key(|h| score_song_match(title, artist, &h.title, &h.subtitle))
        .ok_or_else(|| "Track not found on Genius".to_string())?;
    get_song_details(best.id, include_lyrics, api_token).await
}

pub async fn get_artist_details(
    artist_id: u64,
    api_token: Option<&str>,
) -> Result<GeniusArtistDetails, String> {
    let http = build_http()?;
    let path = format!("/artists/{artist_id}");
    let val = fetch_genius_api(
        &http,
        &path,
        &[("text_format", "plain,dom".to_string())],
        api_token,
    )
    .await?;
    let a = val
        .pointer("/response/artist")
        .ok_or_else(|| "Artist not found in Genius response".to_string())?;

    let id = a.get("id").and_then(|v| v.as_u64()).unwrap_or(artist_id);
    let name = non_empty_str(a.get("name")).unwrap_or_default();
    let alternate_names = a
        .get("alternate_names")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|x| non_empty_str(Some(x)))
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();
    let description = extract_description_plain(a.get("description"));
    let image_url = sanitize_url(a.get("image_url").and_then(|v| v.as_str()));
    let header_image_url = sanitize_url(a.get("header_image_url").and_then(|v| v.as_str()));
    let url = sanitize_url(a.get("url").and_then(|v| v.as_str())).unwrap_or_default();
    let iq = a.get("iq").and_then(|v| v.as_u64());
    let followers_count = a.get("followers_count").and_then(|v| v.as_u64());
    let is_verified = a
        .get("is_verified")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    let is_meme_verified = a
        .get("is_meme_verified")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    let instagram_name = non_empty_str(a.get("instagram_name"));
    let twitter_name = non_empty_str(a.get("twitter_name"));
    let facebook_name = non_empty_str(a.get("facebook_name"));

    let mut top_songs = Vec::new();
    let songs_path = format!("/artists/{id}/songs");
    if let Ok(sval) = fetch_genius_api(
        &http,
        &songs_path,
        &[
            ("sort", "popularity".to_string()),
            ("per_page", "12".to_string()),
        ],
        api_token,
    )
    .await
    {
        if let Some(arr) = sval.pointer("/response/songs").and_then(|v| v.as_array()) {
            for s in arr {
                let Some(sid) = s.get("id").and_then(|v| v.as_u64()) else {
                    continue;
                };
                let Some(stitle) = non_empty_str(s.get("title")) else {
                    continue;
                };
                let full_title =
                    non_empty_str(s.get("full_title")).unwrap_or_else(|| stitle.clone());
                let cover_url = sanitize_url(
                    s.get("song_art_image_thumbnail_url")
                        .and_then(|v| v.as_str()),
                );
                let surl =
                    sanitize_url(s.get("url").and_then(|v| v.as_str())).unwrap_or_default();
                let pageviews = s.pointer("/stats/pageviews").and_then(|v| v.as_u64());
                let release_date = non_empty_str(s.get("release_date_for_display"));
                top_songs.push(GeniusArtistSong {
                    id: sid,
                    title: stitle,
                    full_title,
                    cover_url,
                    url: surl,
                    pageviews,
                    release_date,
                });
            }
        }
    }

    Ok(GeniusArtistDetails {
        id,
        name,
        alternate_names,
        description,
        image_url,
        header_image_url,
        url,
        iq,
        followers_count,
        is_verified,
        is_meme_verified,
        instagram_name,
        twitter_name,
        facebook_name,
        top_songs,
    })
}

pub async fn resolve_artist(
    name: &str,
    api_token: Option<&str>,
) -> Result<GeniusArtistDetails, String> {
    let res = search_multi(name, api_token).await?;
    let best = res
        .artists
        .iter()
        .max_by_key(|h| score_artist_match(name, &h.title, h.verified))
        .ok_or_else(|| "Artist not found on Genius".to_string())?;
    get_artist_details(best.id, api_token).await
}

pub async fn get_album_details(album_id: u64) -> Result<GeniusAlbumDetails, String> {
    let http = build_http()?;
    let url = format!("https://genius.com/api/albums/{album_id}");
    let val = fetch_json(
        &http,
        &url,
        &[("text_format", "plain,dom".to_string())],
        None,
    )
    .await?;
    let al = val
        .pointer("/response/album")
        .ok_or_else(|| "Album not found in Genius response".to_string())?;

    let id = al.get("id").and_then(|v| v.as_u64()).unwrap_or(album_id);
    let name = non_empty_str(al.get("name")).unwrap_or_default();
    let full_title = non_empty_str(al.get("full_title")).unwrap_or_else(|| name.clone());
    let artist = non_empty_str(al.pointer("/artist/name")).unwrap_or_default();
    let artist_id = al.pointer("/artist/id").and_then(|v| v.as_u64());
    let release_date = non_empty_str(al.get("release_date_for_display"))
        .or_else(|| non_empty_str(al.get("release_date")));
    let cover_url = sanitize_url(al.get("cover_art_url").and_then(|v| v.as_str()));
    let page_url = sanitize_url(al.get("url").and_then(|v| v.as_str())).unwrap_or_default();
    let description = extract_description_plain(al.get("description_preview"))
        .if_empty_else(|| extract_description_plain(al.get("description")));
    let song_pageviews = al.get("song_pageviews").and_then(|v| v.as_u64());

    let mut tracks = Vec::new();
    let tracks_url = format!("https://genius.com/api/albums/{id}/tracks");
    if let Ok(tval) = fetch_json(
        &http,
        &tracks_url,
        &[("per_page", "50".to_string())],
        None,
    )
    .await
    {
        if let Some(arr) = tval.pointer("/response/tracks").and_then(|v| v.as_array()) {
            for t in arr {
                let number = t.get("number").and_then(|v| v.as_u64()).map(|n| n as u32);
                let Some(song) = t.get("song") else {
                    continue;
                };
                let Some(sid) = song.get("id").and_then(|v| v.as_u64()) else {
                    continue;
                };
                let Some(stitle) = non_empty_str(song.get("title")) else {
                    continue;
                };
                let sartist = non_empty_str(song.get("artist_names"))
                    .or_else(|| non_empty_str(song.pointer("/primary_artist/name")))
                    .unwrap_or_else(|| artist.clone());
                let surl =
                    sanitize_url(song.get("url").and_then(|v| v.as_str())).unwrap_or_default();
                let pageviews = song.pointer("/stats/pageviews").and_then(|v| v.as_u64());
                let lyrics_state = non_empty_str(song.get("lyrics_state")).unwrap_or_default();
                tracks.push(GeniusAlbumTrack {
                    number,
                    id: sid,
                    title: stitle,
                    artist: sartist,
                    url: surl,
                    pageviews,
                    lyrics_state,
                });
            }
        }
    }

    Ok(GeniusAlbumDetails {
        id,
        name,
        full_title,
        artist,
        artist_id,
        release_date,
        cover_url,
        url: page_url,
        description,
        song_pageviews,
        tracks,
    })
}

trait StringIfEmpty {
    fn if_empty_else<F: FnOnce() -> String>(self, f: F) -> String;
}

impl StringIfEmpty for String {
    fn if_empty_else<F: FnOnce() -> String>(self, f: F) -> String {
        if self.trim().is_empty() {
            f()
        } else {
            self
        }
    }
}

pub async fn resolve_album(
    title: &str,
    artist: &str,
    api_token: Option<&str>,
) -> Result<GeniusAlbumDetails, String> {
    let query = format!("{} {}", artist.trim(), title.trim())
        .trim()
        .to_string();
    let res = search_multi(&query, api_token).await?;
    let best = res
        .albums
        .iter()
        .max_by_key(|h| score_album_match(title, artist, &h.title, &h.subtitle))
        .ok_or_else(|| "Album not found on Genius".to_string())?;
    get_album_details(best.id).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extracts_lyrics_with_nested_divs_and_excluded_header() {
        let html = r#"
        <html><body>
          <div class="Lyrics__Container" data-lyrics-container="true">
            <div data-exclude-from-selection="true">
              <div><span>12 Contributors</span><button>Translations</button></div>
            </div>
            [Verse 1]<br/>Hello &amp; welcome<br>It&#x27;s a <i>test</i> &quot;line&quot;
          </div>
          <div data-lyrics-container="true">
            <a href="/1"><span>Chorus &mdash; line 2</span></a><br/>End line
          </div>
        </body></html>
        "#;
        let out = extract_lyrics_from_html(html).expect("should extract lyrics");
        assert!(out.contains("[Verse 1]"));
        assert!(out.contains("Hello & welcome"));
        assert!(out.contains("It's a test \"line\""));
        assert!(out.contains("End line"));
        assert!(!out.contains("12 Contributors"));
        assert!(!out.contains("Translations"));
    }

    #[test]
    fn returns_none_when_no_lyrics_container() {
        assert_eq!(extract_lyrics_from_html("<html><body>Nope</body></html>"), None);
    }

    #[test]
    fn match_scoring_prefers_exact_song_and_artist() {
        let exact = score_song_match(
            "HUMBLE.",
            "Kendrick Lamar",
            "HUMBLE.",
            "Kendrick Lamar",
        );
        let remix = score_song_match(
            "HUMBLE.",
            "Kendrick Lamar",
            "HUMBLE. (Skrillex Remix)",
            "Other Artist",
        );
        assert!(exact > remix);
    }

    #[test]
    fn normalizes_parenthetical_feat_suffix() {
        assert_eq!(
            normalize_for_match("Track Name (feat. Someone) [Remastered 2020]"),
            "track name"
        );
    }
}
