export type LyricsProviderId = "better_lyrics" | "lrcmux" | "lrclib" | "yandex";

export interface LyricsProviderConfig {
  id: LyricsProviderId;
  enabled: boolean;
}

export const DEFAULT_LYRICS_PROVIDERS: LyricsProviderConfig[] = [
  { id: "better_lyrics", enabled: true },
  { id: "lrcmux", enabled: true },
  { id: "lrclib", enabled: true },
  { id: "yandex", enabled: true },
];

export const VALID_LYRICS_PROVIDERS: ReadonlySet<LyricsProviderId> = new Set<LyricsProviderId>([
  "better_lyrics",
  "lrcmux",
  "lrclib",
  "yandex",
]);

export function normalizeLyricsProviders(raw: unknown): LyricsProviderConfig[] {
  const seen = new Set<LyricsProviderId>();
  const result: LyricsProviderConfig[] = [];

  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (!item || typeof item !== "object") continue;
      const entry = item as Record<string, unknown>;
      if (typeof entry.id !== "string") continue;
      const id = entry.id as LyricsProviderId;
      if (!VALID_LYRICS_PROVIDERS.has(id) || seen.has(id)) continue;
      seen.add(id);
      result.push({
        id,
        enabled: Boolean(entry.enabled),
      });
    }
  }

  for (const def of DEFAULT_LYRICS_PROVIDERS) {
    if (!seen.has(def.id)) {
      seen.add(def.id);
      result.push({ id: def.id, enabled: def.enabled });
    }
  }

  if (result.length > 0 && !result.some((p) => p.enabled)) {
    result[0].enabled = true;
  }

  return result;
}
