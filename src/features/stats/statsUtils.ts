import type {
  StatDayBucket,
  StatHourBucket,
  StatRecentPlay,
  StatTopTrack,
  StatsPeriod,
  TrackItem,
} from "../../api/tauriApi";
import i18n from "../../i18n";
import { formatLocaleDate } from "../../utils/formatLocale";

export const STATS_PERIOD_STORAGE_KEY = "genesis_stats_period_v1";

export const STATS_PERIODS: { id: StatsPeriod; labelKey: string }[] = [
  { id: "today", labelKey: "stats.segodnya" },
  { id: "week", labelKey: "stats.nedelya" },
  { id: "month", labelKey: "stats.mesyats" },
  { id: "year", labelKey: "stats.god" },
  { id: "all", labelKey: "stats.vsyo_vremya" },
];

export function loadSavedStatsPeriod(): StatsPeriod {
  try {
    const raw = localStorage.getItem(STATS_PERIOD_STORAGE_KEY);
    if (
      raw === "today" ||
      raw === "week" ||
      raw === "month" ||
      raw === "year" ||
      raw === "all"
    ) {
      return raw;
    }
  } catch {
    // ignore storage errors
  }
  return "month";
}

export function saveStatsPeriod(period: StatsPeriod): void {
  try {
    localStorage.setItem(STATS_PERIOD_STORAGE_KEY, period);
  } catch {
    // ignore storage errors
  }
}

export function getLocalTodayStartUnix(): number {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.floor(start.getTime() / 1000);
}

export function toLocalDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function parseDayKeyToDate(dayKey: string): Date | null {
  const parts = dayKey.split("-");
  if (parts.length !== 3) return null;
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  const d = Number(parts[2]);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) {
    return null;
  }
  return new Date(y, m - 1, d);
}

export function formatDurationLong(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return i18n.t("stats.arg0_ch_arg1_min", { arg0: h, arg1: m });
  if (m > 0) return i18n.t("stats.arg0_min", { arg0: m });
  return i18n.t("stats.arg0_sek", { arg0: s });
}

export function formatDayShort(dayKey: string): string {
  const parts = dayKey.split("-");
  if (parts.length !== 3) return dayKey;
  return `${parts[2]}.${parts[1]}`;
}

export function formatDayFull(dayKey: string): string {
  const d = parseDayKeyToDate(dayKey);
  if (!d) return dayKey;
  return formatLocaleDate(d, {
    day: "numeric",
    month: "short",
    weekday: "short",
  });
}

export function formatMonthShort(monthKey: string): string {
  const [yStr, mStr] = monthKey.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  if (!Number.isFinite(y) || !Number.isFinite(m)) return monthKey;
  return formatLocaleDate(new Date(y, m - 1, 1), { month: "short" }).replace(
    /\.$/,
    "",
  );
}

export function formatMonthFull(monthKey: string): string {
  const [yStr, mStr] = monthKey.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  if (!Number.isFinite(y) || !Number.isFinite(m)) return monthKey;
  return formatLocaleDate(new Date(y, m - 1, 1), {
    month: "long",
    year: "numeric",
  });
}

export interface DeltaBadgeInfo {
  text: string;
  direction: "up" | "down" | "flat";
}

export function formatDelta(
  current: number,
  previous: number | null | undefined,
): DeltaBadgeInfo | null {
  if (previous === null || previous === undefined) return null;
  if (previous === 0 && current === 0) {
    return { text: "0%", direction: "flat" };
  }
  if (previous === 0) {
    return { text: "+100%", direction: "up" };
  }
  const pct = Math.round(((current - previous) / previous) * 100);
  if (pct === 0) return { text: "0%", direction: "flat" };
  if (pct > 0) return { text: `+${pct}%`, direction: "up" };
  return { text: `${pct}%`, direction: "down" };
}

export function formatSyncTimeAgo(unixSec: number | null | undefined): string {
  if (!unixSec) return i18n.t("stats.eshchyo_ne_bylo");
  const diff = Math.max(0, Math.floor(Date.now() / 1000) - unixSec);
  if (diff < 30) return i18n.t("stats.tolko_chto");
  if (diff < 60) return i18n.t("stats.arg0_s_nazad", { arg0: diff });
  const mins = Math.floor(diff / 60);
  if (mins < 60) return i18n.t("stats.arg0_min_nazad", { arg0: mins });
  const hours = Math.floor(mins / 60);
  if (hours < 24) return i18n.t("stats.arg0_ch_nazad", { arg0: hours });
  return formatLocaleDate(unixSec * 1000, {
    day: "2-digit",
    month: "2-digit",
  });
}

