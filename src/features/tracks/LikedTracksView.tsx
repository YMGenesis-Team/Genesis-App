import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  ArrowClockwise,
  CircleNotch,
  Heart,
  MagnifyingGlass,
  Play,
  Shuffle,
  X,
} from "../../icons";
import { isTauriRuntime, tauriApi, type TrackItem } from "../../api/tauriApi";
import { useAppStore } from "../../store/appStore";
import { useIsMobile } from "../../utils/isMobile";
import { BatchDownloadButton } from "../common/BatchDownloadButton";
import { TrackList } from "./TrackList";
import { useTranslation } from "react-i18next";
import i18n from "../../i18n";

const LIKED_MOODS = [
  { id: "active", labelKey: "tracks.bodroe" },
  { id: "fun", labelKey: "tracks.vesyoloe" },
  { id: "calm", labelKey: "tracks.spokoynoe" },
  { id: "sad", labelKey: "tracks.grustnoe" },
] as const;

type LikedMoodId = (typeof LIKED_MOODS)[number]["id"];

function formatTotalDuration(tracks: TrackItem[]): string {
  const totalSec = Math.floor(
    tracks.reduce((acc, t) => acc + (t.durationMs || 0), 0) / 1000,
  );
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  if (hours > 0) return i18n.t("tracks.arg0_ch_arg1_min", { arg0: hours, arg1: mins });
  return i18n.t("tracks.arg0_min", { arg0: mins });
}

interface LikedTracksViewProps {
  scrollContainerRef: React.RefObject<HTMLElement | null>;
}

