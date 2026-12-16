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
import { releaseDateSortValue } from "../../utils/formatReleaseDate";
import { ALBUM_GRID, AlbumCard, ARTIST_GRID, ArtistCard } from "../common/Cards";
import { PageHeader } from "../common/Section";
import { TrackList } from "../tracks/TrackList";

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
  const { playTrack } = useAppStore();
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
    const idx = Math.floor(Math.random() * filtered.length);
    void playTrack(filtered[idx], filtered, { fromWave: false });
  }

  const hasMore = tracks.length < total;

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-8 py-10 pb-16 lg:px-12">
      <PageHeader
        eyebrow={artistName}
        title="Все треки"
        meta={
          loading
            ? "Загружаем треки..."
            : `${tracks.length} из ${total.toLocaleString("ru-RU")} треков`
        }
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              disabled={filtered.length === 0}
              onClick={() =>
                filtered[0] &&
                void playTrack(filtered[0], filtered, { fromWave: false })
              }
              className="flex items-center gap-2 rounded-full bg-accent px-5 py-2 text-xs font-bold text-accent-fg transition-transform hover:scale-105 disabled:opacity-40"
            >
              <Play size={14} weight="fill" />
              Слушать
            </button>
            <button
              disabled={filtered.length === 0}
              onClick={playShuffled}
              className="flex items-center gap-2 rounded-full bg-surface/85 px-4 py-2 text-xs font-semibold text-fg transition-colors hover:bg-surface-2 disabled:opacity-40"
            >
              <Shuffle size={14} weight="bold" />
              Перемешать
            </button>
            <div className="flex items-center gap-2 rounded-full bg-surface/80 px-3.5 py-2 sm:w-56">
              <MagnifyingGlass
                size={14}
                weight="regular"
                className="text-subtle"
              />
              <input
                aria-label="Фильтр треков исполнителя"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Фильтр..."
                className="w-full bg-transparent text-xs text-fg placeholder:text-subtle focus-visible:outline-none"
              />
            </div>
          </div>
        }
      />

      <TrackList
        tracks={filtered}
        scrollContainerRef={scrollContainerRef}
        emptyText={loading ? "Загружаем треки..." : "Треки не найдены."}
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
              ? "Загружаем..."
              : `Показать ещё (${total - tracks.length})`}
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
        title="Альбомы и синглы"
        meta={loading ? "Загружаем дискографию..." : `${items.length} релизов`}
      />

      {loading ? (
        <div className="py-16 text-center text-sm text-muted">
          Загружаем релизы...
        </div>
      ) : items.length === 0 ? (
        <div className="py-16 text-center text-sm text-muted">
          Релизов не найдено.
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
        title="Похожие исполнители"
        meta={loading ? "Загружаем..." : `${artists.length} исполнителей`}
      />

      {loading ? (
        <div className="py-16 text-center text-sm text-muted">
          Загружаем похожих исполнителей...
        </div>
      ) : artists.length === 0 ? (
        <div className="py-16 text-center text-sm text-muted">
          Похожих исполнителей не найдено.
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
