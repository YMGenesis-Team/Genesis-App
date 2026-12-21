import type { ListeningStats, StatHourBucket } from "../../api/tauriApi";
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
import { formatDurationLong } from "./statsUtils";

export type ListenerArchetypeId = "night" | "morning" | "day" | "evening";

export interface ListenerArchetype {
  id: ListenerArchetypeId;
  peakHour: number;
  peakSeconds: number;
}

export function computeListenerArchetype(
  hourlyActivity: StatHourBucket[],
): ListenerArchetype {
  let peakHour = 19;
  let peakSeconds = -1;
  for (const bucket of hourlyActivity) {
    if (bucket.seconds > peakSeconds) {
      peakSeconds = bucket.seconds;
      peakHour = bucket.hour;
    }
  }
  const safeHour = ((peakHour % 24) + 24) % 24;
  let id: ListenerArchetypeId = "evening";
  if (safeHour >= 22 || safeHour < 5) id = "night";
  else if (safeHour >= 5 && safeHour < 11) id = "morning";
  else if (safeHour >= 11 && safeHour < 17) id = "day";
  else id = "evening";

  return {
    id,
    peakHour: safeHour,
    peakSeconds: Math.max(0, peakSeconds),
  };
}

export interface WrappedPosterLabels {
  eyebrow: string;
  totalTime: string;
  plays: string;
  activeDays: string;
  topTracks: string;
  topArtists: string;
  streak: string;
  peakHour: string;
  archetype: string;
  watermark: string;
  daysSuffix: string;
}

export interface WrappedCardInput {
  stats: ListeningStats;
  periodLabel: string;
  aspect: ShareCardAspect;
  palette: CoverPalette | null;
  archetypeTitle: string;
  peakHourLabel: string;
  labels: WrappedPosterLabels;
}

const DEFAULT_PRIMARY: [number, number, number] = [124, 58, 237];
const DEFAULT_SECONDARY: [number, number, number] = [236, 72, 153];

