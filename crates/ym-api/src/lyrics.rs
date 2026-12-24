use std::time::Duration;

use crate::models::{LyricLineDto, LyricWordDto, TrackLyricsDto};
use crate::{YmApiError, YmClient};

#[derive(Debug, Clone)]
pub struct LyricsLookupRequest {
    pub track_id: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub duration_sec: f64,
    pub providers: Vec<String>,
    pub prefer_word_sync: bool,
}

pub async fn resolve_lyrics_multi(
    client: &YmClient,
    req: &LyricsLookupRequest,
) -> Result<TrackLyricsDto, YmApiError> {
    let http = reqwest::Client::builder()
        .timeout(Duration::from_secs(7))
        .user_agent("YandexMusicGenesis/0.1 (https://github.com/yandex-music-genesis)")
        .build()?;

    let mut best_line_sync: Option<TrackLyricsDto> = None;
    let mut best_plain: Option<TrackLyricsDto> = None;

    for provider in &req.providers {
        let fetched = match provider.as_str() {
            "better_lyrics" => fetch_better_lyrics(&http, req).await,
            "lrcmux" => fetch_lrcmux(&http, req).await,
            "lrclib" => fetch_lrclib(&http, req).await,
            "yandex" => fetch_yandex(client, &req.track_id).await,
            "genius" => fetch_genius_lyrics(&http, req).await,
            _ => None,
        };

        let Some(dto) = fetched else {
            continue;
        };

        // Word-synced lyrics win immediately
        if dto.has_word_sync {
            return Ok(dto);
        }

        // Line-synced lyrics: return immediately unless we are still hunting for word-sync
        if dto.has_sync {
            if !req.prefer_word_sync {
                return Ok(dto);
            }
            if best_line_sync.is_none() {
                best_line_sync = Some(dto);
            }
            continue;
        }

        // Plain unsynced lyrics saved as lowest fallback
        if !dto.plain_text.is_empty() && best_plain.is_none() {
            best_plain = Some(dto);
        }
    }

    if let Some(dto) = best_line_sync {
        return Ok(dto);
    }
    if let Some(dto) = best_plain {
        return Ok(dto);
    }
    Err(YmApiError::EmptyResult)
}

async fn fetch_yandex(client: &YmClient, track_id: &str) -> Option<TrackLyricsDto> {
    if track_id.starts_with("local:") || track_id == "idle" {
        return None;
    }
    client.track_lyrics(track_id).await.ok()
}

/// Better Lyrics (https://lyrics-api.boidu.dev/getLyrics) — returns TTML with word-level <span> sync
async fn fetch_better_lyrics(
    http: &reqwest::Client,
    req: &LyricsLookupRequest,
) -> Option<TrackLyricsDto> {
    let dur_str = (req.duration_sec.round() as u64).to_string();
    let resp = http
        .get("https://lyrics-api.boidu.dev/getLyrics")
        .query(&[
            ("s", req.title.as_str()),
            ("a", req.artist.as_str()),
            ("al", req.album.as_str()),
            ("d", dur_str.as_str()),
        ])
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let body = resp.text().await.ok()?;
    let val: serde_json::Value = serde_json::from_str(&body).ok()?;
    let ttml = val.get("ttml").and_then(|v| v.as_str())?;
    let lines = parse_ttml(ttml);
    if lines.is_empty() {
        return None;
    }
    let has_word_sync = lines.iter().any(|l| !l.words.is_empty());
    let plain_text = lines
        .iter()
        .map(|l| l.text.as_str())
        .collect::<Vec<_>>()
        .join("\n");

    Some(TrackLyricsDto {
        track_id: req.track_id.clone(),
        has_sync: true,
        has_word_sync,
        lines,
        plain_text,
        writers: Vec::new(),
        source: Some("Better Lyrics".to_string()),
        provider_id: "better_lyrics".to_string(),
    })
}

