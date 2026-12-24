import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  ArrowClockwise,
  ArrowCounterClockwise,
  CircleNotch,
  Crosshair,
  Quotes,
  Translate,
} from "../../icons";
import { LyricsIcon } from "../../components/GenesisIcons";
import {
  isTauriRuntime,
  tauriApi,
  type GeniusReferent,
  type GeniusSongDetails,
  type LyricWord,
  type TrackLyrics,
  type TranslateProviderId,
} from "../../api/tauriApi";
import { openUrl } from "@tauri-apps/plugin-opener";
import { GeniusBadge } from "../genius/GeniusBadge";
import { GeniusAnnotationModal } from "../genius/GeniusAnnotationModal";
import { matchReferentsToLines } from "../../utils/geniusUtils";
import { audioEngine } from "../../audio/audioEngine";
import {
  useAppStore,
  type LyricsProviderId,
  type TrackLyricsSyncMode,
} from "../../store/appStore";
import { computePlaybackPositionSec, monotonicNowMs } from "../../utils/deviceSync";
import { useTranslation } from "react-i18next";
import i18n from "../../i18n";
import { addonRuntime } from "../../addons/addonRuntime";
import { useAddonStore } from "../../addons/addonStore";
import { LyricsQuoteModal } from "./LyricsQuoteModal";

export type LyricsAvailability = "loading" | "found" | "empty";

export type LyricsAlign = "left" | "center" | "right";

interface LyricsViewProps {
  compact?: boolean;
  clean?: boolean;
  focused?: boolean;
  fontScale?: number;
  align?: LyricsAlign;
  paused?: boolean;
  onAvailabilityChange?: (status: LyricsAvailability) => void;
}

function insertSoftHyphens(text: string): string {
  return text.replace(/[^\s\u00AD-]{13,}/g, (token) => {
    const chunks: string[] = [];
    for (let i = 0; i < token.length; i += 8) {
      chunks.push(token.slice(i, i + 8));
    }
    return chunks.join("\u00AD");
  });
}

const SYNC_MODE_OPTIONS: { id: TrackLyricsSyncMode; labelKey: string }[] = [
  { id: "default", labelKey: "lyrics.po_umolch" },
  { id: "word", labelKey: "lyrics.poslovno_65785" },
  { id: "line", labelKey: "lyrics.postrochno_4ea65" },
];

