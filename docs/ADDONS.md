# YandexMusicGenesis Addon System (API v1)

This document is the complete, self-contained guide and API reference for building addons for **YandexMusicGenesis** (Desktop / Windows & Android).

You can hand this file directly to an AI coding assistant together with a description of the addon you want to build.

---

## For AI Assistants (Read First)

When generating a YandexMusicGenesis addon, follow **every** rule below strictly:

1. **API Version & Target**: Target `apiVersion: 1`. Addons run on both **Windows (Desktop)** and **Android** inside sandboxed `<iframe sandbox="allow-scripts">` containers (`null` origin, no `allow-same-origin`).
2. **No Build Step Required**: Write plain browser-compatible ES5/ES2020 JavaScript (`.js`) and standard HTML/CSS. Do **not** use `import`/`export` module syntax in `main` or `<script>` tags unless bundled into a single plain JS file. Do **not** use `eval()` or `new Function()` (blocked by CSP).
3. **Only Use `window.genesis`**: Every capability goes through `window.genesis` (async Promise-based RPC + event listeners).
   - **Never** access `window.parent`, `window.top`, host DOM, `localStorage`, `sessionStorage`, `window.__TAURI_INTERNALS__`, or `invoke()`.
   - **Never** use browser `fetch()`, `XMLHttpRequest`, or `WebSocket` directly inside an addon — CSP sets `connect-src 'none'`. Always use `await genesis.net.fetch(url, init)` (requires `"network"` + `networkDomains`, or `"network.any"`).
   - **Never** try to read or request an account OAuth token. Account tokens live strictly in Rust and are never exposed to addons or the webview.
4. **Declare Exact Permissions**: Every `genesis.*` call checks the approved `permissions` array in `manifest.json`. Request the **minimum** permissions needed. If using `genesis.net.fetch`, list every domain in `networkDomains` (or request `"network.any"` only if truly arbitrary).
5. **Valid ID, Required `platform` & Relative Paths**:
   - `manifest.json` `"id"` must match `^[a-z0-9][a-z0-9_-]{1,47}$` and must match the addon folder name.
   - `manifest.json` `"platform"` is **required** and must be `"both"`, `"windows"`, or `"android"`. Use `"windows"` for addons using `hud.window` or desktop-only features; incompatible addons stay visible in Settings with an incompatible badge and cannot be enabled.
   - All paths (`main`, `styles`, `icon`, `settingsPage`, `staticDir`, and `file` in `registerPage` / `registerNowPlayingWidget` / `openModal` / `hud.open`) must be relative (e.g., `"index.js"`, `"ui/page.html"`, `"public"`), with no `..`, no backslashes `\`, and no leading `/`.
6. **Use Genesis Theme CSS Variables**: View iframes automatically receive `--bg`, `--surface`, `--surface-2`, `--fg`, `--muted`, `--subtle`, `--accent`, `--accent-rgb`, `--accent-fg`, `--border`, `--border-strong`, `--danger`, `--hifi`, and live `theme:change` updates. Style your HTML views with these variables so your addon seamlessly matches Obsidian, Midnight, Crimson, and Light themes.
7. **HTML View Assets**: Inside HTML views (`page.html`, `panel.html`, `modal.html`, `settings.html`), local `<link rel="stylesheet" href="...">`, `<script src="..."></script>`, `<img src="...">`, `<source src="...">`, and CSS `url(...)` referencing files inside the addon folder (including `.png`, `.jpg`, `.webp`, `.gif`, `.ico`, `.svg`, `.woff2`, `.woff`, `.ttf`, `.otf`) are automatically inlined by the runtime as code or `data:` URLs. External `<script src="https://...">` is blocked by CSP.
8. **Deliverable Format**: Provide all files (`manifest.json`, `index.js`, HTML/CSS files) clearly, and remind the user how to place the folder in `<app_data_dir>/addons/<id>/` or zip them into `<id>.zip` / `<id>.gaddon` to install via **Settings → Addons**.

---

## Architecture & Security Model

Genesis runs every addon inside an isolated sandboxed iframe:

- **Background Script (`main`)**: Runs in a hidden `<iframe sandbox="allow-scripts">` (opaque `null` origin, **no** `allow-same-origin`).
- **View Iframes** (Pages, Now Playing Widgets, Modals, Custom Settings): Each view runs in its own `<iframe sandbox="allow-scripts">` with the exact same `window.genesis` bridge.
- **RPC Bridge & Caller Authentication**: All communication uses `postMessage` verified on the host by `event.source === iframe.contentWindow` plus a per-session cryptographic `sessionToken`.
- **Content Security Policy (CSP)**:
  - `default-src 'none'`
  - `script-src 'unsafe-inline'` (no external scripts, no `eval`)
  - `style-src 'unsafe-inline'`
  - `img-src data: blob: https://avatars.yandex.net https://avatars.mds.yandex.net https://music-avatars.music.yandex.net https://*.music.yandex.net https://avatars.yandex.ru` (+ approved `networkDomains`, or `https: http:` if `network.any`)
  - `font-src data:`
  - `connect-src 'none'`, `frame-src 'none'`, `object-src 'none'`, `base-uri 'none'`, `form-action 'none'`