/// LrcMux (https://api.lrcmux.dev) — tries KPOE v2 word-synced endpoint first, then /get LRC
async fn fetch_lrcmux(
    http: &reqwest::Client,
    req: &LyricsLookupRequest,
) -> Option<TrackLyricsDto> {
    let dur_str = (req.duration_sec.round() as u64).to_string();

    // 1. Try KPOE v2 compatibility endpoint (supports rich word/syllable sync)
    if let Ok(resp) = http
        .get("https://api.lrcmux.dev/compat/kpoe/v2/lyrics/get")
        .query(&[
            ("title", req.title.as_str()),
            ("artist", req.artist.as_str()),
            ("album", req.album.as_str()),
            ("duration", dur_str.as_str()),
        ])
        .send()
        .await
    {
        if resp.status().is_success() {
            if let Ok(val) = resp.json::<serde_json::Value>().await {
                if let Some(dto) = parse_kpoe_json(&val, &req.track_id, "LrcMux", "lrcmux") {
                    return Some(dto);
                }
            }
        }
    }

    // 2. Fallback to LrcMux /get endpoint
    let resp = http
        .get("https://api.lrcmux.dev/get")
        .query(&[
            ("track_name", req.title.as_str()),
            ("artist_name", req.artist.as_str()),
            ("album_name", req.album.as_str()),
            ("duration", dur_str.as_str()),
        ])
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let val: serde_json::Value = resp.json().await.ok()?;
    if let Some(synced) = val
        .get("syncedLyrics")
        .or_else(|| val.get("synced_lyrics"))
        .or_else(|| val.get("lrc"))
        .and_then(|v| v.as_str())
    {
        let lines = parse_lrc_or_elrc(synced);
        if !lines.is_empty() {
            let has_word_sync = lines.iter().any(|l| !l.words.is_empty());
            let plain_text = lines
                .iter()
                .map(|l| l.text.as_str())
                .collect::<Vec<_>>()
                .join("\n");
            return Some(TrackLyricsDto {
                track_id: req.track_id.clone(),
                has_sync: true,
                has_word_sync,
                lines,
                plain_text,
                writers: Vec::new(),
                source: Some("LrcMux".to_string()),
                provider_id: "lrcmux".to_string(),
            });
        }
    }
    if let Some(plain) = val
        .get("plainLyrics")
        .or_else(|| val.get("plain_lyrics"))
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        return Some(TrackLyricsDto {
            track_id: req.track_id.clone(),
            has_sync: false,
            has_word_sync: false,
            lines: Vec::new(),
            plain_text: plain.to_string(),
            writers: Vec::new(),
            source: Some("LrcMux".to_string()),
            provider_id: "lrcmux".to_string(),
        });
    }
    None
}

/// LRCLIB (https://lrclib.net/api/get & /api/search)
async fn fetch_lrclib(
    http: &reqwest::Client,
    req: &LyricsLookupRequest,
) -> Option<TrackLyricsDto> {
    let dur_str = (req.duration_sec.round() as u64).to_string();

    // 1. Exact lookup via /api/get
    if let Ok(resp) = http
        .get("https://lrclib.net/api/get")
        .query(&[
            ("track_name", req.title.as_str()),
            ("artist_name", req.artist.as_str()),
            ("album_name", req.album.as_str()),
            ("duration", dur_str.as_str()),
        ])
        .send()
        .await
    {
        if resp.status().is_success() {
            if let Ok(val) = resp.json::<serde_json::Value>().await {
                if let Some(dto) = parse_lrclib_item(&val, &req.track_id) {
                    return Some(dto);
                }
            }
        }
    }

    // 2. Fuzzy search via /api/search
    let resp = http
        .get("https://lrclib.net/api/search")
        .query(&[
            ("track_name", req.title.as_str()),
            ("artist_name", req.artist.as_str()),
        ])
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let arr: Vec<serde_json::Value> = resp.json().await.ok()?;
    // Prefer closest duration match with syncedLyrics
    let mut best: Option<(f64, TrackLyricsDto)> = None;
    for item in arr {
        let Some(dto) = parse_lrclib_item(&item, &req.track_id) else {
            continue;
        };
        let item_dur = item.get("duration").and_then(|v| v.as_f64()).unwrap_or(0.0);
        let diff = (item_dur - req.duration_sec).abs();
        let score = diff - if dto.has_sync { 100.0 } else { 0.0 };
        if best.as_ref().is_none_or(|(s, _)| score < *s) {
            best = Some((score, dto));
        }
    }
    best.map(|(_, d)| d)
}