function roundOffset(val: number): number {
  const rounded = Math.round(val * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function formatOffset(sec: number): string {
  const v = roundOffset(sec);
  const sign = v > 0 ? "+" : "";
  return i18n.t("lyrics.arg0_arg1_s", { arg0: sign, arg1: v.toFixed(1) });
}

export function LyricsView({
  compact = false,
  clean = false,
  focused = false,
  fontScale = 1,
  align = "left",
  paused = false,
  onAvailabilityChange,
}: LyricsViewProps) {
  const { t } = useTranslation();
  const addonLyricsProviders = useAddonStore((s) => s.lyricsProviders);
  const [selectedAddonSource, setSelectedAddonSource] = useState<string>("auto");
  const {
    currentTrack,
    currentCoverUrl,
    hasPlayedTrack,
    isPlaying,
    positionSec,
    playbackAnchor,
    bootstrap,
    ynisonControlTargetId,
    lyricsProviders,
    preferWordSync,
    simulateWordSync,
    lyricsOffsetSec,
    lyricsTranslateEnabled,
    lyricsTranslateProvider,
    lyricsTranslateTargetLang,
    geniusApiToken,
    geniusTrackBindings,
    lyricsQuoteModalOpen,
    nowPlayingOpen,
    trackLyricsOverrides,
    appInBackground,
    seekTo,
    setTrackLyricsOverride,
    resetTrackLyricsOverride,
    setLyricsTranslateEnabled,
    setLyricsTranslateProvider,
    setLyricsQuoteModalOpen,
    setGeniusTrackBinding,
    openGeniusModal,
  } = useAppStore(
    useShallow((s) => ({
      currentTrack: s.currentTrack,
      currentCoverUrl: s.currentCoverUrl,
      hasPlayedTrack: s.hasPlayedTrack,
      isPlaying: s.isPlaying,
      positionSec: s.positionSec,
      playbackAnchor: s.playbackAnchor,
      bootstrap: s.bootstrap,
      ynisonControlTargetId: s.ynisonControlTargetId,
      lyricsProviders: s.lyricsProviders,
      preferWordSync: s.preferWordSync,
      simulateWordSync: s.simulateWordSync,
      lyricsOffsetSec: s.lyricsOffsetSec,
      lyricsTranslateEnabled: s.lyricsTranslateEnabled,
      lyricsTranslateProvider: s.lyricsTranslateProvider,
      lyricsTranslateTargetLang: s.lyricsTranslateTargetLang,
      geniusApiToken: s.geniusApiToken,
      geniusTrackBindings: s.geniusTrackBindings,
      lyricsQuoteModalOpen: s.lyricsQuoteModalOpen,
      nowPlayingOpen: s.nowPlayingOpen,
      trackLyricsOverrides: s.trackLyricsOverrides,
      appInBackground: s.appInBackground,
      seekTo: s.seekTo,
      setTrackLyricsOverride: s.setTrackLyricsOverride,
      resetTrackLyricsOverride: s.resetTrackLyricsOverride,
      setLyricsTranslateEnabled: s.setLyricsTranslateEnabled,
      setLyricsTranslateProvider: s.setLyricsTranslateProvider,
      setLyricsQuoteModalOpen: s.setLyricsQuoteModalOpen,
      setGeniusTrackBinding: s.setGeniusTrackBinding,
      openGeniusModal: s.openGeniusModal,
    })),
  );

  const isRemote = Boolean(
    ynisonControlTargetId &&
      bootstrap?.deviceId &&
      ynisonControlTargetId !== bootstrap.deviceId,
  );

  const [lyrics, setLyrics] = useState<TrackLyrics | null>(null);
  const [loading, setLoading] = useState(() =>
    Boolean(hasPlayedTrack && currentTrack.id !== "idle" && isTauriRuntime()),
  );
  const [notFound, setNotFound] = useState(false);
  const [settledTrackId, setSettledTrackId] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [translatedLines, setTranslatedLines] = useState<string[] | null>(null);
  const [translating, setTranslating] = useState(false);
  const [translateSameLang, setTranslateSameLang] = useState(false);
  const [translateError, setTranslateError] = useState(false);
  const [translateActualProvider, setTranslateActualProvider] =
    useState<TranslateProviderId | null>(null);
  const [geniusSong, setGeniusSong] = useState<GeniusSongDetails | null>(null);
  const [geniusLoading, setGeniusLoading] = useState(false);
  const [geniusError, setGeniusError] = useState<string | null>(null);
  const [activeReferents, setActiveReferents] = useState<GeniusReferent[]>([]);

  const geniusBinding =
    currentTrack.id !== "idle" ? geniusTrackBindings[currentTrack.id] : undefined;

  useEffect(() => {
    setGeniusSong(null);
    setGeniusError(null);
    setActiveReferents([]);
  }, [currentTrack.id]);

  const loadFromGenius = useCallback(async () => {
    if (!isTauriRuntime() || currentTrack.id === "idle") return;
    setGeniusLoading(true);
    setGeniusError(null);
    try {
      const token = geniusApiToken || null;
      const binding = geniusTrackBindings[currentTrack.id];
      const song = binding
        ? await tauriApi.geniusGetSong({
            songId: binding.songId,
            includeLyrics: true,
            apiToken: token,
          })
        : await tauriApi.geniusResolveTrack({
            title: currentTrack.title,
            artist: currentTrack.artist,
            album: currentTrack.album,
            includeLyrics: true,
            apiToken: token,
          });
      setGeniusSong(song);
      setGeniusTrackBinding(currentTrack.id, {
        songId: song.id,
        url: song.url,
        title: song.title,
        artist: song.artist,
      });
      if (song.lyrics && song.lyrics.trim()) {
        const plain = song.lyrics.trim();
        const lines = plain.split(/\r?\n/).map((text) => ({
          timeSec: 0,
          text,
          words: [],
        }));
        setLyrics({
          trackId: currentTrack.id,
          hasSync: false,
          hasWordSync: false,
          lines,
          plainText: plain,
          writers: song.writers,
          source: "genius",
          providerId: "genius",
        });
        setNotFound(false);
        setSettledTrackId(currentTrack.id);
      } else {
        setGeniusError(
          song.lyricsError ||
            t("genius.lyrics_unavailable", {
              defaultValue: "Текст недоступен — откройте страницу трека на Genius",
            }),
        );
      }
    } catch (err) {
      setGeniusError(err instanceof Error ? err.message : String(err));
    } finally {
      setGeniusLoading(false);
    }
  }, [
    currentTrack.id,
    currentTrack.title,
    currentTrack.artist,
    currentTrack.album,
    geniusApiToken,
    geniusTrackBindings,
    setGeniusTrackBinding,
    t,
  ]);
  // High-frequency 60fps playback clock for buttery smooth word-by-word karaoke fill
  const [liveSec, setLiveSec] = useState(positionSec);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const activeLineRef = useRef<HTMLDivElement | null>(null);
  const [isManualScroll, setIsManualScroll] = useState(false);
  const manualTimerRef = useRef<number | null>(null);
  const autoScrollUntilRef = useRef<number>(0);

  const trackOverride = trackLyricsOverrides[currentTrack.id];
  const overrideProvider = trackOverride?.providerId ?? null;
  const trackOffsetSec = trackOverride?.offsetSec ?? 0;
  const trackSyncMode: TrackLyricsSyncMode = trackOverride?.syncMode ?? "default";
  const totalOffsetSec = roundOffset(lyricsOffsetSec + trackOffsetSec);
  const forceLineMode = trackSyncMode === "line";
  const effectivePreferWordSync =
    trackSyncMode === "word"
      ? true
      : trackSyncMode === "line"
        ? false
        : overrideProvider
          ? false
          : preferWordSync;
  const effectiveSimulateWordSync = forceLineMode ? false : simulateWordSync;

  const trackMeta = useMemo(
    () => ({
      id: currentTrack.id,
      title: currentTrack.title,
      artist: currentTrack.artist,
      coverUrl: currentCoverUrl,
    }),
    [currentTrack.id, currentTrack.title, currentTrack.artist, currentCoverUrl],
  );

  // Keep liveSec synced with unified playbackAnchor (skew-free)
  useEffect(() => {
    if (isRemote && playbackAnchor) {
      setLiveSec(computePlaybackPositionSec(playbackAnchor, monotonicNowMs()));
    } else {
      setLiveSec(positionSec);
    }
  }, [positionSec, playbackAnchor, isPlaying, currentTrack.id, isRemote]);

  const hasSyncedLyrics = Boolean(lyrics && lyrics.hasSync);
  const effectivePaused = paused || appInBackground;

  // Full native display refresh-rate clock (60fps+) paused in background or when covered so CPU stays cool
  useEffect(() => {
    if (!isPlaying || !hasSyncedLyrics || effectivePaused) return;
    let raf = 0;
    const tick = (now: number) => {
      if (document.hidden) {
        raf = 0;
        return;
      }
      if (isRemote) {
        const anchor = useAppStore.getState().playbackAnchor;
        if (anchor) {
          setLiveSec(computePlaybackPositionSec(anchor, now));
        } else {
          setLiveSec(useAppStore.getState().positionSec);
        }
      } else {
        setLiveSec(audioEngine.currentTime());
      }
      raf = requestAnimationFrame(tick);
    };
    const syncLoop = () => {
      if (document.hidden) {
        if (raf) {
          cancelAnimationFrame(raf);
          raf = 0;
        }
        return;
      }
      if (!raf) {
        raf = requestAnimationFrame(tick);
      }
    };
    document.addEventListener("visibilitychange", syncLoop);
    syncLoop();
    return () => {
      document.removeEventListener("visibilitychange", syncLoop);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [isPlaying, hasSyncedLyrics, effectivePaused, isRemote, currentTrack.durationSec]);

  const enabledProviderIds = useMemo(
    () =>
      overrideProvider
        ? [overrideProvider]
        : lyricsProviders.filter((p) => p.enabled).map((p) => p.id),
    [lyricsProviders, overrideProvider],
  );

  useEffect(() => {
    if (!hasPlayedTrack || currentTrack.id === "idle" || !isTauriRuntime()) {
      setLyrics(null);
      setNotFound(false);
      setLoading(false);
      setSettledTrackId(currentTrack.id);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setNotFound(false);
    setLyrics(null);

    const fetchWithAddons = async (): Promise<TrackLyrics | null> => {
      const trackReq = {
        id: currentTrack.id,
        title: currentTrack.title,
        artist: currentTrack.artist,
        album: currentTrack.album,
        durationSec: currentTrack.durationSec,
      };
      const sortedAddons = [...addonLyricsProviders].sort(
        (a, b) => b.priority - a.priority,
      );

      if (selectedAddonSource.startsWith("addon:")) {
        const parts = selectedAddonSource.split(":");
        const targetAddonId = parts[1];
        const targetProviderId = parts.slice(2).join(":");
        const res = await addonRuntime.requestAddonLyrics(
          targetAddonId,
          targetProviderId,
          trackReq,
          4000,
        );
        if (res && (res.hasSync || res.plainText)) return res;
      } else if (selectedAddonSource === "auto" && sortedAddons.length > 0) {
        for (const p of sortedAddons.filter((x) => x.priority > 0)) {
          const res = await addonRuntime.requestAddonLyrics(
            p.addonId,
            p.id,
            trackReq,
            4000,
          );
          if (cancelled) return null;
          if (res && (res.hasSync || res.plainText)) return res;
        }
      }

      let builtin: TrackLyrics | null = null;
      try {
        builtin = await tauriApi.getTrackLyrics({
          trackId: currentTrack.id,
          title: currentTrack.title,
          artist: currentTrack.artist,
          album: currentTrack.album,
          durationSec: currentTrack.durationSec,
          providers: enabledProviderIds,
          preferWordSync: effectivePreferWordSync,
          forceRefresh: refreshTick > 0,
        });
      } catch {
        builtin = null;
      }
      if (builtin && (builtin.hasSync || builtin.plainText)) return builtin;

      if (selectedAddonSource === "auto" && sortedAddons.length > 0) {
        for (const p of sortedAddons.filter((x) => x.priority <= 0)) {
          const res = await addonRuntime.requestAddonLyrics(
            p.addonId,
            p.id,
            trackReq,
            4000,
          );
          if (cancelled) return null;
          if (res && (res.hasSync || res.plainText)) return res;
        }
      }
      return builtin;
    };

    void fetchWithAddons()
      .then((res) => {
        if (cancelled) return;
        if (res && (res.hasSync || res.plainText)) {
          setLyrics(res);
          addonRuntime.notifyLyricsChanged({
            trackId: currentTrack.id,
            hasLyrics: true,
            synced: Boolean(res.hasSync),
            source: res.source ?? res.providerId ?? null,
          });
        } else {
          setNotFound(true);
          addonRuntime.notifyLyricsChanged({
            trackId: currentTrack.id,
            hasLyrics: false,
            synced: false,
            source: null,
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setNotFound(true);
          addonRuntime.notifyLyricsChanged({
            trackId: currentTrack.id,
            hasLyrics: false,
            synced: false,
            source: null,
          });
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
          setSettledTrackId(currentTrack.id);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    currentTrack.id,
    currentTrack.title,
    currentTrack.artist,
    currentTrack.album,
    currentTrack.durationSec,
    hasPlayedTrack,
    enabledProviderIds,
    effectivePreferWordSync,
    refreshTick,
    selectedAddonSource,
    addonLyricsProviders,
  ]);

  const effectiveTime =
    (hasSyncedLyrics ? liveSec : positionSec) + totalOffsetSec;

  const isPendingFetch = Boolean(
    hasPlayedTrack &&
      currentTrack.id !== "idle" &&
      isTauriRuntime() &&
      (loading || settledTrackId !== currentTrack.id),
  );

  useEffect(() => {
    if (!onAvailabilityChange) return;
    if (!hasPlayedTrack || currentTrack.id === "idle") {
      onAvailabilityChange("empty");
    } else if (isPendingFetch) {
      onAvailabilityChange("loading");
    } else if (notFound || !lyrics || (!lyrics.hasSync && !lyrics.plainText)) {
      onAvailabilityChange("empty");
    } else {
      onAvailabilityChange("found");
    }
  }, [
    onAvailabilityChange,
    hasPlayedTrack,
    currentTrack.id,
    isPendingFetch,
    notFound,
    lyrics,
  ]);

  const handleLyricSeek = (lyricTimeSec: number) => {
    seekTo(Math.max(0, lyricTimeSec - totalOffsetSec), { userInitiated: true });
    returnToTimeline("smooth");
  };

  // Synthesize approximate word timings by word length when line-synced & simulation is enabled
  const resolvedLines = useMemo(() => {
    if (!lyrics || !lyrics.hasSync) return [];
    return lyrics.lines.map((line, i) => {
      if (forceLineMode) {
        return line.words ? { ...line, words: undefined } : line;
      }
      if (line.words && line.words.length > 0) return line;
      if (!effectiveSimulateWordSync || !line.text.trim()) return line;

      const nextLine = lyrics.lines[i + 1];
      const rawGap = nextLine
        ? Math.max(0.4, nextLine.timeSec - line.timeSec)
        : Math.max(2.0, currentTrack.durationSec - line.timeSec);
      const tokens = line.text.trim().split(/\s+/);
      const weights = tokens.map((w) => Math.max(2, w.length + 1.2));
      const totalWeight = weights.reduce((a, b) => a + b, 0);
      // Cap simulated reading window so long instrumental pauses don't stretch words unnaturally
      const estimatedDur = Math.min(rawGap * 0.9, Math.max(1.2, totalWeight * 0.085));

      let cursor = line.timeSec;
      const words: LyricWord[] = tokens.map((token, ti) => {
        const wDur = (weights[ti] / totalWeight) * estimatedDur;
        const startSec = cursor;
        cursor += wDur;
        return {
          startSec,
          endSec: cursor,
          text: ti < tokens.length - 1 ? `${token} ` : token,
        };
      });
      return { ...line, words };
    });
  }, [lyrics, forceLineMode, effectiveSimulateWordSync, currentTrack.durationSec]);

  const activeIdx = useMemo(() => {
    if (!lyrics || !lyrics.hasSync || lyrics.lines.length === 0) return -1;
    const t = effectiveTime + 0.18;
    let idx = -1;
    for (let i = 0; i < lyrics.lines.length; i++) {
      if (lyrics.lines[i].timeSec <= t) idx = i;
      else break;
    }
    return idx;
  }, [lyrics, effectiveTime]);

  const scrollToActiveLine = useCallback((behavior: ScrollBehavior = "smooth") => {
    const container = scrollContainerRef.current;
    const line = activeLineRef.current;
    if (!container || !line) return;
    const containerRect = container.getBoundingClientRect();
    const lineRect = line.getBoundingClientRect();
    const targetTop =
      container.scrollTop +
      (lineRect.top - containerRect.top) -
      container.clientHeight / 2 +
      lineRect.height / 2;
    autoScrollUntilRef.current =
      performance.now() + (behavior === "smooth" ? 650 : 120);
    container.scrollTo({
      top: Math.max(0, targetTop),
      behavior,
    });
  }, []);

  const enterManualScroll = useCallback(() => {
    setIsManualScroll(true);
    if (manualTimerRef.current !== null) {
      window.clearTimeout(manualTimerRef.current);
    }
    manualTimerRef.current = window.setTimeout(() => {
      manualTimerRef.current = null;
      setIsManualScroll(false);
      scrollToActiveLine("smooth");
    }, 10_000);
  }, [scrollToActiveLine]);

  const returnToTimeline = useCallback(
    (behavior: ScrollBehavior = "smooth") => {
      if (manualTimerRef.current !== null) {
        window.clearTimeout(manualTimerRef.current);
        manualTimerRef.current = null;
      }
      setIsManualScroll(false);
      scrollToActiveLine(behavior);
    },
    [scrollToActiveLine],
  );

  // Cleanup manual-scroll timer on unmount
  useEffect(() => {
    return () => {
      if (manualTimerRef.current !== null) {
        window.clearTimeout(manualTimerRef.current);
      }
    };
  }, []);

  // Reset scroll position & manual mode when switching tracks or loading new lyrics
  useEffect(() => {
    if (manualTimerRef.current !== null) {
      window.clearTimeout(manualTimerRef.current);
      manualTimerRef.current = null;
    }
    setIsManualScroll(false);
    autoScrollUntilRef.current = performance.now() + 150;
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
  }, [currentTrack.id, lyrics]);

  // Auto-scroll to active line only when attached to timeline
  useEffect(() => {
    if (isManualScroll || activeIdx < 0) return;
    scrollToActiveLine("smooth");
  }, [activeIdx, isManualScroll, scrollToActiveLine]);

  // Immediately re-engage auto-follow when Now Playing enters Focus mode
  useEffect(() => {
    if (!focused) return;
    returnToTimeline("smooth");
    const timer = window.setTimeout(() => {
      scrollToActiveLine("smooth");
    }, 240);
    return () => window.clearTimeout(timer);
  }, [focused, returnToTimeline, scrollToActiveLine]);

  const quoteSourceLines = useMemo(() => {
    if (!lyrics) return [] as string[];
    if (lyrics.hasSync) {
      return resolvedLines.map((l) => l.text.trim()).filter(Boolean);
    }
    if (lyrics.plainText) {
      return lyrics.plainText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
    }
    return [] as string[];
  }, [lyrics, resolvedLines]);

  const quoteInitialIndex = useMemo(() => {
    if (!lyrics?.hasSync || activeIdx < 0) return 0;
    let nonEmptyCount = 0;
    for (let i = 0; i <= Math.min(activeIdx, resolvedLines.length - 1); i++) {
      if (resolvedLines[i]?.text.trim()) nonEmptyCount++;
    }
    return Math.max(0, nonEmptyCount - 1);
  }, [lyrics?.hasSync, activeIdx, resolvedLines]);

  const rawLinesForTranslation = useMemo(() => {
    if (!lyrics) return [] as string[];
    if (lyrics.hasSync) {
      return resolvedLines.map((l) => l.text);
    }
    return lyrics.plainText ? lyrics.plainText.split(/\r?\n/) : [];
  }, [lyrics, resolvedLines]);

  const referentsByLine = useMemo(() => {
    if (!geniusSong?.referents?.length || !rawLinesForTranslation.length) {
      return new Map<number, GeniusReferent[]>();
    }
    return matchReferentsToLines(rawLinesForTranslation, geniusSong.referents);
  }, [geniusSong, rawLinesForTranslation]);

  const targetLangCode =
    lyricsTranslateTargetLang && lyricsTranslateTargetLang !== "auto"
      ? lyricsTranslateTargetLang
      : (i18n.language || "ru").split(/[-_]/)[0].toLowerCase();

  useEffect(() => {
    if (!lyricsTranslateEnabled || !lyrics || rawLinesForTranslation.length === 0) {
      setTranslatedLines(null);
      setTranslating(false);
      setTranslateSameLang(false);
      setTranslateError(false);
      setTranslateActualProvider(null);
      return;
    }
    if (!isTauriRuntime()) return;

    let alive = true;
    setTranslating(true);
    setTranslateError(false);
    tauriApi
      .translateLyrics({
        trackId: currentTrack.id,
        lines: rawLinesForTranslation,
        targetLang: targetLangCode,
        provider: lyricsTranslateProvider,
      })
      .then((res) => {
        if (!alive) return;
        setTranslateSameLang(res.sameLanguage);
        setTranslatedLines(res.lines);
        setTranslateActualProvider(res.providerId);
      })
      .catch(() => {
        if (!alive) return;
        setTranslateError(true);
        setTranslatedLines(null);
        setTranslateActualProvider(null);
      })
      .finally(() => {
        if (alive) setTranslating(false);
      });

    return () => {
      alive = false;
    };
  }, [
    lyricsTranslateEnabled,
    lyricsTranslateProvider,
    lyrics,
    rawLinesForTranslation,
    currentTrack.id,
    targetLangCode,
  ]);

  const providerFooter = (
    <div className="mt-10 space-y-3 border-t border-border/50 pt-4 text-xs text-subtle">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex flex-wrap items-center gap-1.5">
          {lyrics?.source ? (
            <>
              {t("lyrics.istochnik")}{" "}
              {lyrics.source === "genius" ? (
                <GeniusBadge
                  compact
                  onClick={() =>
                    openGeniusModal({
                      kind: "track",
                      trackId: currentTrack.id,
                      title: currentTrack.title,
                      artist: currentTrack.artist,
                      album: currentTrack.album,
                      geniusId: geniusSong?.id ?? geniusBinding?.songId,
                    })
                  }
                />
              ) : (
                <span className="text-muted">{lyrics.source}</span>
              )}
              {forceLineMode
                ? t("lyrics.postrochno_trek")
                : lyrics.hasWordSync
                  ? t("lyrics.poslovno")
                  : lyrics.hasSync
                    ? effectiveSimulateWordSync
                      ? t("lyrics.imitatsiya_poslovno")
                      : t("lyrics.postrochno")
                    : t("lyrics.bez_sinkhronizatsii")}
            </>
          ) : (
            t("lyrics.istochnik_ne_vybran")
          )}
          {geniusBinding && lyrics?.source !== "genius" && (
            <GeniusBadge
              compact
              onClick={() =>
                openGeniusModal({
                  kind: "track",
                  trackId: currentTrack.id,
                  title: currentTrack.title,
                  artist: currentTrack.artist,
                  album: currentTrack.album,
                  geniusId: geniusBinding.songId,
                })
              }
              title={t("genius.track_info", { defaultValue: "Информация Genius" })}
            />
          )}
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          {currentTrack.id !== "idle" && (
            <GeniusBadge
              compact
              label={
                geniusLoading
                  ? "..."
                  : lyrics?.source === "genius"
                    ? t("genius.about_track", { defaultValue: "О треке" })
                    : "Genius"
              }
              title={t("genius.load_lyrics_tooltip", {
                defaultValue: "Загрузить текст и аннотации с Genius",
              })}
              onClick={() => {
                if (geniusLoading) return;
                if (lyrics?.source === "genius" && (geniusSong || geniusBinding)) {
                  openGeniusModal({
                    kind: "track",
                    trackId: currentTrack.id,
                    title: currentTrack.title,
                    artist: currentTrack.artist,
                    album: currentTrack.album,
                    geniusId: geniusSong?.id ?? geniusBinding?.songId,
                  });
                } else {
                  void loadFromGenius();
                }
              }}
            />
          )}
          {(geniusSong?.url || geniusBinding?.url) && (
            <button
              type="button"
              onClick={() => void openUrl(geniusSong?.url || geniusBinding!.url)}
              className="rounded-full px-2 py-1 text-[11px] text-[#F5E663]/90 hover:bg-[#F5E663]/10 transition-colors"
              title={t("genius.open_on_genius", { defaultValue: "Открыть на Genius" })}
            >
              ↗
            </button>
          )}
          {!clean && addonLyricsProviders.length > 0 && (
            <select
              value={selectedAddonSource}
              onChange={(e) => setSelectedAddonSource(e.target.value)}
              className="rounded-lg bg-surface/80 px-2 py-1 text-[11px] text-fg/85 ring-1 ring-border/50 focus:outline-none focus:ring-accent"
              aria-label="Lyrics source"
            >
              <option value="auto">Auto (built-in + addons)</option>
              <option value="builtin">Built-in only</option>
              {addonLyricsProviders.map((p) => {
                const key = `addon:${p.addonId}:${p.id}`;
                return (
                  <option key={key} value={key}>
                    {p.name}
                  </option>
                );
              })}
            </select>
          )}
          {trackOverride && (
            <button
              type="button"
              onClick={() => resetTrackLyricsOverride(currentTrack.id)}
              title={t("lyrics.sbrosit_nastroyki_subtitrov_dlya_treka")}
              className="flex items-center gap-1 rounded-full px-2.5 py-1 text-xs text-muted transition-colors hover:bg-hover hover:text-fg"
            >
              <ArrowCounterClockwise size={12} weight="bold" />
              {t("lyrics.sbrosit")}
            </button>
          )}
          <button
            type="button"
            onClick={() => setRefreshTick((t) => t + 1)}
            className="flex items-center gap-1 rounded-full px-2.5 py-1 text-xs text-muted transition-colors hover:bg-hover hover:text-fg"
          >
            <ArrowClockwise size={12} weight="bold" />
            {t("lyrics.obnovit")}
          </button>
        </div>
      </div>

      {/* Per-track offset & sync mode controls */}
      <div className="space-y-2 rounded-2xl bg-surface/55 p-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-muted">
            {t("lyrics.sdvig_dlya_treka")}
            {lyricsOffsetSec !== 0 && (
              <span className="text-subtle">
                {" "}
                {t("lyrics.itogo")}{" "}{formatOffset(totalOffsetSec)})
              </span>
            )}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() =>
                setTrackLyricsOverride(trackMeta, {
                  offsetSec: trackOffsetSec - 0.5,
                })
              }
              className="min-h-[28px] rounded-lg bg-surface-2/80 px-2 py-1 font-mono text-[11px] font-semibold text-muted transition-colors hover:bg-hover hover:text-fg"
            >
              -0.5
            </button>
            <button
              type="button"
              onClick={() =>
                setTrackLyricsOverride(trackMeta, {
                  offsetSec: trackOffsetSec - 0.1,
                })
              }
              className="min-h-[28px] rounded-lg bg-surface-2/80 px-2 py-1 font-mono text-[11px] font-semibold text-muted transition-colors hover:bg-hover hover:text-fg"
            >
              -0.1
            </button>
            <button
              type="button"
              onClick={() =>
                setTrackLyricsOverride(trackMeta, { offsetSec: 0 })
              }
              title={t("lyrics.sbrosit_sdvig_treka_v_0")}
              className={`min-h-[28px] min-w-[54px] rounded-lg px-2 py-1 font-mono text-[11px] font-bold tabular-nums transition-colors ${
                trackOffsetSec !== 0
                  ? "bg-accent/20 text-accent"
                  : "bg-surface-2/50 text-fg/80 hover:bg-hover"
              }`}
            >
              {formatOffset(trackOffsetSec)}
            </button>
            <button
              type="button"
              onClick={() =>
                setTrackLyricsOverride(trackMeta, {
                  offsetSec: trackOffsetSec + 0.1,
                })
              }
              className="min-h-[28px] rounded-lg bg-surface-2/80 px-2 py-1 font-mono text-[11px] font-semibold text-muted transition-colors hover:bg-hover hover:text-fg"
            >
              +0.1
            </button>
            <button
              type="button"
              onClick={() =>
                setTrackLyricsOverride(trackMeta, {
                  offsetSec: trackOffsetSec + 0.5,
                })
              }
              className="min-h-[28px] rounded-lg bg-surface-2/80 px-2 py-1 font-mono text-[11px] font-semibold text-muted transition-colors hover:bg-hover hover:text-fg"
            >
              +0.5
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-muted">{t("lyrics.rezhim")}</span>
          <div className="flex flex-wrap items-center gap-1">
            {SYNC_MODE_OPTIONS.map((opt) => {
              const active = trackSyncMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    setTrackLyricsOverride(trackMeta, { syncMode: opt.id })
                  }
                  className={`min-h-[28px] rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    active
                      ? "bg-accent/20 text-accent"
                      : "bg-surface-2/70 text-muted hover:bg-hover hover:text-fg"
                  }`}
                >
                  {t(opt.labelKey)}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {quoteSourceLines.length > 0 && (
          <button
            type="button"
            onClick={() => setQuoteOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-full bg-accent/18 px-3 py-1 text-xs font-semibold text-accent ring-1 ring-accent/35 transition-colors hover:bg-accent/28"
          >
            <Quotes size={13} weight="fill" />
            <span>{t("lyrics.tsitata", { defaultValue: "Цитата" })}</span>
          </button>
        )}
        {quoteSourceLines.length > 0 && (
          <button
            type="button"
            onClick={() => setLyricsTranslateEnabled(!lyricsTranslateEnabled)}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
              lyricsTranslateEnabled
                ? "bg-accent/22 text-accent ring-1 ring-accent/40"
                : "bg-surface/65 text-muted hover:bg-surface-2 hover:text-fg"
            }`}
          >
            {translating ? (
              <CircleNotch size={13} weight="bold" className="animate-spin" />
            ) : (
              <Translate size={13} weight="bold" />
            )}
            <span>{t("lyrics.perevod", { defaultValue: "Перевод" })}</span>
          </button>
        )}
        {(
          ["better_lyrics", "lrcmux", "lrclib", "yandex"] as LyricsProviderId[]
        ).map((pid) => {
          const isCurrent =
            overrideProvider === pid ||
            (!overrideProvider && lyrics?.providerId === pid);
          return (
            <button
              key={pid}
              type="button"
              onClick={() =>
                setTrackLyricsOverride(trackMeta, {
                  providerId: overrideProvider === pid ? null : pid,
                })
              }
              className={`rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                isCurrent
                  ? "bg-accent/20 text-accent"
                  : "bg-surface/65 text-muted hover:bg-surface-2 hover:text-fg"
              }`}
            >
              {pid === "yandex"
                ? t("lyrics.yandeks")
                : pid === "better_lyrics"
                  ? "Better Lyrics"
                  : pid === "lrcmux"
                    ? "LrcMux"
                    : "LRCLIB"}
            </button>
          );
        })}
      </div>

      {lyricsTranslateEnabled && quoteSourceLines.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {(["yandex", "google", "bing"] as TranslateProviderId[]).map((pid) => {
            const isSelected = lyricsTranslateProvider === pid;
            const label =
              pid === "yandex"
                ? t("lyrics.yandeks", { defaultValue: "Яндекс" })
                : pid === "google"
                  ? "Google"
                  : "Bing";
            return (
              <button
                key={pid}
                type="button"
                onClick={() => setLyricsTranslateProvider(pid)}
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                  isSelected
                    ? "bg-accent/20 text-accent"
                    : "bg-surface/65 text-muted hover:bg-surface-2 hover:text-fg"
                }`}
              >
                {label}
              </button>
            );
          })}
          {!translating &&
            !translateError &&
            !translateSameLang &&
            translateActualProvider && (
              <span className="ml-1 text-[11px] text-subtle">
                {t("lyrics.perevod_provayder", {
                  provider:
                    translateActualProvider === "yandex"
                      ? t("lyrics.yandeks", { defaultValue: "Яндекс" })
                      : translateActualProvider === "google"
                        ? "Google"
                        : "Bing",
                  defaultValue: "Перевод: {{provider}}",
                })}
                {translateActualProvider !== lyricsTranslateProvider
                  ? ` (${t("lyrics.rezerv", { defaultValue: "резерв" })})`
                  : ""}
              </span>
            )}
        </div>
      )}

      {lyricsTranslateEnabled && !translating && translateSameLang && (
        <div className="text-[11px] text-subtle">
          {t("lyrics.tekst_uzhe_na_yazyke", {
            defaultValue: "Текст уже на языке интерфейса",
          })}
        </div>
      )}

      {lyricsTranslateEnabled && translateError && (
        <div className="text-[11px] text-danger/90">
          {t("lyrics.oshibka_perevoda", {
            defaultValue: "Не удалось перевести текст",
          })}
        </div>
      )}

      {lyrics && lyrics.writers.length > 0 && (
        <div>{t("lyrics.avtory")}{" "}{lyrics.writers.join(", ")}</div>
      )}
    </div>
  );

  const cleanWritersFooter =
    lyrics && lyrics.writers.length > 0 ? (
      <div className="mt-10 text-xs text-subtle/80">
        {t("lyrics.avtory")}{" "}{lyrics.writers.join(", ")}
      </div>
    ) : null;

  const footerNode = clean ? cleanWritersFooter : providerFooter;

  if (!hasPlayedTrack || currentTrack.id === "idle") {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-xs text-muted">
        <LyricsIcon size={28} weight="duotone" className="text-subtle" />
        {t("lyrics.vklyuchi_trek_chtoby_uvidet_tekst")}
      </div>
    );
  }

  if (isPendingFetch) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center text-xs text-muted">
        <CircleNotch size={22} weight="bold" className="animate-spin text-accent" />
        {t("lyrics.ishchem_tekst_pesni")}
      </div>
    );
  }

  if (notFound || !lyrics || (!lyrics.hasSync && !lyrics.plainText)) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
        <LyricsIcon size={30} weight="duotone" className="text-subtle" />
        <div className="text-sm font-medium text-muted">
          {clean
            ? t("lyrics.tekst_pesni_ne_nayden")
            : t("lyrics.tekst_ne_nayden_v_vybrannom")}
        </div>
        {!clean && currentTrack.id !== "idle" && (
          <div className="flex flex-wrap items-center justify-center gap-2">
            <GeniusBadge
              label={
                geniusLoading
                  ? t("genius.loading", { defaultValue: "Загрузка..." })
                  : t("genius.load_from_genius", { defaultValue: "Загрузить с Genius" })
              }
              onClick={() => {
                if (!geniusLoading) void loadFromGenius();
              }}
              className="px-3 py-1.5 text-xs"
            />
            {geniusBinding && (
              <button
                type="button"
                onClick={() =>
                  openGeniusModal({
                    kind: "track",
                    trackId: currentTrack.id,
                    title: currentTrack.title,
                    artist: currentTrack.artist,
                    album: currentTrack.album,
                    geniusId: geniusBinding.songId,
                  })
                }
                className="rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-fg/85 hover:bg-white/10"
              >
                {t("genius.about_track", { defaultValue: "О треке" })}
              </button>
            )}
          </div>
        )}
        {geniusError && (
          <div className="max-w-sm text-xs text-red-300/90">{geniusError}</div>
        )}
        {!clean && <div className="w-full max-w-sm">{providerFooter}</div>}
      </div>
    );
  }

  const safeFontScale = Math.max(0.85, Math.min(1.8, fontScale));
  const alignTextCls =
    align === "center"
      ? "text-center"
      : align === "right"
        ? "text-right"
        : "text-left";
  const alignJustifyCls =
    align === "center"
      ? "justify-center text-center"
      : align === "right"
        ? "justify-end text-right"
        : "justify-start text-left";
  const alignOriginCls =
    align === "center"
      ? "origin-center"
      : align === "right"
        ? "origin-right"
        : "origin-left";

  const shouldRenderQuoteModal = !compact || !nowPlayingOpen;
  const setQuoteOpen = setLyricsQuoteModalOpen;

  if (!lyrics.hasSync) {
    return (
      <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          ref={scrollContainerRef}
          data-lyrics-scroller="true"
          lang="ru"
          className="flex-1 overflow-y-auto overflow-x-hidden px-2 py-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <div
            style={
              !compact && safeFontScale !== 1
                ? { fontSize: `${(1.125 * safeFontScale).toFixed(3)}rem` }
                : undefined
            }
            className={`whitespace-pre-line break-words [hyphens:auto] leading-relaxed text-fg/85 transition-[font-size] duration-500 ${alignTextCls} ${
              compact ? "text-sm" : "text-lg font-medium"
            }`}
          >
            {referentsByLine.size > 0 ? (
              <div className="space-y-1.5">
                {rawLinesForTranslation.map((orig, i) => {
                  const refs = referentsByLine.get(i);
                  const tr =
                    lyricsTranslateEnabled && translatedLines && !translateSameLang
                      ? translatedLines[i]?.trim()
                      : null;
                  if (!orig.trim()) return <div key={i} className="h-2.5" />;
                  const hasVerified = refs?.some((r) => r.verified);
                  return (
                    <div
                      key={i}
                      onClick={() => {
                        if (refs && refs.length > 0) setActiveReferents(refs);
                      }}
                      className={`rounded-lg px-1.5 py-0.5 transition-colors ${
                        refs && refs.length > 0
                          ? "cursor-pointer bg-[#F5E663]/[0.09] hover:bg-[#F5E663]/[0.18] ring-1 ring-[#F5E663]/20"
                          : ""
                      }`}
                    >
                      <div className="flex items-start gap-2">
                        <span className="flex-1">{insertSoftHyphens(orig)}</span>
                        {refs && refs.length > 0 && (
                          <span
                            className={`mt-1 shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${
                              hasVerified
                                ? "bg-emerald-500/25 text-emerald-300"
                                : "bg-[#F5E663]/20 text-[#F5E663]"
                            }`}
                          >
                            {hasVerified ? "✓" : refs.length}
                          </span>
                        )}
                      </div>
                      {tr && tr.toLowerCase() !== orig.trim().toLowerCase() && (
                        <div className="mt-0.5 text-[0.82em] font-normal leading-snug text-fg/50">
                          {insertSoftHyphens(tr)}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : lyricsTranslateEnabled && translatedLines && !translateSameLang ? (
              <div className="space-y-2.5">
                {rawLinesForTranslation.map((orig, i) => {
                  const tr = translatedLines[i]?.trim();
                  if (!orig.trim()) return <div key={i} className="h-2" />;
                  return (
                    <div key={i} className="space-y-0.5">
                      <div>{insertSoftHyphens(orig)}</div>
                      {tr && tr.toLowerCase() !== orig.trim().toLowerCase() && (
                        <div className="text-[0.82em] font-normal leading-snug text-fg/50">
                          {insertSoftHyphens(tr)}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              insertSoftHyphens(lyrics.plainText)
            )}
          </div>
          {geniusError && (
            <div className="mt-3 rounded-xl border border-red-500/25 bg-red-500/10 px-3 py-2 text-xs text-red-200">
              {geniusError}
            </div>
          )}
          {footerNode}
        </div>
        {shouldRenderQuoteModal && (
          <LyricsQuoteModal
            open={lyricsQuoteModalOpen}
            onClose={() => setLyricsQuoteModalOpen(false)}
            lines={quoteSourceLines}
            initialActiveIndex={quoteInitialIndex}
            trackTitle={currentTrack.title}
            trackArtist={currentTrack.artist}
            coverUrl={currentCoverUrl}
          />
        )}
        <GeniusAnnotationModal
          open={activeReferents.length > 0}
          referents={activeReferents}
          onClose={() => setActiveReferents([])}
        />
      </div>
    );
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        ref={scrollContainerRef}
        data-lyrics-scroller="true"
        lang="ru"
        onWheel={() => enterManualScroll()}
        onTouchMove={() => enterManualScroll()}
        onScroll={() => {
          if (performance.now() > autoScrollUntilRef.current) {
            enterManualScroll();
          }
        }}
        style={{
          maskImage:
            "linear-gradient(to bottom, transparent 0%, black 12%, black 88%, transparent 100%)",
          WebkitMaskImage:
            "linear-gradient(to bottom, transparent 0%, black 12%, black 88%, transparent 100%)",
        }}
        className="flex-1 overflow-y-auto overflow-x-hidden px-2 py-16 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <div className={compact ? "space-y-3.5" : "space-y-6"}>
          {resolvedLines.map((line, i) => {
            const isCurrent = i === activeIdx;
            const isPast = activeIdx >= 0 && i < activeIdx;
            const empty = !line.text.trim();
            const hasWords = line.words && line.words.length > 0;

            return (
              <div
                key={`${line.timeSec}-${i}`}
                ref={isCurrent ? activeLineRef : undefined}
                className={`min-w-0 max-w-full transition-[opacity,transform] duration-300 ${
                  isCurrent ? `${alignOriginCls} scale-[1.02]` : ""
                }`}
              >
                {hasWords ? (
                  <div
                    style={
                      !compact && safeFontScale !== 1
                        ? {
                            fontSize: `calc(clamp(1.35rem, 2.25vw, 1.875rem) * ${safeFontScale})`,
                          }
                        : undefined
                    }
                    className={`flex min-w-0 max-w-full flex-wrap items-baseline leading-snug transition-[font-size] duration-500 ${alignJustifyCls} ${
                      compact
                        ? "text-sm font-semibold"
                        : "font-display text-2xl font-bold sm:text-3xl"
                    }`}
                  >
                    {line.words.map((w, wi) => (
                      <KaraokeWord
                        key={`${w.startSec}-${wi}`}
                        word={w}
                        nowSec={effectiveTime}
                        lineActive={isCurrent}
                        linePast={isPast}
                        onSeek={handleLyricSeek}
                      />
                    ))}
                  </div>
                ) : (
                  <button
                    onClick={() => handleLyricSeek(line.timeSec)}
                    style={
                      !compact && safeFontScale !== 1
                        ? {
                            fontSize: `calc(clamp(1.35rem, 2.25vw, 1.875rem) * ${safeFontScale})`,
                          }
                        : undefined
                    }
                    className={`block w-full break-words [hyphens:auto] transition-[color,opacity,font-size] duration-300 ${alignTextCls} ${
                      compact
                        ? "text-sm leading-snug"
                        : "font-display text-2xl leading-snug sm:text-3xl"
                    } ${
                      isCurrent
                        ? "font-bold text-fg opacity-100"
                        : isPast
                          ? "font-semibold text-fg/35 hover:text-fg/75"
                          : "font-semibold text-fg/50 hover:text-fg/85"
                    }`}
                  >
                    {empty ? "•••" : insertSoftHyphens(line.text)}
                  </button>
                )}
                {lyricsTranslateEnabled &&
                  !translateSameLang &&
                  translatedLines &&
                  translatedLines[i]?.trim() &&
                  translatedLines[i].trim().toLowerCase() !== line.text.trim().toLowerCase() && (
                    <div
                      className={`mt-1 break-words [hyphens:auto] leading-snug transition-colors duration-300 ${alignTextCls} ${
                        compact ? "text-xs" : "text-sm font-medium sm:text-base"
                      } ${isCurrent ? "text-fg/70" : isPast ? "text-fg/28" : "text-fg/38"}`}
                    >
                      {insertSoftHyphens(translatedLines[i].trim())}
                    </div>
                  )}
              </div>
            );
          })}
        </div>

        {footerNode}
      </div>

      {isManualScroll && hasSyncedLyrics && (
        <button
          type="button"
          onClick={() => returnToTimeline("smooth")}
          className="absolute bottom-4 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-surface-2/95 px-3.5 py-1.5 text-xs font-semibold text-fg shadow-xl ring-1 ring-border/70 backdrop-blur-md transition-all hover:bg-accent hover:text-accent-fg"
        >
          <Crosshair size={14} weight="bold" />
          <span>{t("lyrics.k_tekushchey_stroke")}</span>
        </button>
      )}

      {shouldRenderQuoteModal && (
        <LyricsQuoteModal
          open={lyricsQuoteModalOpen}
          onClose={() => setLyricsQuoteModalOpen(false)}
          lines={quoteSourceLines}
          initialActiveIndex={quoteInitialIndex}
          trackTitle={currentTrack.title}
          trackArtist={currentTrack.artist}
          coverUrl={currentCoverUrl}
        />
      )}
      <GeniusAnnotationModal
        open={activeReferents.length > 0}
        referents={activeReferents}
        onClose={() => setActiveReferents([])}
      />
    </div>
  );
}

/** Apple Music / Better Lyrics style word with smooth left-to-right gradient fill + subtle lift */
function KaraokeWord({
  word,
  nowSec,
  lineActive,
  linePast,
  onSeek,
}: {
  word: LyricWord;
  nowSec: number;
  lineActive: boolean;
  linePast: boolean;
  onSeek: (sec: number) => void;
}) {
  const dur = Math.max(0.08, word.endSec - word.startSec);
  const rawProgress = (nowSec - word.startSec) / dur;
  const progress = linePast
    ? 1
    : !lineActive || rawProgress <= 0
      ? 0
      : Math.min(1, rawProgress);
  const isSinging = lineActive && progress > 0 && progress < 1;
  const pct = Math.round(progress * 100);

  // Flat color when unsung (0%) or fully sung (100%) — eliminates white bleed on first letter!
  const style: React.CSSProperties =
    progress <= 0
      ? {
          color: `rgba(255, 255, 255, ${lineActive ? 0.36 : 0.28})`,
        }
      : progress >= 1
        ? {
            color: lineActive
              ? "rgba(255, 255, 255, 0.98)"
              : "rgba(255, 255, 255, 0.38)",
          }
        : {
            backgroundImage: `linear-gradient(90deg, rgba(255,255,255,0.98) ${Math.max(
              0,
              pct - 4,
            )}%, rgba(255,255,255,0.34) ${Math.min(100, pct + 4)}%)`,
            WebkitBackgroundClip: "text",
            backgroundClip: "text",
            color: "transparent",
            transform: "translateY(-1.5px)",
            filter: "drop-shadow(0 0 10px rgba(var(--accent-rgb), 0.45))",
          };

  return (
    <button
      type="button"
      onClick={() => onSeek(word.startSec)}
      style={style}
      className={`max-w-full whitespace-pre-wrap break-words [hyphens:auto] text-left transition-[transform,filter] duration-150 ${
        isSinging ? "will-change-transform" : ""
      }`}
    >
      {insertSoftHyphens(word.text)}
    </button>
  );
}
