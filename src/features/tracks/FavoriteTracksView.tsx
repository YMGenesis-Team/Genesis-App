import { useEffect, useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  CircleNotch,
  Disc,
  DotsThreeVertical,
  Fire,
  MagnifyingGlass,
  Play,
  Shuffle,
  X,
} from "@phosphor-icons/react";
import {
  isTauriRuntime,
  tauriApi,
  type StatTopTrack,
  type TrackItem,
} from "../../api/tauriApi";
import { MarqueeText } from "../../components/MarqueeText";
import { useAppStore } from "../../store/appStore";
import { useIsMobile } from "../../utils/isMobile";

type FavoritePeriod = "all" | "month" | "week";

const PERIODS: { id: FavoritePeriod; label: string }[] = [
  { id: "all", label: "Всё время" },
  { id: "month", label: "Месяц" },
  { id: "week", label: "Неделя" },
];

export function formatPlayCount(count: number): string {
  const mod100 = count % 100;
  const mod10 = count % 10;
  if (mod100 >= 11 && mod100 <= 14) return `${count} прослушиваний`;
  if (mod10 === 1) return `${count} прослушивание`;
  if (mod10 >= 2 && mod10 <= 4) return `${count} прослушивания`;
  return `${count} прослушиваний`;
}

function statToTrackItem(
  stat: StatTopTrack,
  knownMap: Map<string, TrackItem>,
): TrackItem {
  const known = knownMap.get(stat.trackId);
  if (known) return known;
  return {
    id: stat.trackId,
    albumId: null,
    title: stat.title,
    artist: stat.artist,
    album: "",
    durationMs: 0,
    coverUrl: stat.coverUrl,
    available: true,
    accentColor: null,
  };
}

