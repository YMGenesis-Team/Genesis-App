import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowCounterClockwise,
  ArrowsLeftRight,
  CaretLeft,
  CaretRight,
  ChartBar,
  Clock,
  Disc,
  DotsThree,
  Fire,
  Minus,
  MusicNotes,
  Play,
  Sparkle,
  Trash,
  TrendDown,
  TrendUp,
  WifiHigh,
} from "@phosphor-icons/react";
import { useTranslation } from "react-i18next";
import { useShallow } from "zustand/react/shallow";
import {
  isTauriRuntime,
  tauriApi,
  type ListeningStats,
  type StatsPeriod,
  type StatsSortBy,
  type TrackItem,
} from "../../api/tauriApi";
import { useAppStore } from "../../store/appStore";
import { formatLocaleTime } from "../../utils/formatLocale";
import { StatsCharts } from "./StatsCharts";
import { StatsRecentSection } from "./StatsRecentSection";
import { StatsSyncDialog } from "./StatsSyncDialog";
import { StatsTopSection } from "./StatsTopSection";
import { WrappedModal } from "./WrappedModal";
import {
  STATS_PERIODS,
  dayKeyToLocalStartUnix,
  formatCustomRangeLabel,
  formatDelta,
  formatDurationLong,
  getLocalTodayStartUnix,
  getShiftedPeriodRange,
  loadSavedCustomRange,
  loadSavedStatsPeriod,
  saveCustomRange,
  saveStatsPeriod,
  statToTrackItem,
  toLocalDayKey,
  type CustomDateRange,
} from "./statsUtils";

