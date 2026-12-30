import { useEffect, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { listen } from "@tauri-apps/api/event";
import {
  isTauriRuntime,
  tauriApi,
  type AccountStatus,
  type AppSyncDataUpdatedEvent,
  type HotkeyTriggeredEvent,
  type StatsSyncResult,
  type UpdateState,
  type WindowsMediaActionEvent,
  type YnisonSnapshot,
} from "./api/tauriApi";
import { DesktopShell } from "./app/DesktopShell";
import { MobileShell } from "./app/MobileShell";
import { audioEngine } from "./audio/audioEngine";
import { HotkeyHud } from "./features/player/HotkeyHud";
import { ModularSettingsModal } from "./features/settings/ModularSettingsModal";
import { DeveloperOverlay } from "./features/settings/DeveloperOverlay";
import { AddonModalHost } from "./addons/components/AddonModalHost";
import { AddonToastHost } from "./addons/components/AddonToastHost";
import { addonRuntime } from "./addons/addonRuntime";
import { useAddonStore } from "./addons/addonStore";
import { useAppStore } from "./store/appStore";
import { computePlaybackPositionSec, monotonicNowMs } from "./utils/deviceSync";
import { openYandexMusicUrl } from "./utils/yandexLinks";
import { parseAddonDeepLink } from "./utils/addonDeepLink";
import { parseAndroidPowerStateJson, readDevicePowerState } from "./utils/powerSaving";
import {
  consumePendingWidgetCommand,
  handleWidgetCommand,
  hasAndroidWidgets,
  refreshAndroidWidgetStats,
  syncAndroidAutoCatalog,
  syncWidgetLanguage,
  syncWidgetPickerCatalog,
  syncWidgetWaveState,
} from "./utils/androidWidgets";
import { buildSystemLabels, changeAppLanguage } from "./i18n";
import { useTranslation } from "react-i18next";

declare global {
  interface Window {
    AndroidLinks?: {
      consumePendingUrl?: () => string | null;
      consumePendingGaddonBase64?: () => string | null;
    };
    AndroidUpdater?: {
      installApk?: (apkPath: string) => boolean;
    };
    __genesisOpenExternalUrl?: (url: string) => void;
    __genesisOpenGaddonBase64?: (base64Data: string) => void;
    __genesisRemoteVolumeStep?: (delta: number) => void;
    __genesisForegroundReconcile?: () => void;
    __genesisPowerStateChanged?: (json: string) => void;
  }
}

export function App() {
  const { t } = useTranslation();
  const {
    bootstrap,
    account,
    ynisonState,
    currentTrack,
    currentCoverUrl,
    currentAlbumId,
    isPlaying,
    ynisonControlTargetId,
    playbackAnchor,
    likedIds,
    dislikedIds,
    closeToTray,
    useNativeTitlebar,
    rememberWindowState,
    lockWindowInFullscreen,
    setWindowDragLocked,
    discordRpcEnabled,
    discordClientId,
    discordShowButton,
    sleepTimerMode,
    sleepTimerEndsAt,
    reducedMotion,
    effectivePowerSaving,
    appInBackground,
    authModalOpen,
    language,
    waveActive,
    waveStationLabel,
    likedTracks,
    likedAlbums,
    playlists,
    queue,
    queueIndex,
    repeat,
    setBootstrap,
    setAccount,
    setAuthChecking,
    setAuthModalOpen,
    hydrateSettingsFromDb,
  } = useAppStore(
    useShallow((s) => ({
      bootstrap: s.bootstrap,
      account: s.account,
      ynisonState: s.ynisonState,
      currentTrack: s.currentTrack,
      currentCoverUrl: s.currentCoverUrl,
      currentAlbumId: s.currentAlbumId,
      isPlaying: s.isPlaying,
      ynisonControlTargetId: s.ynisonControlTargetId,
      playbackAnchor: s.playbackAnchor,
      likedIds: s.likedIds,
      dislikedIds: s.dislikedIds,
      closeToTray: s.closeToTray,
      useNativeTitlebar: s.useNativeTitlebar,
      rememberWindowState: s.rememberWindowState,
      lockWindowInFullscreen: s.lockWindowInFullscreen,
      setWindowDragLocked: s.setWindowDragLocked,
      discordRpcEnabled: s.discordRpcEnabled,
      discordClientId: s.discordClientId,
      discordShowButton: s.discordShowButton,
      sleepTimerMode: s.sleepTimerMode,
      sleepTimerEndsAt: s.sleepTimerEndsAt,
      reducedMotion: s.reducedMotion,
      effectivePowerSaving: s.effectivePowerSaving,
      appInBackground: s.appInBackground,
      authModalOpen: s.authModalOpen,
      language: s.language,
      waveActive: s.waveActive,
      waveStationLabel: s.waveStationLabel,
      likedTracks: s.likedTracks,
      likedAlbums: s.likedAlbums,
      playlists: s.playlists,
      queue: s.queue,
      queueIndex: s.queueIndex,
      repeat: s.repeat,
      setBootstrap: s.setBootstrap,
      setAccount: s.setAccount,
      setAuthChecking: s.setAuthChecking,
      setAuthModalOpen: s.setAuthModalOpen,
      hydrateSettingsFromDb: s.hydrateSettingsFromDb,
    })),
  );

  const [isNarrow, setIsNarrow] = useState(
    () => typeof window !== "undefined" && window.innerWidth < 768,
  );

  useEffect(() => {
    const onResize = () => setIsNarrow(window.innerWidth < 768);
    window.addEventListener("resize", onResize, { passive: true });
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    document.documentElement.toggleAttribute("data-reduced-motion", reducedMotion);
  }, [reducedMotion]);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    void tauriApi.setAppBackgroundState(appInBackground).catch(() => {});
  }, [appInBackground]);

  useEffect(() => {
    addonRuntime.setAuthPaused(authModalOpen);
  }, [authModalOpen]);

  useEffect(() => {
    if (!bootstrap || !isTauriRuntime()) return;
    void addonRuntime.init().then(async () => {
      try {
        const pendingFiles = await tauriApi.addonTakePendingOpenFiles();
        for (const filePath of pendingFiles) {
          await addonRuntime.installFromFile(filePath, true);
        }
      } catch {
        // ignore pending open files error on startup
      }
      const pendingGaddonB64 =
        window.AndroidLinks?.consumePendingGaddonBase64?.();
      if (pendingGaddonB64) {
        await addonRuntime.installFromBase64Package(pendingGaddonB64);
      }
    });
  }, [bootstrap]);

  useEffect(() => {
    if (!hasAndroidWidgets()) return;
    syncWidgetLanguage(language);
  }, [language]);

  useEffect(() => {
    if (!hasAndroidWidgets()) return;
    syncWidgetWaveState(waveActive, waveStationLabel);
  }, [waveActive, waveStationLabel]);

  useEffect(() => {
    if (!hasAndroidWidgets()) return;
    syncWidgetPickerCatalog();
    syncAndroidAutoCatalog(likedTracks, playlists);
  }, [currentTrack?.id, likedTracks.length, likedAlbums.length, playlists.length]);

  useEffect(() => {
    if (!hasAndroidWidgets() || !account) return;
    void refreshAndroidWidgetStats(false);
  }, [account, currentTrack?.id]);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", "obsidian");

    const onContextMenu = (e: MouseEvent) => {
      // Allow native context menu inside text inputs (copy/paste), block browser debug menu everywhere else
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) {
        return;
      }
      e.preventDefault();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const ctrl = e.ctrlKey || e.metaKey;
      // Emergency Safe Mode shortcut: Ctrl+Shift+Alt+A disables all addons immediately
      if (ctrl && e.shiftKey && e.altKey && key === "a") {
        e.preventDefault();
        void addonRuntime.triggerEmergencySafeMode();
        return;
      }
      // Block browser DevTools, reload, view-source, print, and save shortcuts
      if (
        e.key === "F12" ||
        e.key === "F5" ||
        (ctrl && e.shiftKey && (key === "i" || key === "j" || key === "c" || key === "r")) ||
        (ctrl && (key === "r" || key === "u" || key === "p" || key === "s"))
      ) {
        e.preventDefault();
        return;
      }
      // Dispatch registered addon hotkeys when not typing in an input
      const activeTag = (document.activeElement?.tagName ?? "").toUpperCase();
      if (
        activeTag === "INPUT" ||
        activeTag === "TEXTAREA" ||
        activeTag === "SELECT" ||
        (document.activeElement as HTMLElement | null)?.isContentEditable
      ) {
        return;
      }
      const hotkeys = useAddonStore.getState().hotkeys;
      if (hotkeys.length > 0 && !["control", "alt", "shift", "meta"].includes(key)) {
        const mods: string[] = [];
        if (ctrl) mods.push("ctrl");
        if (e.altKey) mods.push("alt");
        if (e.shiftKey) mods.push("shift");
        mods.push(key === " " ? "space" : key);
        const combo = mods.join("+");
        for (const hk of hotkeys) {
          if (hk.shortcut === combo) {
            e.preventDefault();
            addonRuntime.dispatchHotkey(hk.addonId, hk.id);
          }
        }
      }
    };

    const runForegroundReconcile = () => {
      const s = useAppStore.getState();
      const liveSec = s.recomputePlaybackPosition();
      const ourId = s.bootstrap?.deviceId;
      const isRemote = Boolean(
        s.ynisonControlTargetId && ourId && s.ynisonControlTargetId !== ourId,
      );
      if (
        s.bootstrap?.platform === "android" &&
        isRemote &&
        s.currentTrack.id !== "idle"
      ) {
        audioEngine.syncRemoteAndroidMedia({
          title: s.currentTrack.title,
          artist: s.currentTrack.artist,
          album: s.currentTrack.album,
          coverUrl: s.currentCoverUrl ?? "",
          durationSec: s.currentTrack.durationSec,
          positionSec: liveSec,
          playbackSpeed: s.playbackAnchor?.playbackSpeed ?? 1,
          isPlaying: s.isPlaying,
          isLiked: s.likedIds.has(s.currentTrack.id),
          isDisliked: s.dislikedIds.has(s.currentTrack.id),
        });
      }
      s.reconcileAndroidNativePlayback();
      if (isTauriRuntime() && s.account) {
        if (s.ynisonState?.connectionState === "disconnected") {
          void s.reconnectYnison();
        } else {
          void s.reconcileYnisonSync();
        }
      }
    };

    const onWindowFocus = () => {
      if (isTauriRuntime()) {
        void tauriApi.hideGlobalHotkeyHud().catch(() => {});
      }
      runForegroundReconcile();
    };

    const onVisibilityChange = () => {
      if (!document.hidden) {
        runForegroundReconcile();
      }
    };

    window.addEventListener("contextmenu", onContextMenu);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("focus", onWindowFocus);
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("genesis:foreground-reconcile", runForegroundReconcile);
    window.__genesisForegroundReconcile = runForegroundReconcile;
    const handleExternalUrl = (url: string) => {
      const trimmed = url.trim();
      if (!trimmed) return;
      const addonDeepLink = parseAddonDeepLink(trimmed);
      if (addonDeepLink) {
        addonRuntime.dispatchDeepLink(addonDeepLink.addonId, {
          url: addonDeepLink.url,
          path: addonDeepLink.path,
          params: addonDeepLink.params,
        });
        return;
      }
      if (/^ymgenesis:\/\/addon(?:\/|$)/i.test(trimmed)) {
        return;
      }
      if (useAppStore.getState().handleJamInviteDeepLink(trimmed)) {
        return;
      }
      void openYandexMusicUrl(trimmed);
    };
    window.__genesisOpenExternalUrl = handleExternalUrl;
    window.__genesisOpenGaddonBase64 = (base64Data: string) => {
      if (typeof base64Data === "string" && base64Data.trim()) {
        void addonRuntime.installFromBase64Package(base64Data);
      }
    };
    window.__genesisWidgetCommand = (rawJson: string) => {
      void handleWidgetCommand(rawJson);
    };
    window.__genesisSettingsBackupRestored = (rawJson: string) => {
      const ok = useAppStore.getState().importSettingsJson(rawJson);
      window.dispatchEvent(
        new CustomEvent("genesis-settings-restored", { detail: { ok } }),
      );
    };

    if (!isTauriRuntime()) {
      return () => {
        window.removeEventListener("contextmenu", onContextMenu);
        window.removeEventListener("keydown", onKeyDown);
        window.removeEventListener("focus", onWindowFocus);
        document.removeEventListener("visibilitychange", onVisibilityChange);
        window.removeEventListener("genesis:foreground-reconcile", runForegroundReconcile);
        delete window.__genesisForegroundReconcile;
        delete window.__genesisSettingsBackupRestored;
      };
    }

    let disposed = false;
    let authRecoveryTimer: number | null = null;
    let onlineRecoveryListener: (() => void) | null = null;

    const clearAuthRecovery = () => {
      if (authRecoveryTimer !== null) {
        window.clearTimeout(authRecoveryTimer);
        authRecoveryTimer = null;
      }
      if (onlineRecoveryListener) {
        window.removeEventListener("online", onlineRecoveryListener);
        onlineRecoveryListener = null;
      }
    };

    const isExplicitAuthError = (err: unknown): boolean => {
      const msg = String(err).toLowerCase();
      return (
        msg.includes("unauthorized") ||
        msg.includes("401") ||
        msg.includes("expired") ||
        msg.includes("invalid") ||
        msg.includes("auth_required")
      );
    };

    const scheduleAuthRecovery = () => {
      clearAuthRecovery();
      const attemptRecover = async () => {
        if (disposed) return;
        try {
          const recovered = await tauriApi.getAccountStatus();
          if (disposed) return;
          clearAuthRecovery();
          setAccount(recovered);
          setAuthChecking(false);
          setAuthModalOpen(false);
          await useAppStore.getState().bootstrapYnisonAndSession();
        } catch (err) {
          if (disposed) return;
          if (isExplicitAuthError(err)) {
            clearAuthRecovery();
            setAccount(null);
            setAuthChecking(false);
            setAuthModalOpen(true);
          }
        }
      };
      onlineRecoveryListener = () => {
        void attemptRecover();
      };
      window.addEventListener("online", onlineRecoveryListener);
      authRecoveryTimer = window.setTimeout(() => {
        void attemptRecover();
      }, 15_000);
    };

    void hydrateSettingsFromDb();

    tauriApi
      .getBootstrapInfo()
      .then(async (info) => {
        if (disposed) return;
        setBootstrap(info);
        if (info.platform !== "android" && info.windowHidden) {
          useAppStore.getState().setDesktopWindowHidden(true);
        }
        await hydrateSettingsFromDb();
        if (info.platform === "android") {
          useAppStore.getState().reconcileAndroidNativePlayback();
        }
        void changeAppLanguage(useAppStore.getState().language).then(
          (effective) => {
            if (info.platform !== "android") {
              void tauriApi
                .setAppLanguage(effective, buildSystemLabels())
                .catch(() => {});
            } else {
              syncWidgetLanguage(effective);
            }
          },
        );
        if (hasAndroidWidgets()) {
          const pendingWidgetCmd = consumePendingWidgetCommand();
          if (pendingWidgetCmd) {
            window.setTimeout(() => {
              void handleWidgetCommand(pendingWidgetCmd);
            }, 350);
          }
          void refreshAndroidWidgetStats(true);
          syncWidgetPickerCatalog();
        }
        void useAppStore.getState().checkPostUpdateWhatsNew();
        await useAppStore.getState().syncGlobalHotkeysToBackend();
        void tauriApi
          .setTrayBehavior(useAppStore.getState().closeToTray)
          .catch(() => {});
        void tauriApi
          .setFckCensorEnabled(useAppStore.getState().fckCensorEnabled)
          .catch(() => {});
        void tauriApi
          .getFckCensorTrackIds()
          .then((ids) => {
            if (ids.length > 0) {
              useAppStore.setState({ fckCensorIds: new Set(ids) });
            }
          })
          .catch(() => {});
        if (info.authenticated) {
          let loadedAcc: AccountStatus | null = null;
          let authRejected = false;
          let lastErr: unknown = null;
          const retryDelays = [0, 800, 1800];
          for (const delay of retryDelays) {
            if (disposed) return;
            if (delay > 0) {
              await new Promise((r) => window.setTimeout(r, delay));
            }
            try {
              loadedAcc = await tauriApi.getAccountStatus();
              break;
            } catch (err) {
              lastErr = err;
              if (isExplicitAuthError(err)) {
                authRejected = true;
                break;
              }
            }
          }
          if (disposed) return;
          if (loadedAcc) {
            setAccount(loadedAcc);
            setAuthChecking(false);
            setAuthModalOpen(false);
            await useAppStore.getState().bootstrapYnisonAndSession();
          } else if (authRejected) {
            console.warn("Auto-login rejected by server:", lastErr);
            setAccount(null);
            setAuthChecking(false);
            setAuthModalOpen(true);
          } else {
            console.warn(
              "Auto-login transient network error (keeping session, will retry):",
              lastErr,
            );
            setAuthChecking(false);
            scheduleAuthRecovery();
          }
        } else {
          setAccount(null);
          setAuthChecking(false);
          setAuthModalOpen(true);
        }
        void useAppStore.getState().refreshStatsSyncStatus();
        const pendingUrl = window.AndroidLinks?.consumePendingUrl?.();
        if (pendingUrl) {
          handleExternalUrl(pendingUrl);
        }
      })
      .catch((err) => console.error("Bootstrap error:", err));

    const unlistenPromise = listen<AccountStatus>("auth:success", (event) => {
      clearAuthRecovery();
      setAccount(event.payload);
      setAuthChecking(false);
      setAuthModalOpen(false);
      void useAppStore.getState().refreshYnisonState();
      void useAppStore.getState().refreshStatsSyncStatus();
    });

    const unlistenYnisonPromise = listen<YnisonSnapshot>(
      "ynison:state",
      (event) => {
        useAppStore.getState().setYnisonState(event.payload);
      },
    );

    const unlistenStatsSyncPromise = listen<StatsSyncResult>(
      "stats-sync:updated",
      () => {
        void useAppStore.getState().refreshStatsSyncStatus();
      },
    );

    const unlistenAppSyncDataPromise = listen<AppSyncDataUpdatedEvent>(
      "app-sync:data-updated",
      (event) => {
        void useAppStore.getState().reloadSyncedData(event.payload);
      },
    );

    const unlistenUpdaterPromise = listen<UpdateState>(
      "updater:state",
      (event) => {
        useAppStore.getState().setUpdateState(event.payload);
      },
    );

    const unlistenHotkeyPromise = listen<HotkeyTriggeredEvent>(
      "hotkey:triggered",
      (event) => {
        useAppStore
          .getState()
          .executeHotkeyAction(
            event.payload.action,
            event.payload.value,
            event.payload.displayMode,
          );
      },
    );

    const unlistenWinMediaPromise = listen<WindowsMediaActionEvent>(
      "windows:media-action",
      (event) => {
        const s = useAppStore.getState();
        switch (event.payload.action) {
          case "play":
            if (!s.isPlaying) s.togglePlay();
            break;
          case "pause":
            if (s.isPlaying) s.togglePlay();
            break;
          case "play_pause":
            s.togglePlay();
            break;
          case "stop":
            s.executeHotkeyAction("stop", undefined, "none");
            break;
          case "next":
            s.executeHotkeyAction("next_track", undefined, "none");
            break;
          case "prev":
            s.executeHotkeyAction("prev_track", undefined, "none");
            break;
          case "like":
            s.executeHotkeyAction("like", undefined, "none");
            break;
          case "dislike":
            s.executeHotkeyAction("dislike", undefined, "none");
            break;
          case "seek":
            if (typeof event.payload.seekSec === "number") {
              s.seekTo(event.payload.seekSec);
            }
            break;
        }
      },
    );

    const unlistenTrayPromise = listen<string>("tray:action", (event) => {
      const s = useAppStore.getState();
      switch (event.payload) {
        case "play_pause":
          s.togglePlay();
          break;
        case "next":
          s.executeHotkeyAction("next_track", undefined, "none");
          break;
        case "prev":
          s.executeHotkeyAction("prev_track", undefined, "none");
          break;
        case "like":
          s.executeHotkeyAction("like", undefined, "none");
          break;
      }
    });

    const unlistenWindowVisPromise = listen<boolean>(
      "window:visibility",
      (event) => {
        const s = useAppStore.getState();
        if (s.bootstrap?.platform !== "android") {
          s.setDesktopWindowHidden(Boolean(event.payload));
        }
      },
    );

    const unlistenDeepLinkPromise = listen<string>(
      "genesis-deep-link",
      (event) => {
        if (typeof event.payload === "string" && event.payload.trim()) {
          handleExternalUrl(event.payload);
        }
      },
    );

    const unlistenOpenGaddonPromise = listen<string>(
      "genesis-open-gaddon",
      (event) => {
        if (typeof event.payload === "string" && event.payload.trim()) {
          void addonRuntime.installFromFile(event.payload, true);
        }
      },
    );

    return () => {
      disposed = true;
      clearAuthRecovery();
      window.removeEventListener("contextmenu", onContextMenu);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("focus", onWindowFocus);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("genesis:foreground-reconcile", runForegroundReconcile);
      delete window.__genesisForegroundReconcile;
      delete window.__genesisOpenExternalUrl;
      delete window.__genesisOpenGaddonBase64;
      delete window.__genesisWidgetCommand;
      delete window.__genesisSettingsBackupRestored;
      unlistenPromise.then((unlisten) => unlisten());
      unlistenYnisonPromise.then((unlisten) => unlisten());
      unlistenStatsSyncPromise.then((unlisten) => unlisten());
      unlistenAppSyncDataPromise.then((unlisten) => unlisten());
      unlistenUpdaterPromise.then((unlisten) => unlisten());
      unlistenHotkeyPromise.then((unlisten) => unlisten());
      unlistenWinMediaPromise.then((unlisten) => unlisten());
      unlistenTrayPromise.then((unlisten) => unlisten());
      unlistenWindowVisPromise.then((unlisten) => unlisten());
      unlistenDeepLinkPromise.then((unlisten) => unlisten());
      unlistenOpenGaddonPromise.then((unlisten) => unlisten());
    };
  }, [
    setBootstrap,
    setAccount,
    setAuthChecking,
    setAuthModalOpen,
    hydrateSettingsFromDb,
  ]);

  const winTaskbarCoverPreview = useAppStore((s) => s.winTaskbarCoverPreview);

  // Sync native Windows SMTC & Taskbar Thumbnail Preview + ThumbBar buttons
  useEffect(() => {
    if (!isTauriRuntime() || bootstrap?.platform !== "windows") return;
    const syncNow = () => {
      const s = useAppStore.getState();
      void tauriApi
        .updateWindowsMediaState({
          trackId: s.currentTrack.id,
          title: s.currentTrack.title,
          artist: s.currentTrack.artist,
          album: s.currentTrack.album,
          coverUrl: s.currentCoverUrl,
          isPlaying: s.isPlaying,
          isLiked: s.likedIds.has(s.currentTrack.id),
          isDisliked: s.dislikedIds.has(s.currentTrack.id),
          positionSec: s.positionSec,
          durationSec: s.currentTrack.durationSec,
          showCoverPreview: s.winTaskbarCoverPreview,
        })
        .catch(() => {});
    };
    syncNow();
    if (!isPlaying) return;
    const timer = window.setInterval(syncNow, 2500);
    return () => window.clearInterval(timer);
  }, [
    bootstrap?.platform,
    currentTrack.id,
    currentTrack.title,
    currentTrack.artist,
    currentTrack.album,
    currentTrack.durationSec,
    currentCoverUrl,
    isPlaying,
    likedIds,
    dislikedIds,
    winTaskbarCoverPreview,
  ]);

  // Sync Like/Dislike state to Android media notification
  useEffect(() => {
    if (bootstrap?.platform !== "android") return;
    if (
      ynisonControlTargetId &&
      bootstrap?.deviceId &&
      ynisonControlTargetId !== bootstrap.deviceId
    ) {
      return;
    }
    audioEngine.setReactionState(
      likedIds.has(currentTrack.id),
      dislikedIds.has(currentTrack.id),
    );
  }, [
    bootstrap?.platform,
    bootstrap?.deviceId,
    ynisonControlTargetId,
    currentTrack.id,
    likedIds,
    dislikedIds,
  ]);

  // Keep Android native ExoPlayer queue synced so background/task-removed auto-advance and Next/Prev work seamlessly
  useEffect(() => {
    if (bootstrap?.platform !== "android") return;
    useAppStore.getState().syncAndroidNativeQueue();
  }, [
    bootstrap?.platform,
    queue,
    queueIndex,
    repeat,
    currentTrack.id,
    likedIds,
    dislikedIds,
  ]);

  // Keep tray close behavior synced
  useEffect(() => {
    if (!isTauriRuntime() || bootstrap?.platform === "android") return;
    void tauriApi.setTrayBehavior(closeToTray).catch(() => {});
  }, [bootstrap?.platform, closeToTray]);

  // Keep native vs custom window titlebar synced on desktop
  useEffect(() => {
    if (!isTauriRuntime() || bootstrap?.platform === "android") return;
    void tauriApi.setWindowDecorations(useNativeTitlebar).catch(() => {});
  }, [bootstrap?.platform, useNativeTitlebar]);

  // Keep remember window state synced on desktop
  useEffect(() => {
    if (!isTauriRuntime() || bootstrap?.platform === "android") return;
    void tauriApi.setRememberWindowState(rememberWindowState).catch(() => {});
  }, [bootstrap?.platform, rememberWindowState]);

  // Sync Discord Rich Presence
  useEffect(() => {
    if (!isTauriRuntime() || bootstrap?.platform !== "windows") return;
    const syncRpc = () => {
      const s = useAppStore.getState();
      void tauriApi
        .updateDiscordRpc({
          enabled: s.discordRpcEnabled,
          clientId: s.discordClientId.trim() || null,
          showButton: s.discordShowButton,
          trackId: s.currentTrack.id,
          albumId: s.currentAlbumId,
          title: s.currentTrack.title,
          artist: s.currentTrack.artist,
          album: s.currentTrack.album,
          coverUrl: s.currentCoverUrl,
          isPlaying: s.isPlaying,
          positionSec: s.positionSec,
          durationSec: s.currentTrack.durationSec,
        })
        .catch(() => {});
    };
    syncRpc();
    if (!discordRpcEnabled || !isPlaying) return;
    const timer = window.setInterval(syncRpc, 15_000);
    return () => window.clearInterval(timer);
  }, [
    bootstrap?.platform,
    discordRpcEnabled,
    discordClientId,
    discordShowButton,
    currentTrack.id,
    currentTrack.title,
    currentTrack.artist,
    currentTrack.album,
    currentTrack.durationSec,
    currentAlbumId,
    currentCoverUrl,
    isPlaying,
  ]);

  // Advance remote progress bar smoothly while controlling another device via Ynison
  const isRemoteControlling = Boolean(
    ynisonControlTargetId &&
      bootstrap?.deviceId &&
      ynisonControlTargetId !== bootstrap.deviceId,
  );

  // Bridge Android hardware Volume+/− keys to control the active remote device
  useEffect(() => {
    window.__genesisRemoteVolumeStep = (delta: number) => {
      const s = useAppStore.getState();
      const ourId = s.bootstrap?.deviceId;
      const targetId = s.ynisonControlTargetId;
      if (!targetId || !ourId || targetId === ourId) return;
      const dev = s.ynisonState?.devices.find((d) => d.deviceId === targetId);
      const curVol = dev?.volume ?? 0.5;
      const nextVol = Math.max(0, Math.min(1, Math.round((curVol + delta) * 100) / 100));
      s.setRemoteDeviceVolume(targetId, nextVol);
      s.triggerHotkeyHud(
        {
          kind: "volume",
          title: dev?.title ?? t("common.gromkost"),
          progress: Math.round(nextVol * 100),
        },
        "app",
      );
    };
    return () => {
      delete window.__genesisRemoteVolumeStep;
    };
  }, [t]);

  useEffect(() => {
    if (!isRemoteControlling || !isPlaying || appInBackground) return;
    const id = window.setInterval(() => {
      useAppStore.getState().recomputePlaybackPosition();
    }, 1000);
    return () => window.clearInterval(id);
  }, [isRemoteControlling, isPlaying, appInBackground]);

  // Ynison reconciliation loop to prevent drift between primary and connected devices
  const ynisonConnected = ynisonState?.connectionState === "connected";
  const glagolRemoteActive = Boolean(
    isRemoteControlling && ynisonControlTargetId?.startsWith("glagol:"),
  );
  useEffect(() => {
    if (!isTauriRuntime() || !account || (!ynisonConnected && !glagolRemoteActive)) {
      return;
    }
    const isAndroidBg = bootstrap?.platform === "android" && appInBackground;
    if (isAndroidBg && !isRemoteControlling) {
      return;
    }
    if (bootstrap?.platform === "android" && !appInBackground) {
      void useAppStore.getState().reconcileYnisonSync();
    }
    const intervalMs = isAndroidBg ? 45_000 : effectivePowerSaving ? 20_000 : 5000;
    const id = window.setInterval(() => {
      void useAppStore.getState().reconcileYnisonSync();
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [
    account,
    ynisonConnected,
    glagolRemoteActive,
    isRemoteControlling,
    bootstrap?.platform,
    appInBackground,
    effectivePowerSaving,
  ]);

  useEffect(() => {
    document.documentElement.dataset.powerSaving = effectivePowerSaving ? "true" : "false";
  }, [effectivePowerSaving]);

  useEffect(() => {
    const applyInitial = () => {
      useAppStore.getState().updatePowerDeviceState(readDevicePowerState());
    };
    applyInitial();

    window.__genesisPowerStateChanged = (json: string) => {
      const parsed = parseAndroidPowerStateJson(json);
      if (parsed) {
        useAppStore.getState().updatePowerDeviceState(parsed);
      }
    };

    const onVis = () => {
      if (!document.hidden) {
        applyInitial();
      }
    };
    document.addEventListener("visibilitychange", onVis);

    type BatteryLike = {
      level: number;
      charging: boolean;
      addEventListener?: (type: string, cb: () => void) => void;
      removeEventListener?: (type: string, cb: () => void) => void;
    };
    let batteryRef: BatteryLike | null = null;
    const onBatteryUpdate = () => {
      if (!batteryRef) return;
      useAppStore.getState().updatePowerDeviceState({
        batteryLevel: Math.round(batteryRef.level * 100),
        isCharging: Boolean(batteryRef.charging),
      });
    };
    const nav = navigator as Navigator & {
      getBattery?: () => Promise<BatteryLike>;
    };
    const hasAndroidPower = Boolean(
      (window as Window & { AndroidPower?: { getPowerStateJson?: () => string } }).AndroidPower,
    );
    if (!hasAndroidPower && typeof nav.getBattery === "function") {
      void nav
        .getBattery()
        .then((bat) => {
          batteryRef = bat;
          onBatteryUpdate();
          bat.addEventListener?.("levelchange", onBatteryUpdate);
          bat.addEventListener?.("chargingchange", onBatteryUpdate);
        })
        .catch(() => {});
    }

    return () => {
      delete window.__genesisPowerStateChanged;
      document.removeEventListener("visibilitychange", onVis);
      if (batteryRef) {
        batteryRef.removeEventListener?.("levelchange", onBatteryUpdate);
        batteryRef.removeEventListener?.("chargingchange", onBatteryUpdate);
      }
    };
  }, []);

  // Keep Android system media notification active & interactive while controlling another device
  useEffect(() => {
    if (
      bootstrap?.platform !== "android" ||
      !isRemoteControlling ||
      currentTrack.id === "idle"
    ) {
      return;
    }
    const syncRemoteNotif = () => {
      const s = useAppStore.getState();
      if (s.currentTrack.id === "idle") return;
      const liveSec = s.playbackAnchor
        ? computePlaybackPositionSec(s.playbackAnchor, monotonicNowMs())
        : s.positionSec;
      audioEngine.syncRemoteAndroidMedia({
        title: s.currentTrack.title,
        artist: s.currentTrack.artist,
        album: s.currentTrack.album,
        coverUrl: s.currentCoverUrl ?? "",
        durationSec: s.currentTrack.durationSec,
        positionSec: liveSec,
        playbackSpeed: s.playbackAnchor?.playbackSpeed ?? 1,
        isPlaying: s.isPlaying,
        isLiked: s.likedIds.has(s.currentTrack.id),
        isDisliked: s.dislikedIds.has(s.currentTrack.id),
      });
    };
    syncRemoteNotif();
    if (!isPlaying || appInBackground) return;
    const id = window.setInterval(syncRemoteNotif, 2500);
    return () => window.clearInterval(id);
  }, [
    bootstrap?.platform,
    isRemoteControlling,
    appInBackground,
    currentTrack.id,
    currentTrack.title,
    currentTrack.artist,
    currentTrack.album,
    currentTrack.durationSec,
    currentCoverUrl,
    isPlaying,
    playbackAnchor,
    likedIds,
    dislikedIds,
  ]);

  // Lock window drag & resize when maximized/fullscreen if enabled
  useEffect(() => {
    if (!isTauriRuntime() || bootstrap?.platform === "android") return;
    let disposed = false;
    let unlisten: (() => void) | null = null;

    const syncLock = async () => {
      try {
        const { getCurrentWindow } = await import("@tauri-apps/api/window");
        const win = getCurrentWindow();
        if (!lockWindowInFullscreen) {
          if (!disposed) setWindowDragLocked(false);
          await win.setResizable(true);
          return;
        }
        const [maximized, fullscreen] = await Promise.all([
          win.isMaximized(),
          win.isFullscreen(),
        ]);
        const locked = maximized || fullscreen;
        if (!disposed) setWindowDragLocked(locked);
        await win.setResizable(!locked);
      } catch {
        // ignore window API failures in non-desktop environments
      }
    };

    void syncLock();

    if (lockWindowInFullscreen) {
      void import("@tauri-apps/api/window")
        .then(({ getCurrentWindow }) => getCurrentWindow().onResized(() => void syncLock()))
        .then((fn) => {
          if (disposed) fn();
          else unlisten = fn;
        })
        .catch(() => {});
    }

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [bootstrap?.platform, lockWindowInFullscreen, setWindowDragLocked]);

  // Sleep Timer countdown checker
  useEffect(() => {
    if (sleepTimerMode !== "countdown" || !sleepTimerEndsAt) return;
    const id = window.setInterval(() => {
      const s = useAppStore.getState();
      if (
        s.sleepTimerMode === "countdown" &&
        s.sleepTimerEndsAt &&
        Date.now() >= s.sleepTimerEndsAt
      ) {
        if (s.isPlaying) s.togglePlay();
        s.setSleepTimer("off");
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [sleepTimerMode, sleepTimerEndsAt]);

  const isMobile = bootstrap?.platform === "android" || isNarrow;
  return (
    <>
      {isMobile ? <MobileShell /> : <DesktopShell />}
      <HotkeyHud />
      <ModularSettingsModal />
      <DeveloperOverlay />
      <AddonToastHost />
      <AddonModalHost />
    </>
  );
}
