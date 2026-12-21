import type { CoverPalette } from "../../utils/coverPalette";
import {
  drawCoverImage,
  drawCoverPlaceholder,
  drawRoundedRect,
  getShareCardDimensions,
  loadCanvasImage,
  wrapCanvasText,
  type ShareCardAspect,
} from "../../utils/shareImage";

export type QuoteCardTheme = "cover" | "obsidian" | "light" | "neon";

export interface QuoteCardOptions {
  lines: string[];
  title: string;
  artist: string;
  coverUrl: string | null;
  aspect: ShareCardAspect;
  theme: QuoteCardTheme;
  palette: CoverPalette | null;
  watermark?: string;
}

const DEFAULT_PRIMARY: [number, number, number] = [124, 58, 237];
const DEFAULT_SECONDARY: [number, number, number] = [236, 72, 153];

export async function renderQuoteCardCanvas(
  options: QuoteCardOptions,
): Promise<HTMLCanvasElement> {
  const {
    lines,
    title,
    artist,
    coverUrl,
    aspect,
    theme,
    palette,
    watermark = "Genesis",
  } = options;
  const { width, height } = getShareCardDimensions(aspect);
  const isStory = aspect === "story";

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const primary = palette?.primary ?? DEFAULT_PRIMARY;
  const secondary = palette?.secondary ?? DEFAULT_SECONDARY;
  const coverImg = await loadCanvasImage(coverUrl, 3500);

  const isLight = theme === "light";
  const textColor = isLight ? "#14161a" : "#ffffff";
  const subTextColor = isLight ? "rgba(20, 22, 26, 0.66)" : "rgba(255, 255, 255, 0.72)";
  const quoteMarkColor = isLight
    ? `rgba(${primary[0]}, ${primary[1]}, ${primary[2]}, 0.35)`
    : "rgba(255, 255, 255, 0.22)";
  const dividerColor = isLight ? "rgba(20, 22, 26, 0.12)" : "rgba(255, 255, 255, 0.14)";

  // Draw theme background
  if (theme === "obsidian") {
    ctx.fillStyle = "#0b0d12";
    ctx.fillRect(0, 0, width, height);

    const g1 = ctx.createRadialGradient(width * 0.2, height * 0.15, 0, width * 0.2, height * 0.15, width * 0.85);
    g1.addColorStop(0, `rgba(${primary[0]}, ${primary[1]}, ${primary[2]}, 0.28)`);
    g1.addColorStop(1, "rgba(11, 13, 18, 0)");
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, width, height);
  } else if (theme === "light") {
    ctx.fillStyle = "#f5f3ef";
    ctx.fillRect(0, 0, width, height);

    const g1 = ctx.createRadialGradient(width * 0.85, height * 0.12, 0, width * 0.85, height * 0.12, width * 0.75);
    g1.addColorStop(0, `rgba(${primary[0]}, ${primary[1]}, ${primary[2]}, 0.14)`);
    g1.addColorStop(1, "rgba(245, 243, 239, 0)");
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, width, height);
  } else if (theme === "neon") {
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, `rgb(${Math.round(primary[0] * 0.85)}, ${Math.round(primary[1] * 0.85)}, ${Math.round(primary[2] * 0.85)})`);
    grad.addColorStop(1, `rgb(${Math.round(secondary[0] * 0.75)}, ${Math.round(secondary[1] * 0.75)}, ${Math.round(secondary[2] * 0.75)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    const darken = ctx.createLinearGradient(0, 0, 0, height);
    darken.addColorStop(0, "rgba(0,0,0,0.12)");
    darken.addColorStop(1, "rgba(0,0,0,0.34)");
    ctx.fillStyle = darken;
    ctx.fillRect(0, 0, width, height);
  } else {
    // "cover" theme: rich palette backdrop + subtle cover texture vignette
    ctx.fillStyle = "#101218";
    ctx.fillRect(0, 0, width, height);

    if (coverImg) {
      ctx.save();
      ctx.globalAlpha = 0.28;
      drawCoverImage(ctx, coverImg, -40, -40, width + 80, height + 80, 0);
      ctx.restore();
    }

    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, `rgba(${primary[0]}, ${primary[1]}, ${primary[2]}, 0.62)`);
    grad.addColorStop(0.55, "rgba(12, 14, 20, 0.72)");
    grad.addColorStop(1, `rgba(${secondary[0]}, ${secondary[1]}, ${secondary[2]}, 0.56)`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  }

  // Outer card frame padding
  const padX = isStory ? 92 : 84;
  const padY = isStory ? 128 : 82;
  const contentW = width - padX * 2;

  // Footer dimensions
  const coverSize = isStory ? 116 : 96;
  const footerTop = height - padY - coverSize;

  // Subtle decorative card border
  ctx.save();
  drawRoundedRect(ctx, 36, 36, width - 72, height - 72, 40);
  ctx.strokeStyle = isLight ? "rgba(20, 22, 26, 0.08)" : "rgba(255, 255, 255, 0.1)";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  // Opening quote mark
  ctx.save();
  ctx.fillStyle = quoteMarkColor;
  ctx.font = `900 ${isStory ? 168 : 132}px Georgia, serif`;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText("“", padX - 10, padY - (isStory ? 28 : 22));
  ctx.restore();

  // Auto-scale lyric font based on total chars and number of lines
  const cleanLines = lines.map((l) => l.trim()).filter(Boolean);
  const displayLines = cleanLines.length > 0 ? cleanLines : ["…"];
  const totalChars = displayLines.reduce((sum, l) => sum + l.length, 0);

  const areaTop = padY + (isStory ? 120 : 88);
  const areaBottom = footerTop - (isStory ? 72 : 52);
  const areaHeight = Math.max(220, areaBottom - areaTop);

  let fontSize = isStory ? 72 : 60;
  if (displayLines.length >= 5 || totalChars > 190) fontSize = isStory ? 48 : 40;
  else if (displayLines.length >= 4 || totalChars > 130) fontSize = isStory ? 56 : 46;
  else if (displayLines.length >= 3 || totalChars > 85) fontSize = isStory ? 64 : 52;

  const minFont = 30;
  let wrappedParagraphs: string[][] = [];
  let lineHeight = fontSize * 1.24;
  let totalTextHeight = 0;

  while (fontSize >= minFont) {
    ctx.font = `800 ${fontSize}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    lineHeight = fontSize * 1.24;
    wrappedParagraphs = displayLines.map((ln) => wrapCanvasText(ctx, ln, contentW, 4));
    const lineCount = wrappedParagraphs.reduce((sum, p) => sum + p.length, 0);
    const gapCount = Math.max(0, wrappedParagraphs.length - 1);
    totalTextHeight = lineCount * lineHeight + gapCount * (fontSize * 0.28);
    if (totalTextHeight <= areaHeight) break;
    fontSize -= 3;
  }

  let cursorY = areaTop + Math.max(0, (areaHeight - totalTextHeight) / 2);
  ctx.save();
  ctx.fillStyle = textColor;
  ctx.font = `800 ${fontSize}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  if (!isLight) {
    ctx.shadowColor = "rgba(0,0,0,0.28)";
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 4;
  }

  for (let pi = 0; pi < wrappedParagraphs.length; pi++) {
    const para = wrappedParagraphs[pi];
    for (const line of para) {
      ctx.fillText(line, padX, cursorY);
      cursorY += lineHeight;
    }
    if (pi < wrappedParagraphs.length - 1) {
      cursorY += fontSize * 0.28;
    }
  }
  ctx.restore();

  // Divider above track bar
  ctx.save();
  ctx.strokeStyle = dividerColor;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(padX, footerTop - (isStory ? 36 : 26));
  ctx.lineTo(width - padX, footerTop - (isStory ? 36 : 26));
  ctx.stroke();
  ctx.restore();

  // Track bar: cover art + title/artist + watermark
  if (coverImg) {
    drawCoverImage(ctx, coverImg, padX, footerTop, coverSize, coverSize, 20);
  } else {
    drawCoverPlaceholder(
      ctx,
      padX,
      footerTop,
      coverSize,
      coverSize,
      20,
      title,
      primary,
      secondary,
    );
  }

  const infoX = padX + coverSize + 28;
  const maxInfoW = width - padX - infoX - 150;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = textColor;
  ctx.font = `800 ${isStory ? 34 : 30}px system-ui, -apple-system, sans-serif`;
  ctx.fillText(
    wrapCanvasText(ctx, title, maxInfoW, 1)[0] ?? title,
    infoX,
    footerTop + (isStory ? 18 : 12),
  );

  ctx.fillStyle = subTextColor;
  ctx.font = `600 ${isStory ? 26 : 23}px system-ui, -apple-system, sans-serif`;
  ctx.fillText(
    wrapCanvasText(ctx, artist, maxInfoW, 1)[0] ?? artist,
    infoX,
    footerTop + (isStory ? 62 : 50),
  );

  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  ctx.fillStyle = subTextColor;
  ctx.font = `800 ${isStory ? 24 : 21}px system-ui, -apple-system, sans-serif`;
  ctx.fillText(watermark.toUpperCase(), width - padX, footerTop + coverSize / 2);

  return canvas;
}
