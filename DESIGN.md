# DESIGN.md — Yandex Music Genesis Design System Reference

> **Status**: Living, source-verified design system & engineering reference for `YandexMusicGenesis`.  
> **Scope**: Documents the currently implemented visual direction, CSS/runtime tokens, typography, desktop/mobile/auxiliary shells, routes/views, shared components, WebGL/2D visualizers, touch/platform ergonomics, accessibility, localization, and addon styling boundaries.

---

## 1. Visual Direction & Theme System

### Technology Stack
- **Frontend**: React `19.1.0`, TypeScript `~5.8.3`, Vite `6.3.5`, Zustand `^5.0.5`, Tailwind CSS v4 (`@tailwindcss/vite` `^4.1.7`, imported via `@import "tailwindcss";` in `src/index.css`).
- **Desktop & Mobile Runtime**: Tauri v2 (`@tauri-apps/api` `^2`) targeting:
  - **Windows Desktop**: `1280×820` default window (`minWidth: 920`, `minHeight: 620`, `resizable: true`, `decorations: false` by default unless `useNativeTitlebar` is enabled; configured in `src-tauri/tauri.conf.json`).
  - **Android Mobile**: Native Android WebView shell (`platform === "android"`), integrating native media playback/notifications (`window.AndroidMedia`), haptics (`window.AndroidHaptics`), deep-link consumption (`window.AndroidLinks`), and system Back navigation (`window.__genesisHandleBack`).

### Core Aesthetic
- **Dark Obsidian Smoked-Glass Editorial Player**: Deep low-luminance obsidian canvas (`--bg`) layered with translucent smoked-glass surfaces (`bg-bg/25`, `bg-bg/35`, `bg-bg/40`, `bg-bg/65`, `backdrop-blur-md`/`xl`), audio-reactive Three.js and 2D `<canvas>` backdrops, subtle hairline borders (`--border`), and cover-derived dynamic color accents.
- **No Unbounded SaaS Chrome**: Full-bleed viewport stages (`absolute inset-0`) sit behind translucent navigation and player chrome rather than opaque boxed panels.

### CSS Theme Blocks (`src/index.css`)
`src/index.css` defines 4 `[data-theme]` palettes:
1. `:root, [data-theme="obsidian"]` (`color-scheme: dark`) — **Active default**, enforced on mount in `src/App.tsx` (`document.documentElement.setAttribute("data-theme", "obsidian")`).
2. `[data-theme="midnight"]` (`color-scheme: dark`) — Deep navy-blue palette (`hue 258`).
3. `[data-theme="crimson"]` (`color-scheme: dark`) — Deep crimson-dark palette (`hue 12`).
4. `[data-theme="light"]` (`color-scheme: light`) — Light editorial palette (`hue 265`).

> **Implementation note**: There is currently no built-in Settings UI switcher for `midnight`, `crimson`, or `light`; `App.tsx` always sets `data-theme="obsidian"` on mount. Auxiliary windows such as `HotkeyOverlayWindow.tsx` read `data.payload.theme || "obsidian"` sent from the main window (`document.documentElement.getAttribute("data-theme") || "obsidian"`).

### Dynamic Accent & Cover Palette System
Implemented in `src/store/appStore.ts`, `src/utils/coverPalette.ts`, and `src/features/settings/sections/AppearanceSection.tsx`:

- **`AccentMode`** (`"dynamic" | "tidal" | "custom"`, default `"dynamic"`):
  - **`"dynamic"`**: Adapts `--accent`, `--accent-rgb`, `--accent-fg`, `--surface`, `--surface-2`, `--cover-rgb`, and `--cover-rgb-2` to the current track while playing. When resting (`!hasPlayedTrack || !isPlaying`), inline `--accent`, `--accent-rgb`, `--accent-fg`, `--surface`, and `--surface-2` overrides are removed via `root.removeProperty(...)` so `:root` theme defaults apply immediately (there is no 30-second pause timer).
  - **`"tidal"`**: Sets neutral monochrome visualizer colors (`TIDAL_PRIMARY_RGB = "228, 232, 240"`, `TIDAL_SECONDARY_RGB = "148, 154, 166"`) while removing inline `--accent*` / `--surface*` overrides so the base CSS theme tokens govern all UI chrome.
  - **`"custom"`**: Applies user-selected `customAccentRgb` (default `"124, 92, 255"`) continuously regardless of playback or resting state. `AppearanceSection.tsx` provides a color picker (`<input type="color">`), a "take from current track" action, and 8 RGB presets:
    - Violet `"124, 92, 255"`
    - Crimson `"244, 63, 94"`
    - Amber `"245, 158, 11"`
    - Emerald `"16, 185, 129"`
    - Sky `"56, 189, 248"`
    - Coral `"251, 113, 133"`
    - Lime `"163, 230, 53"`
    - Indigo `"99, 102, 241"`

- **`AccentColorSource`** (`"cover" | "yandex"`, default `"cover"`):
  - **`"cover"`**: Applies `track.accentColor` (or fallback) immediately, then runs `extractCoverPalette(track.coverUrl)` (`src/utils/coverPalette.ts`) using a `24×24` offscreen `<canvas>` (`crossOrigin = "anonymous"`). Pixels with `alpha < 180` or HSL lightness `< 0.08` or `> 0.92` are discarded; quantized 12-level buckets (`Math.round(c / 24)`) are scored by `(0.3 + s * 1.8) * (1 - Math.abs(l - 0.48) * 1.2) * Math.sqrt(count)` to pick `primary` and a contrasting `secondary` (Euclidean RGB distance `> 75`, falling back to second-best bucket). Cached in-memory by `coverUrl`.
  - **`"yandex"`**: Converts `track.accentColor` hex directly to RGB for both primary and secondary colors when available.

---

## 2. Design Tokens

### 2.1 Static CSS Custom Properties (`src/index.css`)

#### Primary Default: `:root, [data-theme="obsidian"]` (`color-scheme: dark`)
Also sets `interpolate-size: allow-keywords;` and initializes the 5 UI scale tokens (`--scale-global`, `--scale-text`, `--scale-cards`, `--scale-tracks`, `--scale-chrome` to `1`).

| Token | Value | Role |
| :--- | :--- | :--- |
| `--bg` | `oklch(9.5% 0.008 264)` | Root application canvas |
| `--surface` | `oklch(15% 0.011 264 / 0.78)` | Translucent card/panel surface |
| `--surface-2` | `oklch(17.5% 0.012 264 / 0.92)` | Elevated popovers, tooltips, thumbnails |
| `--hover` | `oklch(98% 0.004 264 / 0.065)` | Interactive hover fill |
| `--active` | `oklch(98% 0.004 264 / 0.115)` | Active/selected row fill |
| `--border` | `oklch(98% 0.004 264 / 0.11)` | Subtle hairline borders & dividers |
| `--border-strong` | `oklch(98% 0.004 264 / 0.18)` | Stronger borders, scrollbar thumbs, slider tracks |
| `--fg` | `oklch(96% 0.005 264)` | Primary foreground text & icons |
| `--muted` | `oklch(69% 0.014 264)` | Secondary labels & metadata |
| `--subtle` | `oklch(52% 0.014 264)` | Tertiary labels, timestamps, placeholders |
| `--accent` | `oklch(95% 0.006 264)` | Resting accent color |
| `--accent-rgb` | `238, 240, 248` | Comma-separated RGB triplet for `rgba(var(--accent-rgb), ...)` |
| `--accent-fg` | `oklch(11% 0.008 264)` | Foreground text/icon on solid `--accent` buttons |
| `--cover-rgb` | `112, 134, 214` | Resting primary visualizer RGB (Slate-Indigo) |
| `--cover-rgb-2` | `76, 94, 168` | Resting secondary visualizer RGB |
| `--hifi` | `oklch(83% 0.16 86)` | Gold accent (used on `#1` top artist `Crown` icon in Collection views) |
| `--danger` | `oklch(68% 0.19 22)` | Destructive actions & dislike indicator |

