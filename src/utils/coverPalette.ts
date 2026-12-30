import {
  DEFAULT_DEVELOPER_CONFIG,
  type CoverPaletteConfig,
} from "./developerConfig";

/**
 * Extracts a 2-color vibrant palette (primary + secondary RGB) directly from a track cover image.
 * Falls back gracefully to null if CORS blocks canvas readback.
 */
export interface CoverPalette {
  primary: [number, number, number];
  secondary: [number, number, number];
}

const cache = new Map<string, CoverPalette | null>();

export function clearCoverPaletteCache(): void {
  cache.clear();
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h / 6, s, l];
}

function colorDist(a: [number, number, number], b: [number, number, number]): number {
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

export async function extractCoverPalette(
  coverUrl: string | null | undefined,
  options?: CoverPaletteConfig,
): Promise<CoverPalette | null> {
  if (!coverUrl) return null;
  const cfg = options ?? DEFAULT_DEVELOPER_CONFIG.coverPalette;
  if (cache.has(coverUrl)) return cache.get(coverUrl) ?? null;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const size = 24;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) {
          cache.set(coverUrl, null);
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const data = ctx.getImageData(0, 0, size, size).data;

        const qStep = Math.max(4, cfg.quantStep);
        const buckets = new Map<
          string,
          { r: number; g: number; b: number; count: number; score: number }
        >();

        for (let i = 0; i < data.length; i += 4) {
          const a = data[i + 3];
          if (a < 180) continue;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const [, s, l] = rgbToHsl(r, g, b);
          if (l < cfg.minLightness || l > cfg.maxLightness) continue;
          if (s < cfg.minSaturation) continue;

          const qr = Math.round(r / qStep);
          const qg = Math.round(g / qStep);
          const qb = Math.round(b / qStep);
          const key = `${qr},${qg},${qb}`;

          const lightnessFactor = Math.max(
            0.05,
            1 - Math.abs(l - cfg.targetLightness) * cfg.lightnessPenalty,
          );
          const vibrancy = (0.3 + s * cfg.satWeight) * lightnessFactor;
          const cur = buckets.get(key);
          if (cur) {
            cur.r += r;
            cur.g += g;
            cur.b += b;
            cur.count += 1;
            cur.score += vibrancy;
          } else {
            buckets.set(key, { r, g, b, count: 1, score: vibrancy });
          }
        }

        const ranked = Array.from(buckets.values())
          .map((bk) => ({
            rgb: [
              Math.round(bk.r / bk.count),
              Math.round(bk.g / bk.count),
              Math.round(bk.b / bk.count),
            ] as [number, number, number],
            score: bk.score * Math.sqrt(bk.count),
          }))
          .sort((a, b) => b.score - a.score);

        if (ranked.length === 0) {
          cache.set(coverUrl, null);
          resolve(null);
          return;
        }

        const primary = ranked[0].rgb;
        const secondary =
          ranked.find((c) => colorDist(c.rgb, primary) > cfg.secondaryMinDist)?.rgb ??
          ranked[Math.min(1, ranked.length - 1)].rgb;

        const palette: CoverPalette = { primary, secondary };
        cache.set(coverUrl, palette);
        resolve(palette);
      } catch {
        cache.set(coverUrl, null);
        resolve(null);
      }
    };
    img.onerror = () => {
      cache.set(coverUrl, null);
      resolve(null);
    };
    img.src = coverUrl;
  });
}
