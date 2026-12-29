import { create } from "zustand";
import type {
  AddonCatalogResponse,
  AddonContextMenuItem,
  AddonEntityKind,
  AddonEntityMenuItem,
  AddonHomeSection,
  AddonHotkeyRegistration,
  AddonLogEntry,
  AddonLyricsProviderRegistration,
  AddonLyricsTabRegistration,
  AddonModalRequest,
  AddonNowPlayingWidget,
  AddonPageRegistration,
  AddonPlayerBarButton,
  AddonRuntimeStatus,
  AddonSafeModeReason,
  AddonServerInfo,
  AddonSettingsTabRegistration,
  AddonShellConfig,
  AddonStatusBadge,
  AddonToastItem,
  AddonTrackBadgeItem,
  AddonUpdateInfo,
  InstalledAddon,
} from "./types";

const MAX_LOGS_PER_ADDON = 200;
let nextLogId = 1;

interface AddonStoreState {
  globalEnabled: boolean;
  autoUpdate: boolean;
  safeMode: boolean;
  safeModeReason: AddonSafeModeReason | null;
  devMode: boolean;
  addonsDir: string;
  officialRegistryUrl: string;
  customRegistries: string[];
  addons: InstalledAddon[];
  loading: boolean;
  catalog: AddonCatalogResponse | null;
  catalogLoading: boolean;
  updates: Record<string, AddonUpdateInfo>;
  updatingAddonIds: Record<string, boolean>;
  checkingUpdates: boolean;
  runtimeStatus: Record<string, AddonRuntimeStatus>;
  runtimeErrors: Record<string, string | undefined>;
  logs: Record<string, AddonLogEntry[]>;
  servers: Record<string, AddonServerInfo[]>;
  pages: AddonPageRegistration[];
  playerBarButtons: AddonPlayerBarButton[];
  contextMenuItems: AddonContextMenuItem[];
  entityMenuItems: AddonEntityMenuItem[];
  nowPlayingWidgets: AddonNowPlayingWidget[];
  statusBadges: AddonStatusBadge[];
  trackBadges: Record<string, AddonTrackBadgeItem[]>;
  homeSections: AddonHomeSection[];
  hotkeys: AddonHotkeyRegistration[];
  lyricsProviders: AddonLyricsProviderRegistration[];
  lyricsTabs: AddonLyricsTabRegistration[];
  settingsTabs: AddonSettingsTabRegistration[];
  shellConfig: AddonShellConfig | null;
  toasts: AddonToastItem[];
  activeModal: AddonModalRequest | null;
  pendingPermissionAddon: InstalledAddon | null;

  setListData: (data: {
    globalEnabled: boolean;
    autoUpdate?: boolean;
    safeMode?: boolean;
    safeModeReason?: AddonSafeModeReason | null;
    devMode?: boolean;
    addonsDir: string;
    officialRegistryUrl?: string;
    customRegistries?: string[];
    addons: InstalledAddon[];
  }) => void;
  setSafeMode: (safeMode: boolean, reason: AddonSafeModeReason | null) => void;
  setLoading: (loading: boolean) => void;
  setCatalog: (catalog: AddonCatalogResponse | null) => void;
  setCatalogLoading: (loading: boolean) => void;
  setUpdates: (updates: AddonUpdateInfo[]) => void;
  removeUpdate: (addonId: string) => void;
  markUpdateRequiresApproval: (addonId: string) => void;
  setAddonUpdating: (addonId: string, updating: boolean) => void;
  setCheckingUpdates: (checking: boolean) => void;
  setAddonStatus: (
    addonId: string,
    status: AddonRuntimeStatus,
    error?: string,
  ) => void;
  pushLog: (
    addonId: string,
    level: AddonLogEntry["level"],
    source: string,
    message: string,
  ) => void;
  clearLogs: (addonId: string) => void;