#### Secondary `[data-theme]` Palettes (`src/index.css`)
Secondary themes inherit `--scale-*` and `--cover-rgb-2` from `:root` (they do not redefine `--cover-rgb-2`).

| Token | `[data-theme="midnight"]` (`dark`) | `[data-theme="crimson"]` (`dark`) | `[data-theme="light"]` (`light`) |
| :--- | :--- | :--- | :--- |
| `--bg` | `oklch(11% 0.02 258)` | `oklch(11.5% 0.018 12)` | `oklch(97% 0.004 265)` |
| `--surface` | `oklch(14.5% 0.026 258)` | `oklch(15% 0.024 12)` | `oklch(99.5% 0.002 265)` |
| `--surface-2` | `oklch(19% 0.032 258)` | `oklch(20% 0.03 12)` | `oklch(93.5% 0.006 265)` |
| `--hover` | `oklch(82% 0.08 255 / 0.08)` | `oklch(82% 0.08 12 / 0.08)` | `oklch(15% 0.01 265 / 0.05)` |
| `--active` | `oklch(82% 0.08 255 / 0.14)` | `oklch(82% 0.08 12 / 0.14)` | `oklch(15% 0.01 265 / 0.09)` |
| `--border` | `oklch(82% 0.06 255 / 0.11)` | `oklch(82% 0.06 12 / 0.11)` | `oklch(15% 0.01 265 / 0.09)` |
| `--border-strong` | `oklch(82% 0.06 255 / 0.22)` | `oklch(82% 0.06 12 / 0.22)` | `oklch(15% 0.01 265 / 0.18)` |
| `--fg` | `oklch(96% 0.01 255)` | `oklch(96% 0.008 12)` | `oklch(15% 0.01 265)` |
| `--muted` | `oklch(70% 0.03 255)` | `oklch(72% 0.025 12)` | `oklch(44% 0.015 265)` |
| `--subtle` | `oklch(54% 0.03 255)` | `oklch(55% 0.025 12)` | `oklch(56% 0.012 265)` |
| `--accent` | `oklch(74% 0.14 252)` | `oklch(72% 0.17 14)` | `oklch(16% 0.01 265)` |
| `--accent-rgb` | `108, 174, 255` | `248, 118, 140` | `20, 21, 26` |
| `--accent-fg` | `oklch(11% 0.02 258)` | `oklch(12% 0.02 12)` | `oklch(99% 0 0)` |
| `--cover-rgb` | `108, 174, 255` | `248, 118, 140` | `215, 152, 12` |
| `--hifi` | `oklch(83% 0.16 86)` | `oklch(83% 0.16 86)` | `oklch(58% 0.15 78)` |
| `--danger` | `oklch(68% 0.19 22)` | `oklch(68% 0.19 22)` | `oklch(55% 0.2 24)` |

### 2.2 Tailwind v4 `@theme inline` & `@theme` Mappings (`src/index.css`)
- **`@theme inline`** exposes runtime-reactive CSS custom properties as Tailwind color utilities (`bg-bg`, `text-fg`, `border-border`, `bg-surface`, `text-accent`, `text-hifi`, `text-danger`, etc.):
  - `--color-bg: var(--bg)`
  - `--color-surface: var(--surface)`
  - `--color-surface-2: var(--surface-2)`
  - `--color-hover: var(--hover)`
  - `--color-active: var(--active)`
  - `--color-border: var(--border)`
  - `--color-border-strong: var(--border-strong)`
  - `--color-fg: var(--fg)`
  - `--color-muted: var(--muted)`
  - `--color-subtle: var(--subtle)`
  - `--color-accent: var(--accent)`
  - `--color-accent-fg: var(--accent-fg)`
  - `--color-hifi: var(--hifi)`
  - `--color-danger: var(--danger)`
- **`@theme`** defines static font stacks, easing, and `--scale-text`-coupled typography sizes:
  - `--font-display: "Unbounded", "Manrope", system-ui, sans-serif;`
  - `--font-body: "Manrope", system-ui, -apple-system, sans-serif;`
  - `--font-mono: "JetBrains Mono", ui-monospace, monospace;`
  - `--ease-out-soft: cubic-bezier(0.22, 1, 0.36, 1);`
  - `--text-xs` .. `--text-6xl`: `calc(<rem> * var(--scale-text, 1))` across `0.75rem`, `0.875rem`, `1rem`, `1.125rem`, `1.25rem`, `1.5rem`, `1.875rem`, `2.25rem`, `3rem`, `3.75rem`.

### 2.3 Runtime-Mutated CSS Variables (`src/store/appStore.ts`)

#### `applyAccentCss` & `boostForDarkUi`
1. `--cover-rgb` and `--cover-rgb-2` are always updated via `resolveEffectiveVisualColors(mode, coverRgb, secondaryRgb, customAccentRgb)` (or removed if `null`).
2. When `mode === "tidal"` or `(mode !== "custom" && resting)` or `!effectiveRgb`, inline properties `--accent`, `--accent-rgb`, `--accent-fg`, `--surface`, and `--surface-2` are removed from `document.documentElement.style` so theme defaults take effect.
3. Otherwise (`"custom"`, or `"dynamic"` while playing with an extracted/Yandex color):
   - **`boostForDarkUi([r, g, b])`**: Computes perceptual luminance `lum = 0.299 * r + 0.587 * g + 0.114 * b`. If `lum < 115`, scales channels by `factor = Math.min(2.2, 130 / Math.max(25, lum))`, clamping each channel to `245`.
   - Sets `--accent: rgb(r, g, b)` and `--accent-rgb: ${r}, ${g}, ${b}`.
   - Sets `--accent-fg`: `lum > 150 ? "oklch(11.5% 0.006 265)" : "oklch(96% 0.004 265)"`.
   - Tints smoked-glass surfaces:
     - `--surface`: `color-mix(in srgb, oklch(12.5% 0.008 265 / 0.74) 86%, rgb(${effectiveRgb} / 0.74) 14%)`
     - `--surface-2`: `color-mix(in srgb, oklch(16.5% 0.01 265 / 0.90) 84%, rgb(${effectiveRgb} / 0.90) 16%)`

