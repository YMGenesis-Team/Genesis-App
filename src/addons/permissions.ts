import type { AddonPermission, PermissionRisk } from "./types";

export interface PermissionMeta {
  risk: PermissionRisk;
  labelKey: string;
  descKey: string;
  defaultLabel: string;
  defaultDesc: string;
}

export const PERMISSION_META: Record<AddonPermission, PermissionMeta> = {
  // Safe
  "player.read": {
    risk: "safe",
    labelKey: "addons.perm.player_read.label",
    descKey: "addons.perm.player_read.desc",
    defaultLabel: "Read playback state",
    defaultDesc: "Read current track metadata, position, volume, and play/pause status.",
  },
  "queue.read": {
    risk: "safe",
    labelKey: "addons.perm.queue_read.label",
    descKey: "addons.perm.queue_read.desc",
    defaultLabel: "Read queue",
    defaultDesc: "Read upcoming tracks and playback history.",
  },
  "library.read": {
    risk: "safe",
    labelKey: "addons.perm.library_read.label",
    descKey: "addons.perm.library_read.desc",
    defaultLabel: "Read library",
    defaultDesc: "Read liked tracks, disliked IDs, and user playlists.",
  },
  "catalog.read": {
    risk: "safe",
    labelKey: "addons.perm.catalog_read.label",
    descKey: "addons.perm.catalog_read.desc",
    defaultLabel: "Read catalog",
    defaultDesc: "Search Yandex Music catalog and view tracks, albums, artists, and For You feed.",
  },
  "lyrics.read": {
    risk: "safe",
    labelKey: "addons.perm.lyrics_read.label",
    descKey: "addons.perm.lyrics_read.desc",
    defaultLabel: "Read lyrics",
    defaultDesc: "Fetch track lyrics and read user lyrics timing overrides.",
  },
  "stats.read": {
    risk: "safe",
    labelKey: "addons.perm.stats_read.label",
    descKey: "addons.perm.stats_read.desc",
    defaultLabel: "Read listening stats",
    defaultDesc: "View local listening statistics and top played tracks.",
  },
  "account.read": {
    risk: "safe",
    labelKey: "addons.perm.account_read.label",
    descKey: "addons.perm.account_read.desc",
    defaultLabel: "Read public account info",
    defaultDesc: "Read UID, login, display name, avatar URL, and Plus status (never tokens).",
  },
  storage: {
    risk: "safe",
    labelKey: "addons.perm.storage.label",
    descKey: "addons.perm.storage.desc",
    defaultLabel: "Addon local storage",
    defaultDesc: "Store persistent key-value data isolated to this addon (up to 2 MB).",
  },
  "ui.toast": {
    risk: "safe",
    labelKey: "addons.perm.ui_toast.label",
    descKey: "addons.perm.ui_toast.desc",
    defaultLabel: "Show notifications & dialogs",
    defaultDesc: "Display toast notifications, alert dialogs, and confirmation prompts.",
  },
  "ui.settings": {
    risk: "safe",
    labelKey: "addons.perm.ui_settings.label",
    descKey: "addons.perm.ui_settings.desc",
    defaultLabel: "Addon settings",
    defaultDesc: "Read and update this addon's own configuration values.",
  },

  // Standard
  "player.control": {
    risk: "standard",
    labelKey: "addons.perm.player_control.label",
    descKey: "addons.perm.player_control.desc",
    defaultLabel: "Control playback",
    defaultDesc: "Play, pause, skip tracks, seek, change volume, shuffle, and repeat.",
  },
  "queue.write": {
    risk: "standard",
    labelKey: "addons.perm.queue_write.label",
    descKey: "addons.perm.queue_write.desc",
    defaultLabel: "Modify queue",
    defaultDesc: "Start tracks or append tracks to the playback queue.",
  },
  "wave.control": {
    risk: "standard",
    labelKey: "addons.perm.wave_control.label",
    descKey: "addons.perm.wave_control.desc",
    defaultLabel: "Control My Wave",
    defaultDesc: "Start radio/Wave stations and change Wave mood/diversity settings.",
  },
  "ui.slots": {
    risk: "standard",
    labelKey: "addons.perm.ui_slots.label",
    descKey: "addons.perm.ui_slots.desc",
    defaultLabel: "Add UI elements",
    defaultDesc: "Register sidebar pages, PlayerBar buttons, track menu items, Now Playing widgets, and modals.",
  },
  "audio.visualizer": {
    risk: "standard",
    labelKey: "addons.perm.audio_visualizer.label",
    descKey: "addons.perm.audio_visualizer.desc",
    defaultLabel: "Audio spectrum stream",
    defaultDesc: "Receive real-time frequency bins and audio energy frames (no raw audio capture).",
  },
  "eq.control": {
    risk: "standard",
    labelKey: "addons.perm.eq_control.label",
    descKey: "addons.perm.eq_control.desc",
    defaultLabel: "Control equalizer",
    defaultDesc: "Read and modify 10-band equalizer gains and presets.",
  },
  "clipboard.write": {
    risk: "standard",
    labelKey: "addons.perm.clipboard_write.label",
    descKey: "addons.perm.clipboard_write.desc",
    defaultLabel: "Write to clipboard",
    defaultDesc: "Copy text (links, track names, lyrics) to the system clipboard.",
  },
  "lyrics.provider": {
    risk: "standard",
    labelKey: "addons.perm.lyrics_provider.label",
    descKey: "addons.perm.lyrics_provider.desc",
    defaultLabel: "Custom lyrics provider",
    defaultDesc: "Register custom lyrics sources (synced or plain) selectable in the lyrics view.",
  },
  "ui.hotkeys": {
    risk: "standard",
    labelKey: "addons.perm.ui_hotkeys.label",
    descKey: "addons.perm.ui_hotkeys.desc",
    defaultLabel: "Register keyboard shortcuts",
    defaultDesc: "Register non-conflicting in-app keyboard shortcuts.",
  },
  "system.notify": {
    risk: "standard",
    labelKey: "addons.perm.system_notify.label",
    descKey: "addons.perm.system_notify.desc",
    defaultLabel: "Show OS notifications",
    defaultDesc: "Display system notifications (falls back to in-app toast if unavailable).",
  },

  // Elevated
  "library.write": {
    risk: "elevated",
    labelKey: "addons.perm.library_write.label",
    descKey: "addons.perm.library_write.desc",
    defaultLabel: "Modify library & playlists",
    defaultDesc: "Like/dislike tracks, create or rename playlists, and add/remove tracks in playlists.",
  },
  "ui.css": {
    risk: "elevated",
    labelKey: "addons.perm.ui_css.label",
    descKey: "addons.perm.ui_css.desc",
    defaultLabel: "Inject global CSS",
    defaultDesc: "Apply sanitized custom CSS styles to the Genesis application interface.",
  },
  network: {
    risk: "elevated",
    labelKey: "addons.perm.network.label",
    descKey: "addons.perm.network.desc",
    defaultLabel: "Network access (allowlisted)",
    defaultDesc: "Make HTTP requests to domains explicitly listed in manifest networkDomains.",
  },
  "devices.control": {
    risk: "elevated",
    labelKey: "addons.perm.devices_control.label",
    descKey: "addons.perm.devices_control.desc",
    defaultLabel: "Control playback devices",
    defaultDesc: "View Ynison/Glagol devices, switch active device, and send remote commands.",
  },
  "lyrics.write": {
    risk: "elevated",
    labelKey: "addons.perm.lyrics_write.label",
    descKey: "addons.perm.lyrics_write.desc",
    defaultLabel: "Modify lyrics overrides",
    defaultDesc: "Save per-track lyrics timing offsets and sync mode overrides.",
  },
  "system.openUrl": {
    risk: "elevated",
    labelKey: "addons.perm.system_open_url.label",
    descKey: "addons.perm.system_open_url.desc",
    defaultLabel: "Open external HTTPS links",
    defaultDesc: "Open external https:// URLs in the system web browser.",
  },
  "server.local": {
    risk: "elevated",
    labelKey: "addons.perm.server_local.label",
    descKey: "addons.perm.server_local.desc",
    defaultLabel: "Local HTTP server (127.0.0.1)",
    defaultDesc: "Run local localhost HTTP/SSE servers (up to 3) for OBS overlays or local tools.",
  },
  "hud.window": {
    risk: "elevated",
    labelKey: "addons.perm.hud_window.label",
    descKey: "addons.perm.hud_window.desc",
    defaultLabel: "External desktop HUD windows",
    defaultDesc: "Create floating overlay notifications or draggable HUD windows outside the main app window.",
  },

  // Dangerous
  "library.delete": {
    risk: "dangerous",
    labelKey: "addons.perm.library_delete.label",
    descKey: "addons.perm.library_delete.desc",
    defaultLabel: "Delete playlists",
    defaultDesc: "Permanently delete user playlists from your Yandex Music account.",
  },
  "stats.clear": {
    risk: "dangerous",
    labelKey: "addons.perm.stats_clear.label",
    descKey: "addons.perm.stats_clear.desc",
    defaultLabel: "Clear listening statistics",
    defaultDesc: "Erase all local listening history and statistics.",
  },
  "network.any": {
    risk: "dangerous",
    labelKey: "addons.perm.network_any.label",
    descKey: "addons.perm.network_any.desc",
    defaultLabel: "Unrestricted network access",
    defaultDesc: "Make HTTP requests to any external domain (without domain whitelist).",
  },
  "offline.manage": {
    risk: "dangerous",
    labelKey: "addons.perm.offline_manage.label",
    descKey: "addons.perm.offline_manage.desc",
    defaultLabel: "Manage offline downloads",
    defaultDesc: "Download tracks for offline playback and remove cached offline tracks.",
  },
};