  registerPage: (page: AddonPageRegistration) => void;
  unregisterPage: (addonId: string, id: string) => void;
  registerPlayerBarButton: (btn: AddonPlayerBarButton) => void;
  updatePlayerBarButton: (
    addonId: string,
    id: string,
    patch: Partial<Pick<AddonPlayerBarButton, "title" | "icon" | "active" | "badge">>,
  ) => void;
  unregisterPlayerBarButton: (addonId: string, id: string) => void;
  registerContextMenuItem: (item: AddonContextMenuItem) => void;
  unregisterContextMenuItem: (addonId: string, id: string) => void;
  registerEntityMenuItem: (item: AddonEntityMenuItem) => void;
  unregisterEntityMenuItem: (addonId: string, entity: AddonEntityKind, id: string) => void;
  registerNowPlayingWidget: (widget: AddonNowPlayingWidget) => void;
  unregisterNowPlayingWidget: (addonId: string, id: string) => void;
  registerStatusBadge: (badge: AddonStatusBadge) => void;
  updateStatusBadge: (
    addonId: string,
    id: string,
    patch: Partial<Pick<AddonStatusBadge, "text" | "icon" | "tooltip" | "clickable">>,
  ) => void;
  unregisterStatusBadge: (addonId: string, id: string) => void;
  setTrackBadge: (badge: AddonTrackBadgeItem) => void;
  clearTrackBadge: (addonId: string, trackId?: string) => void;
  registerHomeSection: (section: AddonHomeSection) => void;
  unregisterHomeSection: (addonId: string, id: string) => void;
  registerHotkey: (hotkey: AddonHotkeyRegistration) => void;
  unregisterHotkey: (addonId: string, id: string) => void;
  registerLyricsProvider: (provider: AddonLyricsProviderRegistration) => void;
  unregisterLyricsProvider: (addonId: string, id: string) => void;
  registerLyricsTab: (tab: AddonLyricsTabRegistration) => void;
  unregisterLyricsTab: (addonId: string, id: string) => void;
  registerSettingsTab: (tab: AddonSettingsTabRegistration) => void;
  unregisterSettingsTab: (addonId: string, id: string) => void;
  setShellConfig: (config: AddonShellConfig | null) => void;
  clearAddonSlots: (addonId: string) => void;

  pushToast: (toast: Omit<AddonToastItem, "id" | "createdAt">) => string;
  dismissToast: (id: string) => void;
  setActiveModal: (modal: AddonModalRequest | null) => void;
  setPendingPermissionAddon: (addon: InstalledAddon | null) => void;
  addServerInfo: (addonId: string, info: AddonServerInfo) => void;
  removeServerInfo: (addonId: string, serverId: string) => void;
}