export async function renderWrappedCardCanvas(
  input: WrappedCardInput,
): Promise<HTMLCanvasElement> {
  const { stats, periodLabel, aspect, palette, archetypeTitle, peakHourLabel, labels } =
    input;
  const { width, height } = getShareCardDimensions(aspect);
  const isStory = aspect === "story";

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const primary = palette?.primary ?? DEFAULT_PRIMARY;
  const secondary = palette?.secondary ?? DEFAULT_SECONDARY;

  // Background base
  ctx.fillStyle = "#090a0f";
  ctx.fillRect(0, 0, width, height);

  // Soft radial glows
  const g1 = ctx.createRadialGradient(
    width * 0.16,
    height * 0.14,
    0,
    width * 0.16,
    height * 0.14,
    width * 0.9,
  );
  g1.addColorStop(0, `rgba(${primary[0]}, ${primary[1]}, ${primary[2]}, 0.55)`);
  g1.addColorStop(1, "rgba(9, 10, 15, 0)");
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, width, height);

  const g2 = ctx.createRadialGradient(
    width * 0.88,
    height * 0.78,
    0,
    width * 0.88,
    height * 0.78,
    width * 0.82,
  );
  g2.addColorStop(0, `rgba(${secondary[0]}, ${secondary[1]}, ${secondary[2]}, 0.42)`);
  g2.addColorStop(1, "rgba(9, 10, 15, 0)");
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, width, height);

  // Subtle top vignette
  const sheen = ctx.createLinearGradient(0, 0, 0, height);
  sheen.addColorStop(0, "rgba(255,255,255,0.03)");
  sheen.addColorStop(0.5, "rgba(9,10,15,0.08)");
  sheen.addColorStop(1, "rgba(9,10,15,0.58)");
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, width, height);

  // Load cover images in parallel (up to 5 top tracks)
  const topTracks = stats.topTracks.slice(0, 5);
  const topArtists = stats.topArtists.slice(0, 5);
  const coverImages = await Promise.all(
    topTracks.map((tr) => loadCanvasImage(tr.coverUrl, 3500)),
  );

  const padX = isStory ? 76 : 64;
  const contentW = width - padX * 2;
  let y = isStory ? 96 : 64;

  // Header: eyebrow + period pill
  ctx.save();
  ctx.fillStyle = "rgba(255,255,255,0.92)";
  ctx.font = `800 ${isStory ? 28 : 23}px system-ui, -apple-system, sans-serif`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText(labels.eyebrow.toUpperCase(), padX, y + 20);

  ctx.font = `700 ${isStory ? 24 : 20}px system-ui, -apple-system, sans-serif`;
  const pillText = periodLabel.length > 28 ? `${periodLabel.slice(0, 27)}…` : periodLabel;
  const pillTextW = ctx.measureText(pillText).width;
  const pillW = pillTextW + 38;
  const pillH = isStory ? 48 : 42;
  const pillX = width - padX - pillW;
  drawRoundedRect(ctx, pillX, y + 20 - pillH / 2, pillW, pillH, pillH / 2);
  ctx.fillStyle = "rgba(255,255,255,0.12)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.22)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = "rgba(255,255,255,0.94)";
  ctx.textAlign = "center";
  ctx.fillText(pillText, pillX + pillW / 2, y + 20 + 1);
  ctx.restore();

  y += isStory ? 96 : 74;

  // Hero #1 Track + Summary stats
  const heroTrack = topTracks[0] ?? null;
  const heroCardH = isStory ? 290 : 216;
  ctx.save();
  drawRoundedRect(ctx, padX, y, contentW, heroCardH, 34);
  ctx.fillStyle = "rgba(255,255,255,0.06)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.12)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();

  const coverSize = isStory ? 226 : 164;
  const coverX = padX + 30;
  const coverY = y + (heroCardH - coverSize) / 2;
  if (coverImages[0]) {
    drawCoverImage(ctx, coverImages[0], coverX, coverY, coverSize, coverSize, 24);
  } else {
    drawCoverPlaceholder(
      ctx,
      coverX,
      coverY,
      coverSize,
      coverSize,
      24,
      heroTrack?.title ?? "G",
      primary,
      secondary,
    );
  }

  const infoX = coverX + coverSize + (isStory ? 34 : 28);
  const infoW = padX + contentW - infoX - 28;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = `rgba(${primary[0]}, ${primary[1]}, ${primary[2]}, 0.95)`;
  ctx.font = `800 ${isStory ? 22 : 18}px system-ui, -apple-system, sans-serif`;
  ctx.fillText("#1 TRACK", infoX, coverY + (isStory ? 8 : 4));

  ctx.fillStyle = "#ffffff";
  ctx.font = `800 ${isStory ? 44 : 34}px system-ui, -apple-system, sans-serif`;
  const titleLines = wrapCanvasText(ctx, heroTrack?.title ?? "—", infoW, 2);
  let textY = coverY + (isStory ? 42 : 32);
  for (const line of titleLines) {
    ctx.fillText(line, infoX, textY);
    textY += isStory ? 50 : 38;
  }

  ctx.fillStyle = "rgba(255,255,255,0.68)";
  ctx.font = `600 ${isStory ? 28 : 22}px system-ui, -apple-system, sans-serif`;
  const artistLine = wrapCanvasText(ctx, heroTrack?.artist ?? "", infoW, 1)[0] ?? "";
  ctx.fillText(artistLine, infoX, textY + 6);

  if (heroTrack) {
    ctx.fillStyle = "rgba(255,255,255,0.52)";
    ctx.font = `600 ${isStory ? 23 : 18}px system-ui, -apple-system, sans-serif`;
    ctx.fillText(
      `${formatDurationLong(heroTrack.seconds)} · ${heroTrack.plays} ${labels.plays.toLowerCase()}`,
      infoX,
      coverY + coverSize - (isStory ? 28 : 22),
    );
  }

  y += heroCardH + (isStory ? 34 : 26);

  // KPI strip (3 metrics)
  const kpiGap = 20;
  const kpiW = (contentW - kpiGap * 2) / 3;
  const kpiH = isStory ? 132 : 106;
  const kpis = [
    { label: labels.totalTime, value: formatDurationLong(stats.totalSeconds) },
    { label: labels.plays, value: String(stats.totalPlays) },
    { label: labels.activeDays, value: `${stats.activeDays} ${labels.daysSuffix}` },
  ];

  kpis.forEach((kpi, idx) => {
    const x = padX + idx * (kpiW + kpiGap);
    ctx.save();
    drawRoundedRect(ctx, x, y, kpiW, kpiH, 24);
    ctx.fillStyle = "rgba(255,255,255,0.055)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.1)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();

    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = "rgba(255,255,255,0.58)";
    ctx.font = `600 ${isStory ? 20 : 16}px system-ui, -apple-system, sans-serif`;
    ctx.fillText(kpi.label, x + 24, y + (isStory ? 24 : 18));

    ctx.fillStyle = "#ffffff";
    ctx.font = `800 ${isStory ? 38 : 30}px system-ui, -apple-system, sans-serif`;
    const val = wrapCanvasText(ctx, kpi.value, kpiW - 44, 1)[0] ?? kpi.value;
    ctx.fillText(val, x + 24, y + (isStory ? 60 : 48));
  });

  y += kpiH + (isStory ? 44 : 32);

  if (isStory) {
    // Story layout: vertical Top 5 Tracks, then Top 5 Artists
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.font = "800 32px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText(labels.topTracks, padX, y);
    y += 52;

    const rowH = 92;
    topTracks.forEach((tr, i) => {
      const rowY = y + i * rowH;
      drawRoundedRect(ctx, padX, rowY, contentW, rowH - 12, 20);
      ctx.fillStyle = i === 0 ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.04)";
      ctx.fill();

      ctx.fillStyle = i === 0 ? `rgba(${primary[0]}, ${primary[1]}, ${primary[2]}, 1)` : "rgba(255,255,255,0.45)";
      ctx.font = "800 28px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(i + 1), padX + 34, rowY + (rowH - 12) / 2);

      const thumbSize = 56;
      const thumbX = padX + 66;
      const thumbY = rowY + (rowH - 12 - thumbSize) / 2;
      if (coverImages[i]) {
        drawCoverImage(ctx, coverImages[i]!, thumbX, thumbY, thumbSize, thumbSize, 12);
      } else {
        drawCoverPlaceholder(ctx, thumbX, thumbY, thumbSize, thumbSize, 12, tr.title, primary, secondary);
      }

      const txtX = thumbX + thumbSize + 20;
      const txtMaxW = contentW - (txtX - padX) - 135;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillStyle = "#ffffff";
      ctx.font = "700 26px system-ui, -apple-system, sans-serif";
      ctx.fillText(wrapCanvasText(ctx, tr.title, txtMaxW, 1)[0] ?? tr.title, txtX, rowY + 14);

      ctx.fillStyle = "rgba(255,255,255,0.58)";
      ctx.font = "500 21px system-ui, -apple-system, sans-serif";
      ctx.fillText(wrapCanvasText(ctx, tr.artist, txtMaxW, 1)[0] ?? tr.artist, txtX, rowY + 46);

      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "rgba(255,255,255,0.72)";
      ctx.font = "700 22px system-ui, -apple-system, sans-serif";
      ctx.fillText(formatDurationLong(tr.seconds), padX + contentW - 22, rowY + (rowH - 12) / 2);
    });

    y += Math.max(1, topTracks.length) * rowH + 34;

    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.font = "800 32px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText(labels.topArtists, padX, y);
    y += 52;

    const maxArtistSec = Math.max(1, ...topArtists.map((a) => a.seconds));
    const aRowH = 74;
    topArtists.forEach((ar, i) => {
      const rowY = y + i * aRowH;
      const barMaxW = contentW - 180;
      const barW = Math.max(44, (ar.seconds / maxArtistSec) * barMaxW);

      drawRoundedRect(ctx, padX, rowY + 4, contentW, aRowH - 14, 16);
      ctx.fillStyle = "rgba(255,255,255,0.035)";
      ctx.fill();

      drawRoundedRect(ctx, padX, rowY + 4, barW, aRowH - 14, 16);
      const grad = ctx.createLinearGradient(padX, 0, padX + barW, 0);
      grad.addColorStop(0, `rgba(${primary[0]}, ${primary[1]}, ${primary[2]}, 0.55)`);
      grad.addColorStop(1, `rgba(${secondary[0]}, ${secondary[1]}, ${secondary[2]}, 0.35)`);
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#ffffff";
      ctx.font = "700 25px system-ui, -apple-system, sans-serif";
      const label = `${i + 1}. ${ar.artist}`;
      ctx.fillText(
        wrapCanvasText(ctx, label, contentW - 170, 1)[0] ?? label,
        padX + 22,
        rowY + 4 + (aRowH - 14) / 2,
      );

      ctx.textAlign = "right";
      ctx.fillStyle = "rgba(255,255,255,0.78)";
      ctx.font = "700 21px system-ui, -apple-system, sans-serif";
      ctx.fillText(formatDurationLong(ar.seconds), padX + contentW - 22, rowY + 4 + (aRowH - 14) / 2);
    });
  } else {
    // Square layout: 2-column Top 5 Tracks & Top 5 Artists
    const colGap = 32;
    const colW = (contentW - colGap) / 2;

    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.font = "800 24px system-ui, -apple-system, sans-serif";
    ctx.fillText(labels.topTracks, padX, y);
    ctx.fillText(labels.topArtists, padX + colW + colGap, y);
    y += 42;

    const rowH = 74;
    topTracks.forEach((tr, i) => {
      const rowY = y + i * rowH;
      drawRoundedRect(ctx, padX, rowY, colW, rowH - 10, 16);
      ctx.fillStyle = i === 0 ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.04)";
      ctx.fill();

      const thumbSize = 44;
      const thumbX = padX + 12;
      const thumbY = rowY + (rowH - 10 - thumbSize) / 2;
      if (coverImages[i]) {
        drawCoverImage(ctx, coverImages[i]!, thumbX, thumbY, thumbSize, thumbSize, 10);
      } else {
        drawCoverPlaceholder(ctx, thumbX, thumbY, thumbSize, thumbSize, 10, tr.title, primary, secondary);
      }

      const txtX = thumbX + thumbSize + 14;
      const maxW = colW - (txtX - padX) - 16;
      ctx.fillStyle = "#ffffff";
      ctx.font = "700 20px system-ui, -apple-system, sans-serif";
      ctx.fillText(wrapCanvasText(ctx, `${i + 1}. ${tr.title}`, maxW, 1)[0] ?? tr.title, txtX, rowY + 11);

      ctx.fillStyle = "rgba(255,255,255,0.58)";
      ctx.font = "500 16px system-ui, -apple-system, sans-serif";
      ctx.fillText(wrapCanvasText(ctx, tr.artist, maxW, 1)[0] ?? tr.artist, txtX, rowY + 37);
    });

    const maxArtistSec = Math.max(1, ...topArtists.map((a) => a.seconds));
    const rightX = padX + colW + colGap;
    topArtists.forEach((ar, i) => {
      const rowY = y + i * rowH;
      drawRoundedRect(ctx, rightX, rowY, colW, rowH - 10, 16);
      ctx.fillStyle = "rgba(255,255,255,0.035)";
      ctx.fill();

      const barW = Math.max(36, (ar.seconds / maxArtistSec) * colW);
      drawRoundedRect(ctx, rightX, rowY, barW, rowH - 10, 16);
      const grad = ctx.createLinearGradient(rightX, 0, rightX + barW, 0);
      grad.addColorStop(0, `rgba(${primary[0]}, ${primary[1]}, ${primary[2]}, 0.5)`);
      grad.addColorStop(1, `rgba(${secondary[0]}, ${secondary[1]}, ${secondary[2]}, 0.3)`);
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#ffffff";
      ctx.font = "700 20px system-ui, -apple-system, sans-serif";
      ctx.fillText(
        wrapCanvasText(ctx, `${i + 1}. ${ar.artist}`, colW - 115, 1)[0] ?? ar.artist,
        rightX + 18,
        rowY + (rowH - 10) / 2,
      );

      ctx.textAlign = "right";
      ctx.fillStyle = "rgba(255,255,255,0.78)";
      ctx.font = "700 17px system-ui, -apple-system, sans-serif";
      ctx.fillText(formatDurationLong(ar.seconds), rightX + colW - 16, rowY + (rowH - 10) / 2);
    });
  }

  // Footer chips + watermark
  const footerH = isStory ? 128 : 104;
  const footerY = height - padX - footerH;
  ctx.save();
  drawRoundedRect(ctx, padX, footerY, contentW, footerH, 26);
  ctx.fillStyle = "rgba(255,255,255,0.05)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.1)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();

  const metaItems = [
    { label: labels.archetype, value: archetypeTitle },
    { label: labels.peakHour, value: peakHourLabel },
    { label: labels.streak, value: `${stats.bestStreakDays} ${labels.daysSuffix}` },
  ];
  const mColW = (contentW - 48) / 3;
  metaItems.forEach((item, idx) => {
    const mx = padX + 24 + idx * mColW;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = "rgba(255,255,255,0.52)";
    ctx.font = `600 ${isStory ? 18 : 15}px system-ui, -apple-system, sans-serif`;
    ctx.fillText(item.label, mx, footerY + (isStory ? 24 : 20));
    ctx.fillStyle = "rgba(255,255,255,0.96)";
    ctx.font = `800 ${isStory ? 27 : 22}px system-ui, -apple-system, sans-serif`;
    ctx.fillText(wrapCanvasText(ctx, item.value, mColW - 14, 1)[0] ?? item.value, mx, footerY + (isStory ? 56 : 46));
  });

  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";
  ctx.fillStyle = "rgba(255,255,255,0.4)";
  ctx.font = `700 ${isStory ? 21 : 17}px system-ui, -apple-system, sans-serif`;
  ctx.fillText(labels.watermark, width / 2, height - (isStory ? 28 : 20));

  return canvas;
}