- **CORS-Free Network Proxy (`genesis.net.fetch`)**: Executed in Rust (`reqwest`) with:
  - **No Genesis OAuth token or app cookies attached**
  - Strict verification that the addon is enabled and `network` / `network.any` is approved
  - Redirect validation (max 5 redirects; every redirect target is re-checked against `http`/`https`, `networkDomains`, and loopback stream proxy block)
  - Blocked access to Genesis's internal loopback stream proxy (`127.0.0.1:<stream_proxy_port>`)
  - 20-second timeout, 2 MB max request body, 5 MB max response body
- **Global CSS Sanitization (`ui.css`)**: Styles listed in `manifest.styles` are stripped of `@import`, `expression()`, `-moz-binding`, `behavior:`, `javascript:`/`vbscript:` URLs, and disallowed external `url(...)` hosts before being injected into the host UI.
- **Hard-Denied Capabilities** (never exposed to addons regardless of permissions):
  - Yandex OAuth token or `TokenStore`
  - `auth_*` commands
  - Raw Tauri `invoke()`
  - Arbitrary filesystem read/write or local folder scanning (`scan_local_folder`, `remove_local_folder`)
  - App updater/relaunch/autostart controls (`install_downloaded_update`, `set_update_channel`, `relaunch_app`, `set_autostart_status`)
- **Approval on Enable & Upgrade**: Newly installed or discovered addons always start **disabled**. Enabling an addon (or updating it with new permissions or new `networkDomains`) opens a permission review modal showing each permission, its risk tier, and highlights newly requested items. You can also inspect any addon's permissions at any time from its card in Settings → Addons.
- **Safe Mode & Startup Crash Guard**:
  - Press **`Ctrl+Shift+Alt+A`** anywhere in Genesis to immediately disable all addons and remove injected CSS.
  - Launch with `--safe-mode` (or `--addons-safe-mode`) to start Genesis without loading addons for the current session.
  - If Genesis crashes twice in a row before addons finish initializing (~5 s after launch), addon Safe Mode activates automatically.
- **RPC Rate Limits (per addon)**:
  - General RPC: 120 req/s (burst 200), excluding `audio.setVisualizerSubscribed`.
  - `ui.toast`: max 3 toasts per 5 seconds.
  - `storage.set` / `remove` / `clear` & `settings.set`: max 20 writes/s.
  - `net.fetch`: max 15 req/s and max 6 concurrent requests.

---

## Quick Start (2-Minute Addon)

Create a folder named `hello-genesis` containing two files:

**`manifest.json`**
```json
{
  "id": "hello-genesis",
  "name": "Hello Genesis",
  "version": "1.0.0",
  "apiVersion": 1,
  "platform": "both",
  "main": "index.js",
  "description": "Shows a toast when a new track starts playing.",
  "author": "You",
  "permissions": ["player.read", "ui.toast", "ui.slots"]
}
```

**`index.js`**
```js
genesis.ui.registerPlayerBarButton({
  id: "hello-btn",
  title: "Say Hello",
  icon: "sparkles"
});

genesis.on("ui:action", async function (ev) {
  if (ev.kind === "playerBar" && ev.id === "hello-btn") {
    const state = await genesis.player.getState();
    const label = state.hasTrack
      ? state.summary.title + " — " + state.summary.artist
      : "Nothing playing";
    await genesis.ui.toast("Now playing: " + label, "info");
  }
});

genesis.on("track:change", function (ev) {
  if (ev.track) {
    console.log("Track changed:", ev.track.title);
  }
});
```

### Installing & Testing
- **Windows (Live Folder)**: Open **Settings → Addons → Open folder**, copy `hello-genesis/` inside, click **Reload all**, then toggle it **On** and approve permissions. Edit files and click **Reload** on the addon card anytime.
- **Windows & Android (Archive)**: Zip either the contents (`manifest.json` at zip root) or the `hello-genesis/` folder into `hello-genesis.zip` (or `.gaddon`) and click **Install .zip / .gaddon** in **Settings → Addons**.
- **From URL / GitHub Releases**: Click **From URL / GitHub** and paste a direct `https://` `.gaddon`/`.zip` link or a GitHub repo URL (`https://github.com/owner/repo` — automatically picks the `.gaddon` or `.zip` asset from the latest release).
- **Catalog & Third-Party Registries**: Open **Settings → Addons → Catalog** to browse `docs/addons-registry.json` (plus any custom `https://` registry JSON URLs), filter by tag/compatibility, and install/update with SHA-256 verification.