#### `applyUiScaleCss` (`UiScaleSettings`)
- Range: `0.8` to `1.25` (step `0.05`); `DEFAULT_UI_SCALE` is `{ global: 1, text: null, cards: null, tracks: null, chrome: null }`. Sub-scales fall back to `scale.global` when `null`.
- Sets `--scale-global`, `--scale-text`, `--scale-cards`, `--scale-tracks`, `--scale-chrome` on `document.documentElement.style`.
- **Verified consumers**:
  - `--scale-text`: All `@theme` `--text-*` utilities in `src/index.css`.
  - `--scale-cards`: Card widths on horizontal shelves in `ForYouView.tsx`, `DesktopCollectionView.tsx`, and `MobileCollectionView.tsx`.
  - `--scale-tracks`: Virtualized row height in `TrackList.tsx` (`rowH = Math.round((isMobile ? 64 : 56) * trackScale * rootFontScale)`) and shelf/chart track row `minHeight: calc(54px * var(--scale-tracks, 1))` in `DesktopCollectionView.tsx`, `MobileCollectionView.tsx`, and `ForYouView.tsx`.
  - `--scale-chrome`: `MobileShell.tsx` header `minHeight`, mini-player padding & `44px` artwork size, and bottom navigation vertical padding.

---

## 3. Typography

### Web Fonts (`index.html`)
Loaded from Google Fonts with `preconnect` hints:
- **`Unbounded`** (`--font-display`): weights `500`, `700`, `800`
- **`Manrope`** (`--font-body`): weights `400`, `500`, `600`, `700`, `800`
- **`JetBrains Mono`** (`--font-mono`): weights `400`, `600`

### Global Defaults & 2K+/4K Proportional Scaling (`src/index.css`)
- `html, body, #root` apply `font-family: var(--font-body)` and `-webkit-font-smoothing: antialiased`.
- **HiDPI / 2K+ Root Scaling**:
  ```css
  @media (min-width: 2100px) and (min-height: 1180px) {
    html {
      font-size: clamp(16px, min(0.833333vw, 1.481481vh), 32px);
    }
  }
  ```
  This keeps `rem`-based proportions on QHD, UWQHD, and 4K displays visually consistent with `1920×1080`. `TrackList.tsx` reads `parseFloat(getComputedStyle(document.documentElement).fontSize) / 16` (`rootFontScale`) on mount and resize so virtualized row geometry stays synchronized.

### Typographic Roles in Practice
- **`font-display` (`Unbounded`)**:
  - Hero `<h1>` headings (`text-4xl sm:text-6xl font-extrabold tracking-tight` in `HomeView`, `text-3xl sm:text-4xl` in `PageHeader`, `text-4xl sm:text-5xl` on desktop / `text-2xl` on mobile in `LikedTracksView`, `text-4xl sm:text-5xl` in playlist/album heroes, `text-2xl font-bold` for the unauthenticated prompt in `ForYouView`, and `text-xl`/`text-2xl` on mobile headers).
  - Section `<h2>` headings (`text-lg` / `text-xl` in `SectionHeader`, `SettingsSectionHeader`, `SettingsSubpageHeader`).
  - Sidebar wordmark (`GENESIS`, `text-xs font-bold tracking-wider`).
  - Now Playing track titles (`NowPlayingOverlay.tsx`).
- **`font-body` (`Manrope`)**: Default for body copy (`text-xs leading-relaxed text-muted`), button labels (`text-xs font-semibold` / `font-bold`), track titles/artists (`text-sm` / `text-xs`), and navigation items.
- **`font-mono tabular-nums` (`JetBrains Mono`)**: Track durations, `PlayerBar` timestamps & seek tooltips, `WaveTimeline` scrub times, equalizer dB scales (`+12` / `0` / `−12`), stats counters, playlist track counts, volume `%`, and lyrics sync offsets.
- **Intentional Arbitrary Font Sizes**: `text-[9px]`, `text-[10px]`, `text-[11px]`, `text-[13px]`, and `text-[0.6875rem]` (`VolumeControl.tsx`) are intentionally used in dense badges, HUD pills (`HotkeyHudCard.tsx`), update banners, lyrics sync buttons, settings section eyebrows (`text-[10px] uppercase tracking-[0.14em]`), and `SettingsGroup` labels (`text-[11px]`). Because the `px` variants use `px` rather than `rem`, they intentionally bypass `--scale-text`.
- **Sandboxed Addon Iframes (`src/addons/sdkBootstrap.ts`)**: `baseCss` sets `font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-size: 14px; line-height: 1.45;` rather than `Manrope`, while inheriting host `--*` CSS theme variables.

---

## 4. Layout, Shells, Navigation & Auxiliary Windows

### Platform / Viewport Split (`src/App.tsx`, `src/utils/isMobile.ts`)
- `useIsMobile()` returns `true` when `bootstrap?.platform === "android"` **or** `window.innerWidth < 768`.
- `App.tsx` renders either `<MobileShell />` or `<DesktopShell />`, alongside global hosts `<HotkeyHud />`, `<AddonToastHost />`, and `<AddonModalHost />`.

### 4.1 Desktop Shell (`src/app/DesktopShell.tsx`, `TitleBar.tsx`, `Sidebar.tsx`, `PlayerBar.tsx`)
- **Full-Bleed Backdrop**: `<AudioBackdrop3D />` renders at `z-0` behind TitleBar, Sidebar, Main, Right Drawer, and PlayerBar.
- **TitleBar (`src/app/TitleBar.tsx`)**:
  - Height `h-12`, `bg-bg/30 backdrop-blur-md`; carries `data-tauri-drag-region` when `!useNativeTitlebar`.
  - Left: Sidebar collapse toggle (`SidebarSimple`), history Back/Forward buttons (`CaretLeft`/`CaretRight`).
  - Center: Pill search `<form>` (`max-w-md rounded-full bg-bg/45 ring-1 ring-border/50 focus-within:ring-accent/50`); live-searches catalog after `350ms` (for queries ≥ 2 chars) or parses and opens Yandex Music URLs via `parseYandexMusicUrl` / `openYandexMusicUrl`.
  - Right: Custom minimize/maximize/close buttons when `isTauriRuntime() && !useNativeTitlebar`, or an empty `w-[100px] shrink-0` spacer when native decorations are active.
- **Sidebar (`src/app/Sidebar.tsx`)**:
  - Width `w-60` expanded / `w-[72px]` collapsed (`bg-bg/40 backdrop-blur-md`).
  - Brand header (`h-12`): `/GenesisWaveIco.png` (`h-7 w-7`) + `GENESIS`.
  - Primary nav (`MAIN_NAV`): `Моя волна` (`wave`), `Для вас` (`foryou`), `Коллекция` (`collection`), with inline Collection tab editor (`SlidersHorizontal`/`Check`) for toggling visibility and drag-reordering pinned collection sections (`DEFAULT_SIDEBAR_SECTION_ORDER`: `likes`, `playlists`, `favorites`, `offline`, `local`, `stats`, `dislikes`).
  - Addon pages section (`addonPages`) separated by a `border-t border-border/35` divider.
  - Scrollable pinned items (`mediaPins`: playlists, albums, artists, custom waves) reorderable via pointer/touch drag (`usePinnedReorder`).
  - Bottom footer: addon `statusBadges` + `Settings` button (`pb-[88px]` when `!playerBarInset`).
