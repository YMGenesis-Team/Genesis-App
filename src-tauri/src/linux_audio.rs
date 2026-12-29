use serde::Serialize;
#[cfg(any(target_os = "linux", test))]
use std::collections::HashSet;

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct LinuxAudioOutputDto {
    pub device_id: String,
    pub label: String,
    pub is_default: bool,
}

#[cfg(any(target_os = "linux", test))]
pub(crate) fn parse_pactl_sinks_json(
    raw: &str,
    default_sink: Option<&str>,
) -> Vec<LinuxAudioOutputDto> {
    let Ok(serde_json::Value::Array(items)) = serde_json::from_str::<serde_json::Value>(raw) else {
        return Vec::new();
    };
    let default_name = default_sink.map(str::trim).filter(|s| !s.is_empty());
    let mut out = Vec::new();
    for item in items {
        let Some(name) = item.get("name").and_then(|v| v.as_str()).map(str::trim) else {
            continue;
        };
        if name.is_empty() {
            continue;
        }
        let desc = item
            .get("description")
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or(name);
        out.push(LinuxAudioOutputDto {
            device_id: name.to_string(),
            label: desc.to_string(),
            is_default: default_name.map(|d| d == name).unwrap_or(false),
        });
    }
    out
}

#[cfg(any(target_os = "linux", test))]
pub(crate) fn parse_pactl_sinks_text(
    raw: &str,
    default_sink: Option<&str>,
) -> Vec<LinuxAudioOutputDto> {
    let default_name = default_sink.map(str::trim).filter(|s| !s.is_empty());
    let mut out = Vec::new();
    let mut cur_name: Option<String> = None;
    let mut cur_desc: Option<String> = None;

    let flush = |out: &mut Vec<LinuxAudioOutputDto>,
                 name: &mut Option<String>,
                 desc: &mut Option<String>| {
        if let Some(n) = name.take() {
            let trimmed = n.trim();
            if !trimmed.is_empty() {
                let label = desc
                    .take()
                    .map(|d| d.trim().to_string())
                    .filter(|d| !d.is_empty())
                    .unwrap_or_else(|| trimmed.to_string());
                out.push(LinuxAudioOutputDto {
                    device_id: trimmed.to_string(),
                    label,
                    is_default: default_name.map(|d| d == trimmed).unwrap_or(false),
                });
            } else {
                desc.take();
            }
        } else {
            desc.take();
        }
    };

    for line in raw.lines() {
        let trimmed = line.trim();
        if trimmed.starts_with("Sink #") {
            flush(&mut out, &mut cur_name, &mut cur_desc);
        } else if let Some(val) = trimmed.strip_prefix("Name:") {
            cur_name = Some(val.trim().to_string());
        } else if let Some(val) = trimmed.strip_prefix("Description:") {
            cur_desc = Some(val.trim().to_string());
        }
    }
    flush(&mut out, &mut cur_name, &mut cur_desc);
    out
}

#[cfg(any(target_os = "linux", test))]
pub(crate) fn parse_sink_inputs_for_pids(raw: &str, pids: &HashSet<u32>) -> Vec<u32> {
    let mut matched = Vec::new();
    let mut cur_id: Option<u32> = None;

    for line in raw.lines() {
        let trimmed = line.trim();
        if let Some(rest) = trimmed.strip_prefix("Sink Input #") {
            cur_id = rest.trim().parse::<u32>().ok();
        } else if let Some(rest) = trimmed.strip_prefix("application.process.id") {
            let Some(id) = cur_id else {
                continue;
            };
            let val = rest
                .trim_start_matches([' ', '\t', '='])
                .trim()
                .trim_matches('"');
            if let Ok(pid) = val.parse::<u32>() {
                if pids.contains(&pid) && !matched.contains(&id) {
                    matched.push(id);
                }
            }
        }
    }
    matched
}

#[cfg(target_os = "linux")]
mod imp {
    use super::{
        parse_pactl_sinks_json, parse_pactl_sinks_text, parse_sink_inputs_for_pids,
        LinuxAudioOutputDto,
    };
    use std::collections::{HashMap, HashSet};
    use std::process::Command;

    fn run_pactl(args: &[&str]) -> Option<String> {
        let out = Command::new("pactl").args(args).output().ok()?;
        if !out.status.success() {
            return None;
        }
        Some(String::from_utf8_lossy(&out.stdout).into_owned())
    }

