export type ShareCardAspect = "story" | "square";

declare global {
  interface Window {
    AndroidShare?: {
      isSupported?: () => boolean;
      sharePng?: (base64Data: string, fileName: string, title: string) => boolean;
      savePng?: (base64Data: string, fileName: string) => boolean;
    };
  }
}

export function getShareCardDimensions(aspect: ShareCardAspect): {
  width: number;
  height: number;
} {
  return aspect === "story"
    ? { width: 1080, height: 1920 }
    : { width: 1080, height: 1080 };
}

export function isAndroidShareAvailable(): boolean {
  try {
    return Boolean(window.AndroidShare?.isSupported?.());
  } catch {
    return false;
  }
}

export function canNativeSharePng(): boolean {
  if (isAndroidShareAvailable() && typeof window.AndroidShare?.sharePng === "function") {
    return true;
  }
  return typeof navigator !== "undefined" && typeof navigator.share === "function";
}

export function canCopyPngToClipboard(): boolean {
  if (isAndroidShareAvailable()) return false;
  return (
    typeof navigator !== "undefined" &&
    typeof navigator.clipboard?.write === "function" &&
    typeof ClipboardItem !== "undefined"
  );
}

export function sanitizePngFileName(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-_.]+|[-_.]+$/g, "");
  const base = cleaned || "genesis-card";
  return base.endsWith(".png") ? base : `${base}.png`;
}

export async function loadCanvasImage(
  url: string | null | undefined,
  timeoutMs = 4000,
): Promise<HTMLImageElement | null> {
  if (!url) return null;
  return new Promise((resolve) => {
    let settled = false;
    const finish = (img: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(img);
    };

    const timer = window.setTimeout(() => finish(null), timeoutMs);
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => finish(img);
    img.onerror = () => finish(null);
    img.src = url;
  });
}

export function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
): void {
  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, radius);
  ctx.clip();

  const imgRatio = img.naturalWidth > 0 && img.naturalHeight > 0
    ? img.naturalWidth / img.naturalHeight
    : 1;
  const boxRatio = w / h;

  let sx = 0;
  let sy = 0;
  let sw = img.naturalWidth || img.width;
  let sh = img.naturalHeight || img.height;

  if (imgRatio > boxRatio) {
    sw = sh * boxRatio;
    sx = ((img.naturalWidth || img.width) - sw) / 2;
  } else if (imgRatio < boxRatio) {
    sh = sw / boxRatio;
    sy = ((img.naturalHeight || img.height) - sh) / 2;
  }

  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  ctx.restore();
}

export function drawCoverPlaceholder(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  label: string,
  primary: [number, number, number],
  secondary: [number, number, number],
): void {
  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, radius);
  const grad = ctx.createLinearGradient(x, y, x + w, y + h);
  grad.addColorStop(0, `rgba(${primary[0]}, ${primary[1]}, ${primary[2]}, 0.85)`);
  grad.addColorStop(1, `rgba(${secondary[0]}, ${secondary[1]}, ${secondary[2]}, 0.9)`);
  ctx.fillStyle = grad;
  ctx.fill();

  const initial = (label.trim()[0] || "♪").toUpperCase();
  ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
  ctx.font = `800 ${Math.round(Math.min(w, h) * 0.42)}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(initial, x + w / 2, y + h / 2 + 2);
  ctx.restore();
}

export function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const words = clean.split(" ");
  const lines: string[] = [];
  let current = "";

  const truncateLine = (line: string): string => {
    let out = line;
    while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
      out = out.slice(0, -1).trimEnd();
    }
    return `${out}…`;
  };

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
      continue;
    }

    if (!current) {
      // Single long word: hard-wrap across characters
      let chunk = "";
      for (const ch of word) {
        if (ctx.measureText(chunk + ch).width <= maxWidth) {
          chunk += ch;
        } else {
          if (lines.length + 1 >= maxLines) {
            lines.push(truncateLine(chunk));
            return lines;
          }
          lines.push(chunk);
          chunk = ch;
        }
      }
      current = chunk;
      continue;
    }

    if (lines.length + 1 >= maxLines) {
      lines.push(truncateLine(current));
      return lines;
    }
    lines.push(current);
    current = word;
  }

  if (current) {
    if (lines.length >= maxLines) {
      lines[maxLines - 1] = truncateLine(lines[maxLines - 1]);
    } else {
      lines.push(current);
    }
  }

  return lines;
}

export function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Canvas PNG encoding failed"));
      },
      "image/png",
      1,
    );
  });
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === "string") {
        const idx = reader.result.indexOf("base64,");
        resolve(idx >= 0 ? reader.result.slice(idx + 7) : reader.result);
      } else {
        reject(new Error("Failed to encode blob"));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error("FileReader failed"));
    reader.readAsDataURL(blob);
  });
}

export async function exportPngCard(
  canvas: HTMLCanvasElement,
  fileName: string,
  mode: "download" | "copy" | "share",
  shareTitle = "Yandex Music Genesis",
): Promise<{ ok: boolean; kind: "saved" | "copied" | "shared" | "failed" }> {
  const safeName = sanitizePngFileName(fileName);

  try {
    if (mode === "share") {
      if (isAndroidShareAvailable() && window.AndroidShare?.sharePng) {
        const blob = await canvasToBlob(canvas);
        const base64 = await blobToBase64(blob);
        const ok = window.AndroidShare.sharePng(base64, safeName, shareTitle);
        return { ok, kind: ok ? "shared" : "failed" };
      }

      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        const blob = await canvasToBlob(canvas);
        const file = new File([blob], safeName, { type: "image/png" });
        const canShareFiles =
          typeof navigator.canShare !== "function" ||
          navigator.canShare({ files: [file] });
        if (canShareFiles) {
          await navigator.share({
            files: [file],
            title: shareTitle,
          });
          return { ok: true, kind: "shared" };
        }
      }

      // Fallback to download when native share is unavailable
      return exportPngCard(canvas, safeName, "download", shareTitle);
    }

    if (mode === "copy") {
      if (!canCopyPngToClipboard()) {
        return { ok: false, kind: "failed" };
      }
      const blob = await canvasToBlob(canvas);
      await navigator.clipboard.write([
        new ClipboardItem({ "image/png": blob }),
      ]);
      return { ok: true, kind: "copied" };
    }

    // Download / save to gallery
    if (isAndroidShareAvailable() && window.AndroidShare?.savePng) {
      const blob = await canvasToBlob(canvas);
      const base64 = await blobToBase64(blob);
      const ok = window.AndroidShare.savePng(base64, safeName);
      return { ok, kind: ok ? "saved" : "failed" };
    }

    const blob = await canvasToBlob(canvas);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = safeName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    return { ok: true, kind: "saved" };
  } catch {
    return { ok: false, kind: "failed" };
  }
}