fn parse_lrclib_item(val: &serde_json::Value, track_id: &str) -> Option<TrackLyricsDto> {
    if let Some(synced) = val
        .get("syncedLyrics")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        let lines = parse_lrc_or_elrc(synced);
        if !lines.is_empty() {
            let has_word_sync = lines.iter().any(|l| !l.words.is_empty());
            let plain_text = lines
                .iter()
                .map(|l| l.text.as_str())
                .collect::<Vec<_>>()
                .join("\n");
            return Some(TrackLyricsDto {
                track_id: track_id.to_string(),
                has_sync: true,
                has_word_sync,
                lines,
                plain_text,
                writers: Vec::new(),
                source: Some("LRCLIB".to_string()),
                provider_id: "lrclib".to_string(),
            });
        }
    }
    if let Some(plain) = val
        .get("plainLyrics")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        return Some(TrackLyricsDto {
            track_id: track_id.to_string(),
            has_sync: false,
            has_word_sync: false,
            lines: Vec::new(),
            plain_text: plain.to_string(),
            writers: Vec::new(),
            source: Some("LRCLIB".to_string()),
            provider_id: "lrclib".to_string(),
        });
    }
    None
}

fn parse_kpoe_json(
    val: &serde_json::Value,
    track_id: &str,
    source_name: &str,
    provider_id: &str,
) -> Option<TrackLyricsDto> {
    let arr = val.get("lyrics").and_then(|v| v.as_array())?;
    let mut lines = Vec::new();

    for item in arr {
        let start_ms = item.get("time").and_then(|v| v.as_f64()).unwrap_or(0.0);
        let dur_ms = item.get("duration").and_then(|v| v.as_f64()).unwrap_or(0.0);
        let text = item
            .get("text")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();

        let mut words = Vec::new();
        if let Some(syls) = item.get("syllabus").and_then(|v| v.as_array()) {
            for syl in syls {
                let wt = syl.get("text").and_then(|v| v.as_str()).unwrap_or("");
                if wt.is_empty() {
                    continue;
                }
                let ws = syl.get("time").and_then(|v| v.as_f64()).unwrap_or(start_ms);
                let wd = syl.get("duration").and_then(|v| v.as_f64()).unwrap_or(250.0);
                let is_part = syl
                    .get("isPart")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false);
                let formatted = if is_part {
                    wt.to_string()
                } else {
                    format!("{wt} ")
                };
                words.push(LyricWordDto {
                    start_sec: ws / 1000.0,
                    end_sec: (ws + wd.max(60.0)) / 1000.0,
                    text: formatted,
                });
            }
        }

        if text.is_empty() && words.is_empty() {
            continue;
        }
        let line_text = if text.is_empty() {
            words.iter().map(|w| w.text.as_str()).collect::<String>().trim().to_string()
        } else {
            text
        };
        lines.push(LyricLineDto {
            time_sec: start_ms / 1000.0,
            end_sec: if dur_ms > 0.0 {
                Some((start_ms + dur_ms) / 1000.0)
            } else {
                None
            },
            text: line_text,
            words,
        });
    }

    if lines.is_empty() {
        return None;
    }
    let has_word_sync = lines.iter().any(|l| !l.words.is_empty());
    let plain_text = lines
        .iter()
        .map(|l| l.text.as_str())
        .collect::<Vec<_>>()
        .join("\n");

    Some(TrackLyricsDto {
        track_id: track_id.to_string(),
        has_sync: true,
        has_word_sync,
        lines,
        plain_text,
        writers: Vec::new(),
        source: Some(source_name.to_string()),
        provider_id: provider_id.to_string(),
    })
}