### Registry JSON Format (`schemaVersion: 1`)
```json
{
  "schemaVersion": 1,
  "name": "Genesis Official Addons",
  "updatedAt": "2026-12-19T00:00:00Z",
  "addons": [
    {
      "id": "my-addon",
      "name": "My Addon",
      "version": "1.0.0",
      "platform": "both",
      "minAppVersion": "1.17.0",
      "author": "You",
      "description": "Short description",
      "tags": ["lyrics", "ui"],
      "downloadUrl": "https://github.com/owner/repo/releases/download/v1.0.0/my-addon.gaddon",
      "sha256": "<64-char hex sha256>",
      "permissions": ["player.read"],
      "networkDomains": []
    }
  ]
}
```
Update checks run automatically at startup (throttled to every 6 hours) and manually via **Check updates**. If an update introduces new permissions or `networkDomains`, the addon is paused until you review and approve the new permissions.

---

## Packaging & Limits

| Limit | Value |
|---|---|
| Archive format | `.zip` or `.gaddon` (ZIP with Deflate/Store) |
| Max archive size | 20 MB |
| Max uncompressed size | 50 MB |
| Max files in archive | 200 (no symlinks; `__MACOSX` is ignored) |
| Max single bundle text file | 2 MB (`.js`, `.mjs`, `.html`, `.htm`, `.css`, `.json`, `.svg`, `.txt`, `.md`) |
| Max total bundle text read | 10 MB |
| Max single binary asset file | 1 MB (`.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`, `.ico`, `.svg`, `.woff2`, `.woff`, `.ttf`, `.otf`) |
| Max total binary assets read | 5 MB |
| Max icon size | 256 KB (`.svg`, `.png`, `.webp`, `.jpg`, `.jpeg`) |
| Max addon `storage` JSON | 2 MB |
| Max `net.fetch` request / response | 2 MB request / 5 MB response (20s timeout) |

---

## `manifest.json` Reference

```json
{
  "id": "my-addon",
  "name": "My Addon",
  "version": "1.0.0",
  "apiVersion": 1,
  "platform": "both",
  "main": "index.js",
  "description": "Short description of what this addon does.",
  "author": "Author Name",
  "homepage": "https://github.com/example/my-addon",
  "icon": "icon.svg",
  "permissions": ["player.read", "ui.slots", "ui.toast", "storage"],
  "networkDomains": ["api.example.com", "*.musicbrainz.org"],
  "styles": ["style.css"],
  "settingsSchema": [
    {
      "key": "compactMode",
      "type": "toggle",
      "label": "Compact Mode",
      "description": "Show less metadata",
      "default": false
    }
  ],
  "settingsPage": null,
  "minAppVersion": "1.16.0"
}
```

### Fields

| Field | Required | Type | Validation / Notes |
|---|---|---|---|
| `id` | Yes | `string` | `^[a-z0-9][a-z0-9_-]{1,47}$` (2–48 chars). Must match folder name. |
| `name` | Yes | `string` | 1–80 characters. |
| `version` | Yes | `string` | 1–32 characters (SemVer recommended, e.g. `"1.0.0"`). |
| `apiVersion` | Yes | `number` | Must be `1`. (Also accepts snake_case `api_version`). |
| `platform` | Yes | `"both" \| "windows" \| "android"` | Target platform. Incompatible addons cannot be enabled. |
| `main` | Yes | `string` | Relative path to background entry JS file (e.g. `"index.js"`). |
| `description` | No | `string` | Displayed in Settings → Addons. |
| `author` | No | `string` | Author name. |
| `homepage` | No | `string` | Must start with `https://` or `http://`. |
| `icon` | No | `string` | Relative path to `.svg`, `.png`, `.webp`, or `.jpg` (<= 256 KB). |
| `permissions` | No | `string[]` | List of required permissions (see table below). |
| `networkDomains` | No | `string[]` | Allowed hostnames for `network` (supports exact `"api.foo.com"` and wildcard `"*.foo.com"`). |
| `styles` | No | `string[]` | Relative paths to CSS files injected into the host app (requires `"ui.css"`). |
| `settingsSchema` | No | `SettingsField[]` | Declarative settings rendered natively in Genesis (see below). |
| `settingsPage` | No | `string` | Relative path to a custom HTML settings view (overrides `settingsSchema` modal). |
| `minAppVersion` | No | `string` | Minimum required Genesis SemVer version (e.g. `"1.16.0"`). Incompatible addons cannot be enabled. |
| `updateUrl` | No | `string` | Optional `https://` URL returning `{ version, downloadUrl, sha256?, notes? }` for update checks outside registries. |

### `settingsSchema` Field Types

Each item in `settingsSchema` has:
- `key` (`string`, required)
- `type` (`"toggle"` | `"boolean"` | `"text"` | `"string"` | `"password"` | `"number"` | `"range"` | `"select"` | `"textarea"` | `"color"` | `"section"` | `"button"`, required)
- `label` (`string`, required)
- `description` (`string`, optional)
- `default` (`boolean | string | number`, optional)
- `placeholder` (`string`, optional)
- `min`, `max`, `step` (`number`, optional — for `"number"` and `"range"`)
- `unit` (`string`, optional — unit suffix displayed on `"range"`, e.g. `"px"`, `"%"`, `"ms"`)
- `buttonLabel` (`string`, optional — label for `"button"`; clicking emits `"settings:action"` with `{ key }`)
- `visibleIf` (`{ key: string; equals?: boolean | string | number; notEquals?: boolean | string | number }`, optional — conditionally show field)
- `options` (`Array<{ value: string; label: string }>`, required for `"select"`)

