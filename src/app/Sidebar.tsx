import { useEffect, useRef, useState } from "react";
import {
  Check,
  Disc,
  DotsSixVertical,
  GearSix,
  Playlist,
  PushPin,
  SlidersHorizontal,
  User,
} from "@phosphor-icons/react";
import {
  ALL_COLLECTION_SECTIONS,
  SectionIcon,
  WaveIcon,
} from "../components/GenesisIcons";
import {
  getCollectionSectionTitle,
  playlistKey,
  sectionToQuickAccess,
  useAppStore,
  type AppRoute,
  type CollectionSectionId,
  type QuickAccessItem,
} from "../store/appStore";
import { usePinnedReorder } from "../utils/usePinnedReorder";
import { useTranslation } from "react-i18next";

const MAIN_NAV: {
  route: AppRoute;
  labelKey: string;
  iconSection: "wave" | "foryou" | "collection";
}[] = [
  { route: { view: "wave" }, labelKey: "app.moya_volna", iconSection: "wave" },
  { route: { view: "foryou" }, labelKey: "app.dlya_vas", iconSection: "foryou" },
  {
    route: { view: "collection" },
    labelKey: "app.kollektsiya",
    iconSection: "collection",
  },
];

export function Sidebar() {
  const { t } = useTranslation();
  const {
    route,
    sidebarCollapsed,
    playerBarInset,
    pinnedItems,
    navigate,
    togglePinItem,
    reorderPinnedItems,
    applyWaveSettings,
    startStationWave,
  } = useAppStore();

  const [tabsMenuOpen, setTabsMenuOpen] = useState(false);
  const [tabsMenuPos, setTabsMenuPos] = useState<{ top: number; left: number } | null>(
    null,
  );
  const tabsBtnRef = useRef<HTMLButtonElement>(null);
  const tabsPopoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (sidebarCollapsed) setTabsMenuOpen(false);
  }, [sidebarCollapsed]);

  useEffect(() => {
    if (!tabsMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        tabsPopoverRef.current?.contains(target) ||
        tabsBtnRef.current?.contains(target)
      ) {
        return;
      }
      setTabsMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setTabsMenuOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [tabsMenuOpen]);

  const pinnedSectionSet = new Set<CollectionSectionId>(
    pinnedItems
      .filter((i): i is Extract<QuickAccessItem, { kind: "section" }> => i.kind === "section")
      .map((i) => i.section),
  );
  const visibleSectionTabs = ALL_COLLECTION_SECTIONS.filter((sec) =>
    pinnedSectionSet.has(sec),
  );
  const mediaPins = pinnedItems.filter((i) => i.kind !== "section");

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
    if (item.kind === "section") {
      return route.view === item.section;
    }
    return false;
  }

  function itemSubtitle(item: QuickAccessItem): string {
    if (item.kind === "playlist") {
      return t("app.arg0_trekov", { arg0: item.playlist.trackCount });
    }
    if (item.kind === "album") {
      return item.subtitle || t("app.albom");
    }
    if (item.kind === "artist") {
      return t("app.ispolnitel");
    }
    return t("app.volna");
  }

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
        {MAIN_NAV.map(({ route: itemRoute, labelKey, iconSection }) => {
          const label = t(labelKey);
          const active = route.view === itemRoute.view;
          const isCollection = itemRoute.view === "collection";
          return (
            <div
              key={itemRoute.view}
              className={`group/col flex items-center rounded-xl transition-colors ${
                active
                  ? "bg-fg/10 text-fg"
                  : "text-fg/65 hover:bg-fg/6 hover:text-fg"
              }`}
            >
              <button
                type="button"
                title={sidebarCollapsed ? label : undefined}
                onClick={() => navigate(itemRoute)}
                className={`flex min-w-0 flex-1 items-center rounded-xl px-2.5 py-2 text-sm font-medium ${
                  sidebarCollapsed ? "justify-center" : "gap-3"
                }`}
              >
                <SectionIcon
                  section={iconSection}
                  size={18}
                  weight={active ? "fill" : "regular"}
                  className={`shrink-0 ${active ? "text-accent" : ""}`}
                />
                {!sidebarCollapsed && <span className="truncate">{label}</span>}
              </button>

              {isCollection && !sidebarCollapsed && (
                <button
                  ref={tabsBtnRef}
                  type="button"
                  aria-label={t("app.nastroit_vkladki")}
                  title={t("app.nastroit_vkladki")}
                  aria-expanded={tabsMenuOpen}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (tabsMenuOpen) {
                      setTabsMenuOpen(false);
                    } else {
                      const rect = tabsBtnRef.current?.getBoundingClientRect();
                      if (rect) {
                        setTabsMenuPos({
                          top: Math.max(
                            8,
                            Math.min(window.innerHeight - 300, rect.top - 4),
                          ),
                          left: rect.right + 10,
                        });
                      }
                      setTabsMenuOpen(true);
                    }
                  }}
                  className={`mr-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-all ${
                    tabsMenuOpen
                      ? "bg-fg/10 text-accent opacity-100"
                      : "text-subtle opacity-0 hover:bg-fg/10 hover:text-fg group-hover/col:opacity-100 focus-visible:opacity-100"
                  }`}
                >
                  <SlidersHorizontal size={14} weight="bold" />
                </button>
              )}
            </div>
          );
        })}

        {visibleSectionTabs.length > 0 && (
          <>
            <div className="mx-2 my-1.5 border-t border-border/35" />
            {visibleSectionTabs.map((sec) => {
              const title = getCollectionSectionTitle(sec);
              const active =
                sec === "playlists"
                  ? route.view === "playlists" ||
                    route.view === "collectionPlaylists"
                  : route.view === sec;
              return (
                <button
                  key={sec}
                  type="button"
                  title={sidebarCollapsed ? title : t("app.skryt_vkladku")}
                  onClick={() => navigate({ view: sec })}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    togglePinItem(sectionToQuickAccess(sec));
                  }}
                  className={`flex w-full items-center rounded-xl px-2.5 py-2 text-sm font-medium transition-colors ${
                    sidebarCollapsed ? "justify-center" : "gap-3"
                  } ${
                    active
                      ? "bg-fg/10 text-fg"
                      : "text-fg/65 hover:bg-fg/6 hover:text-fg"
                  }`}
                >
                  <SectionIcon
                    section={sec}
                    size={18}
                    weight={active ? "fill" : "regular"}
                    className={`shrink-0 ${active ? "text-accent" : ""}`}
                  />
                  {!sidebarCollapsed && <span className="truncate">{title}</span>}
                </button>
              );
            })}
          </>
        )}
      </nav>

      {tabsMenuOpen && !sidebarCollapsed && tabsMenuPos && (
        <div
          ref={tabsPopoverRef}
          style={{ top: tabsMenuPos.top, left: tabsMenuPos.left }}
          className="animate-page-enter fixed z-50 w-56 rounded-2xl bg-bg/92 p-1.5 shadow-2xl ring-1 ring-border-strong backdrop-blur-xl"
        >
          <div className="px-2.5 pb-1.5 pt-1 text-[11px] font-semibold text-subtle">
            {t("app.nastroit_vkladki")}
          </div>
          <div className="space-y-0.5">
            {ALL_COLLECTION_SECTIONS.map((sec) => {
              const enabled = pinnedSectionSet.has(sec);
              return (
                <button
                  key={sec}
                  type="button"
                  onClick={() => togglePinItem(sectionToQuickAccess(sec))}
                  className="flex w-full items-center justify-between gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-fg/85 transition-colors hover:bg-hover hover:text-fg"
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <SectionIcon
                      section={sec}
                      size={16}
                      weight={enabled ? "fill" : "regular"}
                      className={enabled ? "text-accent" : "text-muted"}
                    />
                    <span className="truncate">{getCollectionSectionTitle(sec)}</span>
                  </span>
                  {enabled && (
                    <Check size={14} weight="bold" className="shrink-0 text-accent" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {!sidebarCollapsed && mediaPins.length > 0 && (
        <div className="flex items-center justify-between px-4 pb-2 pt-4 text-xs font-semibold text-subtle">
          <span>{t("app.zakreplyonnye")}</span>
          <span className="font-mono tabular-nums">{mediaPins.length}</span>
        </div>
      )}

      <div className="flex-1 space-y-0.5 overflow-y-auto px-2.5 pb-4">
        {mediaPins.map((item) => {
          const active = isItemActive(item);
          const isDragged =
            draggingId === item.id || touchDraggingId === item.id;
          const isTarget = dragOverId === item.id;
          const itemHandlers = getItemProps(item.id, true);

          return (
            <div
              key={item.id}
              {...itemHandlers}
              className={`group flex items-center rounded-xl transition-all hover:bg-fg/6 ${
                active ? "bg-fg/10" : ""
              } ${
                isDragged
                  ? "scale-[1.02] bg-accent/12 opacity-65 ring-1 ring-accent/50"
                  : ""
              } ${isTarget ? "ring-1 ring-accent" : ""}`}
            >
              {!sidebarCollapsed && (
                <span
                  aria-hidden="true"
                  title={t("app.peretashchite_dlya_izmeneniya_poryadka")}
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
                    item.kind === "artist" ? "rounded-full" : "rounded-lg"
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
                  aria-label={t("app.otkrepit")}
                  title={t("app.otkrepit")}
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

      {/* Settings pinned at the very bottom without divider border */}
      <div
        className={`mt-auto px-2.5 py-2 ${
          !playerBarInset ? "pb-[88px]" : ""
        }`}
      >
        <button
          title={sidebarCollapsed ? t("app.nastroyki") : undefined}
          onClick={() => navigate({ view: "settings" })}
          className={`flex w-full items-center rounded-xl px-2.5 py-2 text-sm font-medium transition-colors ${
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
          {!sidebarCollapsed && <span className="truncate">{t("app.nastroyki")}</span>}
        </button>
      </div>
    </aside>
  );
}