export function FavoriteTracksView() {
  const {
    likedTracks,
    offlineTracks,
    currentTrackId,
    isPlaying,
    wideLayout,
    playTrack,
    openTrackMenu,
  } = useAppStore(
    useShallow((s) => ({
      likedTracks: s.likedTracks,
      offlineTracks: s.offlineTracks,
      currentTrackId: s.currentTrack.id,
      isPlaying: s.isPlaying,
      wideLayout: s.wideLayout,
      playTrack: s.playTrack,
      openTrackMenu: s.openTrackMenu,
    })),
  );

  const isMobile = useIsMobile();
  const [period, setPeriod] = useState<FavoritePeriod>("all");
  const [rows, setRows] = useState<StatTopTrack[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!isTauriRuntime()) {
      setLoading(false);
      setRows([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    tauriApi
      .getTopPlayedTracks(period, 200)
      .then((res) => {
        if (!cancelled) setRows(res);
      })
      .catch(() => {
        if (!cancelled) setRows([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [period]);

  const knownTrackMap = useMemo(() => {
    const map = new Map<string, TrackItem>();
    for (const t of offlineTracks) map.set(t.id, t);
    for (const t of likedTracks) map.set(t.id, t);
    return map;
  }, [likedTracks, offlineTracks]);

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.title.toLowerCase().includes(q) || r.artist.toLowerCase().includes(q),
    );
  }, [rows, query]);

  const trackList = useMemo(
    () => filteredRows.map((r) => statToTrackItem(r, knownTrackMap)),
    [filteredRows, knownTrackMap],
  );

  function playShuffled() {
    if (trackList.length === 0) return;
    const idx = Math.floor(Math.random() * trackList.length);
    void playTrack(trackList[idx], trackList, {
      fromWave: false,
      source: { kind: "likes", title: "Любимые треки" },
    });
  }

  return (
    <div
      className={
        isMobile
          ? "space-y-5 px-4 pb-12 pt-2"
          : `${wideLayout ? "px-8 lg:px-12" : "mx-auto max-w-5xl px-8 lg:px-12"} space-y-6 py-8 pb-16`
      }
    >
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
        <div
          className={`flex shrink-0 items-center justify-center rounded-2xl shadow-xl ${
            isMobile ? "h-24 w-24" : "h-36 w-36"
          }`}
          style={{
            background:
              "linear-gradient(135deg, rgba(var(--cover-rgb), 0.92), rgba(var(--cover-rgb-2), 0.55))",
          }}
        >
          <Fire size={isMobile ? 42 : 58} weight="fill" className="text-fg" />
        </div>

        <div className="min-w-0 flex-1 space-y-2.5">
          <div>
            <h1
              className={`font-display font-extrabold tracking-tight text-fg ${
                isMobile ? "text-2xl" : "text-4xl"
              }`}
            >
              Любимые треки
            </h1>
            <p className="mt-1 text-xs text-muted">
              Самые прослушиваемые треки · отсортировано по количеству
              прослушиваний
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={trackList.length === 0}
              onClick={() =>
                trackList[0] &&
                void playTrack(trackList[0], trackList, {
                  fromWave: false,
                  source: { kind: "likes", title: "Любимые треки" },
                })
              }
              className="flex min-h-[38px] items-center gap-2 rounded-full bg-accent px-5 py-2 text-xs font-bold text-accent-fg transition-transform hover:scale-105 disabled:opacity-40"
            >
              <Play size={14} weight="fill" />
              Слушать
            </button>
            <button
              type="button"
              disabled={trackList.length === 0}
              onClick={playShuffled}
              className="flex min-h-[38px] items-center gap-2 rounded-full bg-surface/85 px-4 py-2 text-xs font-semibold text-fg transition-colors hover:bg-surface-2 disabled:opacity-40"
            >
              <Shuffle size={14} weight="bold" />
              Перемешать
            </button>
          </div>
        </div>
      </div>

      {/* Period pills + Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-full bg-surface/80 p-1 ring-1 ring-border/50">
          {PERIODS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPeriod(p.id)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                period === p.id
                  ? "bg-accent text-accent-fg"
                  : "text-muted hover:text-fg"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="flex min-w-[200px] flex-1 items-center gap-2 rounded-full bg-surface/75 px-3.5 py-2 ring-1 ring-border/50 focus-within:ring-accent/60 sm:max-w-xs">
          <MagnifyingGlass size={14} className="shrink-0 text-subtle" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Фильтр по названию или артисту..."
            className="w-full bg-transparent text-xs text-fg placeholder:text-subtle"
          />
          {query && (
            <button
              type="button"
              aria-label="Очистить поиск"
              onClick={() => setQuery("")}
              className="text-muted hover:text-fg"
            >
              <X size={13} weight="bold" />
            </button>
          )}
        </div>
      </div>

      {/* List */}
      {loading ? (
        <div className="flex items-center justify-center gap-2 py-12 text-xs text-muted">
          <CircleNotch size={20} weight="bold" className="animate-spin text-accent" />
          Загружаем любимые треки...
        </div>
      ) : filteredRows.length === 0 ? (
        <div className="rounded-2xl bg-surface/60 px-6 py-12 text-center text-xs text-muted">
          {query
            ? `Ничего не найдено по запросу «${query}»`
            : "Послушай треки подольше, чтобы здесь появился твой личный топ."}
        </div>
      ) : (
        <div className="space-y-1">
          {filteredRows.map((row, idx) => {
            const tr = trackList[idx];
            const active = tr.id === currentTrackId;
            return (
              <div
                key={row.trackId}
                onContextMenu={(e) => {
                  e.preventDefault();
                  openTrackMenu(tr, e.clientX, e.clientY, trackList, {
                    kind: "likes",
                    title: "Любимые треки",
                  });
                }}
                className={`group flex items-center gap-3 rounded-xl px-2.5 py-2 transition-colors ${
                  active ? "bg-active" : "hover:bg-hover active:bg-hover"
                }`}
              >
                <span className="w-6 shrink-0 text-right font-mono text-xs font-bold tabular-nums text-subtle">
                  {idx + 1}
                </span>

                <button
                  type="button"
                  onClick={() =>
                    void playTrack(tr, trackList, {
                      fromWave: false,
                      source: { kind: "likes", title: "Любимые треки" },
                    })
                  }
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                >
                  <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-surface-2">
                    {row.coverUrl ? (
                      <img
                        src={row.coverUrl}
                        alt={row.title}
                        className="h-full w-full object-cover"
                        loading="lazy"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-subtle">
                        <Disc size={18} weight="duotone" />
                      </div>
                    )}
                    {active && isPlaying && (
                      <div className="absolute inset-0 flex items-center justify-center bg-bg/55">
                        <div className="flex h-3 items-end gap-0.5">
                          <span className="eq-bar h-full w-[2.5px] rounded-full bg-accent" />
                          <span className="eq-bar h-full w-[2.5px] rounded-full bg-accent" />
                          <span className="eq-bar h-full w-[2.5px] rounded-full bg-accent" />
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <MarqueeText
                      className={`text-sm font-semibold ${
                        active ? "text-accent" : "text-fg"
                      }`}
                    >
                      {row.title}
                    </MarqueeText>
                    <MarqueeText className="text-xs text-muted">
                      {row.artist || "Неизвестный исполнитель"}
                    </MarqueeText>
                  </div>
                </button>

                <div className="shrink-0 rounded-full bg-surface-2/85 px-2.5 py-1 font-mono text-[11px] font-semibold tabular-nums text-muted">
                  {formatPlayCount(row.plays)}
                </div>

                <button
                  type="button"
                  aria-label={`Действия: ${row.title}`}
                  onClick={(e) =>
                    openTrackMenu(tr, e.clientX, e.clientY, trackList, {
                      kind: "likes",
                      title: "Любимые треки",
                    })
                  }
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-hover hover:text-fg"
                >
                  <DotsThreeVertical size={18} weight="bold" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
