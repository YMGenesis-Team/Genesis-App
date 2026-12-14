import {
  ChartBar,
  Disc,
  DotsSixVertical,
  DownloadSimple,
  FolderSimple,
  GearSix,
  Heart,
  Playlist,
  PushPin,
  Sparkle,
  User,
} from "@phosphor-icons/react";
import { WaveIcon } from "../components/GenesisIcons";
import {
  playlistKey,
  useAppStore,
  type AppRoute,
  type QuickAccessItem,
} from "../store/appStore";
import { usePinnedReorder } from "../utils/usePinnedReorder";

const MAIN_NAV = [
  { route: { view: "wave" } as AppRoute, label: "Моя волна", Icon: WaveIcon },
  { route: { view: "foryou" } as AppRoute, label: "Для вас", Icon: Sparkle },
  { route: { view: "likes" } as AppRoute, label: "Мне нравится", Icon: Heart },
  {
    route: { view: "playlists" } as AppRoute,
    label: "Мои плейлисты",
    Icon: Playlist,
  },
  {
    route: { view: "offline" } as AppRoute,
    label: "Скачанные",
    Icon: DownloadSimple,
  },
  {
    route: { view: "local" } as AppRoute,
    label: "Локальные",
    Icon: FolderSimple,
  },
  {
    route: { view: "stats" } as AppRoute,
    label: "Статистика",
    Icon: ChartBar,
  },
];

