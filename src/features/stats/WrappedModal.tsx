import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  CaretLeft,
  CaretRight,
  Copy,
  DownloadSimple,
  Fire,
  MusicNotes,
  Pause,
  Play,
  ShareNetwork,
  Sparkle,
  SpeakerHigh,
  SpeakerSlash,
  X,
} from "@phosphor-icons/react";
import { useTranslation } from "react-i18next";
import type { ListeningStats, TrackItem } from "../../api/tauriApi";
import { useAppStore } from "../../store/appStore";
import { extractCoverPalette, type CoverPalette } from "../../utils/coverPalette";
import {
  canCopyPngToClipboard,
  canNativeSharePng,
  exportPngCard,
  type ShareCardAspect,
} from "../../utils/shareImage";
import {
  formatDelta,
  formatDurationLong,
} from "./statsUtils";
import {
  computeListenerArchetype,
  renderWrappedCardCanvas,
} from "./wrappedCanvas";

interface WrappedModalProps {
  open: boolean;
  onClose: () => void;
  stats: ListeningStats;
  periodLabel: string;
  topTrackList: TrackItem[];
}

type SlideId = "intro" | "hero" | "tracks" | "artists" | "rhythm" | "poster";

const SLIDE_DURATION_MS = 6000;

export function WrappedModal({
  open,
  onClose,
  stats,
  periodLabel,
  topTrackList,
}: WrappedModalProps) {
  const { t } = useTranslation();
  const playTrack = useAppStore((s) => s.playTrack);
  const togglePlay = useAppStore((s) => s.togglePlay);
  const isPlaying = useAppStore((s) => s.isPlaying);
  const currentTrackId = useAppStore((s) => s.currentTrack.id);

  const [slideIndex, setSlideIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [holding, setHolding] = useState(false);
  const [progress, setProgress] = useState(0);
  const [aspect, setAspect] = useState<ShareCardAspect>("story");
  const [palette, setPalette] = useState<CoverPalette | null>(null);
  const [posterUrl, setPosterUrl] = useState<string | null>(null);
  const [posterBusy, setPosterBusy] = useState(false);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const statusTimerRef = useRef<number | null>(null);

  const heroTrack = stats.topTracks[0] ?? null;
  const heroTrackItem = topTrackList[0] ?? null;

  const slides = useMemo<SlideId[]>(() => {
    const list: SlideId[] = ["intro"];
    if (heroTrack) list.push("hero");
    if (stats.topTracks.length > 0) list.push("tracks");
    if (stats.topArtists.length > 0) list.push("artists");
    list.push("rhythm", "poster");
    return list;
  }, [heroTrack, stats.topTracks.length, stats.topArtists.length]);

  const currentSlide = slides[Math.min(slideIndex, slides.length - 1)] ?? "intro";
  const isLastSlide = slideIndex >= slides.length - 1;

  const archetype = useMemo(
    () => computeListenerArchetype(stats.hourlyActivity),
    [stats.hourlyActivity],
  );
  const archetypeTitle = useMemo(() => {
    switch (archetype.id) {
      case "night":
        return t("wrapped.archetype_night", { defaultValue: "Ночной слушатель" });
      case "morning":
        return t("wrapped.archetype_morning", { defaultValue: "Утренний меломан" });
      case "day":
        return t("wrapped.archetype_day", { defaultValue: "Дневной драйвер" });
      case "evening":
      default:
        return t("wrapped.archetype_evening", { defaultValue: "Вечерний эстет" });
    }
  }, [archetype.id, t]);
  const peakHourLabel = `${String(archetype.peakHour).padStart(2, "0")}:00`;

  // Reset state when opening
  useEffect(() => {
    if (!open) return;
    setSlideIndex(0);
    setProgress(0);
    setPaused(false);
    setHolding(false);
    setExportStatus(null);
  }, [open, periodLabel]);

  // Extract palette from #1 track cover
  useEffect(() => {
    if (!open) return;
    let alive = true;
    void extractCoverPalette(heroTrack?.coverUrl ?? null).then((p) => {
      if (alive) setPalette(p);
    });
    return () => {
      alive = false;
    };
  }, [open, heroTrack?.coverUrl]);

  // Clear toast timer on unmount
  useEffect(() => {
    return () => {
      if (statusTimerRef.current !== null) {
        window.clearTimeout(statusTimerRef.current);
      }
    };
  }, []);

  const showStatus = useCallback((msg: string) => {
    setExportStatus(msg);
    if (statusTimerRef.current !== null) {
      window.clearTimeout(statusTimerRef.current);
    }
    statusTimerRef.current = window.setTimeout(() => {
      statusTimerRef.current = null;
      setExportStatus(null);
    }, 2800);
  }, []);

  const goNext = useCallback(() => {
    setProgress(0);
    setSlideIndex((i) => Math.min(slides.length - 1, i + 1));
  }, [slides.length]);

  const goPrev = useCallback(() => {
    setProgress(0);
    setSlideIndex((i) => Math.max(0, i - 1));
  }, []);

  // Auto-advance timer (paused on final slide, while holding, or paused manually)
  useEffect(() => {
    if (!open || paused || holding || isLastSlide) return;
    const stepMs = 80;
    const timer = window.setInterval(() => {
      setProgress((prev) => {
        const next = prev + stepMs / SLIDE_DURATION_MS;
        if (next >= 1) {
          setSlideIndex((i) => Math.min(slides.length - 1, i + 1));
          return 0;
        }
        return next;
      });
    }, stepMs);
    return () => window.clearInterval(timer);
  }, [open, paused, holding, isLastSlide, slides.length]);

  // Keyboard shortcuts
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") goNext();
      else if (e.key === "ArrowLeft") goPrev();
      else if (e.key === " " && currentSlide !== "poster") {
        e.preventDefault();
        setPaused((p) => !p);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose, goNext, goPrev, currentSlide]);

  // Build poster canvas whenever modal is open and poster slide is active (or pre-render slightly)
  useEffect(() => {
    if (!open || currentSlide !== "poster") return;
    let alive = true;
    setPosterBusy(true);
    void renderWrappedCardCanvas({
      stats,
      periodLabel,
      aspect,
      palette,
      archetypeTitle,
      peakHourLabel,
      labels: {
        eyebrow: t("wrapped.eyebrow", { defaultValue: "GENESIS WRAPPED" }),
        totalTime: t("wrapped.total_time", { defaultValue: "ВРЕМЯ" }),
        plays: t("wrapped.plays", { defaultValue: "ПРОСЛУШИВАНИЙ" }),
        activeDays: t("wrapped.active_days", { defaultValue: "АКТИВНЫХ ДНЕЙ" }),
        topTracks: t("wrapped.top_tracks", { defaultValue: "Топ-5 треков" }),
        topArtists: t("wrapped.top_artists", { defaultValue: "Топ-5 исполнителей" }),
        streak: t("wrapped.streak_label", { defaultValue: "СЕРИЯ" }),
        peakHour: t("wrapped.peak_hour_label", { defaultValue: "ПИКОВЫЙ ЧАС" }),
        archetype: t("wrapped.archetype_label", { defaultValue: "ВАЙБ" }),
        watermark: t("wrapped.watermark", { defaultValue: "Yandex Music Genesis" }),
        daysSuffix: t("wrapped.days_suffix", { defaultValue: "дн." }),
      },
    })
      .then((canvas) => {
        if (!alive) return;
        canvasRef.current = canvas;
        try {
          setPosterUrl(canvas.toDataURL("image/png"));
        } catch {
          setPosterUrl(null);
        }
      })
      .finally(() => {
        if (alive) setPosterBusy(false);
      });
    return () => {
      alive = false;
    };
  }, [open, currentSlide, stats, periodLabel, aspect, palette, archetypeTitle, peakHourLabel, t]);

  const handleExport = useCallback(
    async (mode: "download" | "copy" | "share") => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const slug = periodLabel.replace(/\s+/g, "-").slice(0, 24);
      const fileName = `genesis-wrapped-${aspect}-${slug}.png`;
      const result = await exportPngCard(
        canvas,
        fileName,
        mode,
        t("wrapped.share_title", { defaultValue: "Мои итоги в Genesis" }),
      );
      if (result.ok) {
        if (result.kind === "saved") {
          showStatus(t("wrapped.status_saved", { defaultValue: "PNG сохранён" }));
        } else if (result.kind === "copied") {
          showStatus(t("wrapped.status_copied", { defaultValue: "Скопировано в буфер" }));
        } else {
          showStatus(t("wrapped.status_shared", { defaultValue: "Открыто меню отправки" }));
        }
      } else {
        showStatus(t("wrapped.status_failed", { defaultValue: "Не удалось экспортировать PNG" }));
      }
    },
    [aspect, periodLabel, showStatus, t],
  );

  const isHeroPlaying = Boolean(
    heroTrackItem && currentTrackId === heroTrackItem.id && isPlaying,
  );

  const handleSoundtrackToggle = () => {
    if (!heroTrackItem) return;
    if (currentTrackId === heroTrackItem.id) {
      togglePlay();
    } else {
      void playTrack(heroTrackItem, topTrackList);
    }
  };

  if (!open) return null;

  const primaryRgb = palette?.primary ?? [124, 58, 237];
  const secondaryRgb = palette?.secondary ?? [236, 72, 153];
  const timeDelta = formatDelta(stats.totalSeconds, stats.previousSeconds);
  const maxHourSec = Math.max(1, ...stats.hourlyActivity.map((h) => h.seconds));
  const maxArtistSec = Math.max(1, ...stats.topArtists.slice(0, 5).map((a) => a.seconds));
  const showCopy = canCopyPngToClipboard();
  const showShare = canNativeSharePng();

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t("wrapped.title", { defaultValue: "Итоги периода" })}
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/88 p-0 backdrop-blur-2xl sm:p-6"
    >
      <div
        className="relative flex h-full w-full flex-col overflow-hidden bg-[#090a0f] text-white sm:h-[min(860px,92vh)] sm:max-w-[520px] sm:rounded-[32px] sm:ring-1 sm:ring-white/15"
        style={{
          backgroundImage: `radial-gradient(circle at 18% 12%, rgba(${primaryRgb[0]}, ${primaryRgb[1]}, ${primaryRgb[2]}, 0.45), transparent 58%), radial-gradient(circle at 86% 84%, rgba(${secondaryRgb[0]}, ${secondaryRgb[1]}, ${secondaryRgb[2]}, 0.36), transparent 55%)`,
        }}
      >
        {/* Story progress bars */}
        <div className="z-20 flex gap-1.5 px-4 pt-4 sm:px-5 sm:pt-5">
          {slides.map((id, i) => {
            const fill = i < slideIndex ? 100 : i === slideIndex ? (isLastSlide ? 100 : progress * 100) : 0;
            return (
              <button
                key={id}
                type="button"
                aria-label={`${i + 1} / ${slides.length}`}
                onClick={() => {
                  setSlideIndex(i);
                  setProgress(0);
                }}
                className="h-1 flex-1 overflow-hidden rounded-full bg-white/20"
              >
                <div
                  className="h-full rounded-full bg-white transition-[width] duration-75 ease-linear"
                  style={{ width: `${fill}%` }}
                />
              </button>
            );
          })}
        </div>

        {/* Header controls */}
        <div className="z-20 flex items-center justify-between gap-2 px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2">
            <Sparkle size={16} weight="fill" className="shrink-0 text-white" />
            <span className="truncate text-xs font-extrabold uppercase tracking-[0.14em] text-white/90">
              {t("wrapped.eyebrow", { defaultValue: "GENESIS WRAPPED" })}
            </span>
            <span className="truncate rounded-full bg-white/12 px-2.5 py-0.5 text-[11px] font-semibold text-white/85">
              {periodLabel}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {heroTrackItem && (
              <button
                type="button"
                onClick={handleSoundtrackToggle}
                title={
                  isHeroPlaying
                    ? t("wrapped.soundtrack_pause", { defaultValue: "Пауза саундтрека" })
                    : t("wrapped.soundtrack_play", { defaultValue: "Включить #1 трек" })
                }
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
              >
                {isHeroPlaying ? <SpeakerHigh size={15} weight="fill" /> : <SpeakerSlash size={15} />}
              </button>
            )}
            {!isLastSlide && (
              <button
                type="button"
                onClick={() => setPaused((p) => !p)}
                aria-label={paused ? t("wrapped.resume", { defaultValue: "Продолжить" }) : t("wrapped.pause", { defaultValue: "Пауза" })}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
              >
                {paused ? <Play size={14} weight="fill" /> : <Pause size={14} weight="fill" />}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={t("wrapped.close", { defaultValue: "Закрыть" })}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
            >
              <X size={16} weight="bold" />
            </button>
          </div>
        </div>

        {/* Main slide canvas */}
        <div
          className="relative flex min-h-0 flex-1 flex-col justify-center px-6 pb-20 pt-2 sm:px-7"
          onPointerDown={() => {
            if (currentSlide !== "poster") setHolding(true);
          }}
          onPointerUp={() => setHolding(false)}
          onPointerCancel={() => setHolding(false)}
          onPointerLeave={() => setHolding(false)}
        >
          {/* Tap zones for mobile/mouse story navigation */}
          {currentSlide !== "poster" && (
            <>
              <button
                type="button"
                aria-label={t("wrapped.prev", { defaultValue: "Назад" })}
                onClick={goPrev}
                disabled={slideIndex === 0}
                className="absolute inset-y-0 left-0 z-10 w-[26%] cursor-pointer disabled:pointer-events-none"
              />
              <button
                type="button"
                aria-label={t("wrapped.next", { defaultValue: "Далее" })}
                onClick={goNext}
                className="absolute inset-y-0 right-0 z-10 w-[34%] cursor-pointer"
              />
            </>
          )}

          {currentSlide === "intro" && (
            <div className="space-y-6">
              <div className="inline-flex items-center gap-2 rounded-full bg-white/12 px-3.5 py-1 text-xs font-bold text-white/90">
                <Sparkle size={14} weight="fill" />
                {archetypeTitle}
              </div>
              <div className="space-y-2">
                <p className="text-sm font-semibold uppercase tracking-wider text-white/60">
                  {t("wrapped.intro_kicker", { defaultValue: "За этот период ты слушал" })}
                </p>
                <div className="font-display text-5xl font-black leading-none tracking-tight sm:text-6xl">
                  {formatDurationLong(stats.totalSeconds)}
                </div>
                {timeDelta && (
                  <p className="text-sm font-semibold text-white/75">
                    {timeDelta.direction === "up" ? "↑" : timeDelta.direction === "down" ? "↓" : "•"}{" "}
                    {timeDelta.text}{" "}
                    {t("wrapped.vs_previous", { defaultValue: "к прошлому периоду" })}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2">
                <div className="rounded-2xl bg-white/8 p-4 ring-1 ring-white/10">
                  <div className="text-xs font-semibold text-white/60">
                    {t("wrapped.plays", { defaultValue: "ПРОСЛУШИВАНИЙ" })}
                  </div>
                  <div className="mt-1 font-display text-3xl font-extrabold">{stats.totalPlays}</div>
                </div>
                <div className="rounded-2xl bg-white/8 p-4 ring-1 ring-white/10">
                  <div className="text-xs font-semibold text-white/60">
                    {t("wrapped.active_days", { defaultValue: "АКТИВНЫХ ДНЕЙ" })}
                  </div>
                  <div className="mt-1 font-display text-3xl font-extrabold">
                    {stats.activeDays} {t("wrapped.days_suffix", { defaultValue: "дн." })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {currentSlide === "hero" && heroTrack && (
            <div className="flex flex-col items-center space-y-6 text-center">
              <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-white/70">
                {t("wrapped.hero_kicker", { defaultValue: "Трек #1 периода" })}
              </p>
              <div className="relative h-56 w-56 overflow-hidden rounded-3xl bg-white/10 shadow-2xl ring-1 ring-white/20 sm:h-64 sm:w-64">
                {heroTrack.coverUrl ? (
                  <img
                    src={heroTrack.coverUrl}
                    alt={heroTrack.title}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center">
                    <MusicNotes size={64} weight="duotone" className="text-white/60" />
                  </div>
                )}
              </div>
              <div className="max-w-full space-y-1.5">
                <h2 className="font-display text-3xl font-black leading-tight tracking-tight sm:text-4xl">
                  {heroTrack.title}
                </h2>
                <p className="text-base font-semibold text-white/70">{heroTrack.artist}</p>
              </div>
              <div className="inline-flex items-center gap-3 rounded-full bg-white/10 px-4 py-2 text-xs font-bold text-white/90 ring-1 ring-white/15">
                <span>{formatDurationLong(heroTrack.seconds)}</span>
                <span className="h-1 w-1 rounded-full bg-white/40" />
                <span>
                  {heroTrack.plays} {t("wrapped.plays_short", { defaultValue: "раз" })}
                </span>
              </div>
            </div>
          )}

          {currentSlide === "tracks" && (
            <div className="space-y-5">
              <h2 className="font-display text-3xl font-black tracking-tight">
                {t("wrapped.top_tracks", { defaultValue: "Топ-5 треков" })}
              </h2>
              <div className="space-y-2.5">
                {stats.topTracks.slice(0, 5).map((tr, i) => (
                  <div
                    key={tr.trackId}
                    className="flex items-center gap-3 rounded-2xl bg-white/8 p-2.5 ring-1 ring-white/10"
                  >
                    <span className="w-6 text-center font-display text-lg font-black text-white/60">
                      {i + 1}
                    </span>
                    {tr.coverUrl ? (
                      <img
                        src={tr.coverUrl}
                        alt={tr.title}
                        className="h-11 w-11 shrink-0 rounded-xl object-cover"
                      />
                    ) : (
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/10">
                        <MusicNotes size={18} className="text-white/60" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-bold text-white">{tr.title}</div>
                      <div className="truncate text-xs text-white/65">{tr.artist}</div>
                    </div>
                    <span className="shrink-0 text-xs font-bold text-white/75">
                      {formatDurationLong(tr.seconds)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {currentSlide === "artists" && (
            <div className="space-y-5">
              <div className="space-y-1">
                <h2 className="font-display text-3xl font-black tracking-tight">
                  {t("wrapped.top_artists", { defaultValue: "Топ-5 исполнителей" })}
                </h2>
                <p className="text-xs font-semibold text-white/65">
                  {t("wrapped.unique_artists_count", {
                    count: stats.uniqueArtists,
                    defaultValue: `Всего уникальных: ${stats.uniqueArtists}`,
                  })}
                </p>
              </div>
              <div className="space-y-3">
                {stats.topArtists.slice(0, 5).map((ar, i) => {
                  const pct = Math.max(12, Math.round((ar.seconds / maxArtistSec) * 100));
                  return (
                    <div key={ar.artist} className="space-y-1.5">
                      <div className="flex items-baseline justify-between gap-2 text-sm">
                        <span className="truncate font-bold">
                          {i + 1}. {ar.artist}
                        </span>
                        <span className="shrink-0 text-xs font-semibold text-white/70">
                          {formatDurationLong(ar.seconds)}
                        </span>
                      </div>
                      <div className="h-2.5 overflow-hidden rounded-full bg-white/10">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${pct}%`,
                            background: `linear-gradient(90deg, rgb(${primaryRgb[0]}, ${primaryRgb[1]}, ${primaryRgb[2]}), rgb(${secondaryRgb[0]}, ${secondaryRgb[1]}, ${secondaryRgb[2]}))`,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {currentSlide === "rhythm" && (
            <div className="space-y-6">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-widest text-white/65">
                  <Fire size={15} weight="fill" className="text-orange-400" />
                  {t("wrapped.rhythm_title", { defaultValue: "Твой ритм дня" })}
                </div>
                <h2 className="font-display text-4xl font-black tracking-tight">
                  {archetypeTitle}
                </h2>
                <p className="text-sm text-white/70">
                  {t("wrapped.peak_hour_desc", {
                    hour: peakHourLabel,
                    defaultValue: `Пик прослушиваний — около ${peakHourLabel}`,
                  })}
                </p>
              </div>

              <div className="flex h-36 items-end gap-1 rounded-2xl bg-white/6 p-3.5 ring-1 ring-white/10">
                {Array.from({ length: 24 }, (_, hour) => {
                  const sec = stats.hourlyActivity.find((b) => b.hour === hour)?.seconds ?? 0;
                  const pct = sec > 0 ? Math.max(8, Math.round((sec / maxHourSec) * 100)) : 4;
                  const isPeak = hour === archetype.peakHour && sec > 0;
                  return (
                    <div
                      key={hour}
                      className="flex-1 rounded-t-sm transition-all"
                      style={{
                        height: `${pct}%`,
                        backgroundColor: isPeak
                          ? `rgb(${secondaryRgb[0]}, ${secondaryRgb[1]}, ${secondaryRgb[2]})`
                          : "rgba(255,255,255,0.28)",
                      }}
                    />
                  );
                })}
              </div>

              <div className="grid grid-cols-3 gap-2.5 text-center">
                <div className="rounded-2xl bg-white/8 p-3 ring-1 ring-white/10">
                  <div className="text-[11px] font-semibold text-white/60">
                    {t("wrapped.streak_label", { defaultValue: "СЕРИЯ" })}
                  </div>
                  <div className="mt-1 font-display text-xl font-black">
                    {stats.bestStreakDays} {t("wrapped.days_suffix", { defaultValue: "дн." })}
                  </div>
                </div>
                <div className="rounded-2xl bg-white/8 p-3 ring-1 ring-white/10">
                  <div className="text-[11px] font-semibold text-white/60">
                    {t("wrapped.tracks_short", { defaultValue: "ТРЕКОВ" })}
                  </div>
                  <div className="mt-1 font-display text-xl font-black">{stats.uniqueTracks}</div>
                </div>
                <div className="rounded-2xl bg-white/8 p-3 ring-1 ring-white/10">
                  <div className="text-[11px] font-semibold text-white/60">
                    {t("wrapped.albums_short", { defaultValue: "АЛЬБОМОВ" })}
                  </div>
                  <div className="mt-1 font-display text-xl font-black">{stats.uniqueAlbums}</div>
                </div>
              </div>
            </div>
          )}

          {currentSlide === "poster" && (
            <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4">
              <div className="flex items-center gap-1.5 rounded-full bg-white/10 p-1 ring-1 ring-white/15">
                {(["story", "square"] as ShareCardAspect[]).map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => setAspect(a)}
                    className={`rounded-full px-3.5 py-1 text-xs font-bold transition-colors ${
                      aspect === a ? "bg-white text-black" : "text-white/75 hover:text-white"
                    }`}
                  >
                    {a === "story" ? "9:16" : "1:1"}
                  </button>
                ))}
              </div>

              <div
                className={`relative flex w-full max-w-[330px] items-center justify-center overflow-hidden rounded-2xl bg-black/40 shadow-2xl ring-1 ring-white/15 ${
                  aspect === "story" ? "aspect-[9/16] max-h-[52vh]" : "aspect-square max-h-[44vh]"
                }`}
              >
                {posterUrl ? (
                  <img
                    src={posterUrl}
                    alt={t("wrapped.title", { defaultValue: "Итоги периода" })}
                    className={`h-full w-full object-contain transition-opacity ${
                      posterBusy ? "opacity-60" : "opacity-100"
                    }`}
                  />
                ) : (
                  <div className="text-xs text-white/60">
                    {t("wrapped.generating", { defaultValue: "Создаём карточку..." })}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  disabled={!posterUrl || posterBusy}
                  onClick={() => void handleExport("download")}
                  className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-extrabold text-black transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  <DownloadSimple size={15} weight="bold" />
                  {t("wrapped.save_png", { defaultValue: "Сохранить PNG" })}
                </button>
                {showCopy && (
                  <button
                    type="button"
                    disabled={!posterUrl || posterBusy}
                    onClick={() => void handleExport("copy")}
                    className="inline-flex items-center gap-2 rounded-full bg-white/14 px-4 py-2 text-xs font-bold text-white ring-1 ring-white/20 transition-colors hover:bg-white/22 disabled:opacity-50"
                  >
                    <Copy size={15} weight="bold" />
                    {t("wrapped.copy", { defaultValue: "Копировать" })}
                  </button>
                )}
                {showShare && (
                  <button
                    type="button"
                    disabled={!posterUrl || posterBusy}
                    onClick={() => void handleExport("share")}
                    className="inline-flex items-center gap-2 rounded-full bg-white/14 px-4 py-2 text-xs font-bold text-white ring-1 ring-white/20 transition-colors hover:bg-white/22 disabled:opacity-50"
                  >
                    <ShareNetwork size={15} weight="bold" />
                    {t("wrapped.share", { defaultValue: "Поделиться" })}
                  </button>
                )}
              </div>

              {exportStatus && (
                <div className="rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-semibold text-emerald-200 ring-1 ring-emerald-400/30">
                  {exportStatus}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Bottom nav buttons */}
        <div className="absolute inset-x-0 bottom-0 z-20 flex items-center justify-between px-4 pb-4 sm:px-5 sm:pb-5">
          <button
            type="button"
            onClick={goPrev}
            disabled={slideIndex === 0}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20 disabled:opacity-25"
            aria-label={t("wrapped.prev", { defaultValue: "Назад" })}
          >
            <CaretLeft size={18} weight="bold" />
          </button>
          <span className="text-xs font-semibold text-white/60">
            {slideIndex + 1} / {slides.length}
          </span>
          <button
            type="button"
            onClick={isLastSlide ? onClose : goNext}
            className="flex h-10 items-center justify-center gap-1 rounded-full bg-white/12 px-3.5 text-xs font-bold text-white transition-colors hover:bg-white/22"
          >
            {isLastSlide ? (
              <span>{t("wrapped.done", { defaultValue: "Готово" })}</span>
            ) : (
              <CaretRight size={18} weight="bold" />
            )}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