    fn collect_process_tree_pids(root_pid: u32) -> HashSet<u32> {
        let mut children_map: HashMap<u32, Vec<u32>> = HashMap::new();
        if let Ok(entries) = std::fs::read_dir("/proc") {
            for entry in entries.flatten() {
                let file_name = entry.file_name();
                let Some(pid_str) = file_name.to_str() else {
                    continue;
                };
                let Ok(pid) = pid_str.parse::<u32>() else {
                    continue;
                };
                let Ok(stat) = std::fs::read_to_string(entry.path().join("stat")) else {
                    continue;
                };
                let Some(rparen) = stat.rfind(')') else {
                    continue;
                };
                // After ')': "<state> <ppid> ..."
                let mut parts = stat[rparen + 1..].split_whitespace();
                let _state = parts.next();
                if let Some(ppid_str) = parts.next() {
                    if let Ok(ppid) = ppid_str.parse::<u32>() {
                        children_map.entry(ppid).or_default().push(pid);
                    }
                }
            }
        }

        let mut result = HashSet::new();
        let mut stack = vec![root_pid];
        while let Some(pid) = stack.pop() {
            if result.insert(pid) {
                if let Some(kids) = children_map.get(&pid) {
                    stack.extend(kids.iter().copied());
                }
            }
        }
        result
    }

    pub fn list_outputs() -> Vec<LinuxAudioOutputDto> {
        let default_sink = run_pactl(&["get-default-sink"]);
        let default_ref = default_sink.as_deref();

        if let Some(json_out) = run_pactl(&["-f", "json", "list", "sinks"]) {
            let parsed = parse_pactl_sinks_json(&json_out, default_ref);
            if !parsed.is_empty() {
                return parsed;
            }
        }
        if let Some(text_out) = run_pactl(&["list", "sinks"]) {
            return parse_pactl_sinks_text(&text_out, default_ref);
        }
        Vec::new()
    }

    pub fn set_output(device_id: String) -> Result<bool, String> {
        let trimmed = device_id.trim();
        let target = if trimmed.is_empty() || trimmed == "default" {
            "@DEFAULT_SINK@"
        } else {
            trimmed
        };

        let Some(sink_inputs_raw) = run_pactl(&["list", "sink-inputs"]) else {
            return Ok(false);
        };
        let pids = collect_process_tree_pids(std::process::id());
        let matched = parse_sink_inputs_for_pids(&sink_inputs_raw, &pids);
        if matched.is_empty() {
            return Ok(false);
        }

        let mut moved_any = false;
        for id in matched {
            let id_str = id.to_string();
            let status = Command::new("pactl")
                .args(["move-sink-input", &id_str, target])
                .status();
            match status {
                Ok(s) if s.success() => moved_any = true,
                Ok(s) => {
                    return Err(format!("pactl move-sink-input завершился с кодом {s}"));
                }
                Err(err) => {
                    return Err(format!("Не удалось вызвать pactl: {err}"));
                }
            }
        }
        Ok(moved_any)
    }
}

#[tauri::command]
pub async fn list_linux_audio_outputs() -> Vec<LinuxAudioOutputDto> {
    #[cfg(target_os = "linux")]
    {
        imp::list_outputs()
    }
    #[cfg(not(target_os = "linux"))]
    {
        Vec::new()
    }
}

#[tauri::command]
pub async fn set_linux_audio_output(device_id: String) -> Result<bool, String> {
    #[cfg(target_os = "linux")]
    {
        imp::set_output(device_id)
    }
    #[cfg(not(target_os = "linux"))]
    {
        let _ = device_id;
        Ok(false)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_pactl_sinks_json() {
        let sample = r#"[
            {"name": "alsa_output.pci-0000_00_1f.3.analog-stereo", "description": "Built-in Audio Analog Stereo"},
            {"name": "bluez_output.AA_BB_CC.a2dp-sink", "description": "Sony WH-1000XM5"}
        ]"#;
        let parsed = parse_pactl_sinks_json(sample, Some("bluez_output.AA_BB_CC.a2dp-sink"));
        assert_eq!(parsed.len(), 2);
        assert!(!parsed[0].is_default);
        assert_eq!(parsed[0].label, "Built-in Audio Analog Stereo");
        assert!(parsed[1].is_default);
        assert_eq!(parsed[1].device_id, "bluez_output.AA_BB_CC.a2dp-sink");
    }

    #[test]
    fn parses_pactl_sinks_text_fallback() {
        let sample = "\
Sink #42
\tName: alsa_output.usb-DAC
\tDescription: USB DAC Headphones

Sink #43
\tName: alsa_output.hdmi
\tDescription: HDMI Output
";
        let parsed = parse_pactl_sinks_text(sample, Some("alsa_output.usb-DAC"));
        assert_eq!(parsed.len(), 2);
        assert!(parsed[0].is_default);
        assert_eq!(parsed[0].label, "USB DAC Headphones");
        assert!(!parsed[1].is_default);
        assert_eq!(parsed[1].device_id, "alsa_output.hdmi");
    }

    #[test]
    fn matches_sink_inputs_by_process_tree_pids() {
        let sample = "\
Sink Input #101
\tDriver: PipeWire
\tProperties:
\t\tapplication.process.id = \"999\"

Sink Input #205
\tDriver: PipeWire
\tProperties:
\t\tapplication.process.id = \"1234\"
\t\tapplication.name = \"WebKitWebProcess\"
";
        let mut pids = HashSet::new();
        pids.insert(1000);
        pids.insert(1234);
        assert_eq!(parse_sink_inputs_for_pids(sample, &pids), vec![205]);
    }
}