/** Shared "Мне нравится" view for mobile and desktop with mood picks and local->global search. */
export function LikedTracksView({ scrollContainerRef }: LikedTracksViewProps) {
  const { t } = useTranslation();
  const {
    account,
    likedTracks,
    likedLoading,
    wideLayout,
    playList,
    refreshLikedTracks,
  } = useAppStore(
    useShallow((s) => ({
      account: s.account,
      likedTracks: s.likedTracks,
      likedLoading: s.likedLoading,
      wideLayout: s.wideLayout,
      playList: s.playList,
      refreshLikedTracks: s.refreshLikedTracks,
    })),
  );

  const isMobile = useIsMobile();

  const [selectedMood, setSelectedMood] = useState<LikedMoodId | null>(null);
  const [moodTracks, setMoodTracks] = useState<TrackItem[]>([]);
  const [moodLoading, setMoodLoading] = useState(false);
  const [moodLoadingMore, setMoodLoadingMore] = useState(false);
  const [moodHasMore, setMoodHasMore] = useState(true);
  const [moodError, setMoodError] = useState<string | null>(null);
  const moodCacheRef = useRef<Partial<Record<LikedMoodId, TrackItem[]>>>({});
  const moodReqRef = useRef(0);
  const moodLoadingMoreRef = useRef(false);
  const moodEmptyStreakRef = useRef(0);

  const [query, setQuery] = useState("");
  const [globalTracks, setGlobalTracks] = useState<TrackItem[]>([]);
  const [globalLoading, setGlobalLoading] = useState(false);
  const [globalQueried, setGlobalQueried] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const searchReqRef = useRef(0);

  const accountUid = account?.account.uid ?? null;
  useEffect(() => {
    moodCacheRef.current = {};
    moodReqRef.current += 1;
    moodLoadingMoreRef.current = false;
    moodEmptyStreakRef.current = 0;
    setSelectedMood(null);
    setMoodTracks([]);
    setMoodLoading(false);
    setMoodLoadingMore(false);
    setMoodHasMore(true);
    setMoodError(null);
  }, [accountUid]);

  useEffect(() => {
    if (!accountUid || !isTauriRuntime()) return;
    void refreshLikedTracks();
  }, [accountUid, refreshLikedTracks]);

  async function handleRefreshList() {
    if (refreshing || !accountUid || !isTauriRuntime()) return;
    setRefreshing(true);
    try {
      await refreshLikedTracks();
    } finally {
      setRefreshing(false);
    }
  }

  async function selectMood(mood: LikedMoodId, forceRefresh = false) {
    if (!forceRefresh && selectedMood === mood) {
      moodReqRef.current += 1;
      moodLoadingMoreRef.current = false;
      setSelectedMood(null);
      setMoodLoading(false);
      setMoodLoadingMore(false);
      setMoodError(null);
      return;
    }

    setSelectedMood(mood);
    setMoodError(null);
    setMoodHasMore(true);
    moodEmptyStreakRef.current = 0;
    moodLoadingMoreRef.current = false;
    setMoodLoadingMore(false);

    const cached = moodCacheRef.current[mood];
    if (!forceRefresh && cached && cached.length > 0) {
      moodReqRef.current += 1;
      setMoodLoading(false);
      setMoodTracks(cached);
      return;
    }

    if (!isTauriRuntime() || !account) {
      setMoodTracks([]);
      setMoodHasMore(false);
      return;
    }

    const reqId = ++moodReqRef.current;
    setMoodLoading(true);
    const savedWaveSettings = useAppStore.getState().waveSettings;

    try {
      await tauriApi.updateWaveSettings({
        language: null,
        moodEnergy: mood,
        diversity: "favorite",
        activity: null,
      });

      const merged: TrackItem[] = [];
      const seen = new Set<string>();
      let seedId: string | null = null;
      let emptyStreak = 0;

      // Parse 4 consecutive batches initially (~20-28 tracks) instead of stopping at 5-7
      for (let page = 0; page < 4; page += 1) {
        if (moodReqRef.current !== reqId) break;
        const batch = await tauriApi.getWaveTracks("user:onyourwave", seedId);
        if (batch.tracks.length === 0) {
          emptyStreak += 1;
          break;
        }
        let added = 0;
        for (const tr of batch.tracks) {
          if (!seen.has(tr.id)) {
            seen.add(tr.id);
            merged.push(tr);
            added += 1;
          }
        }
        seedId = batch.tracks[batch.tracks.length - 1]?.id ?? seedId;
        if (added === 0) {
          emptyStreak += 1;
          if (emptyStreak >= 2) break;
        } else {
          emptyStreak = 0;
        }
      }

      if (moodReqRef.current === reqId) {
        moodCacheRef.current[mood] = merged;
        moodEmptyStreakRef.current = emptyStreak;
        setMoodTracks(merged);
        setMoodHasMore(emptyStreak < 2 && merged.length > 0);
      }
    } catch {
      if (moodReqRef.current === reqId) {
        setMoodTracks([]);
        setMoodHasMore(false);
        setMoodError(t("tracks.ne_udalos_zagruzit_podborku_po"));
      }
    } finally {
      await tauriApi.updateWaveSettings(savedWaveSettings).catch(() => {});
      if (moodReqRef.current === reqId) {
        setMoodLoading(false);
      }
    }
  }

  const loadMoreMoodTracks = useCallback(async () => {
    if (
      !selectedMood ||
      !isTauriRuntime() ||
      !account ||
      moodLoading ||
      moodLoadingMoreRef.current ||
      !moodHasMore
    ) {
      return;
    }

    const mood = selectedMood;
    const reqId = moodReqRef.current;
    moodLoadingMoreRef.current = true;
    setMoodLoadingMore(true);
    const savedWaveSettings = useAppStore.getState().waveSettings;

    try {
      await tauriApi.updateWaveSettings({
        language: null,
        moodEnergy: mood,
        diversity: "favorite",
        activity: null,
      });

      const currentList = moodCacheRef.current[mood] ?? moodTracks;
      const seen = new Set(currentList.map((t) => t.id));
      const appended: TrackItem[] = [];
      let seedId = currentList[currentList.length - 1]?.id ?? null;
      let emptyStreak = moodEmptyStreakRef.current;

      for (let page = 0; page < 2; page += 1) {
        if (moodReqRef.current !== reqId) break;
        const batch = await tauriApi.getWaveTracks("user:onyourwave", seedId);
        if (batch.tracks.length === 0) {
          emptyStreak += 1;
          break;
        }
        let added = 0;
        for (const tr of batch.tracks) {
          if (!seen.has(tr.id)) {
            seen.add(tr.id);
            appended.push(tr);
            added += 1;
          }
        }
        seedId = batch.tracks[batch.tracks.length - 1]?.id ?? seedId;
        if (added === 0) {
          emptyStreak += 1;
          if (emptyStreak >= 2) break;
        } else {
          emptyStreak = 0;
        }
      }

      if (moodReqRef.current === reqId) {
        moodEmptyStreakRef.current = emptyStreak;
        const nextList = appended.length > 0 ? [...currentList, ...appended] : currentList;
        moodCacheRef.current[mood] = nextList;
        if (appended.length > 0) {
          setMoodTracks(nextList);
        }
        setMoodHasMore(emptyStreak < 2);
      }
    } catch {
      // Keep already parsed mood tracks on transient error
    } finally {
      await tauriApi.updateWaveSettings(savedWaveSettings).catch(() => {});
      if (moodReqRef.current === reqId) {
        moodLoadingMoreRef.current = false;
        setMoodLoadingMore(false);
      }
    }
  }, [selectedMood, account, moodLoading, moodHasMore, moodTracks]);

  useEffect(() => {
    const scroller = scrollContainerRef.current;
    if (!scroller || !selectedMood || !moodHasMore || moodLoading || query.trim()) {
      return;
    }
    const onScroll = () => {
      if (moodLoadingMoreRef.current) return;
      const remaining =
        scroller.scrollHeight - (scroller.scrollTop + scroller.clientHeight);
      if (remaining < 460) {
        void loadMoreMoodTracks();
      }
    };
    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => scroller.removeEventListener("scroll", onScroll);
  }, [
    scrollContainerRef,
    selectedMood,
    moodHasMore,
    moodLoading,
    query,
    loadMoreMoodTracks,
  ]);

  const activeTracks = selectedMood ? moodTracks : likedTracks;

  const localFiltered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return activeTracks;
    return activeTracks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.album.toLowerCase().includes(q),
    );
  }, [activeTracks, query]);

  const trimmedQuery = query.trim();
  const isGlobalFallback = trimmedQuery.length >= 2 && localFiltered.length === 0;

  useEffect(() => {
    if (!isGlobalFallback || !isTauriRuntime()) {
      searchReqRef.current += 1;
      setGlobalLoading(false);
      if (!isGlobalFallback) {
        setGlobalTracks([]);
        setGlobalQueried("");
      }
      return;
    }

    const reqId = ++searchReqRef.current;
    setGlobalLoading(true);
    const timer = window.setTimeout(() => {
      tauriApi
        .searchCatalog(trimmedQuery)
        .then((res) => {
          if (searchReqRef.current === reqId) {
            setGlobalTracks(res.tracks);
            setGlobalQueried(trimmedQuery);
          }
        })
        .catch(() => {
          if (searchReqRef.current === reqId) {
            setGlobalTracks([]);
            setGlobalQueried(trimmedQuery);
          }
        })
        .finally(() => {
          if (searchReqRef.current === reqId) {
            setGlobalLoading(false);
          }
        });
    }, 350);

    return () => window.clearTimeout(timer);
  }, [isGlobalFallback, trimmedQuery]);

  const showingGlobal =
    isGlobalFallback && !globalLoading && globalQueried === trimmedQuery;
  const displayTracks = showingGlobal ? globalTracks : localFiltered;
  const activeMoodKey = LIKED_MOODS.find((m) => m.id === selectedMood)?.labelKey;
  const activeMoodLabel = activeMoodKey ? t(activeMoodKey) : undefined;
  const playbackSource = showingGlobal
    ? undefined
    : {
        kind: "likes" as const,
        title: activeMoodLabel ? t("tracks.mne_nravitsya_arg0", { arg0: activeMoodLabel }) : t("tracks.mne_nravitsya"),
      };

  function handlePlayAll() {
    if (displayTracks.length === 0) return;
    void playList(displayTracks, {
      source: playbackSource,
    });
  }

  function handlePlayShuffled() {
    if (displayTracks.length === 0) return;
    void playList(displayTracks, {
      shuffle: true,
      source: playbackSource,
    });
  }

  const moodChipsBar = (
    <div className="flex items-center gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {LIKED_MOODS.map((m) => {
        const active = selectedMood === m.id;
        return (
          <button
            key={m.id}
            type="button"
            onClick={() => void selectMood(m.id)}
            className={`min-h-[38px] shrink-0 rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
              active
                ? "bg-accent text-accent-fg shadow-sm"
                : "bg-surface/85 text-fg hover:bg-surface-2 active:bg-surface-2"
            }`}
          >
            {t(m.labelKey)}
          </button>
        );
      })}
      {selectedMood && (
        <button
          type="button"
          onClick={() => void selectMood(selectedMood, true)}
          disabled={moodLoading}
          aria-label={t("tracks.obnovit_podborku_po_nastroeniyu")}
          className="flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-full bg-surface/65 px-3.5 py-1.5 text-xs font-medium text-muted transition-colors hover:bg-surface-2 hover:text-fg disabled:opacity-45"
        >
          <ArrowClockwise
            size={13}
            weight="bold"
            className={moodLoading ? "animate-spin" : ""}
          />
          {t("tracks.obnovit")}
        </button>
      )}
    </div>
  );

  const searchInput = (
    <div
      className={`flex items-center gap-2 rounded-full bg-surface/85 px-3.5 ${
        isMobile ? "h-11 w-full" : "h-10 w-full sm:w-72"
      }`}
    >
      <MagnifyingGlass
        size={15}
        weight="bold"
        className="shrink-0 text-subtle"
      />
      <input
        aria-label={t("tracks.poisk_v_mne_nravitsya")}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t("tracks.poisk_v_mne_nravitsya_26992")}
        className={`w-full bg-transparent text-fg placeholder:text-subtle focus-visible:outline-none ${
          isMobile ? "text-base" : "text-xs"
        }`}
      />
      {query.length > 0 && (
        <button
          type="button"
          aria-label={t("tracks.ochistit_poisk")}
          onClick={() => setQuery("")}
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-surface-2 text-muted hover:text-fg"
        >
          <X size={12} weight="bold" />
        </button>
      )}
    </div>
  );

  const subtitleText = selectedMood
    ? moodLoading
      ? t("tracks.sobiraem_lyubimye_pod_nastroenie_arg0", { arg0: activeMoodLabel })
      : t("tracks.podborka_arg0_arg1_trekov", { arg0: activeMoodLabel, arg1: moodTracks.length })
    : likedLoading
      ? t("tracks.zagruzhaem_vsyu_mediateku")
      : isMobile
        ? t("tracks.arg0_trekov", { arg0: likedTracks.length })
        : t("tracks.arg0_trekov_arg1", { arg0: likedTracks.length, arg1: formatTotalDuration(likedTracks) });

  const listBody = (
    <>
      {selectedMood && moodLoading ? (
        <div className="flex items-center justify-center gap-2.5 py-16 text-sm text-muted">
          <CircleNotch size={18} weight="bold" className="animate-spin text-accent" />
          {t("tracks.sobiraem_lyubimye_treki_pod_nastroenie")}{activeMoodLabel}»...
        </div>
      ) : selectedMood && moodError ? (
        <div className="py-12 text-center text-sm text-muted">{moodError}</div>
      ) : isGlobalFallback ? (
        <div className="space-y-3">
          {globalLoading ? (
            <div className="flex items-center justify-center gap-2.5 py-12 text-xs text-muted">
              <CircleNotch size={16} weight="bold" className="animate-spin text-accent" />
              {t("tracks.v_mne_nravitsya_ne_naydeno")}
            </div>
          ) : (
            <>
              <div className="rounded-xl bg-surface/75 px-3.5 py-2 text-xs text-muted">
                {t("tracks.v_mne_nravitsya_ne_naydeno_94a53")}
              </div>
              <TrackList
                tracks={globalTracks}
                scrollContainerRef={scrollContainerRef}
                emptyText={t("tracks.po_zaprosu_arg0_nichego_ne", { arg0: trimmedQuery })}
              />
            </>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <TrackList
            tracks={localFiltered}
            scrollContainerRef={scrollContainerRef}
            playbackSource={playbackSource}
            emptyText={
              likedLoading
                ? t("tracks.zagruzhaem_vse_tvoi_lyubimye_treki")
                : selectedMood
                  ? t("tracks.net_trekov_pod_nastroenie_arg0", { arg0: activeMoodLabel })
                  : account
                    ? t("tracks.spisok_lyubimykh_trekov_pust")
                    : t("tracks.voydi_v_akkaunt_chtoby_videt")
            }
          />
          {selectedMood && !trimmedQuery && moodTracks.length > 0 && moodHasMore && (
            <div className="flex justify-center pt-1">
              <button
                type="button"
                disabled={moodLoadingMore}
                onClick={() => void loadMoreMoodTracks()}
                className="flex items-center gap-2 rounded-full bg-surface/85 px-5 py-2 text-xs font-semibold text-muted transition-colors hover:bg-surface-2 hover:text-fg disabled:opacity-55"
              >
                {moodLoadingMore && (
                  <CircleNotch size={14} weight="bold" className="animate-spin text-accent" />
                )}
                {moodLoadingMore ? t("tracks.podgruzhaem_eshchyo_treki") : t("tracks.zagruzit_eshchyo")}
              </button>
            </div>
          )}
        </div>
      )}
    </>
  );

  if (isMobile) {
    return (
      <div className="space-y-4 px-4 pb-12 pt-2">
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-extrabold text-fg">
              {t("tracks.mne_nravitsya")}
            </h1>
            <div className="mt-0.5 text-xs text-muted">{subtitleText}</div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <BatchDownloadButton
              batchKey={selectedMood ? `likes:${selectedMood}` : "likes"}
              tracks={displayTracks}
              compact
            />
            <button
              type="button"
              disabled={displayTracks.length === 0}
              onClick={handlePlayAll}
              className="flex min-h-[40px] items-center gap-1.5 rounded-full bg-accent px-4 py-2 text-xs font-bold text-accent-fg disabled:opacity-40"
            >
              <Play size={13} weight="fill" />
              {t("tracks.slushat")}
            </button>
            <button
              type="button"
              aria-label={t("tracks.peremeshat")}
              disabled={displayTracks.length === 0}
              onClick={handlePlayShuffled}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-surface/90 text-fg disabled:opacity-40"
            >
              <Shuffle size={16} weight="bold" />
            </button>
          </div>
        </div>

        {moodChipsBar}
        {searchInput}
        {listBody}
      </div>
    );
  }

  const containerMax = wideLayout ? "max-w-none" : "max-w-6xl";

  return (
    <div className="pb-14">
      <section className="relative overflow-hidden px-8 pb-6 pt-10 lg:px-12">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "linear-gradient(180deg, rgba(var(--cover-rgb), 0.24) 0%, transparent 100%)",
          }}
        />
        <div className="relative mx-auto flex max-w-6xl flex-col gap-6">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-end">
            <div
              data-genesis-liked-cover="hero"
              className="flex h-44 w-44 shrink-0 items-center justify-center rounded-2xl shadow-2xl"
              style={{
                background:
                  "linear-gradient(135deg, rgba(var(--cover-rgb), 0.85), rgba(var(--cover-rgb), 0.22))",
              }}
            >
              <Heart size={64} weight="fill" className="text-fg" />
            </div>
            <div className="min-w-0 flex-1 space-y-3">
              <h1 className="font-display text-4xl font-extrabold tracking-tight text-fg sm:text-5xl">
                {t("tracks.mne_nravitsya")}
              </h1>
              <div className="text-sm text-muted">{subtitleText}</div>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  disabled={displayTracks.length === 0}
                  onClick={handlePlayAll}
                  className="flex items-center gap-2 rounded-full bg-accent px-6 py-2.5 text-xs font-bold text-accent-fg transition-transform hover:scale-105 disabled:opacity-40"
                >
                  <Play size={14} weight="fill" />
                  {t("tracks.slushat")}
                </button>
                <button
                  type="button"
                  disabled={displayTracks.length === 0}
                  onClick={handlePlayShuffled}
                  className="flex items-center gap-2 rounded-full bg-surface/85 px-5 py-2.5 text-xs font-semibold text-fg transition-colors hover:bg-surface-2 disabled:opacity-40"
                >
                  <Shuffle size={15} weight="bold" />
                  {t("tracks.peremeshat")}
                </button>
                <BatchDownloadButton
                  batchKey={selectedMood ? `likes:${selectedMood}` : "likes"}
                  tracks={displayTracks}
                />
                {account && (
                  <button
                    type="button"
                    disabled={refreshing || likedLoading}
                    onClick={() => void handleRefreshList()}
                    aria-label={t("tracks.obnovit_mne_nravitsya")}
                    title={t("tracks.obnovit_spisok")}
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-surface/85 text-muted transition-colors hover:bg-surface-2 hover:text-fg disabled:opacity-45"
                  >
                    <ArrowClockwise
                      size={16}
                      weight="bold"
                      className={refreshing ? "animate-spin text-accent" : ""}
                    />
                  </button>
                )}
                <div className="ml-auto w-full sm:w-auto">{searchInput}</div>
              </div>
            </div>
          </div>

          <div className="pt-1">{moodChipsBar}</div>
        </div>
      </section>

      <div className={`mx-auto ${containerMax} px-8 lg:px-12`}>{listBody}</div>
    </div>
  );
}