export function Sidebar() {
  const {
    route,
    sidebarCollapsed,
    pinnedItems,
    playlists,
    likedPlaylists,
    likedTracks,
    offlineTracks,
    navigate,
    togglePinItem,
    reorderPinnedItems,
    applyWaveSettings,
    startStationWave,
  } = useAppStore();

  const {
    draggingId,
    dragOverId,
    touchDraggingId,
    getItemProps,
    consumeClickIfDragged,
  } = usePinnedReorder({
    onReorder: reorderPinnedItems,
  });

  function openPinnedItem(item: QuickAccessItem) {
    if (consumeClickIfDragged()) return;
    if (item.kind === "playlist") {
      navigate({ view: "playlist", playlist: item.playlist });
    } else if (item.kind === "album") {
      navigate({ view: "album", albumId: item.albumId });
    } else if (item.kind === "artist") {
      navigate({ view: "artist", artistId: item.artistId });
    } else if (item.kind === "wave") {
      if (
        item.waveSettings &&
        (item.stationId === "user:onyourwave" ||
          item.stationId.startsWith("activity:"))
      ) {
        void applyWaveSettings(item.waveSettings);
      } else {
        if (item.waveSettings) {
          useAppStore.setState({ waveSettings: item.waveSettings });
        }
        void startStationWave(item.stationId, item.title);
      }
    }
  }

  function isItemActive(item: QuickAccessItem): boolean {
    if (item.kind === "playlist" && route.view === "playlist") {
      return playlistKey(route.playlist) === playlistKey(item.playlist);
    }
    if (item.kind === "album" && route.view === "album") {
      return route.albumId === item.albumId;
    }
    if (item.kind === "artist" && route.view === "artist") {
      return route.artistId === item.artistId;
    }
    return false;
  }

  function itemSubtitle(item: QuickAccessItem): string {
    if (item.kind === "playlist") {
      return `${item.playlist.trackCount} треков`;
    }
    if (item.kind === "album") {
      return item.subtitle || "Альбом";
    }
    if (item.kind === "artist") {
      return "Исполнитель";
    }
    return "Волна";
  }

  const totalPlaylists = playlists.length + likedPlaylists.length;

  const settingsActive = route.view === "settings";

  return (
    <aside
      className={`relative z-10 flex shrink-0 flex-col bg-bg/40 backdrop-blur-md transition-colors duration-500 ${
        sidebarCollapsed ? "w-[72px]" : "w-60"
      }`}
    >
      <div
        className={`flex h-12 items-center px-4 ${
          sidebarCollapsed ? "justify-center" : "gap-2.5"
        }`}
      >
        <img
          src="/GenesisWaveIco.png"
          alt="Genesis"
          className="h-7 w-7 shrink-0 object-contain"
          draggable={false}
        />
        {!sidebarCollapsed && (
          <span className="font-display text-xs font-bold tracking-wider text-fg">
            GENESIS
          </span>
        )}
      </div>

      <nav className="space-y-0.5 px-2.5 py-2">
        {MAIN_NAV.map(({ route: itemRoute, label, Icon }) => {
          const active = route.view === itemRoute.view;
          return (
            <button
              key={itemRoute.view}
              title={sidebarCollapsed ? label : undefined}
              onClick={() => navigate(itemRoute)}
              className={`flex w-full items-center rounded-lg px-2.5 py-2 text-sm font-medium transition-colors ${
                sidebarCollapsed ? "justify-center" : "gap-3"
              } ${
                active
                  ? "bg-fg/10 text-fg"
                  : "text-fg/65 hover:bg-fg/6 hover:text-fg"
              }`}
            >
              <Icon
                size={18}
                weight={active ? "fill" : "regular"}
                className={`shrink-0 ${active ? "text-accent" : ""}`}
              />
              {!sidebarCollapsed && (
                <>
                  <span className="truncate">{label}</span>
                  {itemRoute.view === "likes" && likedTracks.length > 0 && (
                    <span className="ml-auto font-mono text-xs tabular-nums text-subtle">
                      {likedTracks.length}
                    </span>
                  )}
                  {itemRoute.view === "playlists" && totalPlaylists > 0 && (
                    <span className="ml-auto font-mono text-xs tabular-nums text-subtle">
                      {totalPlaylists}
                    </span>
                  )}
                  {itemRoute.view === "offline" && offlineTracks.length > 0 && (
                    <span className="ml-auto font-mono text-xs tabular-nums text-subtle">
                      {offlineTracks.length}
                    </span>
                  )}
                </>
              )}
            </button>
          );
        })}
      </nav>

      {!sidebarCollapsed && pinnedItems.length > 0 && (
        <div className="flex items-center justify-between px-4 pb-2 pt-4 text-xs font-semibold text-subtle">
          <span>Закреплённые</span>
          <span className="font-mono tabular-nums">
            {pinnedItems.length}
          </span>
        </div>
      )}

      <div className="flex-1 space-y-0.5 overflow-y-auto px-2.5 pb-4">
        {pinnedItems.map((item) => {
            const active = isItemActive(item);
            const isDragged =
              draggingId === item.id || touchDraggingId === item.id;
            const isTarget = dragOverId === item.id;
            const itemHandlers = getItemProps(item.id, true);

            return (
              <div
                key={item.id}
                {...itemHandlers}
                className={`group flex items-center rounded-lg transition-all hover:bg-fg/6 ${
                  active ? "bg-fg/10" : ""
                } ${isDragged ? "scale-[1.02] bg-accent/12 opacity-65 ring-1 ring-accent/50" : ""} ${
                  isTarget ? "ring-1 ring-accent" : ""
                }`}
              >
                {!sidebarCollapsed && (
                  <span
                    aria-hidden="true"
                    title="Перетащите для изменения порядка"
                    className="hidden cursor-grab pl-1 text-subtle/60 opacity-0 transition-opacity group-hover:opacity-100 sm:inline-flex active:cursor-grabbing"
                  >
                    <DotsSixVertical size={13} weight="bold" />
                  </span>
                )}
                <button
                  title={item.title}
                  onClick={() => openPinnedItem(item)}
                  onContextMenu={(e) => {
                    itemHandlers.onContextMenu?.(e);
                    if (!e.defaultPrevented) {
                      e.preventDefault();
                      togglePinItem(item);
                    }
                  }}
                  className={`flex min-w-0 flex-1 items-center p-1.5 text-left ${
                    sidebarCollapsed ? "justify-center" : "gap-2.5"
                  }`}
                >
                  <div
                    className={`h-8 w-8 shrink-0 overflow-hidden bg-surface-2 ${
                      item.kind === "artist" ? "rounded-full" : "rounded-md"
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
                        <WaveIcon size={16} weight="duotone" className="text-fg" />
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
                      <div className="flex h-full w-full items-center justify-center text-subtle">
                        <User size={16} weight="duotone" />
                      </div>
                    ) : item.kind === "album" ? (
                      <div className="flex h-full w-full items-center justify-center text-subtle">
                        <Disc size={16} weight="duotone" />
                      </div>
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-subtle">
                        <Playlist size={16} weight="regular" />
                      </div>
                    )}
                  </div>
                  {!sidebarCollapsed && (
                    <div className="min-w-0 flex-1">
                      <div
                        className={`truncate text-xs font-medium ${
                          active ? "text-fg" : "text-fg/75"
                        }`}
                      >
                        {item.title}
                      </div>
                      <div className="truncate text-xs tabular-nums text-subtle">
                        {itemSubtitle(item)}
                      </div>
                    </div>
                  )}
                </button>

                {!sidebarCollapsed && (
                  <button
                    data-pin-unpin="true"
                    aria-label="Открепить"
                    title="Открепить"
                    onClick={() => togglePinItem(item)}
                    className="mr-1 rounded-md p-1 text-subtle opacity-0 transition-opacity hover:text-fg group-hover:opacity-100"
                  >
                    <PushPin size={13} weight="fill" />
                  </button>
                )}
              </div>
            );
          })}
      </div>
      {/* Settings pinned at the very bottom */}
      <div className="mt-auto border-t border-border/45 px-2.5 py-2">
        <button
          title={sidebarCollapsed ? "Настройки" : undefined}
          onClick={() => navigate({ view: "settings" })}
          className={`flex w-full items-center rounded-lg px-2.5 py-2 text-sm font-medium transition-colors ${
            sidebarCollapsed ? "justify-center" : "gap-3"
          } ${
            settingsActive
              ? "bg-fg/10 text-fg"
              : "text-fg/65 hover:bg-fg/6 hover:text-fg"
          }`}
        >
          <GearSix
            size={18}
            weight={settingsActive ? "fill" : "regular"}
            className={`shrink-0 ${settingsActive ? "text-accent" : ""}`}
          />
          {!sidebarCollapsed && <span className="truncate">Настройки</span>}
        </button>
      </div>
    </aside>
  );
}
