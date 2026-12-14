import { useRef, useState } from "react";
import {
  ArrowsOutSimple,
  CircleNotch,
  Desktop,
  Disc,
  DotsThree,
  Heart,
  HeartBreak,
  Pause,
  Play,
  Queue,
  Repeat,
  RepeatOnce,
  Shuffle,
  SkipBack,
  SkipForward,
  SpeakerHigh,
} from "@phosphor-icons/react";
import { tauriApi } from "../../api/tauriApi";
import { LyricsIcon } from "../../components/GenesisIcons";
import { MarqueeText } from "../../components/MarqueeText";
import { useAppStore } from "../../store/appStore";
import { DevicesPopoverButton } from "../devices/DevicesPopoverButton";
import { EqPopoverButton } from "./EqPopoverButton";
import { VolumeControl } from "./VolumeControl";
import { WaveTimeline } from "./WaveTimeline";

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function PlayerBar() {
  const {
    currentTrack,
    currentTrackRaw,
    currentCoverUrl,
    currentAlbumId,
    hasPlayedTrack,
    isPlaying,
    isBuffering,
    positionSec,
    shuffle,
    repeat,
    waveActive,
    timelineWaveMode,
    timelineAccentColor,
    playerBarStyle,
    playerBarInset,
    drawer,
    bootstrap,
    ynisonState,
    ynisonControlTargetId,
    setDevicesPopoverOpen,
    likedIds,
    dislikedIds,
    togglePlay,
    playNext,
    playPrev,
    seekTo,
    toggleShuffle,
    cycleRepeat,
    toggleDrawer,
    setNowPlayingOpen,
    markTrackLiked,
    dislikeTrack,
    navigate,
    openTrackMenu,
  } = useAppStore();

  const isLiked = hasPlayedTrack && likedIds.has(currentTrack.id);
  const isDisliked = hasPlayedTrack && dislikedIds.has(currentTrack.id);
  const effectiveRepeat = waveActive && repeat === "all" ? "off" : repeat;
  const repeatTitle =
    effectiveRepeat === "one"
      ? "Повтор текущего трека"
      : effectiveRepeat === "all"
        ? "Повтор списка"
        : waveActive
          ? "Повтор: выкл (в потоке только повтор трека)"
          : "Повтор: выкл";
  const waveInBar = timelineWaveMode === "everywhere";
  const isFillBar = playerBarStyle === "fill";
  const ourDeviceId = bootstrap?.deviceId;
  const remoteTargetDevice =
    ynisonControlTargetId && ourDeviceId && ynisonControlTargetId !== ourDeviceId
      ? ynisonState?.devices.find((d) => d.deviceId === ynisonControlTargetId) ??
        null
      : null;
  const isRemoteControlling = Boolean(
    ynisonControlTargetId && ourDeviceId && ynisonControlTargetId !== ourDeviceId,
  );
  const artists = currentTrackRaw?.artists ?? [];
  const footerRef = useRef<HTMLElement>(null);
  const [draggingSeek, setDraggingSeek] = useState(false);

  const progressPct =
    hasPlayedTrack && currentTrack.durationSec > 0
      ? Math.max(0, Math.min(100, (positionSec / currentTrack.durationSec) * 100))
      : 0;

  function seekFromPointer(clientX: number) {
    if (!hasPlayedTrack || currentTrack.durationSec <= 0 || !footerRef.current) {
      return;
    }
    const rect = footerRef.current.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    seekTo(ratio * currentTrack.durationSec);
  }

  function isInteractiveTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    return Boolean(target.closest("button, input, select, a, [role='slider']"));
  }

  async function handleLikeCurrent() {
    if (!hasPlayedTrack) return;
    const next = !isLiked;
    markTrackLiked(currentTrack.id, next);
    try {
      await tauriApi.toggleTrackLike(currentTrack.id, next);
    } catch {
      markTrackLiked(currentTrack.id, !next);
    }
  }

  return (
    <div className="relative z-20 flex shrink-0 flex-col">
      <footer
        ref={footerRef}
        onPointerDown={(e) => {
          if (!isFillBar || !hasPlayedTrack || isInteractiveTarget(e.target)) return;
          setDraggingSeek(true);
          seekFromPointer(e.clientX);
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!draggingSeek) return;
          seekFromPointer(e.clientX);
        }}
        onPointerUp={(e) => {
          if (!draggingSeek) return;
          setDraggingSeek(false);
          try {
            (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
          } catch {
            // ignore
          }
        }}
        className={`relative z-20 flex h-20 shrink-0 items-center justify-between bg-bg/45 backdrop-blur-md transition-colors duration-500 ${
          playerBarInset ? "gap-3 px-4 xl:gap-4 xl:px-5" : "gap-4 px-5"
        } ${isFillBar && hasPlayedTrack ? "cursor-ew-resize select-none" : ""}`}
      >
      {/* Full-bar progress fill (when playerBarStyle === "fill") */}
      {isFillBar && hasPlayedTrack && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
        >
          <div
            style={{
              transform: `scaleX(${Math.max(0, Math.min(1, progressPct / 100))})`,
              background: timelineAccentColor
                ? "linear-gradient(90deg, rgba(var(--cover-rgb), 0.14) 0%, rgba(var(--cover-rgb), 0.30) 100%)"
                : "linear-gradient(90deg, color-mix(in oklch, var(--fg) 8%, transparent) 0%, color-mix(in oklch, var(--fg) 16%, transparent) 100%)",
            }}
            className="absolute inset-0 origin-left transition-transform duration-150 ease-linear"
          />
          <div
            style={{
              left: `${progressPct}%`,
              backgroundColor: timelineAccentColor
                ? "rgba(var(--cover-rgb), 0.75)"
                : "color-mix(in oklch, var(--fg) 55%, transparent)",
            }}
            className="absolute inset-y-0 w-[2px]"
          />
        </div>
      )}

      {/* Left: Enlarged Cover + Clickable Track Title (→ Album) & Artist (→ Profile) */}
      <div
        className={`relative z-10 flex min-w-0 items-center gap-3.5 ${
          playerBarInset ? "w-56 lg:w-64 xl:w-80" : "w-80"
        }`}
      >
        <button
          aria-label="Развернуть экран «Сейчас играет»"
          onClick={() => hasPlayedTrack && setNowPlayingOpen(true)}
          className="group relative h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-surface-2 shadow-lg"
        >
          {currentCoverUrl ? (
            <img
              src={currentCoverUrl}
              alt={currentTrack.title}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-subtle">
              <Disc size={22} weight="duotone" />
            </div>
          )}
          {hasPlayedTrack && (
            <div className="absolute inset-0 flex items-center justify-center bg-bg/60 opacity-0 transition-opacity group-hover:opacity-100">
              <ArrowsOutSimple size={18} weight="bold" className="text-fg" />
            </div>
          )}
        </button>

        <div className="min-w-0 flex-1">
          {hasPlayedTrack && currentAlbumId ? (
            <button
              onClick={() =>
                navigate({
                  view: "album",
                  albumId: currentAlbumId,
                  highlightTrackId: currentTrack.id,
                })
              }
              className="block w-full max-w-full text-left text-sm font-semibold text-fg transition-colors hover:text-accent hover:underline"
            >
              <MarqueeText>{currentTrack.title}</MarqueeText>
            </button>
          ) : (
            <MarqueeText className="text-sm font-semibold text-fg">
              {currentTrack.title}
            </MarqueeText>
          )}

          <MarqueeText className="text-xs text-muted">
            {hasPlayedTrack && artists.length > 0 ? (
              artists.map((art, i) => (
                <span key={art.id}>
                  <button
                    onClick={() =>
                      navigate({ view: "artist", artistId: art.id })
                    }
                    className="transition-colors hover:text-fg hover:underline"
                  >
                    {art.name}
                  </button>
                  {i < artists.length - 1 ? ", " : ""}
                </span>
              ))
            ) : (
              <span>{currentTrack.artist}</span>
            )}
          </MarqueeText>
        </div>
      </div>

      {/* Center: Transport (with Like & Dislike integrated!) + WaveTimeline */}
      <div className="relative z-10 flex max-w-xl flex-1 flex-col items-center gap-1">
        <div className="flex items-center gap-3.5">
          <button
            aria-label="Перемешать"
            onClick={toggleShuffle}
            className={`rounded-full p-1.5 transition-colors hover:text-fg ${
              shuffle ? "text-accent" : "text-fg/75"
            }`}
          >
            <Shuffle size={16} weight={shuffle ? "bold" : "regular"} />
          </button>

          <button
            aria-label={isDisliked ? "Убрать дизлайк" : "Не нравится"}
            title={isDisliked ? "Убрать дизлайк" : "Не нравится (пропустить)"}
            disabled={!hasPlayedTrack}
            onClick={() => hasPlayedTrack && void dislikeTrack(currentTrack.id)}
            className={`rounded-full p-1.5 transition-colors hover:bg-hover disabled:opacity-30 ${
              isDisliked ? "text-danger" : "text-fg/75 hover:text-danger"
            }`}
          >
            <HeartBreak size={18} weight={isDisliked ? "fill" : "regular"} />
          </button>

          <button
            aria-label="Предыдущий трек"
            onClick={() => void playPrev()}
            className="rounded-full p-1 text-fg/80 transition-colors hover:text-fg"
          >
            <SkipBack size={18} weight="fill" />
          </button>

          <button
            aria-label={isPlaying ? "Пауза" : "Воспроизвести"}
            onClick={togglePlay}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-accent text-accent-fg shadow-md transition-transform hover:scale-105 active:scale-95"
          >
            {isBuffering ? (
              <CircleNotch size={18} weight="bold" className="animate-spin" />
            ) : isPlaying ? (
              <Pause size={18} weight="fill" />
            ) : (
              <Play size={18} weight="fill" className="ml-0.5" />
            )}
          </button>

          <button
            aria-label="Следующий трек"
            onClick={() => void playNext()}
            className="rounded-full p-1 text-fg/80 transition-colors hover:text-fg"
          >
            <SkipForward size={18} weight="fill" />
          </button>

          <button
            aria-label={isLiked ? "Убрать из любимых" : "Мне нравится"}
            disabled={!hasPlayedTrack}
            onClick={() => void handleLikeCurrent()}
            className={`rounded-full p-1.5 transition-colors hover:bg-hover disabled:opacity-30 ${
              isLiked ? "text-accent" : "text-fg/75 hover:text-fg"
            }`}
          >
            <Heart size={18} weight={isLiked ? "fill" : "regular"} />
          </button>

          <button
            aria-label={repeatTitle}
            title={repeatTitle}
            onClick={cycleRepeat}
            className={`rounded-full p-1.5 transition-colors hover:text-fg ${
              effectiveRepeat !== "off" ? "text-accent" : "text-fg/75"
            }`}
          >
            {effectiveRepeat === "one" ? (
              <RepeatOnce size={16} weight="bold" />
            ) : (
              <Repeat
                size={16}
                weight={effectiveRepeat === "all" ? "bold" : "regular"}
              />
            )}
          </button>
        </div>

        {isFillBar ? (
          <div className="font-mono text-[11px] tabular-nums text-subtle">
            {formatTime(positionSec)} / {formatTime(currentTrack.durationSec)}
          </div>
        ) : (
          <div className="flex w-full items-center gap-2 font-mono text-xs tabular-nums text-subtle">
            <span className="w-9 text-right">{formatTime(positionSec)}</span>
            <WaveTimeline
              currentSec={positionSec}
              durationSec={currentTrack.durationSec}
              isPlaying={isPlaying}
              waveEnabled={waveInBar}
              onSeek={seekTo}
            />
            <span className="w-9">{formatTime(currentTrack.durationSec)}</span>
          </div>
        )}
      </div>

      {/* Right: FLAC Quality, Drawers, Inline Hover Volume, Fullscreen */}
      <div
        className={`relative z-10 flex items-center justify-end gap-1.5 ${
          playerBarInset ? "min-w-0 shrink-0 xl:min-w-72" : "min-w-72"
        }`}
      >
        <div className="mr-1">
          <EqPopoverButton direction="up" />
        </div>

        <button
          aria-label="Тексты"
          onClick={() => toggleDrawer("lyrics")}
          className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors hover:bg-hover ${
            drawer === "lyrics" ? "text-accent" : "text-fg/75 hover:text-fg"
          }`}
        >
          <LyricsIcon
            size={18}
            weight={drawer === "lyrics" ? "fill" : "regular"}
          />
        </button>

        <button
          aria-label="Очередь"
          onClick={() => toggleDrawer("queue")}
          className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors hover:bg-hover ${
            drawer === "queue" ? "text-accent" : "text-fg/75 hover:text-fg"
          }`}
        >
          <Queue size={18} weight={drawer === "queue" ? "fill" : "regular"} />
        </button>

        <DevicesPopoverButton />

        <VolumeControl direction="up" />

        <button
          aria-label="Экран «Сейчас играет»"
          disabled={!hasPlayedTrack}
          onClick={() => setNowPlayingOpen(true)}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-fg/75 transition-colors hover:bg-hover hover:text-fg disabled:opacity-30"
        >
          <ArrowsOutSimple size={17} weight="regular" />
        </button>

        {hasPlayedTrack && currentTrackRaw && (
          <button
            aria-label="Действия с треком"
            title="Прочее"
            onClick={(e) =>
              openTrackMenu(currentTrackRaw, e.clientX - 200, e.clientY - 260)
            }
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-fg/75 transition-colors hover:bg-hover hover:text-fg"
          >
            <DotsThree size={20} weight="bold" />
          </button>
        )}
      </div>
    </footer>
    {isRemoteControlling && (
      <button
        type="button"
        onClick={() => setDevicesPopoverOpen(true)}
        className="flex h-6 w-full items-center justify-end gap-1.5 bg-accent px-5 text-[11px] font-semibold text-accent-fg transition-opacity hover:opacity-95"
      >
        {remoteTargetDevice?.deviceType === "speaker" ? (
          <SpeakerHigh size={13} weight="fill" />
        ) : (
          <Desktop size={13} weight="fill" />
        )}
        <span className="truncate">
          {remoteTargetDevice?.title ?? "Другое устройство"}
        </span>
      </button>
    )}
    </div>
  );
}
