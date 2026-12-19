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
export const STATS_CUSTOM_RANGE_STORAGE_KEY = "genesis_stats_custom_range_v1";

export interface CustomDateRange {
  start: string;
  end: string;
}

export const STATS_PERIODS: { id: StatsPeriod; labelKey: string }[] = [
  { id: "today", labelKey: "stats.segodnya" },
  { id: "week", labelKey: "stats.nedelya" },
  { id: "month", labelKey: "stats.mesyats" },
  { id: "year", labelKey: "stats.god" },
  { id: "all", labelKey: "stats.vsyo_vremya" },
  { id: "custom", labelKey: "stats.svoy_period" },
];

export function loadSavedStatsPeriod(): StatsPeriod {
  try {
    const raw = localStorage.getItem(STATS_PERIOD_STORAGE_KEY);
    if (
      raw === "today" ||
      raw === "week" ||
      raw === "month" ||
      raw === "year" ||
      raw === "all" ||
      raw === "custom"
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

export function getDefaultCustomDateRange(): CustomDateRange {
  const end = new Date();
  end.setHours(0, 0, 0, 0);
  const start = new Date(end);
  start.setDate(end.getDate() - 6);
  return {
    start: toLocalDayKey(start),
    end: toLocalDayKey(end),
  };
}

export function loadSavedCustomRange(): CustomDateRange {
  try {
    const raw = localStorage.getItem(STATS_CUSTOM_RANGE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<CustomDateRange>;
      if (
        typeof parsed.start === "string" &&
        typeof parsed.end === "string" &&
        parseDayKeyToDate(parsed.start) &&
        parseDayKeyToDate(parsed.end)
      ) {
        return parsed.start <= parsed.end
          ? { start: parsed.start, end: parsed.end }
          : { start: parsed.end, end: parsed.start };
      }
    }
  } catch {
    // ignore storage errors
  }
  return getDefaultCustomDateRange();
}

export function saveCustomRange(range: CustomDateRange): void {
  try {
    localStorage.setItem(STATS_CUSTOM_RANGE_STORAGE_KEY, JSON.stringify(range));
  } catch {
    // ignore storage errors
  }
}

export function dayKeyToLocalStartUnix(dayKey: string): number {
  const d = parseDayKeyToDate(dayKey);
  if (!d) return getLocalTodayStartUnix();
  return Math.floor(d.getTime() / 1000);
}

export function formatCustomRangeLabel(range: CustomDateRange): string {
  const s = parseDayKeyToDate(range.start);
  const e = parseDayKeyToDate(range.end);
  if (!s || !e) return `${range.start} — ${range.end}`;
  const sameYear = s.getFullYear() === e.getFullYear();
  const opts: Intl.DateTimeFormatOptions = sameYear
    ? { day: "numeric", month: "short" }
    : { day: "numeric", month: "short", year: "numeric" };
  if (range.start === range.end) {
    return formatLocaleDate(s, opts);
  }
  return `${formatLocaleDate(s, opts)} — ${formatLocaleDate(e, opts)}`;
}

export function getShiftedPeriodRange(
  period: StatsPeriod,
  offset: number,
  customRange: CustomDateRange,
): CustomDateRange | null {
  if (period === "all") return null;
  const safeOffset = Math.max(0, Math.floor(offset));
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  if (period === "custom") {
    const startDate = parseDayKeyToDate(customRange.start);
    const endDate = parseDayKeyToDate(customRange.end);
    if (!startDate || !endDate || startDate.getTime() > endDate.getTime()) {
      return null;
    }
    const span = Math.max(
      1,
      Math.round((endDate.getTime() - startDate.getTime()) / 86_400_000) + 1,
    );
    const shift = safeOffset * span;
    const shiftedStart = new Date(startDate);
    shiftedStart.setDate(startDate.getDate() - shift);
    const shiftedEnd = new Date(endDate);
    shiftedEnd.setDate(endDate.getDate() - shift);
    return {
      start: toLocalDayKey(shiftedStart),
      end: toLocalDayKey(shiftedEnd),
    };
  }

  const span =
    period === "today" ? 1 : period === "week" ? 7 : period === "month" ? 30 : 365;
  const endDate = new Date(today);
  endDate.setDate(today.getDate() - safeOffset * span);
  const startDate = new Date(endDate);
  startDate.setDate(endDate.getDate() - (span - 1));
  return {
    start: toLocalDayKey(startDate),
    end: toLocalDayKey(endDate),
  };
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
  customRange?: CustomDateRange | null,
): ActivityBarPoint[] {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const parsedEnd = customRange ? parseDayKeyToDate(customRange.end) : null;
  const anchorEnd = parsedEnd ?? today;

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

  if (period === "custom" && customRange) {
    const startDate = parseDayKeyToDate(customRange.start);
    const endDate = parseDayKeyToDate(customRange.end);
    if (startDate && endDate && startDate.getTime() <= endDate.getTime()) {
      const dayCount =
        Math.round((endDate.getTime() - startDate.getTime()) / 86_400_000) + 1;
      if (dayCount <= 45) {
        const tickStep = dayCount <= 10 ? 1 : dayCount <= 21 ? 3 : 7;
        const points: ActivityBarPoint[] = [];
        for (let idx = 0; idx < dayCount; idx++) {
          const d = new Date(startDate);
          d.setDate(startDate.getDate() + idx);
          const key = toLocalDayKey(d);
          const hit = dayMap.get(key);
          points.push({
            key,
            label: formatDayShort(key),
            fullLabel: formatDayFull(key),
            seconds: hit?.seconds ?? 0,
            plays: hit?.plays ?? 0,
            showTick: idx === 0 || idx === dayCount - 1 || idx % tickStep === 0,
          });
        }
        return points;
      }

      const monthMap = new Map<string, { seconds: number; plays: number }>();
      for (const d of dailyActivity) {
        const mKey = d.dayKey.slice(0, 7);
        const prev = monthMap.get(mKey);
        if (prev) {
          prev.seconds += d.seconds;
          prev.plays += d.plays;
        } else {
          monthMap.set(mKey, { seconds: d.seconds, plays: d.plays });
        }
      }
      const totalMonths = Math.max(
        1,
        Math.min(
          24,
          (endDate.getFullYear() - startDate.getFullYear()) * 12 +
            (endDate.getMonth() - startDate.getMonth()) +
            1,
        ),
      );
      const endYear = endDate.getFullYear();
      const endMonth = endDate.getMonth();
      const step = totalMonths > 12 ? 3 : 2;
      const points: ActivityBarPoint[] = [];
      for (let i = totalMonths - 1; i >= 0; i--) {
        const d = new Date(endYear, endMonth - i, 1);
        const mKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
        const hit = monthMap.get(mKey);
        const idx = totalMonths - 1 - i;
        points.push({
          key: mKey,
          label: formatMonthShort(mKey),
          fullLabel: formatMonthFull(mKey),
          seconds: hit?.seconds ?? 0,
          plays: hit?.plays ?? 0,
          showTick:
            totalMonths <= 6 || idx % step === 0 || idx === totalMonths - 1,
        });
      }
      return points;
    }
  }

  if (period === "week" || period === "month") {
    const count = period === "week" ? 7 : 30;
    const points: ActivityBarPoint[] = [];
    for (let i = count - 1; i >= 0; i--) {
      const d = new Date(anchorEnd);
      d.setDate(anchorEnd.getDate() - i);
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

  const curYear = period === "all" ? today.getFullYear() : anchorEnd.getFullYear();
  const curMonth = period === "all" ? today.getMonth() : anchorEnd.getMonth();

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
  isHidden: boolean;
}

export interface HeatmapGridData {
  weeks: HeatmapCell[][];
  monthLabels: { weekIndex: number; label: string }[];
  totalSeconds: number;
  activeDays: number;
}

export function buildHeatmapGrid(
  dailyActivity: StatDayBucket[],
  period: StatsPeriod,
  customRange?: CustomDateRange | null,
): HeatmapGridData {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  let endDate = new Date(today);
  if (period !== "all" && customRange) {
    const parsedEnd = parseDayKeyToDate(customRange.end);
    if (parsedEnd && parsedEnd.getTime() < today.getTime()) {
      endDate = parsedEnd;
    }
  }

  const dayMap = new Map<string, StatDayBucket>();
  let firstActiveDate: Date | null = null;
  let maxDaySec = 0;
  let totalSeconds = 0;
  let activeDays = 0;

  for (const d of dailyActivity) {
    if (d.seconds <= 0) continue;
    const parsed = parseDayKeyToDate(d.dayKey);
    if (!parsed || parsed.getTime() > endDate.getTime()) continue;
    dayMap.set(d.dayKey, d);
    totalSeconds += d.seconds;
    activeDays += 1;
    if (d.seconds > maxDaySec) maxDaySec = d.seconds;
    if (!firstActiveDate || parsed.getTime() < firstActiveDate.getTime()) {
      firstActiveDate = parsed;
    }
  }

  if (!firstActiveDate) {
    return { weeks: [], monthLabels: [], totalSeconds: 0, activeDays: 0 };
  }

  const firstMonOffset = (firstActiveDate.getDay() + 6) % 7;
  const gridStart = new Date(firstActiveDate);
  gridStart.setDate(firstActiveDate.getDate() - firstMonOffset);

  const endMonOffset = (endDate.getDay() + 6) % 7;
  const gridEnd = new Date(endDate);
  gridEnd.setDate(endDate.getDate() + (6 - endMonOffset));

  const totalDays =
    Math.round((gridEnd.getTime() - gridStart.getTime()) / 86_400_000) + 1;
  const weeksCount = Math.max(1, Math.ceil(totalDays / 7));

  const rawWeeks: {
    date: Date;
    dayKey: string;
    seconds: number;
    plays: number;
    isHidden: boolean;
  }[][] = [];

  const firstTime = firstActiveDate.getTime();
  const endTime = endDate.getTime();

  for (let w = 0; w < weeksCount; w++) {
    const col: {
      date: Date;
      dayKey: string;
      seconds: number;
      plays: number;
      isHidden: boolean;
    }[] = [];
    for (let r = 0; r < 7; r++) {
      const d = new Date(gridStart);
      d.setDate(gridStart.getDate() + w * 7 + r);
      const t = d.getTime();
      const isHidden = t < firstTime || t > endTime;
      const dayKey = toLocalDayKey(d);
      const hit = isHidden ? undefined : dayMap.get(dayKey);
      col.push({
        date: d,
        dayKey,
        seconds: hit?.seconds ?? 0,
        plays: hit?.plays ?? 0,
        isHidden,
      });
    }
    rawWeeks.push(col);
  }

  const denom = Math.max(1, maxDaySec);
  const monthLabels: { weekIndex: number; label: string }[] = [];
  let lastMonth = -1;
  let lastLabelWeek = -4;

  const weeks: HeatmapCell[][] = rawWeeks.map((col, wIdx) => {
    const firstValid = col.find((c) => !c.isHidden) ?? col[0];
    const m = firstValid.date.getMonth();
    if (m !== lastMonth && (wIdx === 0 || wIdx - lastLabelWeek >= 3)) {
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
      if (!cell.isHidden && cell.seconds > 0) {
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
        isHidden: cell.isHidden,
      };
    });
  });

  return { weeks, monthLabels, totalSeconds, activeDays };
}