export const useAddonStore = create<AddonStoreState>((set) => ({
  globalEnabled: true,
  autoUpdate: true,
  safeMode: false,
  safeModeReason: null,
  devMode: false,
  addonsDir: "",
  officialRegistryUrl: "",
  customRegistries: [],
  addons: [],
  loading: false,
  catalog: null,
  catalogLoading: false,
  updates: {},
  updatingAddonIds: {},
  checkingUpdates: false,
  runtimeStatus: {},
  runtimeErrors: {},
  logs: {},
  servers: {},
  pages: [],
  playerBarButtons: [],
  contextMenuItems: [],
  entityMenuItems: [],
  nowPlayingWidgets: [],
  statusBadges: [],
  trackBadges: {},
  homeSections: [],
  hotkeys: [],
  lyricsProviders: [],
  lyricsTabs: [],
  settingsTabs: [],
  shellConfig: null,
  toasts: [],
  activeModal: null,
  pendingPermissionAddon: null,

  setListData: (data) =>
    set({
      globalEnabled: data.globalEnabled,
      autoUpdate: data.autoUpdate ?? true,
      safeMode: Boolean(data.safeMode),
      safeModeReason: data.safeModeReason ?? null,
      devMode: Boolean(data.devMode),
      addonsDir: data.addonsDir,
      officialRegistryUrl: data.officialRegistryUrl ?? "",
      customRegistries: data.customRegistries ?? [],
      addons: data.addons,
    }),

  setSafeMode: (safeMode, safeModeReason) => set({ safeMode, safeModeReason }),

  setLoading: (loading) => set({ loading }),

  setCatalog: (catalog) => set({ catalog }),
  setCatalogLoading: (catalogLoading) => set({ catalogLoading }),
  setUpdates: (list) => {
    const map: Record<string, AddonUpdateInfo> = {};
    for (const u of list) map[u.addonId] = u;
    set({ updates: map });
  },
  removeUpdate: (addonId) =>
    set((s) => {
      if (!(addonId in s.updates)) return s;
      const next = { ...s.updates };
      delete next[addonId];
      return { updates: next };
    }),
  markUpdateRequiresApproval: (addonId) =>
    set((s) => {
      const existing = s.updates[addonId];
      if (!existing || existing.requiresPermissionApproval) return s;
      return {
        updates: {
          ...s.updates,
          [addonId]: { ...existing, requiresPermissionApproval: true },
        },
      };
    }),
  setAddonUpdating: (addonId, updating) =>
    set((s) => {
      const next = { ...s.updatingAddonIds };
      if (updating) next[addonId] = true;
      else delete next[addonId];
      return { updatingAddonIds: next };
    }),
  setCheckingUpdates: (checkingUpdates) => set({ checkingUpdates }),

  setAddonStatus: (addonId, status, error) =>
    set((s) => ({
      runtimeStatus: { ...s.runtimeStatus, [addonId]: status },
      runtimeErrors: { ...s.runtimeErrors, [addonId]: error },
    })),

  pushLog: (addonId, level, source, message) =>
    set((s) => {
      const prev = s.logs[addonId] ?? [];
      const entry: AddonLogEntry = {
        id: nextLogId++,
        ts: Date.now(),
        level,
        source,
        message,
      };
      const next =
        prev.length >= MAX_LOGS_PER_ADDON
          ? [...prev.slice(prev.length - MAX_LOGS_PER_ADDON + 1), entry]
          : [...prev, entry];
      return { logs: { ...s.logs, [addonId]: next } };
    }),

  clearLogs: (addonId) =>
    set((s) => ({
      logs: { ...s.logs, [addonId]: [] },
    })),

  registerPage: (page) =>
    set((s) => ({
      pages: [
        ...s.pages.filter((p) => !(p.addonId === page.addonId && p.id === page.id)),
        page,
      ],
    })),

  unregisterPage: (addonId, id) =>
    set((s) => ({
      pages: s.pages.filter((p) => !(p.addonId === addonId && p.id === id)),
    })),

  registerPlayerBarButton: (btn) =>
    set((s) => ({
      playerBarButtons: [
        ...s.playerBarButtons.filter(
          (b) => !(b.addonId === btn.addonId && b.id === btn.id),
        ),
        btn,
      ],
    })),

  updatePlayerBarButton: (addonId, id, patch) =>
    set((s) => ({
      playerBarButtons: s.playerBarButtons.map((b) =>
        b.addonId === addonId && b.id === id ? { ...b, ...patch } : b,
      ),
    })),

  unregisterPlayerBarButton: (addonId, id) =>
    set((s) => ({
      playerBarButtons: s.playerBarButtons.filter(
        (b) => !(b.addonId === addonId && b.id === id),
      ),
    })),

  registerContextMenuItem: (item) =>
    set((s) => ({
      contextMenuItems: [
        ...s.contextMenuItems.filter(
          (c) => !(c.addonId === item.addonId && c.id === item.id),
        ),
        item,
      ],
    })),

  unregisterContextMenuItem: (addonId, id) =>
    set((s) => ({
      contextMenuItems: s.contextMenuItems.filter(
        (c) => !(c.addonId === addonId && c.id === id),
      ),
    })),

  registerEntityMenuItem: (item) =>
    set((s) => ({
      entityMenuItems: [
        ...s.entityMenuItems.filter(
          (c) => !(c.addonId === item.addonId && c.entity === item.entity && c.id === item.id),
        ),
        item,
      ],
    })),

  unregisterEntityMenuItem: (addonId, entity, id) =>
    set((s) => ({
      entityMenuItems: s.entityMenuItems.filter(
        (c) => !(c.addonId === addonId && c.entity === entity && c.id === id),
      ),
    })),

  registerNowPlayingWidget: (widget) =>
    set((s) => ({
      nowPlayingWidgets: [
        ...s.nowPlayingWidgets.filter(
          (w) => !(w.addonId === widget.addonId && w.id === widget.id),
        ),
        widget,
      ],
    })),

  unregisterNowPlayingWidget: (addonId, id) =>
    set((s) => ({
      nowPlayingWidgets: s.nowPlayingWidgets.filter(
        (w) => !(w.addonId === addonId && w.id === id),
      ),
    })),

  registerStatusBadge: (badge) =>
    set((s) => ({
      statusBadges: [
        ...s.statusBadges.filter(
          (b) => !(b.addonId === badge.addonId && b.id === badge.id),
        ),
        badge,
      ],
    })),

  updateStatusBadge: (addonId, id, patch) =>
    set((s) => ({
      statusBadges: s.statusBadges.map((b) =>
        b.addonId === addonId && b.id === id ? { ...b, ...patch } : b,
      ),
    })),

  unregisterStatusBadge: (addonId, id) =>
    set((s) => ({
      statusBadges: s.statusBadges.filter(
        (b) => !(b.addonId === addonId && b.id === id),
      ),
    })),

  setTrackBadge: (badge) =>
    set((s) => {
      const cur = s.trackBadges[badge.trackId] ?? [];
      const nextList = [
        ...cur.filter((b) => b.addonId !== badge.addonId),
        badge,
      ];
      return {
        trackBadges: {
          ...s.trackBadges,
          [badge.trackId]: nextList,
        },
      };
    }),

  clearTrackBadge: (addonId, trackId) =>
    set((s) => {
      if (trackId) {
        const cur = s.trackBadges[trackId];
        if (!cur) return s;
        const filtered = cur.filter((b) => b.addonId !== addonId);
        const next = { ...s.trackBadges };
        if (filtered.length > 0) next[trackId] = filtered;
        else delete next[trackId];
        return { trackBadges: next };
      }
      const next: Record<string, AddonTrackBadgeItem[]> = {};
      for (const [tid, list] of Object.entries(s.trackBadges)) {
        const filtered = list.filter((b) => b.addonId !== addonId);
        if (filtered.length > 0) next[tid] = filtered;
      }
      return { trackBadges: next };
    }),

  registerHomeSection: (section) =>
    set((s) => ({
      homeSections: [
        ...s.homeSections.filter(
          (h) => !(h.addonId === section.addonId && h.id === section.id),
        ),
        section,
      ],
    })),

  unregisterHomeSection: (addonId, id) =>
    set((s) => ({
      homeSections: s.homeSections.filter(
        (h) => !(h.addonId === addonId && h.id === id),
      ),
    })),

  registerHotkey: (hotkey) =>
    set((s) => ({
      hotkeys: [
        ...s.hotkeys.filter(
          (h) => !(h.addonId === hotkey.addonId && h.id === hotkey.id),
        ),
        hotkey,
      ],
    })),

  unregisterHotkey: (addonId, id) =>
    set((s) => ({
      hotkeys: s.hotkeys.filter(
        (h) => !(h.addonId === addonId && h.id === id),
      ),
    })),

  registerLyricsProvider: (provider) =>
    set((s) => ({
      lyricsProviders: [
        ...s.lyricsProviders.filter(
          (p) => !(p.addonId === provider.addonId && p.id === provider.id),
        ),
        provider,
      ],
    })),

  unregisterLyricsProvider: (addonId, id) =>
    set((s) => ({
      lyricsProviders: s.lyricsProviders.filter(
        (p) => !(p.addonId === addonId && p.id === id),
      ),
    })),

  registerLyricsTab: (tab) =>
    set((s) => ({
      lyricsTabs: [
        ...s.lyricsTabs.filter(
          (t) => !(t.addonId === tab.addonId && t.id === tab.id),
        ),
        tab,
      ],
    })),

  unregisterLyricsTab: (addonId, id) =>
    set((s) => ({
      lyricsTabs: s.lyricsTabs.filter(
        (t) => !(t.addonId === addonId && t.id === id),
      ),
    })),

  registerSettingsTab: (tab) =>
    set((s) => ({
      settingsTabs: [
        ...s.settingsTabs.filter(
          (t) => !(t.addonId === tab.addonId && t.id === tab.id),
        ),
        tab,
      ],
    })),

  unregisterSettingsTab: (addonId, id) =>
    set((s) => ({
      settingsTabs: s.settingsTabs.filter(
        (t) => !(t.addonId === addonId && t.id === id),
      ),
    })),

  setShellConfig: (shellConfig) => set({ shellConfig }),

  clearAddonSlots: (addonId) =>
    set((s) => {
      const nextServers = { ...s.servers };
      delete nextServers[addonId];
      return {
        servers: nextServers,
        pages: s.pages.filter((p) => p.addonId !== addonId),
        playerBarButtons: s.playerBarButtons.filter((b) => b.addonId !== addonId),
        contextMenuItems: s.contextMenuItems.filter((c) => c.addonId !== addonId),
        entityMenuItems: s.entityMenuItems.filter((c) => c.addonId !== addonId),
        nowPlayingWidgets: s.nowPlayingWidgets.filter((w) => w.addonId !== addonId),
        statusBadges: s.statusBadges.filter((b) => b.addonId !== addonId),
        trackBadges: Object.fromEntries(
          Object.entries(s.trackBadges)
            .map(([tid, list]) => [tid, list.filter((b) => b.addonId !== addonId)] as const)
            .filter(([, list]) => list.length > 0),
        ),
        homeSections: s.homeSections.filter((h) => h.addonId !== addonId),
        hotkeys: s.hotkeys.filter((h) => h.addonId !== addonId),
        lyricsProviders: s.lyricsProviders.filter((p) => p.addonId !== addonId),
        lyricsTabs: s.lyricsTabs.filter((t) => t.addonId !== addonId),
        settingsTabs: s.settingsTabs.filter((t) => t.addonId !== addonId),
        shellConfig:
          s.shellConfig && s.shellConfig.addonId === addonId
            ? null
            : s.shellConfig,
        activeModal:
          s.activeModal && s.activeModal.addonId === addonId ? null : s.activeModal,
      };
    }),

  addServerInfo: (addonId, info) =>
    set((s) => {
      const prev = s.servers[addonId] ?? [];
      return {
        servers: {
          ...s.servers,
          [addonId]: [...prev.filter((x) => x.serverId !== info.serverId), info],
        },
      };
    }),

  removeServerInfo: (addonId, serverId) =>
    set((s) => {
      const prev = s.servers[addonId] ?? [];
      return {
        servers: {
          ...s.servers,
          [addonId]: prev.filter((x) => x.serverId !== serverId),
        },
      };
    }),

  pushToast: (toast) => {
    const id = `addon-toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    set((s) => ({
      toasts: [...s.toasts.slice(-4), { ...toast, id, createdAt: Date.now() }],
    }));
    return id;
  },

  dismissToast: (id) =>
    set((s) => ({
      toasts: s.toasts.filter((t) => t.id !== id),
    })),

  setActiveModal: (activeModal) => set({ activeModal }),
  setPendingPermissionAddon: (pendingPermissionAddon) =>
    set({ pendingPermissionAddon }),
}));