- **Main Content & Right Drawer (`DesktopShell.tsx`)**:
  - Main wrapper uses `rounded-tl-2xl bg-bg/25`; `<main>` scrolls vertically with `pb-24` (`overflow-hidden` on `wave`), and centers content in `max-w-6xl` or `max-w-none` when `wideLayout` is enabled.
  - Optional Right Drawer (`w-76 shrink-0 bg-bg/65 p-4 pb-24 backdrop-blur-md`): toggles between `"queue"` (upcoming tracks) and `"lyrics"` (`<LyricsView compact />`).
- **PlayerBar (`src/features/player/PlayerBar.tsx`)**:
  - Height `h-20`, `backdrop-blur-xl`. Spans full window width at bottom (`!playerBarInset`) or sits inset over the main+drawer column (`playerBarInset`).
  - **Left**: `56×56px` (`h-14 w-14`) clickable artwork (opens `NowPlayingOverlay`), clickable track title (`→ album`) and artist links (`→ artist`) wrapped in `MarqueeText`.
  - **Center**: Transport capsule (`Shuffle`, `Dislike`, `SkipBack`, `Play/Pause` `h-9 w-9 bg-accent text-accent-fg`, `SkipForward`, `Like`, `Repeat`).
    - **`"classic"` style** (`bg-bg/35`): Bottom `WaveTimeline` flanked by `pos` and `dur` mono timestamps.
    - **`"fill"` style** (`bg-bg/25 pt-3`): Full-bar `FillProgressBackdrop` canvas behind controls + top `18px` (`h-[18px] cursor-ew-resize`) interactive seek strip with `2px` track preview, playhead bar, and floating `-top-7` time tooltip (`font-mono text-[11px]`).
  - **Right**: `pos / dur` readout (when `isFillBar`), `EqPopoverButton`, addon `playerBarButtons`, Lyrics drawer toggle (`LyricsIcon`), Queue drawer toggle (`Queue`), `DevicesPopoverButton`, `VolumeControl`, Fullscreen `NowPlayingOverlay` button, and `DotsThree` track context menu trigger.
  - **Ynison Remote Banner**: When controlling another device (`isRemoteControlling`), renders a `h-6 w-full bg-accent text-accent-fg` bar below the footer.

### 4.2 Mobile Shell (`src/app/MobileShell.tsx`)
- Root container applies `paddingTop: "env(safe-area-inset-top)"`.
- **Top Header**: `minHeight: calc(48px * var(--scale-chrome, 1))`, `bg-bg/25`. Shows Back button on sub-routes or current tab title on top tabs, a Search capsule pill (navigates to `search`), and a Settings gear button (`h-11 w-11`).
- **Pull-to-Refresh & Persistent 3-Tab Swipe**:
  - Pull-to-refresh indicator bar (`40px` height, `56px` drag threshold) refreshes feed/library data.
  - `MOBILE_TABS` (`foryou` ↔ `wave` ↔ `playlists` [Collection]) remain mounted simultaneously with horizontal drag-follow and opacity/visibility transitions, allowing continuous horizontal swipe between tabs.
- **Gesture-Enabled Floating Mini-Player**:
  - `rounded-2xl bg-bg/65 shadow-xl ring-1 ring-border/50`, `padding: calc(8px * var(--scale-chrome, 1))`, backed by `FillProgressBackdrop compact`.
  - Artwork (`calc(44px * var(--scale-chrome, 1))`) + `MarqueeText` title/artist + Ynison `SpeakerHigh` button (`h-10 w-10`) + `Play/Pause` (`h-11 w-11 bg-accent`) + `SkipForward` (`h-11 w-11`).
  - Gestures: horizontal swipe (`±55px` threshold with peek cards for previous/next track), swipe up (`dy < -32` to open `NowPlayingOverlay`), tap to open `NowPlayingOverlay`.
  - Optional Ynison remote banner (`bg-accent text-accent-fg`) below the card + Ynison Devices bottom sheet modal.
- **Bottom Navigation**:
  - `bg-bg/55`, `paddingBottom: "env(safe-area-inset-bottom)"`, 3 tabs (`Для вас` | `Волна` | `Коллекция`), `min-h-[44px]` buttons with chrome-scaled vertical padding; labels hidden when `hideTabLabels` is enabled.

### 4.3 Auxiliary Windows (`src/main.tsx`, `src-tauri/`)
- **`?window=hotkey-hud` (`HotkeyOverlayWindow.tsx` + `HotkeyHudCard.tsx`)**: Transparent frameless always-on-top window listening to `hotkey-hud:show`, `hotkey-hud:hide`, and `app:language-changed`. Renders `<HotkeyHudCard />` in:
  - `center_horizontal`: `176×44px` volume pill or `max-w-[300px] h-[52px]` track/action pill.
  - `edge_vertical` (`left` or `right` screen edge): `50×188px` volume pill or `56px`-wide track/action pill.
  - Uses `bg-bg/88 border border-fg/[0.09] backdrop-blur-xl` and animated `.animate-hud-liquid` gradient fills.
- **`?window=addon-hud` (`AddonHudWindow.tsx`)**: Transparent frameless Tauri window hosting a sandboxed addon `<iframe>` (`sandbox="allow-scripts"`) with postMessage RPC bridge (`hud.startDragging` + `addonHudRelayToMain`).
- **`"oauth-login"` (`src-tauri/src/lib.rs`)**: `520×680` external WebView window for desktop Yandex ID OAuth authentication.

---

## 5. Screens & Views Inventory (`AppRoute` in `src/store/appStore.ts`)

