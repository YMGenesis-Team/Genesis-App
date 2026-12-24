import type { LyricAnnotation } from "../api/tauriApi";

export function normalizeLyricLine(input: string): string {
  return input
    .toLowerCase()
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Maps each lyric line index (0-based) to matching provider annotations.
 */
export function matchAnnotationsToLines(
  lines: string[],
  annotations: LyricAnnotation[],
): Map<number, LyricAnnotation[]> {
  const result = new Map<number, LyricAnnotation[]>();
  if (!lines.length || !annotations.length) return result;

  const normLines = lines.map(normalizeLyricLine);

  for (const ann of annotations) {
    const fragLines = ann.fragment
      .split(/\r?\n/)
      .map(normalizeLyricLine)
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
        if (!existing.some((x) => x.id === ann.id)) existing.push(ann);
      } else {
        result.set(i, [ann]);
      }
      matchedAny = true;
    }

    if (!matchedAny) {
      const collapsed = normalizeLyricLine(ann.fragment);
      if (collapsed.length >= 6) {
        for (let i = 0; i < normLines.length; i++) {
          const line = normLines[i];
          if (line.length >= 6 && (collapsed.includes(line) || line.includes(collapsed))) {
            const existing = result.get(i);
            if (existing) {
              if (!existing.some((x) => x.id === ann.id)) existing.push(ann);
            } else {
              result.set(i, [ann]);
            }
          }
        }
      }
    }
  }

  return result;
}
