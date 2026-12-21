import { useEffect } from "react";
import { createPortal } from "react-dom";
import {
  Bluetooth,
  Car,
  Heart,
  MusicNotes,
  Pause,
  Play,
  Queue,
  SkipBack,
  SkipForward,
  ThumbsDown,
  X,
} from "@phosphor-icons/react";
import { useTranslation } from "react-i18next";
import { useShallow } from "zustand/react/shallow";
import { WaveIcon } from "../../components/GenesisIcons";
import { useAppStore } from "../../store/appStore";

function formatTime(sec: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(sec) ? sec : 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function CarModeOverlay() {
  const { t } = useTranslation();
  const {
    carModeOpen,
    currentTrack,
    currentCoverUrl,
    isPlaying,
    positionSec,
    likedIds,
    likedTracks,
    activeAudioOutput,
    setCarModeOpen,
    togglePlay,
    playNext,
    playPrev,
    seekTo,
    markTrackLiked,
    dislikeTrack,
    startWave,
    playTrack,
    setNowPlayingOpen,
  } = useAppStore(
    useShallow((s) => ({
      carModeOpen: s.carModeOpen,
      currentTrack: s.currentTrack,
      currentCoverUrl: s.currentCoverUrl,
      isPlaying: s.isPlaying,
      positionSec: s.positionSec,
      likedIds: s.likedIds,
      likedTracks: s.likedTracks,
      activeAudioOutput: s.activeAudioOutput,
      setCarModeOpen: s.setCarModeOpen,
      togglePlay: s.togglePlay,
      playNext: s.playNext,
      playPrev: s.playPrev,
      seekTo: s.seekTo,
      markTrackLiked: s.markTrackLiked,
      dislikeTrack: s.dislikeTrack,
      startWave: s.startWave,
      playTrack: s.playTrack,
      setNowPlayingOpen: s.setNowPlayingOpen,
    })),
  );

  // Keep screen awake while Car Mode is open (Wake Lock API)
  useEffect(() => {
    if (!carModeOpen) return;
    let sentinel: { release: () => Promise<void> } | null = null;
    let active = true;

    const acquire = async () => {
      try {
        const nav = navigator as Navigator & {
          wakeLock?: { request: (type: "screen") => Promise<{ release: () => Promise<void> }> };
        };
        if (nav.wakeLock?.request) {
          const lock = await nav.wakeLock.request("screen");
          if (active) sentinel = lock;
          else void lock.release().catch(() => {});
        }
      } catch {
        // Wake Lock may be unavailable or denied in WebView
      }
    };
    void acquire();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCarModeOpen(false);
    };
    window.addEventListener("keydown", onKey);

    return () => {
      active = false;
      window.removeEventListener("keydown", onKey);
      if (sentinel) {
        void sentinel.release().catch(() => {});
      }
    };
  }, [carModeOpen, setCarModeOpen]);

  if (!carModeOpen) return null;

  const isIdle = !currentTrack || currentTrack.id === "idle";
  const isLiked = !isIdle && likedIds.has(currentTrack.id);
  const safeDuration = Math.max(0, Number.isFinite(currentTrack.durationSec) ? currentTrack.durationSec : 0);
  const safePosition = Math.max(0, Math.min(safeDuration || positionSec, positionSec));
  const progressPct = safeDuration > 0 ? (safePosition / safeDuration) * 100 : 0;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t("carMode.title", { defaultValue: "Режим авто" })}
      style={{
        paddingTop: "max(1rem, env(safe-area-inset-top))",
        paddingBottom: "max(1.25rem, env(safe-area-inset-bottom))",
      }}
      className="fixed inset-0 z-[130] flex flex-col justify-between bg-[#07080b] px-5 text-white sm:px-10"
    >
      {/* Top bar */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent/20 text-accent">
            {activeAudioOutput?.kind === "bluetooth" ? (
              <Bluetooth size={20} weight="bold" />
            ) : (
              <Car size={20} weight="fill" />
            )}
          </div>
          <div className="min-w-0">
            <div className="text-sm font-extrabold uppercase tracking-wider text-white/95">
              {t("carMode.title", { defaultValue: "Режим авто" })}
            </div>
            <div className="truncate text-xs text-white/60">
              {activeAudioOutput?.name ?? t("carMode.audio_ready", { defaultValue: "Готов к дороге" })}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setCarModeOpen(false)}
          className="inline-flex min-h-[48px] shrink-0 items-center gap-2 rounded-full bg-white/12 px-5 text-sm font-bold text-white ring-1 ring-white/20 transition-colors active:bg-white/25 hover:bg-white/20"
        >
          <X size={18} weight="bold" />
          <span>{t("carMode.exit", { defaultValue: "Выйти" })}</span>
        </button>
      </div>

      {/* Center track info & seek */}
      <div className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center gap-5 py-4 text-center">
        <div className="h-44 w-44 overflow-hidden rounded-3xl bg-white/8 shadow-2xl ring-1 ring-white/15 sm:h-56 sm:w-56">
          {currentCoverUrl ? (
            <img
              src={currentCoverUrl}
              alt={currentTrack.title}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center">
              <MusicNotes size={64} weight="duotone" className="text-white/40" />
            </div>
          )}
        </div>

        <div className="w-full space-y-1.5">
          <h2 className="truncate font-display text-3xl font-black tracking-tight sm:text-4xl">
            {isIdle
              ? t("carMode.nothing_playing", { defaultValue: "Ничего не играет" })
              : currentTrack.title}
          </h2>
          <p className="truncate text-lg font-semibold text-white/65">
            {isIdle
              ? t("carMode.tap_wave", { defaultValue: "Запусти «Мою волну» внизу" })
              : currentTrack.artist}
          </p>
        </div>

        {/* Thick driving progress bar */}
        <div className="w-full space-y-2 pt-1">
          <div className="relative h-4 w-full overflow-hidden rounded-full bg-white/15">
            <div
              className="h-full rounded-full bg-accent transition-[width] duration-150"
              style={{ width: `${Math.min(100, Math.max(0, progressPct))}%` }}
            />
            <input
              type="range"
              min={0}
              max={Math.max(1, safeDuration)}
              step={1}
              value={safePosition}
              disabled={isIdle || safeDuration <= 0}
              onChange={(e) => seekTo(Number(e.target.value))}
              aria-label={t("carMode.seek", { defaultValue: "Перемотка" })}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
          </div>
          <div className="flex justify-between font-mono text-xs font-bold tabular-nums text-white/60">
            <span>{formatTime(safePosition)}</span>
            <span>{formatTime(safeDuration)}</span>
          </div>
        </div>
      </div>

      {/* Large controls */}
      <div className="mx-auto w-full max-w-xl space-y-4">
        {/* Primary transport */}
        <div className="flex items-center justify-center gap-6 sm:gap-8">
          <button
            type="button"
            onClick={() => void playPrev()}
            aria-label={t("carMode.prev", { defaultValue: "Предыдущий" })}
            className="flex h-16 w-16 items-center justify-center rounded-full bg-white/12 text-white ring-1 ring-white/15 transition-transform active:scale-95 hover:bg-white/20 sm:h-20 sm:w-20"
          >
            <SkipBack size={30} weight="fill" />
          </button>

          <button
            type="button"
            onClick={() => {
              if (isIdle) {
                void startWave(false, "user:onyourwave", null);
              } else {
                togglePlay();
              }
            }}
            aria-label={isPlaying ? t("carMode.pause", { defaultValue: "Пауза" }) : t("carMode.play", { defaultValue: "Играть" })}
            className="flex h-24 w-24 items-center justify-center rounded-full bg-accent text-accent-fg shadow-2xl transition-transform active:scale-95 hover:opacity-95 sm:h-28 sm:w-28"
          >
            {isPlaying ? <Pause size={44} weight="fill" /> : <Play size={44} weight="fill" className="translate-x-0.5" />}
          </button>

          <button
            type="button"
            onClick={() => void playNext()}
            aria-label={t("carMode.next", { defaultValue: "Следующий" })}
            className="flex h-16 w-16 items-center justify-center rounded-full bg-white/12 text-white ring-1 ring-white/15 transition-transform active:scale-95 hover:bg-white/20 sm:h-20 sm:w-20"
          >
            <SkipForward size={30} weight="fill" />
          </button>
        </div>

        {/* Like / Dislike */}
        <div className="flex gap-3">
          <button
            type="button"
            disabled={isIdle}
            onClick={() => void dislikeTrack(currentTrack.id)}
            className="flex h-14 flex-1 items-center justify-center gap-2 rounded-2xl bg-white/10 text-sm font-bold text-white/90 ring-1 ring-white/12 transition-colors active:bg-white/25 hover:bg-white/16 disabled:opacity-35"
          >
            <ThumbsDown size={22} weight="bold" />
            <span>{t("carMode.dislike", { defaultValue: "Не нравится" })}</span>
          </button>

          <button
            type="button"
            disabled={isIdle}
            onClick={() => void markTrackLiked(currentTrack.id, !isLiked)}
            className={`flex h-14 flex-1 items-center justify-center gap-2 rounded-2xl text-sm font-bold ring-1 transition-colors disabled:opacity-35 ${
              isLiked
                ? "bg-rose-500/25 text-rose-200 ring-rose-400/50"
                : "bg-white/10 text-white/90 ring-white/12 active:bg-white/25 hover:bg-white/16"
            }`}
          >
            <Heart size={22} weight={isLiked ? "fill" : "bold"} />
            <span>{t("carMode.like", { defaultValue: "Нравится" })}</span>
          </button>
        </div>

        {/* Quick sources */}
        <div className="grid grid-cols-3 gap-2.5">
          <button
            type="button"
            onClick={() => void startWave(false, "user:onyourwave", null)}
            className="flex h-14 items-center justify-center gap-1.5 rounded-2xl bg-white/8 px-2 text-xs font-bold text-white/90 ring-1 ring-white/12 transition-colors active:bg-white/20 hover:bg-white/15 sm:text-sm"
          >
            <WaveIcon size={18} weight="fill" className="text-accent" />
            <span className="truncate">{t("carMode.wave", { defaultValue: "Волна" })}</span>
          </button>
          <button
            type="button"
            disabled={likedTracks.length === 0}
            onClick={() => {
              if (likedTracks.length > 0) {
                void playTrack(likedTracks[0], likedTracks, { autoplay: true });
              }
            }}
            className="flex h-14 items-center justify-center gap-1.5 rounded-2xl bg-white/8 px-2 text-xs font-bold text-white/90 ring-1 ring-white/12 transition-colors active:bg-white/20 hover:bg-white/15 disabled:opacity-35 sm:text-sm"
          >
            <Heart size={18} weight="fill" />
            <span className="truncate">{t("carMode.liked", { defaultValue: "Любимые" })}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setCarModeOpen(false);
              setNowPlayingOpen(true);
            }}
            className="flex h-14 items-center justify-center gap-1.5 rounded-2xl bg-white/8 px-2 text-xs font-bold text-white/90 ring-1 ring-white/12 transition-colors active:bg-white/20 hover:bg-white/15 sm:text-sm"
          >
            <Queue size={18} weight="bold" />
            <span className="truncate">{t("carMode.queue", { defaultValue: "Плеер" })}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