1. **`wave` (`src/features/home/HomeView.tsx`)**: Full-viewport `WaveVisualStage`, optional dark radial scrim when `!waveTitleInvert`, centered `Моя волна` CTA (`mix-blend-mode: difference | exclusion` when inverted), active track subtitle, seed/filter pill + reset button, `Настроить` (`WaveSettingsModal`) & desktop-only `Обновить волну` buttons, and bottom `Быстрый доступ` horizontal dock (`70×70px` tiles, mobile includes Liked Tracks tile).
2. **`foryou` (`src/features/foryou/ForYouView.tsx`)**: Scrollable editorial feed using `HorizontalShelf` for every shelf: Personalized playlists, New Releases, Chart (`4`-row track columns via `chunkChart(..., 4)`), Mood/Genre/Activity/Epoch/Language Stations with filter chips, **"В стиле" ("In Style")** section (top-artist filter pills + horizontal album shelf), Editorial picks, and addon `homeSections` (`AddonIframeView`).
3. **`foryouSection` & `inStyle` (`src/features/foryou/ForYouSectionView.tsx`)**: Full non-paginated section views: `personal`, `newReleases`, `editorial`, and `InStyleView` render `ALBUM_GRID`; `chart` renders `<TrackList>`; and `stations` renders filter chips above `grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4`.
4. **`collection` (`src/features/collection/DesktopCollectionView.tsx`)**: Desktop Collection hub featuring: (a) "Моя волна по коллекции" wave banner, (b) "Мне нравится" 3-row `DesktopTrackColumns`, (c) secondary 3-row columns ("Любимые треки" or "Скачанное"), (d) "Любимые исполнители" circular showcase with `#1` `Crown` (`className="text-hifi"`), and (e) "Ещё у вас в Коллекции" 7-tile shortcut grid (`playlists`, `albums`, `offline`, `likedPlaylists`, `stats`, `local`, `dislikes`) with sidebar pin toggles.
5. **`playlists` (mobile Collection tab) & `collectionPlaylists` (`src/features/collection/MobileCollectionView.tsx`, `src/features/playlists/PlaylistsView.tsx`)**:
   - `MobileCollectionView` (when on mobile `playlists` route): top wave banner, "Закреплённые" reorderable shelf, 3-row `TrackColumnsCarousel`s, favorite artists with `#1` `text-hifi` crown, 6-tile 2-column grid (`playlists`, `albums`, `offline`, `likedPlaylists`, `stats`, `local`), optional addon pages grid, and bottom "Ваши дизлайки" row.
   - `PlaylistsView` (`collectionPlaylists`, or desktop `playlists`): owned vs liked playlists filter, search, create playlist modal, and context menu.
6. **`likedAlbums` (inline in `DesktopShell.tsx` & `MobileShell.tsx`)**: Responsive grid of liked albums (`grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6` on desktop).
7. **`playlist` (inline in `DesktopShell.tsx` & `MobileShell.tsx`)**: Blurred cover hero, cover art (zoomable via `ImageLightbox` on mobile), inline rename (desktop owner), description (`ExpandableDescription` on mobile; `<p className="max-w-2xl line-clamp-2 text-xs leading-relaxed text-muted">` on desktop), play/shuffle/queue/batch-download/refresh/pin/upload-local/dedupe/delete actions, filter input, and virtualized `TrackList` (supports drag-and-drop track reordering on desktop when unfiltered).
8. **`likes` (`src/features/tracks/LikedTracksView.tsx`)**: Hero gradient tinted by `--cover-rgb`, mood filter chips (`active`, `fun`, `calm`, `sad`), local + global catalog search, `BatchDownloadButton`, and `TrackList`.
9. **`favorites` (`src/features/tracks/FavoriteTracksView.tsx`)**: Top-played tracks segmented by period (`all`, `month`, `week`) with play count badges.
10. **`offline` (inline in `DesktopShell.tsx` & `MobileShell.tsx`)**: Locally cached offline tracks with play/shuffle controls and `TrackList`.
11. **`dislikes` (`src/features/tracks/DislikedTracksView.tsx`)**: `PageHeader`, filter input, and `TrackList` of disliked tracks.
12. **`local` (`src/features/local/LocalFilesView.tsx`)**: Desktop/Tauri local folder scanner, folder management chips, search filter, and `TrackList`.
13. **`stats` (`src/features/stats/StatsView.tsx`, `StatsCharts.tsx`, `StatsTopSection.tsx`, `StatsRecentSection.tsx`, `StatsSyncDialog.tsx`)**: Period selector (`today`, `week`, `month`, `year`, `all`, `custom`), KPI cards, daily/monthly bar chart, 24-hour rhythm chart, GitHub-style activity heatmap (`HEATMAP_LEVEL_CLASSES`: `bg-surface-2/85` through `bg-accent/25`, `bg-accent/45`, `bg-accent/70`, `bg-accent`), top tracks/artists, recent plays, and P2P stats sync dialog.
14. **`album` (`src/features/catalog/AlbumView.tsx`)**: Blurred cover hero, metadata line (`releaseDateText`, `album.genre`, and track count), `ExpandableDescription`, Play/Shuffle/`BatchDownloadButton`/Pin/`AddonEntityActions` actions, `TrackList`, and mobile `ImageLightbox`.
15. **`artist`, `artistTracks`, `artistAlbums`, `similarArtists` (`src/features/catalog/ArtistView.tsx`, `ArtistAllViews.tsx`)**: Artist avatar/cover hero (`ImageLightbox` gallery), Wave-by-artist & Play buttons, Like/Dislike/Pin, upcoming release pre-save banner, highlighted recent release (`highlightNewReleases`), top tracks preview, albums & singles grids (`ALBUM_GRID`), similar artists (`ARTIST_GRID`), and addon entity actions.
16. **`search` (inline in `DesktopShell.tsx` & `MobileShell.tsx`)**: Live catalog results (Artists circular grid, Tracks `TrackList`, Albums grid, Playlists grid); mobile renders a sticky search input pill.
17. **`settings` (`src/features/settings/SettingsView.tsx`, `settingsNavigation.ts`, `sections/*`)**:
    - Desktop: sticky `260px` left nav (`AccountCard compact` + 3 groups: main, desktop-only `Компьютер`, app) + `3xl` right content pane + global settings search bar with deep-link scroll & row highlight.
    - Mobile: layered hub (`AccountCard` + `SettingsNavRow`s) → section → subpage, hooked into `window.__genesisCloseSettingsLayer`.
    - Sections: `PlaybackAudioSection` (+ `SmartPauseSubpage`, `GraphicEqualizer`), `AppearanceSection`, `PlayerNowPlayingSection` (+ `NpFocusSubpage`, `NpCoverSubpage`), `LyricsSection` (+ `LyricsOverridesSubpage`), `DataSyncSection`, `AddonsSection` (+ `AddonCatalogView`, `AddonCreateModal`, `AddonPermissionModal`, `AddonStorageModal`), `GlobalHotkeysSection` (desktop-only), `DesktopSystemSettings` (desktop-only), and `AppPerformanceSection` (+ `DiagnosticsSubpage`).
18. **`addon` (`src/addons/components/AddonPageView.tsx`)**: Addon header + reload button + full-height sandboxed `AddonIframeView`.
19. **Overlays & Modals**:
    - `NowPlayingOverlay.tsx`: Fullscreen desktop overlay / swipe-dismissible bottom-up sheet on mobile. Renders `AudioBackdrop3D`, source badge, `NowPlayingCoverArt`, `WaveTimeline`, transport + secondary pill capsule (Shuffle, Lyrics, Queue, Addon Widgets, Repeat, inline `VolumeControl`), side panels (`LyricsView clean`, Queue/History, `AddonIframeView`), and idle Focus Modes (`standard`, `clean_lyrics`, `modern` with `ModernTitleFill` or `ModernFocusProgressStrip` at `top`/`bottom`).
    - `AuthModal.tsx`: Yandex ID OAuth WebView, Device Code flow, and raw token tabs.
    - `WaveSettingsModal.tsx`: 4 filter groups (`activity`, `moodEnergy`, `diversity`, `language`) + history window slider + no-repeat toggle + pin custom wave.
    - `WhatsNewModal.tsx`: Markdown changelog modal.
    - `TrackContextMenu.tsx`: Clamped fixed menu on desktop (`useClampedMenuPosition`); bottom sheet on mobile.
    - `ImageLightbox.tsx`: Pinch-to-zoom, double-tap zoom, and swipe gallery.
    - `DevicesDrawer.tsx` / `DevicesPopoverButton.tsx`, `HotkeyHud.tsx`, `AddonToastHost.tsx`, `AddonModalHost.tsx`.

