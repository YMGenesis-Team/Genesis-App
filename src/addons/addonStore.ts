import { create } from "zustand";
import type {
  AddonContextMenuItem,
  AddonLogEntry,
  AddonModalRequest,
  AddonNowPlayingWidget,
  AddonPageRegistration,
  AddonPlayerBarButton,
  AddonRuntimeStatus,
  AddonSafeModeReason,
  AddonServerInfo,
  AddonToastItem,
  InstalledAddon,
} from "./types";

const MAX_LOGS_PER_ADDON = 200;
let nextLogId = 1;

interface AddonStoreState {
  globalEnabled: boolean;
  safeMode: boolean;
  safeModeReason: AddonSafeModeReason | null;
  devMode: boolean;
  addonsDir: string;
  addons: InstalledAddon[];
  loading: boolean;
  runtimeStatus: Record<string, AddonRuntimeStatus>;
  runtimeErrors: Record<string, string | undefined>;
  logs: Record<string, AddonLogEntry[]>;
  servers: Record<string, AddonServerInfo[]>;
  pages: AddonPageRegistration[];
  playerBarButtons: AddonPlayerBarButton[];
  contextMenuItems: AddonContextMenuItem[];
  nowPlayingWidgets: AddonNowPlayingWidget[];
  toasts: AddonToastItem[];
  activeModal: AddonModalRequest | null;

  setListData: (data: {
    globalEnabled: boolean;
    safeMode?: boolean;
    safeModeReason?: AddonSafeModeReason | null;
    devMode?: boolean;
    addonsDir: string;
    addons: InstalledAddon[];
  }) => void;
  setSafeMode: (safeMode: boolean, reason: AddonSafeModeReason | null) => void;
  setLoading: (loading: boolean) => void;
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
  registerNowPlayingWidget: (widget: AddonNowPlayingWidget) => void;
  unregisterNowPlayingWidget: (addonId: string, id: string) => void;
  clearAddonSlots: (addonId: string) => void;

  pushToast: (toast: Omit<AddonToastItem, "id" | "createdAt">) => string;
  dismissToast: (id: string) => void;
  setActiveModal: (modal: AddonModalRequest | null) => void;
  addServerInfo: (addonId: string, info: AddonServerInfo) => void;
  removeServerInfo: (addonId: string, serverId: string) => void;
}

export const useAddonStore = create<AddonStoreState>((set) => ({
  globalEnabled: true,
  safeMode: false,
  safeModeReason: null,
  devMode: false,
  addonsDir: "",
  addons: [],
  loading: false,
  runtimeStatus: {},
  runtimeErrors: {},
  logs: {},
  servers: {},
  pages: [],
  playerBarButtons: [],
  contextMenuItems: [],
  nowPlayingWidgets: [],
  toasts: [],
  activeModal: null,

  setListData: (data) =>
    set({
      globalEnabled: data.globalEnabled,
      safeMode: Boolean(data.safeMode),
      safeModeReason: data.safeModeReason ?? null,
      devMode: Boolean(data.devMode),
      addonsDir: data.addonsDir,
      addons: data.addons,
    }),

  setSafeMode: (safeMode, safeModeReason) => set({ safeMode, safeModeReason }),

  setLoading: (loading) => set({ loading }),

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

  clearAddonSlots: (addonId) =>
    set((s) => {
      const nextServers = { ...s.servers };
      delete nextServers[addonId];
      return {
        servers: nextServers,
        pages: s.pages.filter((p) => p.addonId !== addonId),
        playerBarButtons: s.playerBarButtons.filter((b) => b.addonId !== addonId),
        contextMenuItems: s.contextMenuItems.filter((c) => c.addonId !== addonId),
        nowPlayingWidgets: s.nowPlayingWidgets.filter((w) => w.addonId !== addonId),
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
}));