Users can also reset `settingsSchema` values to their defaults directly in the settings modal.

---

## Permissions & Risk Tiers

Addons are gated by 4 risk tiers shown to the user before enabling:

### `safe` (Minimal Risk)
| Permission | Grants access to |
|---|---|
| `player.read` | `genesis.player.getState()`, `genesis.wave.getSettings()`, events `track:change`, `playback:state` |
| `queue.read` | `genesis.queue.get()`, event `queue:change` |
| `library.read` | `genesis.library.getLikedIds()`, `getDislikedIds()`, `getLikedTracks()`, `getPlaylists()`, `getPlaylistTracks()` |
| `catalog.read` | `genesis.catalog.search()`, `getTrack()`, `getAlbum()`, `getArtist()`, `getForYou()` |
| `lyrics.read` | `genesis.lyrics.get()`, `getOverrides()` |
| `stats.read` | `genesis.stats.get()`, `getTopTracks()` |
| `account.read` | `genesis.account.get()` (returns `{ authenticated, uid, login, displayName, avatarUrl, hasPlus }` — **never** tokens) |
| `storage` | `genesis.storage.*` (isolated 2 MB KV store in SQLite) |
| `ui.toast` | `genesis.ui.toast()`, `alert()`, `confirm()` |
| `ui.settings` | `genesis.settings.*` (read/write this addon's own settings) |

### `standard` (Standard Risk)
| Permission | Grants access to |
|---|---|
| `player.control` | `genesis.player.play()`, `pause()`, `togglePlay()`, `next()`, `prev()`, `seek()`, `setVolume()`, `setRepeat()`, `setShuffle()` |
| `queue.write` | `genesis.queue.playTrack()`, `playNext()`, `addToEnd()` |
| `wave.control` | `genesis.wave.start()`, `updateSettings()` |
| `ui.slots` | `genesis.ui.registerPage()`, `registerPlayerBarButton()`, `registerContextMenuItem()`, `registerNowPlayingWidget()`, `openModal()`, `closeModal()`, `navigate()` + `ui:action` event |
| `audio.visualizer` | `genesis.audio.subscribeVisualizer()`, `unsubscribeVisualizer()`, `audio:frame` event (~30 fps FFT bins + energy) |
| `eq.control` | `genesis.eq.get()`, `setEnabled()`, `setBand()`, `setPreset()` |
| `clipboard.write` | `genesis.clipboard.writeText()` |
| `lyrics.provider` | `genesis.lyrics.registerProvider()`, `unregisterProvider()`, `respondProvider()`, event `lyrics:request` |
| `ui.hotkeys` | `genesis.ui.registerHotkey()`, `unregisterHotkey()`, event `hotkey:trigger` (non-conflicting in-app shortcuts) |
| `system.notify` | `genesis.system.notify()` (OS notification with toast fallback) |

### `elevated` (Elevated Risk)
| Permission | Grants access to |
|---|---|
| `library.write` | `genesis.library.toggleLike()`, `setDislike()`, `createPlaylist()`, `renamePlaylist()`, `addTrackToPlaylist()`, `removeTrackFromPlaylist()` |
| `ui.css` | Inject sanitized global CSS from `manifest.styles` into Genesis UI |
| `network` | `genesis.net.fetch()` limited to `manifest.networkDomains` |
| `devices.control` | `genesis.devices.getState()`, `setActive()`, `remoteControl()` |
| `lyrics.write` | `genesis.lyrics.saveOverrides()` |
| `system.openUrl` | `genesis.system.openUrl()` (`https://` URLs only) |
| `server.local` | `genesis.server.*` — localhost (`127.0.0.1`) HTTP/SSE servers (max 3 per addon, ports `1024..65535` or `0`) |
| `hud.window` | `genesis.hud.*` — external desktop overlay/floating HUD windows (Windows/Desktop only, max 3 per addon) |

### `dangerous` (High Risk)
| Permission | Grants access to |
|---|---|
| `library.delete` | `genesis.library.deletePlaylist()` |
| `stats.clear` | `genesis.stats.clear()` |
| `network.any` | `genesis.net.fetch()` to any `http://` or `https://` host (still blocks Genesis stream proxy) |
| `offline.manage` | `genesis.offline.getTracks()`, `download()`, `remove()` |

---

## `window.genesis` API Reference

### `genesis.meta` (No permission required)
Read-only metadata about the current execution context:
```js
genesis.meta // { id, name, version, mode: "background" | "view" | "hud", viewId: string | null, data: unknown }
```
When opened via `genesis.ui.openModal({ ..., data })`, `genesis.meta.data` inside the modal iframe contains `data`.

### Events: `genesis.on` / `genesis.off` / `genesis.once`
```js
const unsubscribe = genesis.on("track:change", (ev) => { ... });
genesis.off("track:change", handler);
genesis.once("playback:state", (ev) => { ... });
```

| Event | Required Permission | Payload |
|---|---|---|
| `track:change` | `player.read` | `{ track: TrackItem \| null, summary: TrackSummary, coverUrl: string \| null }` |
| `track:end` | `player.read` | `{ track: TrackItem, playedSec: number, durationSec: number, completed: boolean }` |
| `track:scrobble` | `player.read` | `{ track: TrackItem, playedSec: number, durationSec: number }` (once per play at `min(240s, 50%)`, duration >= 30s) |
| `playback:state` | `player.read` | `{ isPlaying, positionSec, durationSec, volume, repeatMode, shuffle }` (throttled ~1s for position ticks) |
| `queue:change` | `queue.read` | `{ queue: TrackItem[], index: number }` |
| `library:like` | `library.read` | `{ trackId: string, liked: boolean }` |
| `lyrics:change` | `lyrics.read` | `{ trackId: string, hasLyrics: boolean, synced: boolean, source: string \| null }` |
| `lyrics:request` | `lyrics.provider` | `{ requestId: string, providerId: string, track: { id, title, artist, album, durationSec } }` (4s timeout) |
| `route:change` | `ui.slots` | `{ view: string, params: object }` |
| `eq:change` | `eq.control` | `{ enabled: boolean, bands: number[] }` |
| `hotkey:trigger` | `ui.hotkeys` | `{ id: string }` |
| `ws:open` / `ws:message` / `ws:close` / `ws:error` | `network` / `network.any` | `{ wsId, data?, isBase64?, code?, reason?, error? }` |
| `theme:change` | *(none)* | `Record<string, string>` (CSS variables map) |
| `settings:change` | *(none)* | `Record<string, unknown>` (effective addon settings) |
| `settings:action` | *(none)* | `{ key: string }` (fired when user clicks a `"button"` field in `settingsSchema`) |
| `ui:action` | `ui.slots` | `{ kind: "playerBar" \| "contextMenu", id: string, track?: TrackItem }` |
| `audio:frame` | `audio.visualizer` | `{ bins: number[], energy: { bass, mid, treble, level } }` (~30 fps while playing & subscribed) |
| `server:request` | `server.local` | `{ serverId, requestId, method, path, query, headers, body }` (when `enableRequestHandler: true`) |
| `message` | *(none)* | `{ from: "background" \| "view", viewId: string \| null, source: string, payload: unknown }` |

### `genesis.player`
- `getState()` *(perm: `player.read`)* → `Promise<{ hasTrack, isPlaying, positionSec, durationSec, volume, repeatMode, shuffle, coverUrl, track, summary }>`
- `play()` / `pause()` / `togglePlay()` *(perm: `player.control`)* → `Promise<boolean>`
- `next()` / `prev()` *(perm: `player.control`)* → `Promise<boolean>`
- `seek(sec: number)` *(perm: `player.control`)* → `Promise<boolean>`
- `setVolume(volume: number)` (`0..1`) *(perm: `player.control`)* → `Promise<boolean>`
- `setRepeat(mode: "off" | "all" | "one")` *(perm: `player.control`)* → `Promise<RepeatMode>`
- `setShuffle(enabled: boolean)` *(perm: `player.control`)* → `Promise<boolean>`

### `genesis.queue`
- `get()` *(perm: `queue.read`)* → `Promise<{ queue: TrackItem[], index: number, history: TrackItem[] }>`
- `playTrack(track, queue?)` *(perm: `queue.write`)* → `Promise<boolean>`
- `playNext(track)` *(perm: `queue.write`)* → `Promise<boolean>`
- `addToEnd(track)` *(perm: `queue.write`)* → `Promise<boolean>`

### `genesis.wave`
- `getSettings()` *(perm: `player.read`)* → `Promise<{ active: boolean, stationId: string, settings: object }>`
- `start(stationId?, label?)` *(perm: `wave.control`)* → `Promise<boolean>` (default `"user:onyourwave"`)
- `updateSettings(settings)` *(perm: `wave.control`)* → `Promise<boolean>`

### `genesis.library`
- `getLikedIds()` *(perm: `library.read`)* → `Promise<string[]>`
- `getDislikedIds()` *(perm: `library.read`)* → `Promise<string[]>`
- `getLikedTracks()` *(perm: `library.read`)* → `Promise<TrackItem[]>`
- `getPlaylists()` *(perm: `library.read`)* → `Promise<PlaylistItem[]>`
- `getPlaylistTracks(ownerUid, kind)` *(perm: `library.read`)* → `Promise<TrackItem[]>`
- `toggleLike(trackId, liked?)` *(perm: `library.write`)* → `Promise<boolean>`
- `setDislike(trackId, disliked)` *(perm: `library.write`)* → `Promise<boolean>`
- `createPlaylist(title, visibility?)` *(perm: `library.write`)* → `Promise<PlaylistItem | null>`
- `renamePlaylist(kind, title)` *(perm: `library.write`)* → `Promise<PlaylistItem | null>`
- `deletePlaylist(kind)` *(perm: `library.delete`)* → `Promise<boolean>`
- `addTrackToPlaylist(kind, trackId, albumId?)` *(perm: `library.write`)* → `Promise<PlaylistItem>`
- `removeTrackFromPlaylist(kind, trackId, positionHint?)` *(perm: `library.write`)* → `Promise<PlaylistItem>`

### `genesis.catalog`
All methods require `catalog.read`:
- `search(query: string)`
- `getTrack(trackId: string)`
- `getAlbum(albumId: number)`
- `getArtist(artistId: string)`
- `getForYou()`

### `genesis.lyrics`
- `get(trackIdOrParams)` *(perm: `lyrics.read`)* — pass `"12345"` or `{ trackId, title?, artist?, album?, durationSec?, preferWordSync? }`
- `getOverrides()` *(perm: `lyrics.read`)*
- `saveOverrides(track, patch)` *(perm: `lyrics.write`)* — `track: { id, title, artist, coverUrl? }`, `patch: { offsetSec?, syncMode? }`
- `registerProvider({ id, name, priority?, supportsTranslation? })` / `unregisterProvider(id)` *(perm: `lyrics.provider`)* — registers a custom lyrics source selectable in the lyrics view (`priority > 0` runs before built-in, `<= 0` acts as fallback; 4s timeout)
- `respondProvider(requestId, result | null)` *(perm: `lyrics.provider`)* — replies to a `"lyrics:request"` event

### `genesis.stats`
- `get(period?)` *(perm: `stats.read`)* — `"today" | "week" | "month" | "year" | "all"`
- `getTopTracks(period?, limit?)` *(perm: `stats.read`)* — `"week" | "month" | "year" | "all"`
- `clear()` *(perm: `stats.clear`)*

### `genesis.account`
- `get()` *(perm: `account.read`)* → `Promise<{ authenticated, uid, login, displayName, avatarUrl, hasPlus }>`

### `genesis.devices`
All methods require `devices.control`:
- `getState()`
- `setActive(deviceId: string)`
- `remoteControl(command)`

### `genesis.eq`
All methods require `eq.control`:
- `get()` → `Promise<{ enabled: boolean, bands: number[], presets: string[] }>`
- `setEnabled(enabled: boolean)`
- `setBand(index: number, gainDb: number)` (`0..9`, `-12..+12`)
- `setPreset(gainsOrName: string | number[])`

### `genesis.offline`
All methods require `offline.manage`:
- `getTracks()` → `Promise<TrackItem[]>`
- `download(track: TrackItem)`
- `remove(trackId: string)`

### `genesis.storage`
All methods require `storage` (isolated per addon in SQLite, 2 MB limit; key `"__settings__"` is reserved):
- `get(key, defaultValue?)`
- `set(key, value)`
- `remove(key)`
- `getAll()`
- `clear()`

### `genesis.settings`
All methods require `ui.settings`:
- `getAll()` → returns `manifest.settingsSchema` defaults merged with saved user values
- `get(key, defaultValue?)`
- `set(key, value)` → updates saved settings and broadcasts `settings:change`

### `genesis.ui`
- `toast(message, kind?)` *(perm: `ui.toast`)* — `kind`: `"info" | "success" | "warning" | "error"`
- `alert(title, message)` *(perm: `ui.toast`)* → `Promise<void>`
- `confirm(title, message)` *(perm: `ui.toast`)* → `Promise<boolean>`
- `openModal({ title, file, width?, height?, data? })` *(perm: `ui.slots`)* → `Promise<void>`
- `closeModal()` *(perm: `ui.slots`)*
- `registerPage({ id, title, icon?, file })` *(perm: `ui.slots`)* — appears in Desktop Sidebar and Mobile Collection
- `unregisterPage(id)` *(perm: `ui.slots`)*
- `registerPlayerBarButton({ id, title, icon, active?, badge? })` *(perm: `ui.slots`)* — triggers `ui:action` `{ kind: "playerBar", id }`
- `updatePlayerBarButton(id, patch)` *(perm: `ui.slots`)* — `patch`: `{ title?, icon?, active?, badge? }`
- `unregisterPlayerBarButton(id)` *(perm: `ui.slots`)*
- `registerContextMenuItem({ id, label, icon? })` *(perm: `ui.slots`)* — triggers `ui:action` `{ kind: "contextMenu", id, track }`
- `unregisterContextMenuItem(id)` *(perm: `ui.slots`)*
- `registerNowPlayingWidget({ id, title, icon?, file, height? })` *(perm: `ui.slots`)* — adds a panel toggle to the Now Playing overlay
- `unregisterNowPlayingWidget(id)` *(perm: `ui.slots`)*
- `registerAlbumContextMenuItem({ id, label, icon? })` / `unregisterAlbumContextMenuItem(id)` *(perm: `ui.slots`)* — triggers `ui:action` `{ kind: "albumContextMenu", id, item }`
- `registerArtistContextMenuItem({ id, label, icon? })` / `unregisterArtistContextMenuItem(id)` *(perm: `ui.slots`)* — triggers `ui:action` `{ kind: "artistContextMenu", id, item }`
- `registerPlaylistContextMenuItem({ id, label, icon? })` / `unregisterPlaylistContextMenuItem(id)` *(perm: `ui.slots`)* — triggers `ui:action` `{ kind: "playlistContextMenu", id, item }`
- `registerStatusBadge({ id, text, icon?, tooltip?, clickable? })` / `updateStatusBadge(id, patch)` / `unregisterStatusBadge(id)` *(perm: `ui.slots`)* — compact status pill in the sidebar (clicks emit `ui:action` `{ kind: "statusBadge", id }`)
- `registerHomeSection({ id, title, file, height?, order? })` / `unregisterHomeSection(id)` *(perm: `ui.slots`)* — custom iframe section on the For You screen
- `registerHotkey({ id, shortcut, description? })` / `unregisterHotkey(id)` *(perm: `ui.hotkeys`)* — emits `"hotkey:trigger"` `{ id }` (reserved Genesis shortcuts are rejected)
- Any `icon` field in UI slots accepts either a built-in icon name or a relative `.svg` file path inside the addon (sanitized automatically).
- `navigate(route)` *(perm: `ui.slots`)* — e.g. `{ view: "addon", pageId: "main" }`, `{ view: "album", albumId: 123 }`, `{ view: "artist", artistId: "456" }`, `{ view: "search", query: "rock" }`, `{ view: "wave" }`
- `getTheme()` *(no permission)* → `Promise<Record<string, string>>`

### `genesis.net`
- `fetch(url, init?)` *(perm: `network` + `networkDomains`, or `network.any`)*
  - `init`: `{ method?, headers?, body?, responseType?: "text" | "json" | "base64" }`
  - Returns `{ status, statusText, ok, url, headers, body, isBase64, data? }` (when `responseType === "json"`, `data` contains the parsed JSON).
- `wsConnect(url)` *(perm: `network` + `networkDomains`, or `network.any`)* → `Promise<{ wsId }>` — connects via Rust WebSocket proxy (`wss://` or loopback `ws://`, max 3 per addon, max 1 MB/frame; emits `ws:open`, `ws:message`, `ws:close`, `ws:error`)
- `wsSend(wsId, data)` / `wsClose(wsId)`

### `genesis.clipboard`, `genesis.system`, `genesis.messaging`, `genesis.audio`
- `genesis.clipboard.writeText(text)` *(perm: `clipboard.write`)*
- `genesis.system.openUrl(url)` *(perm: `system.openUrl`, `https://` only)*
- `genesis.system.notify({ title, body })` *(perm: `system.notify`)* — shows an OS notification (falls back to in-app toast)
- `genesis.system.getAppInfo()` *(no permission)* → `Promise<{ version, platform, language }>`
- `genesis.messaging.send(payload)` *(no permission)* — sends a `"message"` event between the addon's background script, its open view iframes, and its active HUD windows
- `genesis.audio.subscribeVisualizer()` / `unsubscribeVisualizer()` *(perm: `audio.visualizer`)* — automatically managed if you use `genesis.on("audio:frame", ...)`

### `genesis.server` (Localhost HTTP + SSE, perm: `server.local`)
Run up to 3 local HTTP/SSE servers bound strictly to `127.0.0.1` (ideal for OBS Browser Sources, Stream Deck, or local widgets). Servers keep running when Genesis is minimized to tray and automatically stop when the addon is disabled/reloaded/uninstalled or Genesis exits.

- `genesis.server.start({ id?, port?, staticDir?, enableRequestHandler? })` → `Promise<{ serverId, host: "127.0.0.1", port, url }>`
  - `id`: optional server ID (`[a-z0-9_-]{1,32}`, default `"default"`).
  - `port`: `0` (OS auto-picks a free port) or `1024..65535`.
  - `staticDir`: optional relative folder inside the addon (e.g. `"public"`), served on `GET` (`/` maps to `index.html`).
  - `enableRequestHandler`: if `true`, unmatched `GET`/`POST` routes emit `"server:request"` to your addon JS.
- `genesis.server.setState(id, path, data)` — registers/updates a JSON snapshot served on `GET <path>` (e.g. `"/state"`).
- `genesis.server.publish(id, event, data)` — pushes a Server-Sent Event (`GET /events`) directly from Rust to all connected `EventSource` clients.
- `genesis.server.respond(id, requestId, { status?, headers?, body? })` — responds to a `"server:request"` event (10s timeout).
- `genesis.server.stop(id?)` — stops a server.

### `genesis.hud` (External Desktop HUD Windows, perm: `hud.window`)
Create up to 3 transparent, frameless windows outside the main Genesis window (Windows/Desktop only; returns an error on Android). Runs inside `<iframe sandbox="allow-scripts">` with full `window.genesis` access.

- **Click-through overlay notification** (`interactive: false`, default): ignores mouse clicks and never steals focus (`WS_EX_NOACTIVATE | WS_EX_TRANSPARENT` on Windows), great for custom hotkey/track notifications with `autoHideMs`.
- **Interactive floating widget** (`interactive: true`): accepts clicks/buttons/inputs; call `genesis.hud.startDragging()` on `mousedown` of your drag handle to move the window.

Methods:
- `genesis.hud.open({ id, file, width?, height?, x?, y?, position?, interactive?, alwaysOnTop?, skipTaskbar?, resizable?, autoHideMs?, data? })` → `Promise<{ id, label }>`
  - `position`: `"top-left" | "top-center" | "top-right" | "bottom-left" | "bottom-center" | "bottom-right" | "center"` (default `"top-right"`, ignored if `x` and `y` are given).
- `genesis.hud.update(id, { visible?, width?, height?, x?, y?, alwaysOnTop?, interactive?, autoHideMs? })`
- `genesis.hud.show(id, autoHideMs?)` / `genesis.hud.hide(id)`
- `genesis.hud.close(id)`
- `genesis.hud.startDragging()` — call inside an interactive HUD iframe on `mousedown` to drag the window.

---

## Supported Icon Names

Pass any of these icon names as `icon` in `registerPage`, `registerPlayerBarButton`, `registerContextMenuItem`, or `registerNowPlayingWidget` (unknown names fall back to `puzzle`):

`puzzle`, `music`, `heart`, `star`, `sparkles`, `sparkle`, `search`, `settings`, `info`, `globe`, `link`, `copy`, `download`, `upload`, `play`, `pause`, `queue`, `playlist`, `lyrics`, `waveform`, `sliders`, `radio`, `compass`, `clock`, `chart`, `terminal`, `code`, `bolt`, `lightning`, `bell`, `eye`, `filter`, `folder`, `image`, `palette`, `share`, `trash`, `edit`, `plus`, `check`, `x`, `external`.

---

## Synced Theme CSS Variables

Every view iframe receives these CSS custom properties on `:root` (`document.documentElement`) automatically on load and whenever the theme or dynamic cover accent changes:

`--bg`, `--surface`, `--surface-2`, `--hover`, `--active`, `--border`, `--border-strong`, `--fg`, `--muted`, `--subtle`, `--accent`, `--accent-rgb`, `--accent-fg`, `--cover-rgb`, `--cover-rgb-2`, `--hifi`, `--danger`, `color-scheme`.

Example usage in a view HTML/CSS file:
```css
.card {
  background: var(--surface, rgba(30, 30, 36, 0.8));
  color: var(--fg, #f5f5f7);
  border: 1px solid var(--border, rgba(255, 255, 255, 0.12));
  border-radius: 14px;
  padding: 14px;
}
.btn {
  background: var(--accent, #fff);
  color: var(--accent-fg, #111);
}
```

---

## Debugging & Common Pitfalls

- **Logs**: Open **Settings → Addons → Logs** on any addon card. All `console.log/info/warn/error` calls, uncaught errors, and unhandled promise rejections from both background and view iframes appear there with timestamps, level filters (`All / Info / Warn / Error`), search, and a copy button.
- **Developer Mode**: Enable **Developer mode** in **Settings → Addons** to unlock:
  - **Hot-Reload (Windows/Desktop)**: Automatically reloads running addons when files inside `addons/<id>/` change.
  - **Pack `.gaddon` + SHA-256**: Builds `<id>-<version>.gaddon` into `addons/.dist/` (skipping `.git`, `node_modules`, and hidden files) and provides a copyable SHA-256 hash.
  - **Create starter addon**: Scaffolds a working `minimal`, `page`, `visualizer`, or `scrobbler` addon folder directly in `addons/`.
  - **Storage Inspector**: View formatted `genesis.storage` JSON, check size usage, copy JSON, or clear addon data (with or without keeping settings).
- **"Permission denied"**: Check that the permission is listed in `manifest.json` **and** that you re-enabled/approved the addon after editing `manifest.json`.
- **Network error**: Remember `fetch()` is blocked by CSP (`connect-src 'none'`). Use `genesis.net.fetch(...)` and list the host in `networkDomains` (e.g. `"api.lyrics.ovh"` or `"*.github.com"`).
- **View says "unavailable"**: Ensure the `file` path in `registerPage` / `registerNowPlayingWidget` / `openModal` matches a file inside the addon folder and has a text extension (`.html`, `.htm`, `.js`, `.css`, `.json`, `.svg`).

---

## Working Examples in This Repo

- [`docs/genesis-addon.d.ts`](./genesis-addon.d.ts) — Full TypeScript definitions for `window.genesis`
- [`docs/addon-examples/now-playing-card/`](./addon-examples/now-playing-card/manifest.json) — Complete example using a sidebar page, PlayerBar button, TrackContextMenu item, Now Playing widget, `settingsSchema`, `storage`, `ui.toast`, and `ui.css`
- [`docs/addon-examples/mini-visualizer/`](./addon-examples/mini-visualizer/manifest.json) — Real-time audio spectrum canvas widget using `audio.visualizer`
- [`docs/addon-examples/obs-overlay/`](./addon-examples/obs-overlay/manifest.json) — Windows addon combining a localhost OBS Browser Source server (`genesis.server` + SSE) with a click-through external HUD notification (`genesis.hud`)