---

## 6. Component Patterns & Shared Primitives

- **Iconography**:
  - Primary library: **`@phosphor-icons/react`** (`^2.1.10`) using `regular`, `bold`, `fill`, and `duotone` weights. *(Note: `lucide-react` is present in `package.json`, but has **zero** imports across `src/` and must not be introduced for new UI.)*
  - Custom icons in `src/components/GenesisIcons.tsx`: `LyricsIcon` (SVG `"Т"` + 3 horizontal lines), `WaveIcon` (CSS `mask-image: url("/GenesisWaveWhite.svg")` tinted via `currentColor`), `SectionIcon` / `SECTION_ICON_MAP`.
  - Volume icon in `src/components/SpeakerIcon.tsx`: `DynamicSpeakerIcon` (4 states: muted cross, ≤ 33%, 34–66%, > 66%).
  - Addon icons in `src/addons/icons.tsx`: `AddonIcon` maps curated icon names to Phosphor icons or renders sanitized `.svg` files (`sanitizeAddonSvg`).
- **Virtualized Track Lists (`src/features/tracks/TrackList.tsx`)**:
  - Fixed row heights (`ROW_HEIGHT = 56` desktop, `MOBILE_ROW_HEIGHT = 64` mobile) multiplied by `trackScale * rootFontScale`, with `OVERSCAN = 14`.
  - Active playing row shows 3 animated `.eq-bar` bars (`eqPulse` keyframe).
  - Mobile rows use `MobileSwipeTrackRow` for bidirectional swipe actions (like / add to queue) with haptic thresholds.
- **Cards & Grids (`src/features/common/Cards.tsx`)**:
  - `ALBUM_GRID`: `grid grid-cols-2 gap-6 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5`.
  - `ARTIST_GRID`: `grid grid-cols-3 gap-6 sm:grid-cols-4 md:grid-cols-6`.
  - `AlbumCard` / `PlaylistCard`: Square `rounded-xl`, `group-hover:scale-105` artwork zoom, floating bottom-right hover Play/Queue buttons, optional top-left Pin button (`PlaylistCard`).
  - `ArtistCard`: Circular `rounded-full` avatar + centered `MarqueeText`.
- **Scrollable Shelves & Text**:
  - `HorizontalShelf.tsx` (`src/components/HorizontalShelf.tsx`): Applies edge-fade CSS `maskImage` gradients (`22px` left, `34px` right), optional desktop caret buttons, and `Shift + Wheel` horizontal scrolling.
  - `MarqueeText.tsx` (`src/components/MarqueeText.tsx`): Measures overflow via `ResizeObserver` (threshold `> 3px`), drives `.animate-marquee` with `--marquee-dist` and `--marquee-dur` (`5.5s`–`18s`), and degrades to stationary `.truncate` under `reducedMotion`.
  - `ExpandableDescription.tsx` (`src/components/ExpandableDescription.tsx`): `line-clamp-3` with automatic overflow detection and expand/collapse toggle.
  - `SectionHeader`, `ShowAllButton`, `PageHeader` (`src/features/common/Section.tsx`).
- **Settings Primitives (`src/features/settings/SettingsPrimitives.tsx`)**:
  - `SettingsSectionHeader`, `SettingsSubpageHeader`
  - `SettingsGroup` (`rounded-2xl bg-surface/55 ring-1 ring-border/45 divide-y divide-border/40`)
  - `SettingsRow` (horizontal or `stacked`)
  - `SettingsNavRow`
  - `SettingsSwitch` (`<button role="switch">` pill toggle)
  - `SettingsSegmented` (2- or 3-column segmented well)
  - `SettingsSelect` (`.genesis-select`)
  - `SettingsPickerRow` (adaptive: `SettingsNavRow` + `SettingsBottomSheet` on mobile; `SettingsSegmented` or `SettingsSelect` on desktop)
  - `SettingsSliderRow` (`.genesis-slider`)
  - `SettingsBottomSheet` (portal overlay registering into `openSheetClosers` for `Escape` and Android Back dismissal)
- **Graphic Equalizer (`src/features/settings/GraphicEqualizer.tsx`)**:
  - 10-band (`32` Hz – `16000` Hz) interactive SVG Catmull-Rom spline (`600×180` viewBox, `±12 dB`, `0.5 dB` step) overlaid with 10 custom vertical pointer faders (`role="slider"`, double-click resets band to `0 dB`) and 5 presets (`Flat`, `Bass Boost`, `Vocal`, `Electronic`, `Rock`).

---

## 7. 3D Scenes, Canvas Visualizers & Motion System

### Audio Analysis Pipeline (`src/audio/audioEngine.ts`)
- **Web Audio Graph**: `MediaElementAudioSourceNode` → 10-band `BiquadFilterNode` EQ (`lowshelf`, `peaking`, `highshelf`, `Q = 1.4`) → `GainNode` (50 dB logarithmic or linear `volumeCurve`) → `DynamicsCompressorNode` brickwall limiter (`threshold: -1.0`, `knee: 6.0`, `ratio: 12.0`, `attack: 0.003`, `release: 0.15`) → `AnalyserNode` (`fftSize = 128` → 64 frequency bins, `smoothingTimeConstant = 0.82`) → `ctx.destination`.
- **`getAudioEnergy()`**: Aggregates bins into `bass` (`0..16%`), `mid` (`16%..55%`), `treble` (`55%..100%`), and `level = bass * 0.5 + mid * 0.35 + treble * 0.15`.
- **Native Android Fallback**: When `useNativeAndroid()` is true, `getAudioEnergy()` returns smooth synthetic sine/cosine waveforms while `nativePlaying` is true, and `getFrequencyData()` synthesizes 32 frequency bins for addon visualizers.

### WebGL & 2D Canvas Visualizers
1. **`AudioBackdrop3D.tsx`** (`src/features/three/AudioBackdrop3D.tsx`):
   - Fullscreen `z-0` ambient backdrop (`style`: `"shader" | "gradient" | "cover_float" | "cover_static" | "off"`, defaults: `"shader"` desktop / `"gradient"` mobile; `scope`: `"everywhere" | "wave_and_np" | "np_only"`, defaults: `"everywhere"` desktop / `"np_only"` mobile).
   - `"shader"`: Three.js `OrthographicCamera(-1, 1, 1, -1, 0, 1)` fullscreen `PlaneGeometry(2, 2)` running a sine-wave interference fragment shader (`alpha` clamped to `0.44`), smoothly fading to `0` opacity and stopping its render loop when paused/backgrounded. Automatically falls back to radial `"gradient"` when `reducedMotion` is active.
   - `"cover_float"` / `"cover_static"`: Blurred saturated album cover `<img>` (`blur-3xl saturate-150`, `.animate-cover-float` 28s loop) with a dark radial vignette.
