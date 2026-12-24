import { useRef, useState } from "react";
import {
  ArrowsOutSimple,
  CircleNotch,
  Desktop,
  DeviceMobile,
  Disc,
  DotsThree,
  Globe,
  Heart,
  HeartBreak,
  Pause,
  Play,
  Queue,
  Repeat,
  RepeatOnce,
  Screencast,
  Shuffle,
  SkipBack,
  SkipForward,
  SpeakerHigh,
  Television,
  UsersThree,
} from "../../icons";
import { tauriApi, type YnisonDevice } from "../../api/tauriApi";
import { LyricsIcon } from "../../components/GenesisIcons";
import { MarqueeText } from "../../components/MarqueeText";
import { GeniusBadge } from "../genius/GeniusBadge";
import { useAppStore } from "../../store/appStore";
import { resolveDeviceCategory } from "../../utils/deviceSync";
import { DevicesPopoverButton } from "../devices/DevicesPopoverButton";
import { EqPopoverButton } from "./EqPopoverButton";
import { FillProgressBackdrop } from "./FillProgressBackdrop";
import { VolumeControl } from "./VolumeControl";
import { WaveTimeline } from "./WaveTimeline";
import { useTranslation } from "react-i18next";
import { addonRuntime } from "../../addons/addonRuntime";
import { useAddonStore } from "../../addons/addonStore";
import { AddonIcon } from "../../addons/icons";

