import { useEffect, useMemo, useState } from "react";
import { CircleNotch, MagnifyingGlass, Play, Shuffle } from "@phosphor-icons/react";
import {
  isTauriRuntime,
  tauriApi,
  type AlbumSummary,
  type ArtistRef,
  type TrackItem,
} from "../../api/tauriApi";
import { useAppStore } from "../../store/appStore";
import { formatNumber } from "../../utils/formatLocale";
import { releaseDateSortValue } from "../../utils/formatReleaseDate";
import { ALBUM_GRID, AlbumCard, ARTIST_GRID, ArtistCard } from "../common/Cards";
import { PageHeader } from "../common/Section";
import { TrackList } from "../tracks/TrackList";
import { useTranslation } from "react-i18next";

const PAGE_SIZE = 50;

export function ArtistTracksView({
  artistId,
  artistName,
  scrollContainerRef,
}: {
  artistId: string;
  artistName: string;
  scrollContainerRef: React.RefObject<HTMLElement | null>;
}) {
  const { t } = useTranslation();
  const playList = useAppStore((s) => s.playList);
  const [tracks, setTracks] = useState<TrackItem[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [filter, setFilter] = useState("");

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let cancelled = false;
    setLoading(true);
    setTracks([]);
    setPage(0);
    tauriApi
      .getArtistTracks(artistId, 0, PAGE_SIZE)
      .then((res) => {
        if (!cancelled) {
          setTracks(res.tracks);
          setTotal(res.total);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [artistId]);

  async function loadMore() {
    if (loadingMore || tracks.length >= total) return;
    const nextPage = page + 1;
    setLoadingMore(true);
    try {
      const res = await tauriApi.getArtistTracks(artistId, nextPage, PAGE_SIZE);
      setTracks((prev) => {
        const seen = new Set(prev.map((t) => t.id));
        const fresh = res.tracks.filter((t) => !seen.has(t.id));
        return [...prev, ...fresh];
      });
      setTotal(res.total);
      setPage(nextPage);
    } finally {
      setLoadingMore(false);
    }
  }

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return tracks;
    return tracks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.album.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q),
    );
  }, [tracks, filter]);

  function playShuffled() {
    if (filtered.length === 0) return;
    void playList(filtered, { shuffle: true });
  }

  const hasMore = tracks.length < total;

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-8 py-10 pb-16 lg:px-12">
      <PageHeader
        eyebrow={artistName}
        title={t("catalog.vse_treki")}
        meta={
          loading
            ? t("catalog.zagruzhaem_treki")
            : t("catalog.arg0_iz_arg1_trekov", { arg0: tracks.length, arg1: formatNumber(total) })
        }
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              disabled={filtered.length === 0}
              onClick={() => void playList(filtered)}
              className="flex items-center gap-2 rounded-full bg-accent px-5 py-2 text-xs font-bold text-accent-fg transition-transform hover:scale-105 disabled:opacity-40"
            >
              <Play size={14} weight="fill" />
              {t("catalog.slushat")}
            </button>
            <button
              disabled={filtered.length === 0}
              onClick={playShuffled}
              className="flex items-center gap-2 rounded-full bg-surface/85 px-4 py-2 text-xs font-semibold text-fg transition-colors hover:bg-surface-2 disabled:opacity-40"
            >
              <Shuffle size={14} weight="bold" />
              {t("catalog.peremeshat")}
            </button>
            <div className="flex items-center gap-2 rounded-full bg-surface/80 px-3.5 py-2 sm:w-56">
              <MagnifyingGlass
                size={14}
                weight="regular"
                className="text-subtle"
              />
              <input
                aria-label={t("catalog.filtr_trekov_ispolnitelya")}
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder={t("catalog.filtr")}
                className="w-full bg-transparent text-xs text-fg placeholder:text-subtle focus-visible:outline-none"
              />
            </div>
          </div>
        }
      />

      <TrackList
        tracks={filtered}
        scrollContainerRef={scrollContainerRef}
        emptyText={loading ? t("catalog.zagruzhaem_treki") : t("catalog.treki_ne_naydeny")}
      />

      {hasMore && !loading && (
        <div className="flex justify-center pt-2">
          <button
            disabled={loadingMore}
            onClick={() => void loadMore()}
            className="flex items-center gap-2 rounded-full bg-surface px-6 py-2.5 text-xs font-semibold text-fg transition-colors hover:bg-surface-2 disabled:opacity-50"
          >
            {loadingMore && (
              <CircleNotch size={14} weight="bold" className="animate-spin" />
            )}
            {loadingMore
              ? t("catalog.zagruzhaem")
              : t("catalog.pokazat_eshchyo_arg0", { arg0: total - tracks.length })}
          </button>
        </div>
      )}
    </div>
  );
}

export function ArtistAlbumsView({
  artistId,
  artistName,
  kind,
}: {
  artistId: string;
  artistName: string;
  kind: "albums" | "singles";
}) {
  const { t } = useTranslation();
  const [items, setItems] = useState<AlbumSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let cancelled = false;
    setLoading(true);
    tauriApi
      .getArtistAlbums(artistId)
      .then((all) => {
        if (cancelled) return;
        const sorted = [...all].sort(
          (a, b) =>
            releaseDateSortValue(b.releaseDate, b.year) -
            releaseDateSortValue(a.releaseDate, a.year),
        );
        setItems(sorted);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [artistId, kind]);

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-8 py-10 pb-16 lg:px-12">
      <PageHeader
        eyebrow={artistName}
        title={t("catalog.albomy_i_singly")}
        meta={loading ? t("catalog.zagruzhaem_diskografiyu") : t("catalog.arg0_relizov", { arg0: items.length })}
      />

      {loading ? (
        <div className="py-16 text-center text-sm text-muted">
          {t("catalog.zagruzhaem_relizy")}
        </div>
      ) : items.length === 0 ? (
        <div className="py-16 text-center text-sm text-muted">
          {t("catalog.relizov_ne_naydeno")}
        </div>
      ) : (
        <div className={ALBUM_GRID}>
          {items.map((alb) => (
            <AlbumCard key={alb.id} album={alb} subtitle="year" />
          ))}
        </div>
      )}
    </div>
  );
}

export function SimilarArtistsView({
  artistId,
  artistName,
}: {
  artistId: string;
  artistName: string;
}) {
  const { t } = useTranslation();
  const [artists, setArtists] = useState<ArtistRef[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let cancelled = false;
    setLoading(true);
    tauriApi
      .getSimilarArtists(artistId)
      .then((list) => {
        if (!cancelled) setArtists(list);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [artistId]);

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-8 py-10 pb-16 lg:px-12">
      <PageHeader
        eyebrow={artistName}
        title={t("catalog.pokhozhie_ispolniteli")}
        meta={loading ? t("catalog.zagruzhaem") : t("catalog.arg0_ispolniteley", { arg0: artists.length })}
      />

      {loading ? (
        <div className="py-16 text-center text-sm text-muted">
          {t("catalog.zagruzhaem_pokhozhikh_ispolniteley")}
        </div>
      ) : artists.length === 0 ? (
        <div className="py-16 text-center text-sm text-muted">
          {t("catalog.pokhozhikh_ispolniteley_ne_naydeno")}
        </div>
      ) : (
        <div className={ARTIST_GRID}>
          {artists.map((art) => (
            <ArtistCard key={art.id} artist={art} />
          ))}
        </div>
      )}
    </div>
  );
}