2. **`WaveStage3D.tsx`** (`waveVisualStyle === "orb"`, desktop default):
   - Three.js `PerspectiveCamera(32, aspect, 0.1, 40)` (`z = 5.6`, or `6.6` when `aspect < 1.25`), `SphereGeometry(0.98, 128|64)` shifted `y = 0.28`.
   - Custom GLSL `ShaderMaterial` (`alpha: true`, `SRGBColorSpace`): 3-octave gyroid FBM vertex displacement + analytical finite-difference normals, Fresnel rim glow, internal plasma ribbons, upper-left key-light specular, and pointer parallax rotation. Automatically pauses its loop when `appInBackground || nowPlayingOpen || route.view !== "wave"`.
3. **`YmOriginalWaveGL` in `WaveVisualStage.tsx`** (`waveVisualStyle === "original"`):
   - Full-page Three.js orthographic quad with a 4-octave double-domain-warped FBM aurora shader (`YM_FRAG`).
4. **`rings` in `WaveVisualStage.tsx`** (`waveVisualStyle === "rings"`, mobile default):
   - 2D `<canvas>` drawing 5 expanding 72-point wobbling harmonic rings tinted with primary/secondary cover RGB. (`waveVisualStyle === "none"` renders no stage.)
5. **`WaveTimeline.tsx`** (`src/features/player/WaveTimeline.tsx`):
   - 2D `<canvas>` progress scrubber (`3px` stroke) animating a sine wave (`freq = 0.14`) along the played segment when `waveEnabled && isPlaying && !reducedMotion`; draws a crisp straight line when paused or disabled.
6. **`FillProgressBackdrop.tsx`** (`src/features/player/FillProgressBackdrop.tsx`):
   - 2D `<canvas>` horizontal progress fill used by desktop `PlayerBar` (`style === "fill"`) and mobile mini-player, with optional `"cloud"` edge mist rendered via 2-octave 2D value-noise FBM into an offscreen `ImageData` buffer.
7. **`NowPlayingCoverArt.tsx`** (`src/features/player/NowPlayingCoverArt.tsx`):
   - `"standard"`: Crisp artwork (`shadow-[0_28px_72px_rgba(0,0,0,0.65)]`).
   - `"dissolve"`: SVG `<filter>` (`feTurbulence` `fractalNoise` + animated `feOffset` + `feColorMatrix` `hueRotate` + `feDisplacementMap` + `feGaussianBlur`) masked strictly to the outer perimeter so the inner core stays sharp, paired with a 2D `<canvas>` spawning outward-drifting edge particles.
   - `"pulse"`: Bass-scaled artwork + radial `--cover-rgb` / `--cover-rgb-2` aura + 3D CSS `perspective(820px)` mouse tilt (`±9deg`).

### Performance & Motion Controls (`src/utils/animationPerf.ts`, `src/index.css`)
- **`animationFps`**: `"max" | "60" | "30" | "15"` (default `"max"` desktop / `"60"` mobile); throttles WebGL/canvas rAF loops via `getTargetFrameIntervalMs`.
- **`renderQuality`**: `"high" | "medium" | "low"` (default `"high"` desktop / `"medium"` mobile); controls DPR via `getScaledDpr`, sphere mesh subdivisions (`128` vs `64`), MSAA antialiasing (`!mobile && high`), and cloud mist resolution.
- **`reducedMotion`**: `isEffectiveReducedMotion` checks store setting OR `(prefers-reduced-motion: reduce)`. `App.tsx` sets `[data-reduced-motion="true"]` on `<html>`, collapsing CSS animation/transition durations to `0.01ms` (`src/index.css` lines 510–517).
- **CSS Keyframes (`src/index.css`)**:
  - `eqPulse` (`.eq-bar`, `0.85s`)
  - `pageEnter` (`.animate-page-enter`, `220ms var(--ease-out-soft)`)
  - `slideInRight` (`.animate-slide-right`, `240ms var(--ease-out-soft)`)
  - `overlayEnter` (`.animate-overlay-enter`, `260ms var(--ease-out-soft)`)
  - `coverFloat` (`.animate-cover-float`, `28s ease-in-out infinite`)
  - `genesisMarquee` (`.animate-marquee`, dynamic `--marquee-dur`)
  - `hudLiquidShift` (`.animate-hud-liquid`, `5s ease-in-out infinite`)

---

## 8. Responsiveness, Safe Areas, Touch & Platform Adaptation

- **Breakpoints**:
  - Primary shell switch at `768px` (`window.innerWidth < 768` or `bootstrap?.platform === "android"`).
  - Tailwind `sm` / `md` / `lg` / `xl` grids for cards and columns.
  - `@media (min-width: 2100px) and (min-height: 1180px)` proportional root `font-size` scaling for QHD/UWQHD/4K displays.
- **Safe Areas**:
  - `index.html` sets `<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />`.
  - `MobileShell`, `NowPlayingOverlay`, `ImageLightbox`, `EqPopoverButton`, `SettingsBottomSheet`, `StatsSyncDialog`, `StatsView`, and `TrackContextMenu` pad against `env(safe-area-inset-top)` and `env(safe-area-inset-bottom)`.
- **Touch & Gesture Arbitration (`src/utils/gestureLock.ts`, `src/utils/haptics.ts`)**:
  - Global single-owner mutex (`claimGesture`, `forceClaimGesture`, `isGestureBlockedFor`, `releaseGestureDeferred`, plus global `touchend`/`touchcancel` reset) prevents conflicts between `main-nav` (pull-to-refresh / tab swipe), `mini-player` (horizontal skip / vertical open), `sheet` (Now Playing swipe down/up), `cover-swipe`, `cover-menu` (`480ms` long-press), `lyrics-swipe` / `lyrics-scroll`, `track-swipe` / `track-menu` (`TrackList`), `pin-reorder` (`usePinnedReorder.ts`), and `input[type="range"]` / `[role="slider"]` / `[data-no-gesture="true"]` (`isInteractiveSliderTarget`).
  - Tactile feedback via `triggerHaptic` (`threshold_activate`, `threshold_deactivate`, `confirm`, `light`, `long_press` routed to `window.AndroidHaptics.trigger` with `navigator.vibrate` fallback) and `createThresholdHaptic`.
  - Touch CSS (`src/index.css`): `touch-action: manipulation` on `button, a, [role="button"]`; `overscroll-behavior-y: none` and `user-select: none` on `html, body, #root`; `-webkit-tap-highlight-color: transparent`; `touch-none` on sliders and EQ faders.
- **Android System Back Stack (`MobileShell.tsx`, `window.__genesisHandleBack`)**:
  Unwinds active layers in strict priority order before navigating history:
  1. `ImageLightbox` (`__genesisCloseImageLightbox`)
  2. `TrackContextMenu` (`contextMenu`)
  3. `AuthModal` (`authModalOpen`)
  4. `WaveSettingsModal` (`waveSettingsOpen`)
  5. `EqPopover` (`eqPopoverOpen`)
  6. `DevicesPopover` (`devicesPopoverOpen`)
  7. `NowPlayingOverlay` (inner **Queue** layer only via `__genesisCloseNowPlayingLayer` when `sideMode === "queue"`—not Lyrics—then the overlay itself)
  8. `SettingsView` layers (`__genesisCloseSettingsLayer`: bottom sheet → search → subpage → section)
  9. Navigation history (`historyIndex > 0` → `goBack()`)

