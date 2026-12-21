import type {
  IconColorMode,
  IconEntry,
  IconRenderMode,
  IconSection,
  IconsManifest,
  IconWeight,
  ResolvedIconSpec,
} from "./types.ts";

const WEIGHT_FALLBACK_ORDER: readonly IconWeight[] = [
  "regular",
  "bold",
  "fill",
  "duotone",
  "light",
  "thin",
];

/**
 * Normalize an icon path from `icons.json` into a browser-loadable URL.
 * Relative paths are resolved against `/icons/`.
 */
export function normalizeIconUrl(rawPath: string): string {
  const trimmed = rawPath.trim();
  if (
    trimmed.startsWith("/") ||
    trimmed.startsWith("http://") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("data:") ||
    trimmed.startsWith("blob:")
  ) {
    return trimmed;
  }
  const clean = trimmed.replace(/^\.?\//, "");
  return `/icons/${clean}`;
}

/**
 * Decide whether an icon renders as a tinted CSS mask (`currentColor`)
 * or as an original-color `<img>`.
 */
export function inferRenderMode(
  url: string,
  colorMode: IconColorMode = "auto"
): IconRenderMode {
  if (colorMode === "tint" || colorMode === "original") {
    return colorMode;
  }
  const lower = url.toLowerCase();
  if (lower.startsWith("data:image/svg+xml")) {
    return "tint";
  }
  const withoutQuery = lower.split(/[?#]/)[0];
  return withoutQuery.endsWith(".svg") ? "tint" : "original";
}

function pickPathFromEntry(
  entry: IconEntry,
  weight: IconWeight
): string | null {
  if (typeof entry === "string") {
    return entry.trim() || null;
  }
  if (!entry || typeof entry !== "object") {
    return null;
  }

  const fromVariant = entry.variants?.[weight] ?? entry[weight];
  if (typeof fromVariant === "string" && fromVariant.trim()) {
    return fromVariant.trim();
  }

  if (typeof entry.default === "string" && entry.default.trim()) {
    return entry.default.trim();
  }

  for (const fallbackWeight of WEIGHT_FALLBACK_ORDER) {
    const candidate = entry.variants?.[fallbackWeight] ?? entry[fallbackWeight];
    if (typeof candidate === "string" && candidate.trim()) {
      return candidate.trim();
    }
  }

  return null;
}

function resolveEntry(
  entry: IconEntry,
  weight: IconWeight
): ResolvedIconSpec | null {
  const rawPath = pickPathFromEntry(entry, weight);
  if (!rawPath) return null;

  const url = normalizeIconUrl(rawPath);
  const colorMode: IconColorMode =
    typeof entry === "object" && entry?.colorMode ? entry.colorMode : "auto";
  const scale =
    typeof entry === "object" &&
    typeof entry?.scale === "number" &&
    Number.isFinite(entry.scale) &&
    entry.scale > 0
      ? entry.scale
      : 1;

  return {
    url,
    renderMode: inferRenderMode(url, colorMode),
    scale,
  };
}

/**
 * Resolve a UI or custom icon entry from the manifest.
 */
export function resolveIconSpec(
  manifest: IconsManifest,
  name: string,
  weight: IconWeight = "regular",
  section?: IconSection
): ResolvedIconSpec | null {
  const lookupOrder: readonly IconSection[] = section
    ? [section]
    : ["ui", "custom"];

  for (const sec of lookupOrder) {
    const map = manifest[sec];
    if (!map) continue;
    const entry = map[name];
    if (!entry) continue;
    const resolved = resolveEntry(entry, weight);
    if (resolved) return resolved;
  }

  return null;
}

/**
 * Resolve a Yandex Music Wave station icon.
 * Explicit overrides in `manifest.stations[stationId]` always take precedence
 * over the backend-cached `fallbackUrl`.
 */
export function resolveStationIconSpec(
  manifest: IconsManifest,
  stationId: string,
  fallbackUrl?: string | null
): ResolvedIconSpec | null {
  const override = manifest.stations?.[stationId];
  if (override && !stationId.startsWith("_")) {
    const resolved = resolveEntry(override, "regular");
    if (resolved) return resolved;
  }

  const cleanFallback = fallbackUrl?.trim();
  if (!cleanFallback) return null;

  return {
    url: normalizeIconUrl(cleanFallback),
    renderMode: "original",
    scale: 1,
  };
}