export function StatsView() {
  const { t } = useTranslation();
  const {
    wideLayout,
    statsSyncStatus,
    syncPreferences,
    refreshStatsSyncStatus,
    syncStatsNow,
    syncStatsWithAddress,
    removeStatsSyncPeer,
    navigate,
    likedTracks,
    offlineTracks,
    currentTrackId,
    isPlaying,
    playTrack,
    openTrackMenu,
  } = useAppStore(
    useShallow((s) => ({
      wideLayout: s.wideLayout,
      statsSyncStatus: s.statsSyncStatus,
      syncPreferences: s.syncPreferences,
      refreshStatsSyncStatus: s.refreshStatsSyncStatus,
      syncStatsNow: s.syncStatsNow,
      syncStatsWithAddress: s.syncStatsWithAddress,
      removeStatsSyncPeer: s.removeStatsSyncPeer,
      navigate: s.navigate,
      likedTracks: s.likedTracks,
      offlineTracks: s.offlineTracks,
      currentTrackId: s.currentTrack.id,
      isPlaying: s.isPlaying,
      playTrack: s.playTrack,
      openTrackMenu: s.openTrackMenu,
    })),
  );

  const [period, setPeriod] = useState<StatsPeriod>(loadSavedStatsPeriod);
  const [periodOffset, setPeriodOffset] = useState(0);
  const [customRange, setCustomRange] = useState<CustomDateRange>(
    loadSavedCustomRange,
  );
  const [sortBy, setSortBy] = useState<StatsSortBy>("seconds");
  const [stats, setStats] = useState<ListeningStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [syncDialogOpen, setSyncDialogOpen] = useState(false);
  const [wrappedOpen, setWrappedOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const load = useCallback(
    async (
      p: StatsPeriod,
      sort: StatsSortBy,
      range: CustomDateRange,
      offset: number,
    ) => {
      if (!isTauriRuntime()) return;
      setLoading(true);
      try {
        const shiftedRange = getShiftedPeriodRange(p, offset, range);
        const useRange = (p === "custom" || offset > 0) && shiftedRange;
        const data = await tauriApi.getListeningStats(
          useRange ? "custom" : p,
          {
            sort,
            todayStartUnix: getLocalTodayStartUnix(),
            startUnix: useRange
              ? dayKeyToLocalStartUnix(shiftedRange.start)
              : undefined,
            endUnix: useRange
              ? dayKeyToLocalStartUnix(shiftedRange.end) + 86_400
              : undefined,
          },
        );
        setStats(data);
      } catch {
        // ignore transient IPC failures
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    void load(period, sortBy, customRange, periodOffset);
  }, [period, sortBy, customRange, periodOffset, load, statsSyncStatus?.lastSyncAt]);

  useEffect(() => {
    void refreshStatsSyncStatus();
  }, [refreshStatsSyncStatus]);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!resetDialogOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setResetDialogOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [resetDialogOpen]);

  const handlePeriodChange = (next: StatsPeriod) => {
    setPeriod(next);
    setPeriodOffset(0);
    saveStatsPeriod(next);
  };

  const handleCustomStartChange = (nextStart: string) => {
    if (!nextStart) return;
    const next: CustomDateRange =
      nextStart > customRange.end
        ? { start: nextStart, end: nextStart }
        : { start: nextStart, end: customRange.end };
    setCustomRange(next);
    setPeriodOffset(0);
    saveCustomRange(next);
  };

  const handleCustomEndChange = (nextEnd: string) => {
    if (!nextEnd) return;
    const next: CustomDateRange =
      nextEnd < customRange.start
        ? { start: nextEnd, end: nextEnd }
        : { start: customRange.start, end: nextEnd };
    setCustomRange(next);
    setPeriodOffset(0);
    saveCustomRange(next);
  };

  async function handleSync() {
    if (!isTauriRuntime()) return;
    setSyncing(true);
    setSyncMessage(null);
    try {
      await syncStatsNow();
      await load(period, sortBy, customRange, periodOffset);
      setSyncMessage(t("stats.sinkhronizatsiya_zavershena"));
    } catch (err) {
      setSyncMessage(String(err));
    } finally {
      setSyncing(false);
    }
  }

  async function handleSyncPeer(addr: string) {
    if (!isTauriRuntime()) return;
    setSyncing(true);
    setSyncMessage(null);
    try {
      await syncStatsWithAddress(addr);
      await load(period, sortBy, customRange, periodOffset);
      setSyncMessage(
        t("stats.sinkhronizatsiya_s_arg0_vypolnena", { arg0: addr }),
      );
    } catch (err) {
      setSyncMessage(String(err));
    } finally {
      setSyncing(false);
    }
  }

  async function handleConfirmClear() {
    setResetDialogOpen(false);
    if (!isTauriRuntime()) return;
    await tauriApi.clearListeningStats();
    setPeriodOffset(0);
    void load(period, sortBy, customRange, 0);
  }

  const knownTrackMap = useMemo(() => {
    const map = new Map<string, TrackItem>();
    for (const tr of offlineTracks) map.set(tr.id, tr);
    for (const tr of likedTracks) map.set(tr.id, tr);
    return map;
  }, [likedTracks, offlineTracks]);

  const topTrackList = useMemo(
    () => (stats?.topTracks ?? []).map((r) => statToTrackItem(r, knownTrackMap)),
    [stats?.topTracks, knownTrackMap],
  );

  const heroTrack = stats?.topTracks[0] ?? null;
  const heroTrackItem = topTrackList[0] ?? null;

  const totalSec = stats?.totalSeconds ?? 0;
  const timeDelta = formatDelta(totalSec, stats?.previousSeconds);
  const playsDelta = formatDelta(stats?.totalPlays ?? 0, stats?.previousPlays);
  const activeDays = Math.max(0, stats?.activeDays ?? 0);
  const avgPerDaySec =
    period === "today"
      ? totalSec
      : activeDays > 0
        ? Math.round(totalSec / activeDays)
        : 0;

  const effectiveRange = useMemo(
    () => getShiftedPeriodRange(period, periodOffset, customRange),
    [period, periodOffset, customRange],
  );
  const windowStartUnix = effectiveRange
    ? dayKeyToLocalStartUnix(effectiveRange.start)
    : null;
  const earliestPlayedAt = stats?.earliestPlayedAt ?? null;
  const canGoPrev =
    period !== "all" &&
    windowStartUnix !== null &&
    earliestPlayedAt !== null &&
    earliestPlayedAt < windowStartUnix;
  const canGoNext = period !== "all" && periodOffset > 0;

  const hasPeers = (statsSyncStatus?.discoveredPeers.length ?? 0) > 0;
  const hasLastSync = Boolean(statsSyncStatus?.lastSyncAt);
  const activePeriodLabel =
    period === "all"
      ? t("stats.vsyo_vremya")
      : (period === "custom" || periodOffset > 0) && effectiveRange
        ? formatCustomRangeLabel(effectiveRange)
        : t(
            STATS_PERIODS.find((p) => p.id === period)?.labelKey ??
              "stats.mesyats",
          );
  const maxSelectableDate = toLocalDayKey(new Date());

  return (
    <div
      className={`mx-auto space-y-5 px-4 py-5 pb-28 sm:space-y-6 sm:px-6 sm:py-8 lg:px-10 lg:pb-16 ${
        wideLayout ? "max-w-none" : "max-w-6xl"
      }`}
    >
      {/* Header */}
      <div className="flex flex-col gap-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <h1 className="font-display text-2xl font-extrabold tracking-tight text-fg sm:text-4xl">
              {t("stats.statistika")}
            </h1>
            {statsSyncStatus?.lastSyncAt && (
              <p className="text-xs text-muted">
                {t("stats.poslednyaya_sinkhronizatsiya")}{" "}
                {formatLocaleTime(statsSyncStatus.lastSyncAt * 1000, {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </p>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {stats && stats.totalPlays > 0 && (
              <button
                type="button"
                onClick={() => setWrappedOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-full bg-accent px-3.5 py-2 text-xs font-bold text-accent-fg shadow-sm transition-opacity hover:opacity-90"
              >
                <Sparkle size={15} weight="fill" />
                <span>{t("stats.itogi", { defaultValue: "Итоги" })}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setSyncDialogOpen(true)}
              className="inline-flex items-center gap-2 rounded-full bg-surface/75 px-3.5 py-2 text-xs font-semibold text-fg ring-1 ring-border/45 transition-colors hover:bg-hover hover:text-accent"
            >
              <span className="relative flex items-center">
                <WifiHigh size={15} weight="duotone" className="text-accent" />
                {(hasPeers || hasLastSync) && (
                  <span
                    className={`absolute -right-0.5 -top-0.5 h-1.5 w-1.5 rounded-full ${
                      hasPeers ? "bg-emerald-400" : "bg-accent"
                    }`}
                  />
                )}
              </span>
              <span className="hidden sm:inline">
                {t("stats.sinkhronizirovat")}
              </span>
              <span className="sm:hidden">{t("stats.sinkhr")}</span>
            </button>

            <div ref={menuRef} className="relative">
              <button
                type="button"
                aria-label={t("stats.eshchyo_deystviya")}
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((v) => !v)}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-surface/75 text-muted ring-1 ring-border/45 transition-colors hover:bg-hover hover:text-fg"
              >
                <DotsThree size={18} weight="bold" />
              </button>

              {menuOpen && (
                <div className="absolute right-0 top-11 z-30 min-w-[210px] overflow-hidden rounded-2xl bg-bg/95 p-1.5 shadow-xl ring-1 ring-border/60 backdrop-blur-xl">
                  <button
                    type="button"
                    disabled={syncing}
                    onClick={() => {
                      setMenuOpen(false);
                      void handleSync();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-fg transition-colors hover:bg-hover disabled:opacity-50"
                  >
                    <ArrowsLeftRight
                      size={15}
                      weight="bold"
                      className={`text-accent ${syncing ? "animate-pulse" : ""}`}
                    />
                    {syncing
                      ? t("stats.sinkhronizatsiya")
                      : t("stats.sinkhronizirovat_seychas")}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setResetDialogOpen(true);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-danger transition-colors hover:bg-danger/12"
                  >
                    <Trash size={15} weight="bold" />
                    {t("stats.sbrosit_statistiku")}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Period Switcher */}
        <div className="space-y-2.5">
          <div className="-mx-2 overflow-x-auto px-2 py-1.5">
            <div className="inline-flex min-w-max items-center gap-1 rounded-full bg-surface/75 p-1 ring-1 ring-border/45">
              {STATS_PERIODS.map((p) => {
                const active = period === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handlePeriodChange(p.id)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                      active
                        ? "bg-accent text-accent-fg"
                        : "text-muted hover:text-fg"
                    }`}
                  >
                    {t(p.labelKey)}
                  </button>
                );
              })}
            </div>
          </div>

          {period !== "all" && effectiveRange && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-surface/65 px-2.5 py-2 ring-1 ring-border/45">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={!canGoPrev}
                  aria-label={t("stats.proshlyy_period")}
                  title={t("stats.proshlyy_period")}
                  onClick={() => setPeriodOffset((v) => v + 1)}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-bg/70 text-fg ring-1 ring-border/45 transition-colors hover:bg-hover hover:text-accent disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-bg/70 disabled:hover:text-fg"
                >
                  <CaretLeft size={15} weight="bold" />
                </button>
                <span className="min-w-[132px] px-1.5 text-center font-mono text-xs font-semibold tabular-nums text-fg sm:min-w-[170px]">
                  {formatCustomRangeLabel(effectiveRange)}
                </span>
                <button
                  type="button"
                  disabled={!canGoNext}
                  aria-label={t("stats.sleduyushchiy_period")}
                  title={t("stats.sleduyushchiy_period")}
                  onClick={() => setPeriodOffset((v) => Math.max(0, v - 1))}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-bg/70 text-fg ring-1 ring-border/45 transition-colors hover:bg-hover hover:text-accent disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-bg/70 disabled:hover:text-fg"
                >
                  <CaretRight size={15} weight="bold" />
                </button>
              </div>

              <button
                type="button"
                disabled={periodOffset === 0}
                onClick={() => setPeriodOffset(0)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                  periodOffset > 0
                    ? "bg-accent/15 text-accent ring-1 ring-accent/30 hover:bg-accent/25"
                    : "cursor-default bg-bg/40 text-subtle ring-1 ring-border/30"
                }`}
              >
                <ArrowCounterClockwise size={13} weight="bold" />
                <span className="hidden sm:inline">
                  {t("stats.tekushchiy_period")}
                </span>
                <span className="sm:hidden">{t("stats.tekushchiy")}</span>
              </button>
            </div>
          )}

          {period === "custom" && (
            <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-surface/65 px-3.5 py-2.5 ring-1 ring-border/45">
              <label className="flex items-center gap-2 text-xs text-muted">
                <span>{t("stats.ot")}</span>
                <input
                  type="date"
                  value={customRange.start}
                  max={maxSelectableDate}
                  onChange={(e) => handleCustomStartChange(e.target.value)}
                  style={{ colorScheme: "dark" }}
                  className="rounded-lg bg-bg/70 px-2.5 py-1 font-mono text-xs text-fg ring-1 ring-border/50 focus:outline-none focus:ring-accent"
                />
              </label>
              <span className="text-xs text-subtle">—</span>
              <label className="flex items-center gap-2 text-xs text-muted">
                <span>{t("stats.do")}</span>
                <input
                  type="date"
                  value={customRange.end}
                  max={maxSelectableDate}
                  onChange={(e) => handleCustomEndChange(e.target.value)}
                  style={{ colorScheme: "dark" }}
                  className="rounded-lg bg-bg/70 px-2.5 py-1 font-mono text-xs text-fg ring-1 ring-border/50 focus:outline-none focus:ring-accent"
                />
              </label>
            </div>
          )}
        </div>
      </div>

      {/* Main Content */}
      <div
        className={`space-y-5 sm:space-y-6 ${
          loading && stats ? "opacity-75 transition-opacity" : "transition-opacity"
        }`}
      >
        {/* Hero Section */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left: Hero Summary + 4 Compact Metrics */}
          <div
            style={{
              backgroundImage:
                "radial-gradient(circle at 8% 12%, rgba(var(--accent-rgb), 0.14), transparent 56%)",
            }}
            className="flex flex-col justify-between gap-5 rounded-2xl bg-surface/75 p-5 ring-1 ring-border/50 sm:p-6 lg:col-span-7"
          >
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-accent/90">
                  {activePeriodLabel} · {t("stats.vremya_proslushivaniya")}
                </span>
                {timeDelta && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold ${
                      timeDelta.direction === "up"
                        ? "bg-emerald-500/15 text-emerald-400"
                        : timeDelta.direction === "down"
                          ? "bg-rose-500/15 text-rose-400"
                          : "bg-surface-2 text-muted"
                    }`}
                  >
                    {timeDelta.direction === "up" ? (
                      <TrendUp size={12} weight="bold" />
                    ) : timeDelta.direction === "down" ? (
                      <TrendDown size={12} weight="bold" />
                    ) : (
                      <Minus size={12} weight="bold" />
                    )}
                    {timeDelta.text} {t("stats.k_proshlomu_periodu")}
                  </span>
                )}
              </div>

              <div className="mt-2 font-display text-3xl font-extrabold tracking-tight tabular-nums text-fg sm:text-4xl">
                {loading && !stats ? "—" : formatDurationLong(totalSec)}
              </div>
            </div>

            {/* 4 Compact Metrics */}
            <div className="grid grid-cols-2 gap-3 border-t border-border/40 pt-4 sm:grid-cols-4">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted">
                  <MusicNotes size={13} weight="duotone" className="text-accent" />
                  <span className="truncate">
                    {t("stats.proslushivaniy_ff56d")}
                  </span>
                </div>
                <div className="mt-1 flex items-baseline gap-1.5">
                  <span className="font-display text-lg font-bold tabular-nums text-fg">
                    {loading && !stats ? "—" : stats?.totalPlays ?? 0}
                  </span>
                  {playsDelta && (
                    <span
                      className={`font-mono text-[10px] font-semibold ${
                        playsDelta.direction === "up"
                          ? "text-emerald-400"
                          : playsDelta.direction === "down"
                            ? "text-rose-400"
                            : "text-subtle"
                      }`}
                    >
                      {playsDelta.text}
                    </span>
                  )}
                </div>
              </div>

              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted">
                  <Fire size={13} weight="duotone" className="text-accent" />
                  <span className="truncate">{t("stats.dney_podryad")}</span>
                </div>
                <div className="mt-1 font-display text-lg font-bold tabular-nums text-fg">
                  {loading && !stats ? "—" : stats?.streakDays ?? 0}
                </div>
                {(stats?.bestStreakDays ?? 0) > 0 && (
                  <div className="truncate text-[10px] text-subtle">
                    {t("stats.rekord_arg0", { arg0: stats!.bestStreakDays })}
                  </div>
                )}
              </div>

              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted">
                  <Clock size={13} weight="duotone" className="text-accent" />
                  <span className="truncate">{t("stats.v_srednem")}</span>
                </div>
                <div className="mt-1 font-display text-lg font-bold tabular-nums text-fg">
                  {loading && !stats ? "—" : formatDurationLong(avgPerDaySec)}
                </div>
                <div className="truncate text-[10px] text-subtle">
                  {period === "today"
                    ? periodOffset > 0
                      ? activePeriodLabel
                      : t("stats.segodnya")
                    : `${t("stats.v_den")} · ${activeDays} ${t("stats.dn_n")}`}
                </div>
              </div>

              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted">
                  <ChartBar size={13} weight="duotone" className="text-accent" />
                  <span className="truncate">{t("stats.unikalnykh")}</span>
                </div>
                <div className="mt-1 font-display text-lg font-bold tabular-nums text-fg">
                  {loading && !stats ? "—" : stats?.uniqueTracks ?? 0}
                </div>
                <div className="truncate text-[10px] text-subtle">
                  {stats?.uniqueArtists ?? 0} {t("stats.ispolniteley")} ·{" "}
                  {stats?.uniqueAlbums ?? 0} {t("stats.albomov")}
                </div>
              </div>
            </div>
          </div>

          {/* Right: #1 Spotlight Card */}
          <div className="relative overflow-hidden rounded-2xl bg-surface/75 p-5 ring-1 ring-border/50 sm:p-6 lg:col-span-5">
            {heroTrack?.coverUrl && (
              <img
                src={heroTrack.coverUrl}
                alt=""
                aria-hidden="true"
                className="pointer-events-none absolute -right-8 -top-8 h-48 w-48 rounded-full object-cover opacity-20 blur-3xl"
              />
            )}

            <div className="relative z-10 flex h-full flex-col justify-between gap-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-accent/90">
                  {t("stats.glavnyy_trek_perioda")}
                </span>
                {heroTrack && (
                  <span className="rounded-full bg-accent/15 px-2 py-0.5 font-mono text-[11px] font-bold text-accent">
                    #1
                  </span>
                )}
              </div>

              {heroTrack && heroTrackItem ? (
                <button
                  type="button"
                  onClick={() => void playTrack(heroTrackItem, topTrackList)}
                  className="group flex items-center gap-3.5 rounded-xl bg-bg/45 p-3 text-left ring-1 ring-border/40 transition-colors hover:bg-hover/80"
                >
                  <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-surface-2 shadow-md">
                    {heroTrack.coverUrl ? (
                      <img
                        src={heroTrack.coverUrl}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-subtle">
                        <Disc size={24} weight="duotone" />
                      </div>
                    )}
                    <div className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 transition-opacity group-hover:opacity-100">
                      <Play size={18} weight="fill" className="text-white" />
                    </div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-display text-sm font-bold text-fg transition-colors group-hover:text-accent">
                      {heroTrack.title}
                    </div>
                    <div className="truncate text-xs text-muted">
                      {heroTrack.artist}
                    </div>
                    <div className="mt-1.5 font-mono text-[11px] tabular-nums text-subtle">
                      {formatDurationLong(heroTrack.seconds)} ·{" "}
                      {heroTrack.plays}×
                    </div>
                  </div>
                </button>
              ) : (
                <div className="flex flex-1 items-center justify-center py-6 text-center text-xs text-muted">
                  {t("stats.poslushay_neskolko_trekov_i_zdes")}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Charts: Activity, Hourly Rhythm, Calendar Heatmap */}
        <StatsCharts
          period={period}
          periodLabel={activePeriodLabel}
          customRange={effectiveRange}
          stats={stats}
        />

        {/* Top Lists: Tracks / Artists / Albums */}
        <StatsTopSection
          stats={stats}
          sortBy={sortBy}
          onSortChange={setSortBy}
          knownTrackMap={knownTrackMap}
          currentTrackId={currentTrackId}
          isPlaying={isPlaying}
          onPlayTrack={playTrack}
          onOpenTrackMenu={openTrackMenu}
          onNavigate={navigate}
        />

        {/* Recently Played */}
        <StatsRecentSection
          recentPlays={stats?.recentPlays ?? []}
          knownTrackMap={knownTrackMap}
          currentTrackId={currentTrackId}
          onPlayTrack={playTrack}
        />
      </div>

      {/* LAN Sync Dialog / Bottom Sheet */}
      <StatsSyncDialog
        open={syncDialogOpen}
        onClose={() => setSyncDialogOpen(false)}
        statsSyncStatus={statsSyncStatus}
        syncPreferences={syncPreferences}
        syncing={syncing}
        syncMessage={syncMessage}
        onSyncNow={handleSync}
        onSyncPeer={handleSyncPeer}
        onRemovePeer={removeStatsSyncPeer}
        onNavigate={navigate}
      />

      {/* Reset Confirmation Dialog */}
      {resetDialogOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 backdrop-blur-sm sm:items-center sm:p-4"
            onClick={() => setResetDialogOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label={t("stats.sbrosit_statistiku")}
              onClick={(e) => e.stopPropagation()}
              style={{
                paddingBottom: "max(1.25rem, env(safe-area-inset-bottom))",
              }}
              className="w-full space-y-4 rounded-t-3xl bg-bg/95 p-5 shadow-2xl ring-1 ring-border/60 sm:max-w-sm sm:rounded-2xl sm:pb-5"
            >
              <div className="space-y-1.5">
                <h2 className="font-display text-base font-bold text-fg">
                  {t("stats.sbrosit_statistiku")}
                </h2>
                <p className="text-xs leading-relaxed text-muted">
                  {t("stats.sbrosit_statistiku_opisanie")}
                </p>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResetDialogOpen(false)}
                  className="rounded-xl bg-surface-2 px-4 py-2 text-xs font-semibold text-fg transition-colors hover:bg-hover"
                >
                  {t("stats.otmena")}
                </button>
                <button
                  type="button"
                  onClick={() => void handleConfirmClear()}
                  className="rounded-xl bg-danger px-4 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-90"
                >
                  {t("stats.tochno_sbrosit")}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}

      {stats && (
        <WrappedModal
          open={wrappedOpen}
          onClose={() => setWrappedOpen(false)}
          stats={stats}
          periodLabel={activePeriodLabel}
          topTrackList={topTrackList}
        />
      )}
    </div>
  );
}
