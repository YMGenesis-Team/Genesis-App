# DESIGN.md — Yandex Music Genesis (Tidal+ Editorial Dark & 3D Acoustic Stage)

## Direction
- **Aesthetic**: Tidal-grade hi-fi editorial dark — deep obsidian-graphite canvas, crisp layered surfaces, generous spatial breathing room, bold display typography, and zero SaaS card clutter.
- **3D Craft**: Full-bleed WebGL acoustic sculptures rendered with Three.js (`NeutralToneMapping`, MSAA antialiasing, dark studio PMREM HDR LED-strip reflections, real-time Web Audio `AnalyserNode` FFT reactivity):
  - **Home Hero Stage**: Edge-to-edge 3D *Acoustic Wave Sculpture* (organic vertex-displaced metallic-obsidian core + brushed-titanium orbital rings + subtle Hi-Fi gold rim shimmer) breathing on the right of the hero while bold display typography and the single "Включить волну" CTA sit cleanly on the left.
  - **Now Playing Fullscreen Stage**: Interactive 3D *Floating Vinyl & Album Turntable* — real album cover mapped onto a beveled 3D sleeve/disc with studio reflections, slow spin while playing, subtle pointer parallax, and zero mid-air clipping.

## Tokens (OKLCH)
All semantic tokens live in `src/index.css` under `:root` and `@theme inline`:
- `--bg`: `oklch(11.5% 0.006 265)` (deep obsidian-graphite canvas, never pure `#000`)
- `--surface`: `oklch(15% 0.008 265)` (sidebar, player bar, titlebar)
- `--surface-2`: `oklch(19% 0.01 265)` (elevated hover/card surfaces)
- `--fg`: `oklch(96% 0.004 265)` (high-contrast primary text)
- `--muted`: `oklch(67% 0.012 265)` (secondary text, ≥ 4.5:1 AA on `--bg` and `--surface`)
- `--border`: `oklch(26% 0.01 265 / 0.55)` (crisp hairline separators)
- `--accent`: `oklch(96% 0.004 265)` (Tidal neutral resting state; dynamically adapts to track cover color in `dynamic` mode and smoothly returns to resting state on startup or after 30s pause)
- `--hifi`: `oklch(83% 0.16 86)` (Tidal Hi-Fi gold reserved exclusively for FLAC/MAX quality badges)

## Typography
- **Display**: `Unbounded` (Cyrillic-native geometric display, tight negative tracking `-0.03em`, line-height `1.08`, `text-wrap: balance`)
- **Body / UI**: `Manrope` (crisp Cyrillic neo-grotesque, tabular numbers for track durations and frequencies)
- **Mono**: `JetBrains Mono` (diagnostics, codec specs, timestamps)

## Rules
- No raw `#hex` or arbitrary `px` font sizes inside UI components; use semantic tokens only.
- No unstyled native OS checkboxes or range sliders (`appearance: none` with semantic token styling).
- Full-bleed 3D stages only (`absolute inset-0` across the hero/overlay), never boxed in bordered sub-cards.
- Every interactive control has clear hover, active, and `focus-visible` states.