---

## 9. Verified Design Rules, Accessibility, i18n & Addon Styling Boundaries

### 9.1 Verified UI Rules & Documented Exceptions
1. **Semantic Tokens First (with known exceptions)**:
   - Core surfaces, text, borders, and controls use `--bg`, `--surface`, `--surface-2`, `--fg`, `--muted`, `--subtle`, `--border`, `--border-strong`, `--accent`, `--accent-fg`, `--danger`.
   - `--hifi` (`oklch(83% 0.16 86)` dark / `oklch(58% 0.15 78)` light) is used exclusively on the `#1` top artist `Crown` icon in `DesktopCollectionView.tsx` and `MobileCollectionView.tsx` (and exported to addons via `THEME_CSS_VAR_KEYS`).
   - Documented non-semantic color exceptions: status pills and badges (`emerald-*`, `amber-*`, `sky-*` in `AddonCatalogView`, `AddonPermissionModal`, `AddonsSection`, `AddonToastHost`, `BatchDownloadButton`, `DevicesDrawer`, `AppPerformanceSection`), `TrackList.tsx` (`text-amber-400`), `StatsView.tsx` / `StatsSyncDialog.tsx` / `StatsTopSection.tsx` / `StatsRecentSection.tsx` (`emerald-*`, `rose-400`, `bg-black/45`, `bg-black/65`, `text-white`), media-over-dark/button overlays (`white/*`, `black/*`, `text-white` in `ImageLightbox`, `ArtistView`, `DesktopCollectionView` `ring-white/10`, `DesktopShell` `text-white`, `TitleBar` `hover:text-white`, `AddonsSection` `bg-black/20` / `text-white`), `text-rose-400` (`HotkeyHudCard`), and 3 isolated `#hex` strings (`#ffffff` color input fallback in `AddonSettingsForm.tsx`, `#000000` canvas probe reset in `FillProgressBackdrop.tsx`, `#f4f4f6` fallback in `sdkBootstrap.ts`).
2. **Typography Scale**:
   - Standard headings and body text use `--text-*` (reactive to `--scale-text`), while compact badges, HUDs, lyrics sync controls, volume percentage labels, and settings section metadata intentionally use `text-[9px]`, `text-[10px]`, `text-[11px]`, `text-[13px]`, and `text-[0.6875rem]`.
3. **Custom Form Controls (with known exceptions)**:
   - Core range sliders use `.genesis-slider` (`appearance: none`); switches use `<button role="switch">` (`SettingsSwitch`); primary selects use `.genesis-select` (with progressive `@supports (appearance: base-select)` animated popover styling). `.genesis-check` is defined in `src/index.css` but currently unused in favor of `SettingsSwitch`.
   - Known exceptions using inline Tailwind controls instead of `.genesis-slider` / `.genesis-select`: `AddonSettingsForm.tsx` (`accent-[var(--accent)]` range + `<select>`), `AddonCreateModal.tsx` (`<select>`), and `LyricsView.tsx` (addon-source `<select>`).

### 9.2 Accessibility & Keyboard Behavior
- **Focus Indicators**: Global `:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }` in `src/index.css`; `<input>` and `<textarea>` suppress default outlines and rely on parent `focus-within:ring-*` containers (`TitleBar.tsx`, `SettingsView.tsx`).
- **ARIA & Keyboard**: Custom scrubbers and faders expose slider semantics according to their interaction model: `WaveTimeline.tsx` and `VolumeControl.tsx` implement `role="slider"`, `tabIndex`, `aria-valuemin`/`max`/`now`, and Arrow keyboard + pointer handlers; `GraphicEqualizer.tsx` band faders implement `role="slider"`, `tabIndex={0}`, and `aria-*` (pointer-only, no `onKeyDown`); and the `PlayerBar.tsx` fill seek strip exposes `role="slider"` and `aria-*` (pointer-only, no `tabIndex` or `onKeyDown`). Modals and sheets use `role="dialog"`, `aria-modal="true"`, and `Escape` key dismissal.
- **Browser Shortcut & Context Menu Lock (`src/App.tsx`)**:
  - Blocks native `contextmenu` everywhere except `<input>` and `<textarea>`.
  - Blocks `F5`, `F12`, `Ctrl/Cmd+R/U/P/S`, and `Ctrl/Cmd+Shift+I/J/C/R`.
  - Maps `Ctrl+Shift+Alt+A` to Emergency Addon Safe Mode (`addonRuntime.triggerEmergencySafeMode()`).

### 9.3 Internationalization (`src/i18n/index.ts`)
- Built on `i18next` + `react-i18next`.
- Official bundled locales in `src/i18n/locales/`: `ru.json` (primary) and `en.json` (the only two locale JSON files currently bundled in the repository).
- Auto-discovers additional community locale JSONs at build/runtime via `import.meta.glob("./locales/*.json")`; `LOCALE_NATIVE_NAMES` predefines display names for 13 additional codes (`uk`, `be`, `kk`, `de`, `fr`, `es`, `it`, `pt`, `pl`, `tr`, `ja`, `ko`, `zh`), though those 13 JSON files are not bundled in the repository yet.
- Syncs `<html lang>` at runtime and pushes localized tray/thumbbar labels to the desktop Tauri backend (`tauriApi.setAppLanguage`).

### 9.4 Addon Styling & Security Boundaries (`src/addons/`)
- **Live Theme Injection (`addonRuntime.ts`, `sdkBootstrap.ts`)**: Injects 17 host CSS variables (`THEME_CSS_VAR_KEYS`: `--bg`, `--surface`, `--surface-2`, `--hover`, `--active`, `--border`, `--border-strong`, `--fg`, `--muted`, `--subtle`, `--accent`, `--accent-rgb`, `--accent-fg`, `--cover-rgb`, `--cover-rgb-2`, `--hifi`, `--danger`) plus `color-scheme` into sandboxed addon iframes (`sandbox="allow-scripts"`), keeping them synchronized via a `MutationObserver` emitting `theme:change`.
- **Host CSS Sanitization (`src/addons/cssSanitizer.ts`)**: `sanitizeAddonCss` strips `@import`, `expression()`, `-moz-binding`, and `behavior`, blocks `javascript:` / `vbscript:` / `data:text/html`, and restricts `url(...)` to Yandex avatar hosts (`avatars.yandex.net`, `avatars.mds.yandex.net`, `music-avatars.music.yandex.net`, `*.music.yandex.net`, `avatars.yandex.ru`) or manifest-approved domains unless `network.any` is granted.
- **Custom SVG Sanitization (`src/addons/icons.tsx`)**: `sanitizeAddonSvg` strips `<script>`, `<foreignObject>`, `<iframe>`, inline `on*` event handlers, external `href`/`xlink:href`, and `javascript:`, and normalizes root `<svg>` `width`/`height` to `100%`.