const RISK_ORDER: Record<PermissionRisk, number> = {
  safe: 0,
  standard: 1,
  elevated: 2,
  dangerous: 3,
};

export function getPermissionRisk(perm: AddonPermission): PermissionRisk {
  return PERMISSION_META[perm]?.risk ?? "dangerous";
}

export function getHighestRisk(permissions: AddonPermission[]): PermissionRisk {
  let highest: PermissionRisk = "safe";
  for (const p of permissions) {
    const r = getPermissionRisk(p);
    if (RISK_ORDER[r] > RISK_ORDER[highest]) {
      highest = r;
    }
  }
  return highest;
}

export function domainMatchesPattern(host: string, pattern: string): boolean {
  const h = host.trim().replace(/\.$/, "").toLowerCase();
  const p = pattern.trim().replace(/\.$/, "").toLowerCase();
  if (!h || !p) return false;
  if (p.startsWith("*.")) {
    const base = p.slice(2);
    if (!base || base.includes("*")) return false;
    return h === base || h.endsWith(`.${base}`);
  }
  return !p.includes("*") && h === p;
}

export function buildSandboxCsp(
  approvedPermissions: AddonPermission[],
  approvedDomains: string[],
): string {
  const allowAny = approvedPermissions.includes("network.any");
  const allowNet = approvedPermissions.includes("network");

  let imgExtra = "";
  if (allowAny) {
    imgExtra = " https: http:";
  } else if (allowNet && approvedDomains.length > 0) {
    const hosts = approvedDomains
      .map((d) => d.trim())
      .filter((d) => d && !d.includes("/") && !d.includes(" "))
      .map((d) => `https://${d}`)
      .join(" ");
    if (hosts) imgExtra = ` ${hosts}`;
  }

  return [
    "default-src 'none'",
    "script-src 'unsafe-inline'",
    "style-src 'unsafe-inline'",
    `img-src data: blob: https://avatars.yandex.net https://avatars.mds.yandex.net https://music-avatars.music.yandex.net https://*.music.yandex.net https://avatars.yandex.ru${imgExtra}`,
    "font-src data:",
    "connect-src 'none'",
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join("; ");
}