export function formatRelativeTime(unixSec: number): string {
  const diff = Math.max(0, Math.floor(Date.now() / 1000) - unixSec);
  if (diff < 60) return i18n.t("stats.tolko_chto");
  const mins = Math.floor(diff / 60);
  if (mins < 60) return i18n.t("stats.arg0_min_nazad", { arg0: mins });
  const hours = Math.floor(mins / 60);
  if (hours < 24) return i18n.t("stats.arg0_ch_nazad", { arg0: hours });
  const days = Math.floor(hours / 24);
  if (days === 1) return i18n.t("stats.vchera");
  if (days < 7) return i18n.t("stats.arg0_d_nazad", { arg0: days });
  return formatLocaleDate(unixSec * 1000, {
    day: "2-digit",
    month: "2-digit",
  });
}

export function getTimeOfDayKey(hour: number): string {
  if (hour >= 6 && hour < 12) return "stats.utro";
  if (hour >= 12 && hour < 18) return "stats.den";
  if (hour >= 18 && hour < 23) return "stats.vecher";
  return "stats.noch";
}

export function statToTrackItem(
  stat: StatTopTrack,
  knownMap: Map<string, TrackItem>,
): TrackItem {
  const known = knownMap.get(stat.trackId);
  if (known) return known;
  return {
    id: stat.trackId,
    albumId: null,
    title: stat.title,
    artist: stat.artist,
    album: "",
    durationMs: 0,
    coverUrl: stat.coverUrl,
    available: true,
    accentColor: null,
  };
}

export function recentToTrackItem(
  recent: StatRecentPlay,
  knownMap: Map<string, TrackItem>,
): TrackItem {
  const known = knownMap.get(recent.trackId);
  if (known) return known;
  return {
    id: recent.trackId,
    albumId: null,
    title: recent.title,
    artist: recent.artist,
    album: recent.album,
    durationMs: 0,
    coverUrl: recent.coverUrl,
    available: true,
    accentColor: null,
  };
}

export interface ActivityBarPoint {
  key: string;
  label: string;
  fullLabel: string;
  seconds: number;
  plays: number | null;
  showTick: boolean;
}

export function buildActivitySeries(
  period: StatsPeriod,
  dailyActivity: StatDayBucket[],
  hourlyActivity: StatHourBucket[],
): ActivityBarPoint[] {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  if (period === "today") {
    const hourMap = new Map<number, number>();
    for (const h of hourlyActivity) {
      hourMap.set(h.hour, h.seconds);
    }
    return Array.from({ length: 24 }, (_, hour) => {
      const hh = String(hour).padStart(2, "0");
      return {
        key: hh,
        label: hh,
        fullLabel: `${hh}:00 — ${hh}:59`,
        seconds: hourMap.get(hour) ?? 0,
        plays: null,
        showTick: hour % 6 === 0,
      };
    });
  }

  const dayMap = new Map<string, StatDayBucket>();
  for (const d of dailyActivity) {
    dayMap.set(d.dayKey, d);
  }

  if (period === "week" || period === "month") {
    const count = period === "week" ? 7 : 30;
    const points: ActivityBarPoint[] = [];
    for (let i = count - 1; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const key = toLocalDayKey(d);
      const hit = dayMap.get(key);
      const idx = count - 1 - i;
      points.push({
        key,
        label: formatDayShort(key),
        fullLabel: formatDayFull(key),
        seconds: hit?.seconds ?? 0,
        plays: hit?.plays ?? 0,
        showTick:
          period === "week"
            ? true
            : idx === 0 || idx === count - 1 || (idx + 1) % 7 === 0,
      });
    }
    return points;
  }

  // Monthly aggregation for "year" and "all"
  const monthMap = new Map<string, { seconds: number; plays: number }>();
  let earliestMonth: string | null = null;
  for (const d of dailyActivity) {
    const mKey = d.dayKey.slice(0, 7);
    if (!earliestMonth || mKey < earliestMonth) earliestMonth = mKey;
    const prev = monthMap.get(mKey);
    if (prev) {
      prev.seconds += d.seconds;
      prev.plays += d.plays;
    } else {
      monthMap.set(mKey, { seconds: d.seconds, plays: d.plays });
    }
  }

  const curYear = today.getFullYear();
  const curMonth = today.getMonth();

  let totalMonths = 12;
  if (period === "all") {
    if (!earliestMonth) return [];
    const [eyStr, emStr] = earliestMonth.split("-");
    const ey = Number(eyStr);
    const em = Number(emStr) - 1;
    if (Number.isFinite(ey) && Number.isFinite(em)) {
      const diff = (curYear - ey) * 12 + (curMonth - em) + 1;
      totalMonths = Math.max(1, Math.min(24, diff));
    }
  }

  const points: ActivityBarPoint[] = [];
  const step = totalMonths > 12 ? 3 : 2;
  for (let i = totalMonths - 1; i >= 0; i--) {
    const d = new Date(curYear, curMonth - i, 1);
    const mKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const hit = monthMap.get(mKey);
    const idx = totalMonths - 1 - i;
    points.push({
      key: mKey,
      label: formatMonthShort(mKey),
      fullLabel: formatMonthFull(mKey),
      seconds: hit?.seconds ?? 0,
      plays: hit?.plays ?? 0,
      showTick: totalMonths <= 6 || idx % step === 0 || idx === totalMonths - 1,
    });
  }
  return points;
}

