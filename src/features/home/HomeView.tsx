import { useEffect, useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  ArrowsClockwise,
  CaretLeft,
  CaretRight,
  ChartBar,
  Disc,
  DownloadSimple,
  Fire,
  FolderSimple,
  Heart,
  HeartBreak,
  Playlist,
  PushPin,
  SlidersHorizontal,
  User,
  X,
} from "@phosphor-icons/react";
import { WaveIcon } from "../../components/GenesisIcons";
import {
  playlistKey,
  resolveEffectiveVisualColors,
  useAppStore,
  type QuickAccessItem,
} from "../../store/appStore";
import { usePinnedReorder } from "../../utils/usePinnedReorder";
import { WaveVisualStage } from "../three/WaveVisualStage";
import { useIsMobile } from "../../utils/isMobile";

export function HomeView() {
  const {
    account,
    isPlaying,
    isBuffering,
    waveActive,
    hasPlayedTrack,
    currentTrack,
    activeCoverRgb,
    activeSecondaryRgb,
    accentMode,
    customAccentRgb,
    waveVisualStyle,
    waveTitleInvert,
    waveTitleInvertMode,
    waveTitleInvertStrength,
    waveStationId,
    waveStationLabel,
    waveSettings,
    playlists,
    pinnedItems,
    recentItems,
    likedTracks,
    showQuickAccessDock,
    toggleWave,
    refreshWaveFresh,
    applyWaveSettings,
    startWave,
    startStationWave,
    reorderPinnedItems,
    setWaveSettingsOpen,
    setAuthModalOpen,
    navigate,
  } = useAppStore(
    useShallow((s) => ({
      account: s.account,
      isPlaying: s.isPlaying,
      isBuffering: s.isBuffering,
      waveActive: s.waveActive,
      hasPlayedTrack: s.hasPlayedTrack,
      currentTrack: s.currentTrack,
      activeCoverRgb: s.activeCoverRgb,
      activeSecondaryRgb: s.activeSecondaryRgb,
      accentMode: s.accentMode,
      customAccentRgb: s.customAccentRgb,
      waveVisualStyle: s.waveVisualStyle,
      waveTitleInvert: s.waveTitleInvert,
      waveTitleInvertMode: s.waveTitleInvertMode,
      waveTitleInvertStrength: s.waveTitleInvertStrength,
      waveStationId: s.waveStationId,
      waveStationLabel: s.waveStationLabel,
      waveSettings: s.waveSettings,
      playlists: s.playlists,
      pinnedItems: s.pinnedItems,
      recentItems: s.recentItems,
      likedTracks: s.likedTracks,
      showQuickAccessDock: s.showQuickAccessDock,
      toggleWave: s.toggleWave,
      refreshWaveFresh: s.refreshWaveFresh,
      applyWaveSettings: s.applyWaveSettings,
      startWave: s.startWave,
      startStationWave: s.startStationWave,
      reorderPinnedItems: s.reorderPinnedItems,
      setWaveSettingsOpen: s.setWaveSettingsOpen,
      setAuthModalOpen: s.setAuthModalOpen,
      navigate: s.navigate,
    })),
  );

  const stripRef = useRef<HTMLDivElement>(null);
  const [canScroll, setCanScroll] = useState(false);
  const isMobile = useIsMobile();
  const wavePlaying = waveActive && isPlaying;
  const isFullPageWave = waveVisualStyle === "original";
  const { primaryRgb: effectiveCoverRgb, secondaryRgb: effectiveSecondaryRgb } =
    resolveEffectiveVisualColors(
      accentMode,
      activeCoverRgb,
      activeSecondaryRgb,
      customAccentRgb,
    );

  function scrollStrip(delta: number) {
    stripRef.current?.scrollBy({ left: delta, behavior: "smooth" });
  }

  function onStripWheel(e: React.WheelEvent<HTMLDivElement>) {
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && stripRef.current) {
      stripRef.current.scrollLeft += e.deltaY;
    }
  }

  const {
    draggingId,
    dragOverId,
    touchDraggingId,
    getItemProps,
    consumeClickIfDragged,
  } = usePinnedReorder({
    onReorder: reorderPinnedItems,
  });

  const pinnedIdSet = useMemo(
    () => new Set(pinnedItems.map((p) => p.id)),
    [pinnedItems],
  );

  // Merge pinned items + recent items + user playlists into a deduplicated compact Dock
  const dockItems = useMemo<QuickAccessItem[]>(() => {
    const seen = new Set<string>();
    const out: QuickAccessItem[] = [];
    const push = (item: QuickAccessItem) => {
      if (seen.has(item.id)) return;
      seen.add(item.id);
      out.push(item);
    };

    for (const item of pinnedItems) {
      if (item.kind === "section" && item.section === "likes") continue;
      push(item);
    }
    for (const r of recentItems) push(r);
    for (const pl of playlists.slice(0, 12)) {
      push({
        kind: "playlist",
        id: `pl:${playlistKey(pl)}`,
        title: pl.title,
        coverUrl: pl.coverUrl,
        playlist: pl,
      });
    }
    return out.slice(0, 18);
  }, [recentItems, pinnedItems, playlists]);

  useEffect(() => {
    const el = stripRef.current;
    if (!el) return;
    const check = () => setCanScroll(el.scrollWidth > el.clientWidth + 4);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [dockItems.length]);

  function openDockItem(item: QuickAccessItem) {
    if (consumeClickIfDragged()) return;
    if (item.kind === "playlist") {
      navigate({ view: "playlist", playlist: item.playlist });
    } else if (item.kind === "album") {
      navigate({ view: "album", albumId: item.albumId });
    } else if (item.kind === "artist") {
      navigate({ view: "artist", artistId: item.artistId });
    } else if (item.kind === "section") {
      navigate({ view: item.section });
    } else if (item.kind === "wave") {
      if (
        item.waveSettings &&
        (item.stationId === "user:onyourwave" ||
          item.stationId.startsWith("activity:"))
      ) {
        void applyWaveSettings(item.waveSettings, item.title);
      } else {
        if (item.waveSettings) {
          useAppStore.setState({ waveSettings: item.waveSettings });
        }
        void startStationWave(item.stationId, item.title, {
          pinnedTitle: item.title,
        });
      }
    }
  }

  return (
    <div className="relative flex h-full flex-col overflow-hidden">
      {/* Full-page "Волны" shader when selected */}
      {isFullPageWave && (
        <div className="pointer-events-none absolute inset-0">
          <WaveVisualStage
            style="original"
            isPlaying={isPlaying}
            coverRgb={effectiveCoverRgb}
            secondaryRgb={effectiveSecondaryRgb}
          />
        </div>
      )}

      {/* Centered Full-Viewport My Wave Stage (no z-index/transform isolation so mix-blend-mode blends per-pixel) */}
      <section
        className={`relative flex flex-1 flex-col items-center justify-center px-4 sm:px-8 ${
          !isMobile && !showQuickAccessDock ? "pb-20" : ""
        }`}
      >
        {!isFullPageWave && (
          <div className="pointer-events-none absolute inset-0">
            <WaveVisualStage
              style={waveVisualStyle}
              isPlaying={isPlaying}
              coverRgb={effectiveCoverRgb}
              secondaryRgb={effectiveSecondaryRgb}
            />
          </div>
        )}
        {!waveTitleInvert && (
          <div
            aria-hidden="true"
            style={{
              background:
                "radial-gradient(circle at 50% 48%, rgba(12, 13, 18, 0.56) 0%, transparent 62%)",
            }}
            className="pointer-events-none absolute inset-0"
          />
        )}

        {/* Centered Typography & Controls (clean title without Play icon) */}
        <div className="relative flex w-full max-w-full flex-col items-center text-center">
          <button
            onClick={() => void toggleWave()}
            aria-label={wavePlaying ? "Пауза Моей волны" : "Включить Мою волну"}
            style={
              waveTitleInvert
                ? { mixBlendMode: waveTitleInvertMode }
                : undefined
            }
            className={
              waveTitleInvert
                ? "group transition-opacity duration-200 hover:opacity-85 active:opacity-70"
                : "group transition-transform duration-200 hover:scale-[1.03] active:scale-[0.98]"
            }
          >
            <h1
              style={
                waveTitleInvert
                  ? { color: `rgba(255, 255, 255, ${waveTitleInvertStrength})` }
                  : undefined
              }
              className={`font-display text-4xl font-extrabold tracking-tight sm:text-6xl ${
                waveTitleInvert
                  ? ""
                  : "text-fg transition-colors group-hover:text-accent"
              }`}
            >
              Моя волна
            </h1>
          </button>

          {/* Dynamic subtitle: currently playing track in Wave or subtle prompt */}
          <div className="mt-3 w-full max-w-md truncate px-2 text-sm text-muted">
            {waveActive && hasPlayedTrack ? (
              <span>
                <span className="font-semibold text-fg">
                  {currentTrack.title}
                </span>
                <span className="text-subtle"> · </span>
                <span>{currentTrack.artist}</span>
              </span>
            ) : (
              <span>Нажми, чтобы запустить бесконечный поток</span>
            )}
          </div>

          {/* Wave Context / Seed Indicator */}
          {(() => {
            const settingLabels: Record<string, string> = {
              "wake-up": "Проснуться",
              road: "В дороге",
              work: "Работа",
              workout: "Тренировка",
              sleep: "Перед сном",
              active: "Бодрое",
              fun: "Весёлое",
              calm: "Спокойное",
              sad: "Грустное",
              favorite: "Любимое",
              discover: "Новое",
              popular: "Популярное",
              russian: "Русский",
              "not-russian": "Иностранный",
              "without-words": "Без слов",
            };
            const activeFilters = [
              waveSettings.activity,
              waveSettings.moodEnergy,
              waveSettings.diversity,
              waveSettings.language,
            ]
              .filter(Boolean)
              .map((k) => settingLabels[k!] ?? k!);

            let seedText = waveStationLabel;
            if (!seedText) {
              if (waveStationId.startsWith("track:")) seedText = "По треку";
              else if (waveStationId.startsWith("album:")) seedText = "По альбому";
              else if (waveStationId.startsWith("artist:")) seedText = "По исполнителю";
              else if (waveStationId.startsWith("playlist:")) seedText = "По плейлисту";
              else if (activeFilters.length > 0) seedText = activeFilters.join(" · ");
              else if (waveStationId !== "user:onyourwave") seedText = waveStationId;
            }
            const isCustomSeed = Boolean(
              seedText ||
                (waveStationId && waveStationId !== "user:onyourwave") ||
                activeFilters.length > 0,
            );
            return (
              <div className="mt-2.5 flex flex-wrap items-center justify-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-bg/45 px-3 py-1 text-xs font-medium text-fg/80 ring-1 ring-border/50">
                  <WaveIcon size={13} weight="duotone" className="text-accent" />
                  <span className="max-w-[260px] truncate">
                    {seedText || "Персональный поток"}
                  </span>
                </span>
                {isCustomSeed && account && (
                  <button
                    aria-label="Сбросить настройки волны"
                    onClick={() =>
                      void applyWaveSettings({
                        activity: null,
                        moodEnergy: null,
                        diversity: null,
                        language: null,
                      }).then(() => startWave(true, "user:onyourwave", null))
                    }
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-bg/45 text-fg/75 ring-1 ring-border/50 transition-colors hover:bg-bg/65 hover:text-fg sm:h-7 sm:w-7"
                  >
                    <X size={13} weight="bold" />
                  </button>
                )}
              </div>
            );
          })()}

          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            {account ? (
              <>
                <button
                  onClick={() => setWaveSettingsOpen(true)}
                  className="flex min-h-[44px] items-center gap-2 rounded-full bg-bg/45 px-5 py-2 text-xs font-semibold text-fg ring-1 ring-border/50 transition-colors hover:bg-bg/65"
                >
                  <SlidersHorizontal size={15} weight="bold" />
                  Настроить
                </button>
                {!isMobile && (
                  <button
                    onClick={() => void refreshWaveFresh()}
                    disabled={isBuffering}
                    title="Запустить волну заново без учёта предыдущей"
                    className="flex min-h-[44px] items-center gap-2 rounded-full bg-bg/45 px-5 py-2 text-xs font-semibold text-fg ring-1 ring-border/50 transition-colors hover:bg-bg/65 disabled:opacity-60"
                  >
                    <ArrowsClockwise
                      size={15}
                      weight="bold"
                      className={isBuffering ? "animate-spin text-accent" : ""}
                    />
                    Обновить волну
                  </button>
                )}
              </>
            ) : (
              <button
                onClick={() => setAuthModalOpen(true)}
                className="min-h-[44px] rounded-full bg-bg/45 px-5 py-2 text-xs font-semibold text-fg ring-1 ring-border/50 transition-colors hover:bg-bg/65"
              >
                Войти в Яндекс ID
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Bottom Compact Quick Access Cover Dock */}
      {showQuickAccessDock && (
      <section
        className={`relative z-10 shrink-0 px-4 pt-1 sm:px-8 lg:px-10 ${
          isMobile ? "pb-4" : "pb-24"
        }`}
      >
        <div className="mb-1 flex items-center justify-between">
          <h2 className="text-xs font-semibold tracking-wide text-subtle">
            Быстрый доступ
          </h2>
          {canScroll && (
            <div className="flex items-center gap-1">
              <button
                aria-label="Прокрутить влево"
                onClick={() => scrollStrip(-280)}
                className="flex h-6 w-6 items-center justify-center rounded-full text-subtle transition-colors hover:bg-hover hover:text-fg"
              >
                <CaretLeft size={14} weight="bold" />
              </button>
              <button
                aria-label="Прокрутить вправо"
                onClick={() => scrollStrip(280)}
                className="flex h-6 w-6 items-center justify-center rounded-full text-subtle transition-colors hover:bg-hover hover:text-fg"
              >
                <CaretRight size={14} weight="bold" />
              </button>
            </div>
          )}
        </div>

        <div
          ref={stripRef}
          onWheel={onStripWheel}
          style={{
            maskImage:
              "linear-gradient(to right, transparent 0%, black 2%, black 96%, transparent 100%)",
            WebkitMaskImage:
              "linear-gradient(to right, transparent 0%, black 2%, black 96%, transparent 100%)",
          }}
          className="-mx-2 flex gap-4 overflow-x-auto px-3 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {/* Liked Tracks Dock Tile */}
          <button
            onClick={() => navigate({ view: "likes" })}
            title={`Мне нравится · ${likedTracks.length} треков`}
            className="group flex w-20 shrink-0 flex-col items-center gap-2 text-center"
          >
            <div
              className="flex h-[70px] w-[70px] items-center justify-center rounded-2xl shadow-lg ring-1 ring-fg/10 transition-transform duration-200 group-hover:scale-105"
              style={{
                background:
                  "linear-gradient(135deg, rgba(var(--cover-rgb), 0.85), rgba(var(--cover-rgb-2), 0.45))",
              }}
            >
              <Heart size={24} weight="fill" className="text-fg" />
            </div>
            <span className="w-full truncate text-xs font-medium text-fg/75 transition-colors group-hover:text-fg">
              Любимое
            </span>
          </button>

          {dockItems.map((item) => {
            const isRound = item.kind === "artist";
            const isPinned = pinnedIdSet.has(item.id);
            const isDragged =
              draggingId === item.id || touchDraggingId === item.id;
            const isTarget = isPinned && dragOverId === item.id;
            const itemHandlers = getItemProps(item.id, isPinned);
            return (
              <button
                key={item.id}
                {...itemHandlers}
                onClick={() => openDockItem(item)}
                title={item.title}
                className={`group flex w-20 shrink-0 flex-col items-center gap-2 text-center transition-all ${
                  isDragged ? "scale-105 opacity-70" : ""
                } ${isPinned ? "cursor-grab active:cursor-grabbing" : ""}`}
              >
                <div
                  className={`relative flex h-[70px] w-[70px] items-center justify-center overflow-hidden bg-bg/45 shadow-lg ring-1 transition-transform duration-200 group-hover:scale-105 ${
                    isRound ? "rounded-full" : "rounded-2xl"
                  } ${
                    isDragged || isTarget
                      ? "ring-2 ring-accent"
                      : "ring-fg/10"
                  }`}
                >
                  {item.kind === "wave" ? (
                    <div
                      className="flex h-full w-full items-center justify-center"
                      style={{
                        background:
                          "linear-gradient(135deg, rgba(var(--cover-rgb), 0.55), rgba(var(--cover-rgb-2), 0.35))",
                      }}
                    >
                      <WaveIcon size={24} weight="duotone" className="text-fg" />
                    </div>
                  ) : item.kind === "section" ? (
                    <div
                      className="flex h-full w-full items-center justify-center"
                      style={{
                        background: "rgba(var(--cover-rgb), 0.16)",
                      }}
                    >
                      {item.section === "offline" ? (
                        <DownloadSimple size={24} weight="duotone" className="text-fg" />
                      ) : item.section === "stats" ? (
                        <ChartBar size={24} weight="duotone" className="text-fg" />
                      ) : item.section === "local" ? (
                        <FolderSimple size={24} weight="duotone" className="text-fg" />
                      ) : item.section === "favorites" ? (
                        <Fire size={24} weight="duotone" className="text-fg" />
                      ) : item.section === "dislikes" ? (
                        <HeartBreak size={24} weight="duotone" className="text-fg" />
                      ) : (
                        <Playlist size={24} weight="duotone" className="text-fg" />
                      )}
                    </div>
                  ) : item.coverUrl ? (
                    <img
                      src={item.coverUrl}
                      alt={item.title}
                      draggable={false}
                      className="h-full w-full object-cover"
                      loading="lazy"
                    />
                  ) : item.kind === "artist" ? (
                    <User size={24} weight="duotone" className="text-subtle" />
                  ) : item.kind === "album" ? (
                    <Disc size={24} weight="duotone" className="text-subtle" />
                  ) : (
                    <Playlist size={24} weight="duotone" className="text-subtle" />
                  )}
                  {isPinned && (
                    <span
                      aria-hidden="true"
                      className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-bg/80 text-accent shadow-sm backdrop-blur-sm"
                    >
                      <PushPin size={10} weight="fill" />
                    </span>
                  )}
                </div>
                <span className="w-full truncate text-xs font-medium text-fg/75 transition-colors group-hover:text-fg">
                  {item.title}
                </span>
              </button>
            );
          })}
        </div>
      </section>
      )}
    </div>
  );
}
