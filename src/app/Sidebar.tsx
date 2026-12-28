import { useState } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  Check,
  Disc,
  DotsSixVertical,
  Eye,
  EyeSlash,
  GearSix,
  Playlist,
  PushPin,
  SlidersHorizontal,
  User,
} from "../icons";
import {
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
import { addonRuntime } from "../addons/addonRuntime";
import { useAddonStore } from "../addons/addonStore";
import { AddonIcon } from "../addons/icons";
import {
  DEFAULT_BENTO_SIDEBAR_GROUPS,
  type BentoSidebarGroupId,
} from "../utils/bentoLayout";

export interface SidebarProps {
  bentoActive?: boolean;
  bentoGap?: number;
  bentoRadius?: number;
  bentoSplit?: boolean;
  bentoEditMode?: boolean;
  bentoWidth?: number;
  sidebarGroupOrder?: readonly BentoSidebarGroupId[];
  onReorderSidebarGroups?: (
    from: BentoSidebarGroupId,
    to: BentoSidebarGroupId,
  ) => void;
}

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

export function Sidebar({
  bentoActive = false,
  bentoGap = 10,
  bentoRadius = 16,
  bentoSplit = false,
  bentoEditMode = false,
  bentoWidth = 240,
  sidebarGroupOrder = DEFAULT_BENTO_SIDEBAR_GROUPS,
  onReorderSidebarGroups,
}: SidebarProps = {}) {
  const { t } = useTranslation();
  const addonPages = useAddonStore((s) => s.pages);
  const addonStatusBadges = useAddonStore((s) => s.statusBadges);
  const shellConfig = useAddonStore((s) => s.shellConfig);
  const {
    account,
    route,
    sidebarCollapsed,
    playerBarInset,
    pinnedItems,
    sidebarSectionOrder,
    navigate,
    togglePinItem,
    reorderPinnedItems,
    reorderSidebarSections,
    applyWaveSettings,
    startStationWave,
  } = useAppStore(
    useShallow((s) => ({
      account: s.account,
      route: s.route,
      sidebarCollapsed: s.sidebarCollapsed,
      playerBarInset: s.playerBarInset,
      pinnedItems: s.pinnedItems,
      sidebarSectionOrder: s.sidebarSectionOrder,
      navigate: s.navigate,
      togglePinItem: s.togglePinItem,
      reorderPinnedItems: s.reorderPinnedItems,
      reorderSidebarSections: s.reorderSidebarSections,
      applyWaveSettings: s.applyWaveSettings,
      startStationWave: s.startStationWave,
    })),
  );

  const [editingTabs, setEditingTabs] = useState(false);
  const [avatarLoadError, setAvatarLoadError] = useState(false);
  const [draggingGroup, setDraggingGroup] =
    useState<BentoSidebarGroupId | null>(null);
  const [dragOverGroup, setDragOverGroup] =
    useState<BentoSidebarGroupId | null>(null);

  const pinnedSectionSet = new Set<CollectionSectionId>(
    pinnedItems
      .filter((i): i is Extract<QuickAccessItem, { kind: "section" }> => i.kind === "section")
      .map((i) => i.section),
  );
  const visibleSectionTabs = sidebarSectionOrder.filter((sec) =>
    pinnedSectionSet.has(sec),
  );
  const mediaPins = pinnedItems.filter((i) => i.kind !== "section");

  const tabReorder = usePinnedReorder({
    onReorder: (fromId, toId) => {
      if (!fromId.startsWith("sec-tab:") || !toId.startsWith("sec-tab:")) return;
      reorderSidebarSections(
        fromId.slice(8) as CollectionSectionId,
        toId.slice(8) as CollectionSectionId,
      );
    },
  });

  const {
    draggingId,
    dragOverId,
    touchDraggingId,
    getItemProps,
    consumeClickIfDragged,
  } = usePinnedReorder({
    onReorder: (fromId, toId) => {
      if (fromId.startsWith("sec-tab:") || toId.startsWith("sec-tab:")) return;
      reorderPinnedItems(fromId, toId);
    },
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
  const showProfileAvatar = Boolean(shellConfig?.sidebarProfileButton && account);
  const profileName = account
    ? account.account.displayName || account.account.login
    : "";
  const isSplitBento = bentoActive && bentoSplit;
  const effectiveWidth = sidebarCollapsed
    ? 72
    : bentoActive
      ? bentoWidth
      : undefined;

  const hasSectionsBlock =
    (editingTabs && !sidebarCollapsed) ||
    visibleSectionTabs.length > 0 ||
    addonPages.length > 0;

  const splitCardStyle = isSplitBento
    ? { borderRadius: `${bentoRadius}px` }
    : undefined;

  const orderedGroups = isSplitBento
    ? sidebarGroupOrder
    : DEFAULT_BENTO_SIDEBAR_GROUPS;
  const visibleGroupIds = orderedGroups.filter(
    (gid) => gid !== "sections" || hasSectionsBlock,
  );

  const moveSidebarGroup = (groupId: BentoSidebarGroupId, dir: -1 | 1) => {
    const idx = visibleGroupIds.indexOf(groupId);
    const targetIdx = idx + dir;
    if (idx === -1 || targetIdx < 0 || targetIdx >= visibleGroupIds.length) return;
    onReorderSidebarGroups?.(groupId, visibleGroupIds[targetIdx]);
  };

  const startGroupDrag = (
    groupId: BentoSidebarGroupId,
    e: React.PointerEvent<HTMLElement>,
  ) => {
    if (!isSplitBento || !bentoEditMode || e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest("[data-bento-no-drag]")) return;
    e.stopPropagation();

    const startX = e.clientX;
    const startY = e.clientY;
    let active = false;
    let overGroup: BentoSidebarGroupId | null = null;

    const onMove = (ev: PointerEvent) => {
      if (!active && Math.hypot(ev.clientX - startX, ev.clientY - startY) <= 5) {
        return;
      }
      if (!active) {
        active = true;
        setDraggingGroup(groupId);
      }
      const stack = document.elementsFromPoint(ev.clientX, ev.clientY);
      const hitEl = stack.find((el) => el.hasAttribute("data-genesis-sidebar-group"));
      const nextOver =
        (hitEl?.getAttribute("data-genesis-sidebar-group") as
          | BentoSidebarGroupId
          | null) ?? null;
      overGroup = nextOver;
      setDragOverGroup((prev) => (prev === nextOver ? prev : nextOver));
    };

    const finish = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
      setDraggingGroup(null);
      setDragOverGroup(null);
      if (active && overGroup && overGroup !== groupId && onReorderSidebarGroups) {
        onReorderSidebarGroups(groupId, overGroup);
      }
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
  };

  const wrapGroup = (
    groupId: BentoSidebarGroupId,
    label: string,
    content: React.ReactNode,
    extraClass = "",
  ) => {
    const isDragged = draggingGroup === groupId;
    const isTarget =
      dragOverGroup === groupId &&
      draggingGroup !== null &&
      draggingGroup !== groupId;
    const groupIdx = visibleGroupIds.indexOf(groupId);

    return (
      <div
        key={groupId}
        data-genesis-sidebar-group={groupId}
        style={splitCardStyle}
        onPointerDown={(e) => startGroupDrag(groupId, e)}
        className={`${
          isSplitBento
            ? `relative overflow-hidden border border-white/[0.065] bg-bg/45 shadow-[0_8px_24px_rgba(0,0,0,0.28)] backdrop-blur-md ${
                bentoEditMode
                  ? "cursor-grab select-none touch-none ring-1 ring-dashed ring-accent/45 active:cursor-grabbing"
                  : ""
              } ${isDragged ? "opacity-55" : ""} ${
                isTarget ? "ring-2 ring-accent" : ""
              }`
            : ""
        } ${extraClass}`}
      >
        {isSplitBento && bentoEditMode && !sidebarCollapsed && (
          <div className="pointer-events-auto absolute right-2 top-1.5 z-10 flex items-center gap-0.5 rounded-md bg-bg/85 px-1 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-accent shadow-sm ring-1 ring-accent/35 backdrop-blur-md select-none touch-none">
            <button
              type="button"
              data-bento-no-drag="true"
              aria-label="Переместить выше"
              disabled={groupIdx <= 0}
              onClick={() => moveSidebarGroup(groupId, -1)}
              className="rounded px-1 py-0.5 text-[10px] leading-none text-accent transition-colors hover:bg-accent/20 disabled:opacity-30 disabled:hover:bg-transparent"
            >
              ↑
            </button>
            <span className="cursor-grab px-0.5 active:cursor-grabbing">
              {label}
            </span>
            <button
              type="button"
              data-bento-no-drag="true"
              aria-label="Переместить ниже"
              disabled={groupIdx === -1 || groupIdx >= visibleGroupIds.length - 1}
              onClick={() => moveSidebarGroup(groupId, 1)}
              className="rounded px-1 py-0.5 text-[10px] leading-none text-accent transition-colors hover:bg-accent/20 disabled:opacity-30 disabled:hover:bg-transparent"
            >
              ↓
            </button>
          </div>
        )}
        {content}
      </div>
    );
  };

  const mainBlockContent = (
    <>
      <div
        data-genesis-sidebar-brand=""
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

      <nav className={`space-y-0.5 px-2.5 ${isSplitBento ? "pb-2" : "py-2"}`}>
        {MAIN_NAV.map(({ route: itemRoute, labelKey, iconSection }) => {
          const label = t(labelKey);
          const active = route.view === itemRoute.view;
          const isCollection = itemRoute.view === "collection";
          return (
            <div
              key={itemRoute.view}
              data-genesis-nav-wrap=""
              className={`group/col flex items-center rounded-xl transition-colors ${
                active
                  ? "bg-fg/10 text-fg"
                  : "text-fg/65 hover:bg-fg/6 hover:text-fg"
              }`}
            >
              <button
                data-genesis-nav-item=""
                data-genesis-nav-section={iconSection}
                data-active={active ? "true" : "false"}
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
                  type="button"
                  aria-label={editingTabs ? t("app.gotovo") : t("app.nastroit_vkladki")}
                  title={editingTabs ? t("app.gotovo") : t("app.nastroit_vkladki")}
                  aria-pressed={editingTabs}
                  onClick={(e) => {
                    e.stopPropagation();
                    setEditingTabs((v) => !v);
                  }}
                  className={`mr-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-all ${
                    editingTabs
                      ? "bg-fg/10 text-accent opacity-100"
                      : "text-subtle opacity-0 hover:bg-fg/10 hover:text-fg group-hover/col:opacity-100 focus-visible:opacity-100"
                  }`}
                >
                  {editingTabs ? (
                    <Check size={14} weight="bold" />
                  ) : (
                    <SlidersHorizontal size={14} weight="bold" />
                  )}
                </button>
              )}
            </div>
          );
        })}
      </nav>
    </>
  );

  const sectionsBlockContent = (
    <div className={`space-y-0.5 px-2.5 ${isSplitBento ? "py-2" : "pb-1"}`}>
      {(editingTabs && !sidebarCollapsed) || visibleSectionTabs.length > 0 ? (
        <>
          {!isSplitBento && <div className="mx-2 my-1.5 border-t border-border/35" />}
          {editingTabs && !sidebarCollapsed ? (
            <div className="space-y-0.5 rounded-xl bg-fg/[0.03] p-1">
              {sidebarSectionOrder.map((sec) => {
                const title = getCollectionSectionTitle(sec);
                const enabled = pinnedSectionSet.has(sec);
                const tabPinId = `sec-tab:${sec}`;
                const isDragged =
                  tabReorder.draggingId === tabPinId ||
                  tabReorder.touchDraggingId === tabPinId;
                const isTarget = tabReorder.dragOverId === tabPinId;
                const tabHandlers = tabReorder.getItemProps(tabPinId, true);

                return (
                  <div
                    key={sec}
                    {...tabHandlers}
                    className={`group flex items-center rounded-lg transition-all hover:bg-fg/6 ${
                      isDragged
                        ? "scale-[1.02] bg-accent/12 opacity-65 ring-1 ring-accent/50"
                        : ""
                    } ${isTarget ? "ring-1 ring-accent" : ""}`}
                  >
                    <span
                      aria-hidden="true"
                      title={t("app.peretashchite_dlya_izmeneniya_poryadka")}
                      className="cursor-grab pl-1.5 text-subtle/50 transition-colors group-hover:text-subtle active:cursor-grabbing"
                    >
                      <DotsSixVertical size={13} weight="bold" />
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (tabReorder.consumeClickIfDragged()) return;
                        togglePinItem(sectionToQuickAccess(sec));
                      }}
                      className={`flex min-w-0 flex-1 items-center justify-between gap-2 px-2 py-1.5 text-left text-sm font-medium transition-colors ${
                        enabled
                          ? "text-fg/85"
                          : "text-fg/40 hover:text-fg/70"
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <SectionIcon
                          section={sec}
                          size={18}
                          weight="regular"
                          className="shrink-0"
                        />
                        <span className="truncate">{title}</span>
                      </span>
                      {enabled ? (
                        <Eye
                          size={16}
                          weight="regular"
                          className="shrink-0 text-fg/75"
                        />
                      ) : (
                        <EyeSlash
                          size={16}
                          weight="regular"
                          className="shrink-0 text-subtle/60"
                        />
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            visibleSectionTabs.map((sec) => {
              const title = getCollectionSectionTitle(sec);
              const active =
                sec === "playlists"
                  ? route.view === "playlists" ||
                    route.view === "collectionPlaylists"
                  : route.view === sec;
              return (
                <button
                  key={sec}
                  data-genesis-nav-item=""
                  data-genesis-nav-section={sec}
                  data-active={active ? "true" : "false"}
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
            })
          )}
        </>
      ) : null}

      {addonPages.length > 0 && (
        <>
          {(!isSplitBento || visibleSectionTabs.length > 0) && (
            <div className="mx-2 my-1.5 border-t border-border/35" />
          )}
          {addonPages.map((pg) => {
            const active =
              route.view === "addon" &&
              route.addonId === pg.addonId &&
              route.pageId === pg.id;
            return (
              <button
                key={`${pg.addonId}:${pg.id}`}
                data-genesis-nav-item=""
                data-active={active ? "true" : "false"}
                type="button"
                title={sidebarCollapsed ? pg.title : undefined}
                onClick={() =>
                  navigate({
                    view: "addon",
                    addonId: pg.addonId,
                    pageId: pg.id,
                  })
                }
                className={`flex w-full items-center rounded-xl px-2.5 py-2 text-sm font-medium transition-colors ${
                  sidebarCollapsed ? "justify-center" : "gap-3"
                } ${
                  active
                    ? "bg-fg/10 text-fg"
                    : "text-fg/65 hover:bg-fg/6 hover:text-fg"
                }`}
              >
                <AddonIcon
                  addonId={pg.addonId}
                  name={pg.icon}
                  size={18}
                  weight={active ? "fill" : "regular"}
                  className={`shrink-0 ${active ? "text-accent" : ""}`}
                />
                {!sidebarCollapsed && <span className="truncate">{pg.title}</span>}
              </button>
            );
          })}
        </>
      )}
    </div>
  );

  const pinsBlockContent = (
    <>
      {!sidebarCollapsed && mediaPins.length > 0 && (
        <div
          className={`flex items-center justify-between px-4 pb-2 text-xs font-semibold text-subtle ${
            isSplitBento ? "pt-3" : "pt-4"
          }`}
        >
          <span>{t("app.zakreplyonnye")}</span>
          <span className="font-mono tabular-nums">{mediaPins.length}</span>
        </div>
      )}

      <div
        className={`flex-1 space-y-0.5 overflow-y-auto px-2.5 ${
          isSplitBento ? "py-2" : "pb-4"
        }`}
      >
        {mediaPins.map((item) => {
          const active = isItemActive(item);
          const isDragged =
            draggingId === item.id || touchDraggingId === item.id;
          const isTarget = dragOverId === item.id;
          const itemHandlers = getItemProps(item.id, true);

          return (
            <div
              key={item.id}
              data-genesis-sidebar-pin=""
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
    </>
  );

  const footerBlockContent = (
    <div
      className={`px-2.5 py-2 ${
        !bentoActive && !playerBarInset ? "pb-[88px]" : ""
      }`}
    >
      {addonStatusBadges.length > 0 && (
        <div className="mb-1.5 flex flex-col gap-1">
          {addonStatusBadges.map((badge) => {
            const cls = `flex w-full items-center rounded-lg bg-surface/65 px-2 py-1 text-[11px] font-medium text-fg/80 ring-1 ring-border/40 transition-colors ${
              sidebarCollapsed ? "justify-center" : "gap-2"
            } ${badge.clickable ? "cursor-pointer hover:bg-hover hover:text-fg" : ""}`;
            const inner = (
              <>
                {badge.icon && (
                  <AddonIcon
                    addonId={badge.addonId}
                    name={badge.icon}
                    size={13}
                    className="shrink-0 text-accent"
                  />
                )}
                {!sidebarCollapsed && (
                  <span className="truncate">{badge.text}</span>
                )}
              </>
            );
            return badge.clickable ? (
              <button
                key={`${badge.addonId}:${badge.id}`}
                type="button"
                title={badge.tooltip || badge.text}
                onClick={() =>
                  addonRuntime.dispatchUiAction(badge.addonId, {
                    kind: "statusBadge",
                    id: badge.id,
                  })
                }
                className={cls}
              >
                {inner}
              </button>
            ) : (
              <div
                key={`${badge.addonId}:${badge.id}`}
                title={badge.tooltip || badge.text}
                className={cls}
              >
                {inner}
              </div>
            );
          })}
        </div>
      )}

      <button
        data-genesis-nav-item=""
        data-active={settingsActive ? "true" : "false"}
        title={t("app.nastroyki")}
        onClick={() => navigate({ view: "settings" })}
        className={`flex w-full items-center rounded-xl transition-colors ${
          showProfileAvatar ? "px-2 py-1.5" : "px-2.5 py-2"
        } ${sidebarCollapsed ? "justify-center" : "gap-3"} ${
          settingsActive
            ? "bg-fg/10 text-fg"
            : "text-fg/75 hover:bg-fg/6 hover:text-fg"
        }`}
      >
        {showProfileAvatar && account ? (
          <>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent p-[2px]">
              <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-bg">
                {account.account.avatarUrl && !avatarLoadError ? (
                  <img
                    src={account.account.avatarUrl}
                    alt={profileName}
                    onError={() => setAvatarLoadError(true)}
                    className="h-full w-full object-cover"
                    draggable={false}
                  />
                ) : (
                  <User size={15} weight="duotone" className="text-fg/80" />
                )}
              </span>
            </span>
            {!sidebarCollapsed && (
              <span className="truncate text-sm font-bold text-fg">
                {profileName}
              </span>
            )}
          </>
        ) : (
          <>
            <GearSix
              size={18}
              weight={settingsActive ? "fill" : "regular"}
              className={`shrink-0 ${settingsActive ? "text-accent" : ""}`}
            />
            {!sidebarCollapsed && (
              <span className="truncate text-sm font-medium">
                {t("app.nastroyki")}
              </span>
            )}
          </>
        )}
      </button>
    </div>
  );

  return (
    <aside
      data-genesis-sidebar=""
      data-collapsed={sidebarCollapsed ? "true" : "false"}
      style={{
        ...(effectiveWidth ? { width: `${effectiveWidth}px` } : {}),
        ...(isSplitBento
          ? { gap: `${bentoGap}px` }
          : bentoActive
            ? { borderRadius: `${bentoRadius}px` }
            : {}),
      }}
      className={`relative z-10 flex min-h-0 shrink-0 flex-col transition-colors duration-500 ${
        effectiveWidth ? "" : sidebarCollapsed ? "w-[72px]" : "w-60"
      } ${
        isSplitBento
          ? "bg-transparent border-0 shadow-none backdrop-blur-none"
          : bentoActive
            ? "overflow-hidden border border-white/[0.065] bg-bg/45 shadow-[0_8px_24px_rgba(0,0,0,0.28)] backdrop-blur-md"
            : "bg-bg/40 backdrop-blur-md"
      }`}
    >
      {orderedGroups.map((gid) => {
        if (gid === "main") {
          return wrapGroup("main", "Вкладки", mainBlockContent, "shrink-0");
        }
        if (gid === "sections") {
          if (!hasSectionsBlock) return null;
          return wrapGroup("sections", "Разделы", sectionsBlockContent, "shrink-0");
        }
        if (gid === "pins") {
          return wrapGroup(
            "pins",
            "Закрепы",
            pinsBlockContent,
            "flex min-h-0 flex-1 flex-col",
          );
        }
        return wrapGroup(
          "footer",
          "Профиль",
          footerBlockContent,
          isSplitBento ? "shrink-0" : "mt-auto shrink-0",
        );
      })}
    </aside>
  );
}