/// Parses Apple Music / Better Lyrics TTML XML into line & word-level timestamps.
pub fn parse_ttml(xml: &str) -> Vec<LyricLineDto> {
    let mut lines = Vec::new();
    let mut pos = 0;

    while let Some(p_start_rel) = xml[pos..].find("<p ") {
        let p_start = pos + p_start_rel;
        let Some(p_tag_end_rel) = xml[p_start..].find('>') else {
            break;
        };
        let p_tag_end = p_start + p_tag_end_rel;
        let p_attrs = &xml[p_start..p_tag_end];

        let Some(p_close_rel) = xml[p_tag_end..].find("</p>") else {
            break;
        };
        let p_close = p_tag_end + p_close_rel;
        let inner = &xml[p_tag_end + 1..p_close];
        pos = p_close + 4;

        let p_begin = extract_attr(p_attrs, "begin").and_then(|s| parse_ttml_time(&s));
        let p_end = extract_attr(p_attrs, "end").and_then(|s| parse_ttml_time(&s));

        // Parse <span begin="..." end="...">word</span> elements inside <p>
        let mut words = Vec::new();
        let mut s_pos = 0;
        while let Some(s_start_rel) = inner[s_pos..].find("<span ") {
            let s_start = s_pos + s_start_rel;
            let Some(s_tag_end_rel) = inner[s_start..].find('>') else {
                break;
            };
            let s_tag_end = s_start + s_tag_end_rel;
            let s_attrs = &inner[s_start..s_tag_end];

            let Some(s_close_rel) = inner[s_tag_end..].find("</span>") else {
                break;
            };
            let s_close = s_tag_end + s_close_rel;
            let raw_word = &inner[s_tag_end + 1..s_close];
            let after_span = &inner[s_close + 7..];
            let trailing_space = after_span.starts_with(' ') || after_span.starts_with('\n');
            s_pos = s_close + 7;

            if let (Some(wb), Some(we)) = (
                extract_attr(s_attrs, "begin").and_then(|s| parse_ttml_time(&s)),
                extract_attr(s_attrs, "end").and_then(|s| parse_ttml_time(&s)),
            ) {
                let clean = decode_xml_entities(&strip_xml_tags(raw_word));
                if !clean.is_empty() {
                    let word_text = if trailing_space && !clean.ends_with(' ') {
                        format!("{clean} ")
                    } else {
                        clean
                    };
                    words.push(LyricWordDto {
                        start_sec: wb,
                        end_sec: we.max(wb + 0.06),
                        text: word_text,
                    });
                }
            }
        }

        let line_text = if !words.is_empty() {
            words
                .iter()
                .map(|w| w.text.as_str())
                .collect::<String>()
                .trim()
                .to_string()
        } else {
            decode_xml_entities(&strip_xml_tags(inner)).trim().to_string()
        };

        let Some(start_sec) = p_begin.or_else(|| words.first().map(|w| w.start_sec)) else {
            continue;
        };
        if line_text.is_empty() {
            continue;
        }

        lines.push(LyricLineDto {
            time_sec: start_sec,
            end_sec: p_end.or_else(|| words.last().map(|w| w.end_sec)),
            text: line_text,
            words,
        });
    }

    lines.sort_by(|a, b| {
        a.time_sec
            .partial_cmp(&b.time_sec)
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    lines
}

fn extract_attr(attrs: &str, name: &str) -> Option<String> {
    let needle = format!("{name}=\"");
    let start = attrs.find(&needle)? + needle.len();
    let end = attrs[start..].find('"')? + start;
    Some(attrs[start..end].to_string())
}

fn parse_ttml_time(raw: &str) -> Option<f64> {
    let s = raw.trim().trim_end_matches('s');
    let parts: Vec<&str> = s.split(':').collect();
    match parts.len() {
        1 => parts[0].parse::<f64>().ok(),
        2 => {
            let m = parts[0].parse::<f64>().ok()?;
            let sec = parts[1].parse::<f64>().ok()?;
            Some(m * 60.0 + sec)
        }
        3 => {
            let h = parts[0].parse::<f64>().ok()?;
            let m = parts[1].parse::<f64>().ok()?;
            let sec = parts[2].parse::<f64>().ok()?;
            Some(h * 3600.0 + m * 60.0 + sec)
        }
        _ => None,
    }
}

fn strip_xml_tags(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut in_tag = false;
    for ch in input.chars() {
        if ch == '<' {
            in_tag = true;
        } else if ch == '>' {
            in_tag = false;
        } else if !in_tag {
            out.push(ch);
        }
    }
    out
}

fn decode_xml_entities(input: &str) -> String {
    input
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&apos;", "'")
        .replace("&#39;", "'")
}

/// Parses standard LRC `[mm:ss.xx] line` and Enhanced LRC `[mm:ss.xx] <mm:ss.xx> word1 <mm:ss.xx> word2`
pub fn parse_lrc_or_elrc(raw: &str) -> Vec<LyricLineDto> {
    let mut out = Vec::new();
    for line in raw.lines() {
        let mut rest = line.trim();
        let mut timestamps = Vec::new();
        while rest.starts_with('[') {
            let Some(close) = rest.find(']') else {
                break;
            };
            let tag = &rest[1..close];
            if let Some(sec) = parse_lrc_ts(tag) {
                timestamps.push(sec);
                rest = rest[close + 1..].trim_start();
            } else {
                break;
            }
        }
        if timestamps.is_empty() {
            continue;
        }

        let words = parse_elrc_words(rest);
        let clean_text = if !words.is_empty() {
            words
                .iter()
                .map(|w| w.text.as_str())
                .collect::<String>()
                .trim()
                .to_string()
        } else {
            rest.trim().to_string()
        };

        for time_sec in timestamps {
            out.push(LyricLineDto {
                time_sec,
                end_sec: words.last().map(|w| w.end_sec),
                text: clean_text.clone(),
                words: words.clone(),
            });
        }
    }

    out.sort_by(|a, b| {
        a.time_sec
            .partial_cmp(&b.time_sec)
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    out
}

fn parse_elrc_words(rest: &str) -> Vec<LyricWordDto> {
    if !rest.contains('<') || !rest.contains('>') {
        return Vec::new();
    }
    let mut raw_tokens: Vec<(f64, String)> = Vec::new();
    let mut cur = rest;
    while let Some(open) = cur.find('<') {
        let after_open = &cur[open + 1..];
        let Some(close) = after_open.find('>') else {
            break;
        };
        let tag = &after_open[..close];
        let Some(ts) = parse_lrc_ts(tag) else {
            cur = &after_open[close + 1..];
            continue;
        };
        let after_tag = &after_open[close + 1..];
        let next_open = after_tag.find('<').unwrap_or(after_tag.len());
        let word_text = after_tag[..next_open].to_string();
        raw_tokens.push((ts, word_text));
        cur = &after_tag[next_open..];
    }

    if raw_tokens.is_empty() {
        return Vec::new();
    }

    let mut words = Vec::with_capacity(raw_tokens.len());
    for i in 0..raw_tokens.len() {
        let (start, ref text) = raw_tokens[i];
        if text.trim().is_empty() {
            continue;
        }
        let end = raw_tokens
            .get(i + 1)
            .map(|(next_ts, _)| (*next_ts).max(start + 0.08))
            .unwrap_or(start + 0.55);
        words.push(LyricWordDto {
            start_sec: start,
            end_sec: end,
            text: text.clone(),
        });
    }
    words
}

fn parse_lrc_ts(tag: &str) -> Option<f64> {
    let (mins_s, secs_s) = tag.split_once(':')?;
    let mins: f64 = mins_s.trim().parse().ok()?;
    let secs: f64 = secs_s.trim().parse().ok()?;
    Some(mins * 60.0 + secs)
}

async fn fetch_genius_lyrics(
    http: &reqwest::Client,
    req: &LyricsLookupRequest,
) -> Option<TrackLyricsDto> {
    let query = format!("{} {}", req.artist.trim(), req.title.trim());
    if query.trim().is_empty() {
        return None;
    }
    let resp = http
        .get("https://genius.com/api/search/multi")
        .header("Accept", "application/json")
        .query(&[("q", query.as_str())])
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let val: serde_json::Value = serde_json::from_str(&resp.text().await.ok()?).ok()?;
    let mut best_url: Option<String> = None;
    if let Some(sections) = val.pointer("/response/sections").and_then(|v| v.as_array()) {
        for sec in sections {
            let t = sec.get("type").and_then(|v| v.as_str()).unwrap_or("");
            if t != "song" && t != "top_hit" {
                continue;
            }
            let Some(hits) = sec.get("hits").and_then(|v| v.as_array()) else {
                continue;
            };
            for hit in hits {
                if t == "top_hit" && hit.get("type").and_then(|v| v.as_str()) != Some("song") {
                    continue;
                }
                if let Some(u) = hit.pointer("/result/url").and_then(|v| v.as_str()) {
                    if u.starts_with("https://genius.com/") {
                        best_url = Some(u.to_string());
                        break;
                    }
                }
            }
            if best_url.is_some() {
                break;
            }
        }
    }
    let page_url = best_url?;
    let page_resp = http
        .get(&page_url)
        .header(
            "Accept",
            "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        )
        .header(
            "User-Agent",
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        )
        .send()
        .await
        .ok()?;
    if !page_resp.status().is_success() {
        return None;
    }
    let html = page_resp.text().await.ok()?;
    let plain_text = extract_genius_lyrics_html(&html)?;
    let lines: Vec<LyricLineDto> = plain_text
        .lines()
        .map(|l| LyricLineDto {
            time_sec: 0.0,
            end_sec: None,
            text: l.to_string(),
            words: Vec::new(),
        })
        .collect();
    if lines.is_empty() {
        return None;
    }
    Some(TrackLyricsDto {
        track_id: req.track_id.clone(),
        has_sync: false,
        has_word_sync: false,
        lines,
        plain_text,
        writers: Vec::new(),
        source: Some("Genius".to_string()),
        provider_id: "genius".to_string(),
    })
}

fn find_genius_div_close(html: &str, start_after_open: usize) -> Option<(usize, usize)> {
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
                    if !(gt > 0 && tail.as_bytes()[gt - 1] == b'/') {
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

fn extract_genius_lyrics_html(html: &str) -> Option<String> {
    let marker = "data-lyrics-container=\"true\"";
    let excl = "data-exclude-from-selection=\"true\"";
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
        let Some((close_start, close_end)) = find_genius_div_close(html, content_start) else {
            break;
        };
        let mut frag = html[content_start..close_start].to_string();
        while let Some(idx) = frag.find(excl) {
            let Some(os) = frag[..idx].rfind("<div") else { break };
            let Some(oe) = frag[os..].find('>') else { break };
            let cs = os + oe + 1;
            let Some((_, ce)) = find_genius_div_close(&frag, cs) else { break };
            frag.replace_range(os..ce, "");
        }
        let mut text = String::with_capacity(frag.len());
        let mut i = 0usize;
        while i < frag.len() {
            if frag.as_bytes()[i] == b'<' {
                let Some(rgt) = frag[i..].find('>') else { break };
                let tag_lc = frag[i + 1..i + rgt].trim().to_ascii_lowercase();
                if tag_lc.starts_with("br")
                    && tag_lc
                        .as_bytes()
                        .get(2)
                        .is_none_or(|b| *b == b'/' || b.is_ascii_whitespace())
                {
                    text.push('\n');
                }
                i += rgt + 1;
            } else {
                let next_lt = frag[i..].find('<').map(|r| i + r).unwrap_or(frag.len());
                text.push_str(&frag[i..next_lt]);
                i = next_lt;
            }
        }
        let decoded = text
            .replace("&amp;", "&")
            .replace("&lt;", "<")
            .replace("&gt;", ">")
            .replace("&quot;", "\"")
            .replace("&#x27;", "'")
            .replace("&#39;", "'")
            .replace("&nbsp;", " ");
        let trimmed = decoded.trim();
        if !trimmed.is_empty() {
            blocks.push(trimmed.to_string());
        }
        search_from = close_end;
    }
    if blocks.is_empty() {
        return None;
    }
    let joined = blocks.join("\n").trim().to_string();
    if joined.is_empty() {
        None
    } else {
        Some(joined)
    }
}