function renderRemoteBannerIcon(dev: YnisonDevice | null) {
  const cat = resolveDeviceCategory(dev?.deviceType, dev?.rawDeviceType);
  switch (cat) {
    case "speaker":
      return <SpeakerHigh size={13} weight="fill" />;
    case "mobile":
      return <DeviceMobile size={13} weight="fill" />;
    case "tv":
      return <Television size={13} weight="fill" />;
    case "web":
      return <Globe size={13} weight="fill" />;
    case "cast":
      return <Screencast size={13} weight="fill" />;
    default:
      return <Desktop size={13} weight="fill" />;
  }
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function PlayerBar() {
  const { t } = useTranslation();
  const addonButtons = useAddonStore((s) => s.playerBarButtons);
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
    jamStatus,
    jamRoomCode,
    jamSettings,
    jamMembers,
    nowPlayingOpen,
    carModeOpen,
    setNowPlayingOpen,
    markTrackLiked,
    dislikeTrack,
    navigate,
    openTrackMenu,
    openSettingsModal,
    geniusTrackBindings,
    openGeniusModal,
  } = useAppStore();

  const isLiked = hasPlayedTrack && likedIds.has(currentTrack.id);
  const isDisliked = hasPlayedTrack && dislikedIds.has(currentTrack.id);
  const ourDeviceId = bootstrap?.deviceId;
  const remoteTargetDevice =
    ynisonControlTargetId && ourDeviceId && ynisonControlTargetId !== ourDeviceId
      ? ynisonState?.devices.find((d) => d.deviceId === ynisonControlTargetId) ??
        null
      : null;
  const isRemoteControlling = Boolean(
    ynisonControlTargetId && ourDeviceId && ynisonControlTargetId !== ourDeviceId,
  );
  const isJamConnected = jamStatus === "connected";
  const isTargetRadio = isRemoteControlling
    ? ynisonState?.playerState?.entityType === "RADIO"
    : waveActive;
  const effectiveRepeat = isJamConnected
    ? (jamSettings?.repeatMode ?? repeat)
    : isTargetRadio && repeat === "all"
      ? "off"
      : repeat;
  const repeatTitle =
    effectiveRepeat === "one"
      ? t("player.povtor_tekushchego_treka")
      : effectiveRepeat === "all"
        ? t("player.povtor_spiska")
        : !isJamConnected && isTargetRadio
          ? t("player.povtor_vykl_v_potoke_tolko")
          : t("player.povtor_vykl");
  const waveInBar = timelineWaveMode === "everywhere";
  const isFillBar = playerBarStyle === "fill";
  const artists = currentTrackRaw?.artists ?? [];
  const seekStripRef = useRef<HTMLDivElement>(null);
  const [draggingSeek, setDraggingSeek] = useState(false);
  const [dragRatio, setDragRatio] = useState<number | null>(null);
  const [hoverRatio, setHoverRatio] = useState<number | null>(null);

  function calcSeekRatio(clientX: number): number | null {
    if (!hasPlayedTrack || currentTrack.durationSec <= 0 || !seekStripRef.current) {
      return null;
    }
    const rect = seekStripRef.current.getBoundingClientRect();
    if (rect.width <= 0) return null;
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  }

  function seekFromPointer(clientX: number) {
    const ratio = calcSeekRatio(clientX);
    if (ratio === null) return;
    setDragRatio(ratio);
    seekTo(ratio * currentTrack.durationSec);
  }

  const activePreviewRatio = dragRatio ?? hoverRatio;

  async function handleLikeCurrent() {
    if (!hasPlayedTrack) return;
    const next = !isLiked;
    markTrackLiked(currentTrack.id, next, currentTrackRaw);
    try {
      await tauriApi.toggleTrackLike(currentTrack.id, next);
    } catch {
      markTrackLiked(currentTrack.id, !next, currentTrackRaw);
    }
  }

  return (
    <div className="relative z-20 flex shrink-0 flex-col">
      <footer
        onContextMenu={(e) => {
          const target = e.target as HTMLElement | null;
          if (target?.closest("button, a, input, select, textarea, [role='slider']")) {
            return;
          }
          e.preventDefault();
          openSettingsModal("player_bar");
        }}
        className={`relative z-20 flex h-20 shrink-0 items-center justify-between backdrop-blur-xl transition-colors duration-500 ${
          isFillBar ? "bg-bg/25 pt-3" : "bg-bg/35"
        } ${
          playerBarInset ? "gap-3 px-4 xl:gap-4 xl:px-5" : "gap-4 px-5"
        }`}
      >
      {/* Full-bar progress fill (when playerBarStyle === "fill") */}
      {isFillBar && hasPlayedTrack && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
        >
          <FillProgressBackdrop
            overrideRatio={dragRatio}
            isRemoteControlling={isRemoteControlling}
          />
        </div>
      )}

      {/* Top-only interactive seek strip (when playerBarStyle === "fill") */}
      {isFillBar && hasPlayedTrack && (
        <div
          ref={seekStripRef}
          role="slider"
          aria-label={t("player.peremotka_treka")}
          aria-valuemin={0}
          aria-valuemax={Math.round(currentTrack.durationSec)}
          aria-valuenow={Math.round(positionSec)}
          onPointerDown={(e) => {
            setDraggingSeek(true);
            seekFromPointer(e.clientX);
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            const ratio = calcSeekRatio(e.clientX);
            setHoverRatio(ratio);
            if (draggingSeek && ratio !== null) {
              setDragRatio(ratio);
              seekTo(ratio * currentTrack.durationSec);
            }
          }}
          onPointerUp={(e) => {
            if (!draggingSeek) return;
            const ratio = calcSeekRatio(e.clientX) ?? dragRatio;
            setDraggingSeek(false);
            setDragRatio(null);
            try {
              e.currentTarget.releasePointerCapture(e.pointerId);
            } catch {
              // ignore
            }
            if (ratio !== null) {
              seekTo(ratio * currentTrack.durationSec, { userInitiated: true });
            }
          }}
          onPointerCancel={() => {
            setDraggingSeek(false);
            setDragRatio(null);
            setHoverRatio(null);
          }}
          onPointerLeave={() => {
            if (!draggingSeek) setHoverRatio(null);
          }}
          className="group/seek absolute inset-x-0 top-0 z-30 h-[18px] cursor-ew-resize select-none"
        >
          <div
            className={`pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-fg/15 transition-opacity duration-150 ${
              activePreviewRatio !== null ? "opacity-100" : "opacity-0 group-hover/seek:opacity-100"
            }`}
          >
            {activePreviewRatio !== null && (
              <div
                style={{ width: `${activePreviewRatio * 100}%` }}
                className="h-full bg-accent/70"
              />
            )}
          </div>
          {activePreviewRatio !== null && (
            <>
              <div
                style={{ left: `${activePreviewRatio * 100}%` }}
                className="pointer-events-none absolute top-0 h-[18px] w-[2px] -translate-x-1/2 bg-accent/85"
              />
              <div
                style={{
                  left: `clamp(24px, ${activePreviewRatio * 100}%, calc(100% - 24px))`,
                }}
                className="pointer-events-none absolute -top-7 -translate-x-1/2 rounded-md bg-surface-2/95 px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums text-fg shadow-lg ring-1 ring-border/60"
              >
                {formatTime(activePreviewRatio * currentTrack.durationSec)}
              </div>
            </>
          )}
        </div>
      )}

      {/* Left: Enlarged Cover + Clickable Track Title (→ Album) & Artist (→ Profile) */}
      <div
        className={`relative z-10 flex min-w-0 items-center gap-3.5 ${
          playerBarInset ? "w-56 lg:w-64 xl:w-80" : "w-80"
        }`}
      >
        <button
          aria-label={t("player.razvernut_ekran_seychas_igraet")}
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
            <div className="flex items-center gap-1.5 min-w-0">
              <button
                onClick={() =>
                  navigate({
                    view: "album",
                    albumId: currentAlbumId,
                    highlightTrackId: currentTrack.id,
                  })
                }
                className="block min-w-0 flex-1 text-left text-sm font-semibold text-fg transition-colors hover:text-accent hover:underline"
              >
                <MarqueeText>{currentTrack.title}</MarqueeText>
              </button>
              {geniusTrackBindings[currentTrack.id] && (
                <GeniusBadge
                  compact
                  onClick={() =>
                    openGeniusModal({
                      kind: "track",
                      trackId: currentTrack.id,
                      title: currentTrack.title,
                      artist: currentTrack.artist,
                      album: currentTrack.album,
                      geniusId: geniusTrackBindings[currentTrack.id]?.songId,
                    })
                  }
                  title={t("genius.track_info", { defaultValue: "Информация Genius" })}
                  className="shrink-0"
                />
              )}
            </div>
          ) : (
            <div className="flex items-center gap-1.5 min-w-0">
              <MarqueeText className="min-w-0 flex-1 text-sm font-semibold text-fg">
                {currentTrack.title}
              </MarqueeText>
              {hasPlayedTrack &&
                currentTrack.id !== "idle" &&
                geniusTrackBindings[currentTrack.id] && (
                  <GeniusBadge
                    compact
                    onClick={() =>
                      openGeniusModal({
                        kind: "track",
                        trackId: currentTrack.id,
                        title: currentTrack.title,
                        artist: currentTrack.artist,
                        album: currentTrack.album,
                        geniusId: geniusTrackBindings[currentTrack.id]?.songId,
                      })
                    }
                    title={t("genius.track_info", { defaultValue: "Информация Genius" })}
                    className="shrink-0"
                  />
                )}
            </div>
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
        <div className={`flex items-center gap-3.5 ${isFillBar ? "mt-2" : ""}`}>
          <button
            aria-label={t("player.peremeshat")}
            title={
              isRemoteControlling
                ? t("player.peremeshivanie_nedostupno_udalenno")
                : t("player.peremeshat")
            }
            disabled={isRemoteControlling}
            aria-disabled={isRemoteControlling}
            onClick={toggleShuffle}
            className={`rounded-full p-1.5 transition-colors hover:text-fg disabled:cursor-not-allowed disabled:opacity-35 ${
              !isRemoteControlling && shuffle ? "text-accent" : "text-fg/75"
            }`}
          >
            <Shuffle
              size={16}
              weight={!isRemoteControlling && shuffle ? "bold" : "regular"}
            />
          </button>

          <button
            aria-label={isDisliked ? t("player.ubrat_dizlayk") : t("player.ne_nravitsya")}
            title={isDisliked ? t("player.ubrat_dizlayk") : t("player.ne_nravitsya_propustit")}
            disabled={!hasPlayedTrack}
            onClick={() => hasPlayedTrack && void dislikeTrack(currentTrack.id)}
            className={`rounded-full p-1.5 transition-colors hover:bg-hover disabled:opacity-30 ${
              isDisliked ? "text-danger" : "text-fg/75 hover:text-danger"
            }`}
          >
            <HeartBreak size={18} weight={isDisliked ? "fill" : "regular"} />
          </button>

          <button
            aria-label={t("player.predydushchiy_trek")}
            onClick={() => void playPrev()}
            className="rounded-full p-1 text-fg/80 transition-colors hover:text-fg"
          >
            <SkipBack size={18} weight="fill" />
          </button>

          <button
            aria-label={isPlaying ? t("player.pauza") : t("player.vosproizvesti")}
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
            aria-label={t("player.sleduyushchiy_trek")}
            onClick={() => void playNext()}
            className="rounded-full p-1 text-fg/80 transition-colors hover:text-fg"
          >
            <SkipForward size={18} weight="fill" />
          </button>

          <button
            aria-label={isLiked ? t("player.ubrat_iz_lyubimykh") : t("player.mne_nravitsya")}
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

        {!isFillBar && (
          <div className="flex w-full items-center gap-2 font-mono text-xs tabular-nums text-subtle">
            <span className="w-9 text-right">{formatTime(positionSec)}</span>
            <WaveTimeline
              currentSec={positionSec}
              durationSec={currentTrack.durationSec}
              isPlaying={isPlaying}
              waveEnabled={waveInBar}
              paused={nowPlayingOpen || carModeOpen}
              onSeek={(sec) => seekTo(sec, { userInitiated: true })}
            />
            <span className="w-9">{formatTime(currentTrack.durationSec)}</span>
          </div>
        )}
      </div>

      {/* Right: Track Time (in fill mode), EQ, Drawers, Inline Hover Volume, Fullscreen */}
      <div
        className={`relative z-10 flex items-center justify-end gap-1.5 ${
          playerBarInset ? "min-w-0 shrink-0 xl:min-w-72" : "min-w-72"
        }`}
      >
        {isFillBar && (
          <span className="mr-2 shrink-0 whitespace-nowrap font-mono text-xs tabular-nums text-subtle">
            {formatTime(positionSec)} / {formatTime(currentTrack.durationSec)}
          </span>
        )}
        <div className="mr-1">
          <EqPopoverButton direction="up" />
        </div>

        {addonButtons.map((btn) => (
          <button
            key={`${btn.addonId}:${btn.id}`}
            type="button"
            aria-label={btn.title}
            title={btn.title}
            onClick={() =>
              addonRuntime.dispatchUiAction(btn.addonId, {
                kind: "playerBar",
                id: btn.id,
              })
            }
            className={`relative flex h-8 w-8 items-center justify-center rounded-lg transition-colors hover:bg-hover ${
              btn.active ? "text-accent" : "text-fg/75 hover:text-fg"
            }`}
          >
            <AddonIcon
              addonId={btn.addonId}
              name={btn.icon}
              size={17}
              weight={btn.active ? "fill" : "regular"}
            />
            {btn.badge && (
              <span className="absolute -right-0.5 -top-0.5 rounded-full bg-accent px-1 text-[9px] font-bold leading-tight text-accent-fg">
                {btn.badge}
              </span>
            )}
          </button>
        ))}

        <button
          aria-label={t("player.teksty")}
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
          aria-label={t("player.ochered")}
          onClick={() => toggleDrawer("queue")}
          className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors hover:bg-hover ${
            drawer === "queue" ? "text-accent" : "text-fg/75 hover:text-fg"
          }`}
        >
          <Queue size={18} weight={drawer === "queue" ? "fill" : "regular"} />
        </button>

        <button
          aria-label="Jam-комнаты"
          title={
            jamStatus === "connected" || jamStatus === "reconnecting"
              ? `Jam · ${jamSettings?.title || jamRoomCode || ""} (${
                  jamSettings?.mode === "radio"
                    ? "Радио"
                    : jamSettings?.mode === "round_robin"
                      ? "По очереди"
                      : "Вечеринка"
                } · ${jamMembers.length} уч.)`
              : "Jam-комнаты"
          }
          onClick={() => toggleDrawer("jam")}
          className={`relative flex h-8 items-center justify-center gap-1 rounded-lg px-1.5 transition-colors hover:bg-hover ${
            drawer === "jam" || jamStatus === "connected" || jamStatus === "reconnecting"
              ? "text-accent"
              : "text-fg/75 hover:text-fg"
          }`}
        >
          <UsersThree
            size={18}
            weight={
              drawer === "jam" || jamStatus === "connected" || jamStatus === "reconnecting"
                ? "fill"
                : "regular"
            }
          />
          {(jamStatus === "connected" || jamStatus === "reconnecting") && (
            <>
              <span className="tabular-nums text-[11px] font-bold">
                {jamMembers.length}
              </span>
              <span
                className={`absolute right-0.5 top-1 h-1.5 w-1.5 rounded-full ${
                  jamStatus === "connected"
                    ? "bg-emerald-400"
                    : "bg-amber-400 animate-pulse"
                }`}
              />
            </>
          )}
        </button>

        <DevicesPopoverButton />

        <VolumeControl direction="up" />

        <button
          aria-label={t("player.ekran_seychas_igraet")}
          disabled={!hasPlayedTrack}
          onClick={() => setNowPlayingOpen(true)}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-fg/75 transition-colors hover:bg-hover hover:text-fg disabled:opacity-30"
        >
          <ArrowsOutSimple size={17} weight="regular" />
        </button>

        {hasPlayedTrack && currentTrackRaw && (
          <button
            aria-label={t("player.deystviya_s_trekom")}
            title={t("player.prochee")}
            onClick={(e) =>
              openTrackMenu(currentTrackRaw, e.clientX - 200, e.clientY - 260, undefined, undefined, "player_bar")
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
        {renderRemoteBannerIcon(remoteTargetDevice)}
        <span className="truncate">
          {remoteTargetDevice?.title ?? t("player.drugoe_ustroystvo")}
        </span>
      </button>
    )}
    </div>
  );
}