export interface HeatmapCell {
  dayKey: string;
  fullLabel: string;
  seconds: number;
  plays: number;
  level: 0 | 1 | 2 | 3 | 4;
  isFuture: boolean;
}

export interface HeatmapGridData {
  weeks: HeatmapCell[][];
  monthLabels: { weekIndex: number; label: string }[];
  totalSeconds: number;
  activeDays: number;
}

export function buildHeatmapGrid(
  heatmapActivity: StatDayBucket[],
  weeksCount = 52,
): HeatmapGridData {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const monOffset = (today.getDay() + 6) % 7;

  const start = new Date(today);
  start.setDate(today.getDate() - ((weeksCount - 1) * 7 + monOffset));

  const dayMap = new Map<string, StatDayBucket>();
  let maxDaySec = 0;
  let totalSeconds = 0;
  let activeDays = 0;

  for (const d of heatmapActivity) {
    dayMap.set(d.dayKey, d);
  }

  const rawWeeks: {
    date: Date;
    dayKey: string;
    seconds: number;
    plays: number;
    isFuture: boolean;
  }[][] = [];

  for (let w = 0; w < weeksCount; w++) {
    const col: {
      date: Date;
      dayKey: string;
      seconds: number;
      plays: number;
      isFuture: boolean;
    }[] = [];
    for (let r = 0; r < 7; r++) {
      const d = new Date(start);
      d.setDate(start.getDate() + w * 7 + r);
      const isFuture = d.getTime() > today.getTime();
      const dayKey = toLocalDayKey(d);
      const hit = isFuture ? undefined : dayMap.get(dayKey);
      const seconds = hit?.seconds ?? 0;
      const plays = hit?.plays ?? 0;
      if (!isFuture && seconds > 0) {
        totalSeconds += seconds;
        activeDays += 1;
        if (seconds > maxDaySec) maxDaySec = seconds;
      }
      col.push({ date: d, dayKey, seconds, plays, isFuture });
    }
    rawWeeks.push(col);
  }

  const denom = Math.max(1, maxDaySec);
  const monthLabels: { weekIndex: number; label: string }[] = [];
  let lastMonth = -1;
  let lastLabelWeek = -4;

  const weeks: HeatmapCell[][] = rawWeeks.map((col, wIdx) => {
    const firstValid = col.find((c) => !c.isFuture) ?? col[0];
    const m = firstValid.date.getMonth();
    if (m !== lastMonth && wIdx - lastLabelWeek >= 3) {
      monthLabels.push({
        weekIndex: wIdx,
        label: formatLocaleDate(firstValid.date, { month: "short" }).replace(
          /\.$/,
          "",
        ),
      });
      lastMonth = m;
      lastLabelWeek = wIdx;
    } else if (m !== lastMonth) {
      lastMonth = m;
    }

    return col.map((cell) => {
      let level: 0 | 1 | 2 | 3 | 4 = 0;
      if (!cell.isFuture && cell.seconds > 0) {
        const ratio = cell.seconds / denom;
        if (ratio > 0.75) level = 4;
        else if (ratio > 0.5) level = 3;
        else if (ratio > 0.25) level = 2;
        else level = 1;
      }
      return {
        dayKey: cell.dayKey,
        fullLabel: formatDayFull(cell.dayKey),
        seconds: cell.seconds,
        plays: cell.plays,
        level,
        isFuture: cell.isFuture,
      };
    });
  });

  return { weeks, monthLabels, totalSeconds, activeDays };
}
