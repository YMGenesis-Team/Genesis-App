import type { GeniusReferent } from "../api/tauriApi";

export function normalizeGeniusLine(input: string): string {
  return input
    .toLowerCase()
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Maps each lyric line index (0-based) to matching Genius referents/annotations.
 * Handles multi-line annotation fragments, punctuation differences, and case differences.
 */
export function matchReferentsToLines(
  lines: string[],
  referents: GeniusReferent[],
): Map<number, GeniusReferent[]> {
  const result = new Map<number, GeniusReferent[]>();
  if (!lines.length || !referents.length) return result;

  const normLines = lines.map(normalizeGeniusLine);

  for (const ref of referents) {
    const fragLines = ref.fragment
      .split(/\r?\n/)
      .map(normalizeGeniusLine)
      .filter((l) => l.length >= 3);
    if (!fragLines.length) continue;

    let matchedAny = false;
    for (let i = 0; i < normLines.length; i++) {
      const line = normLines[i];
      if (line.length < 3) continue;

      const isMatch = fragLines.some(
        (fl) =>
          line === fl ||
          (fl.length >= 6 && line.includes(fl)) ||
          (line.length >= 6 && fl.includes(line)),
      );
      if (!isMatch) continue;

      const existing = result.get(i);
      if (existing) {
        if (!existing.some((r) => r.id === ref.id)) {
          existing.push(ref);
        }
      } else {
        result.set(i, [ref]);
      }
      matchedAny = true;
    }

    // Fallback: match the collapsed full fragment against a single line
    if (!matchedAny) {
      const collapsed = normalizeGeniusLine(ref.fragment);
      if (collapsed.length >= 6) {
        for (let i = 0; i < normLines.length; i++) {
          const line = normLines[i];
          if (line.length >= 6 && (collapsed.includes(line) || line.includes(collapsed))) {
            const existing = result.get(i);
            if (existing) {
              if (!existing.some((r) => r.id === ref.id)) existing.push(ref);
            } else {
              result.set(i, [ref]);
            }
          }
        }
      }
    }
  }

  return result;
}

export function formatGeniusCount(n?: number | null): string {
  if (n === undefined || n === null || !Number.isFinite(n)) return "";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n >= 10_000 ? 0 : 1)}K`;
  return String(Math.round(n));
}

export function getGeniusRelationshipLabel(
  relType: string,
  locale: "ru" | "en" = "ru",
): string {
  const ru: Record<string, string> = {
    samples: "Сэмплы",
    sampled_in: "Сэмплируется в",
    interpolates: "Интерполяции",
    interpolated_by: "Интерполируется в",
    cover_of: "Кавер на",
    covered_by: "Каверы",
    remix_of: "Ремикс на",
    remixed_by: "Ремиксы",
    live_version_of: "Live-версия",
    performed_live_as: "Исполнялась вживую как",
    translation_of: "Перевод",
    translations: "Переводы",
  };
  const en: Record<string, string> = {
    samples: "Samples",
    sampled_in: "Sampled in",
    interpolates: "Interpolates",
    interpolated_by: "Interpolated by",
    cover_of: "Cover of",
    covered_by: "Covered by",
    remix_of: "Remix of",
    remixed_by: "Remixed by",
    live_version_of: "Live version of",
    performed_live_as: "Performed live as",
    translation_of: "Translation of",
    translations: "Translations",
  };
  const dict = locale === "en" ? en : ru;
  return dict[relType] ?? relType.replace(/_/g, " ");
}
