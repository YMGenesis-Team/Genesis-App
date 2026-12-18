import { useMemo, useState } from "react";
import {
  CaretDown,
  CaretRight,
  CaretUp,
  Disc,
  DotsThree,
  Play,
  User,
  VinylRecord,
} from "@phosphor-icons/react";
import { useTranslation } from "react-i18next";
import type {
  ListeningStats,
  StatsSortBy,
  TrackItem,
} from "../../api/tauriApi";
import type { AppRoute, PlaybackSource } from "../../store/appStore";
import { formatDurationLong, statToTrackItem } from "./statsUtils";

export type TopTab = "tracks" | "artists" | "albums";

interface StatsTopSectionProps {
  stats: ListeningStats | null;
  sortBy: StatsSortBy;
  onSortChange: (sort: StatsSortBy) => void;
  knownTrackMap: Map<string, TrackItem>;
  currentTrackId: string;
  isPlaying: boolean;
  onPlayTrack: (track: TrackItem, list?: TrackItem[]) => Promise<void>;
  onOpenTrackMenu: (
    track: TrackItem,
    x: number,
    y: number,
    contextTracks?: TrackItem[],
    playbackSource?: PlaybackSource,
  ) => void;
  onNavigate: (route: AppRoute) => void;
}

const INITIAL_LIMIT = 8;

export function StatsTopSection({
  stats,
  sortBy,
  onSortChange,
  knownTrackMap,
  currentTrackId,
  isPlaying,
  onPlayTrack,
  onOpenTrackMenu,
  onNavigate,
}: StatsTopSectionProps) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<TopTab>("tracks");
  const [expanded, setExpanded] = useState(false);

  const trackRows = stats?.topTracks ?? [];
  const artistRows = stats?.topArtists ?? [];
  const albumRows = stats?.topAlbums ?? [];

  const trackItems = useMemo(
    () => trackRows.map((row) => statToTrackItem(row, knownTrackMap)),
    [trackRows, knownTrackMap],
  );

  const totalCount =
    tab === "tracks"
      ? trackRows.length
      : tab === "artists"
        ? artistRows.length
        : albumRows.length;
  const visibleLimit = expanded ? 15 : INITIAL_LIMIT;

  const maxTrackMetric = Math.max(
    1,
    ...trackRows.map((r) => (sortBy === "plays" ? r.plays : r.seconds)),
  );
  const maxArtistMetric = Math.max(
    1,
    ...artistRows.map((r) => (sortBy === "plays" ? r.plays : r.seconds)),
  );
  const maxAlbumMetric = Math.max(
    1,
    ...albumRows.map((r) => (sortBy === "plays" ? r.plays : r.seconds)),
  );

  return (
    <section className="space-y-4 rounded-2xl bg-surface/65 p-4 ring-1 ring-border/45 sm:p-5">
      {/* Section Header: Tabs + Sort */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label={t("stats.top_trekov")}
          className="flex items-center gap-1 rounded-full bg-bg/55 p-1 ring-1 ring-border/40"
        >
          {(
            [
              { id: "tracks", label: t("stats.treki") },
              { id: "artists", label: t("stats.ispolniteli_tab") },
              { id: "albums", label: t("stats.albomy") },
            ] as const
          ).map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setTab(item.id);
                  setExpanded(false);
                }}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? "bg-accent text-accent-fg"
                    : "text-muted hover:text-fg"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-0.5 rounded-full bg-bg/55 p-1 ring-1 ring-border/40">
            {(
              [
                { id: "seconds", label: t("stats.vremya") },
                { id: "plays", label: t("stats.zapuski") },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onSortChange(opt.id)}
                className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  sortBy === opt.id
                    ? "bg-surface-2 text-fg ring-1 ring-border/50"
                    : "text-muted hover:text-fg"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {tab === "tracks" && (
            <button
              type="button"
              onClick={() => onNavigate({ view: "favorites" })}
              className="flex items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-semibold text-accent transition-opacity hover:opacity-80"
            >
              {t("stats.vse_lyubimye_treki")}
              <CaretRight size={13} weight="bold" />
            </button>
          )}
        </div>
      </div>

      {/* Rows */}
      {tab === "tracks" &&
        (trackRows.length === 0 ? (
          <div className="py-10 text-center text-xs text-muted">
            {t("stats.poslushay_neskolko_trekov_i_zdes")}
          </div>
        ) : (
          <div className="space-y-1.5">
            {trackRows.slice(0, visibleLimit).map((row, idx) => {
              const item = trackItems[idx];
              const val = sortBy === "plays" ? row.plays : row.seconds;
              const sharePct = Math.max(
                4,
                Math.round((val / maxTrackMetric) * 100),
              );
              const isActive = currentTrackId === row.trackId;
              return (
                <div
                  key={row.trackId}
                  onClick={() => void onPlayTrack(item, trackItems)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    onOpenTrackMenu(item, e.clientX, e.clientY, trackItems);
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      void onPlayTrack(item, trackItems);
                    }
                  }}
                  className={`group relative flex cursor-pointer items-center gap-2.5 overflow-hidden rounded-xl px-2.5 py-2 transition-colors sm:gap-3 ${
                    isActive
                      ? "bg-accent/12 ring-1 ring-accent/35"
                      : "hover:bg-hover/80"
                  }`}
                >
                  <div
                    style={{ width: `${sharePct}%` }}
                    className="pointer-events-none absolute inset-y-0 left-0 bg-accent/[0.06] transition-all duration-300"
                    aria-hidden="true"
                  />

                  <span
                    className={`relative z-10 w-5 shrink-0 text-right font-mono text-xs font-bold tabular-nums ${
                      idx === 0 ? "text-accent" : "text-subtle"
                    }`}
                  >
                    {idx + 1}
                  </span>

                  <div className="relative z-10 h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-surface-2">
                    {row.coverUrl ? (
                      <img
                        src={row.coverUrl}
                        alt=""
                        className="h-full w-full object-cover"
                        loading="lazy"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-subtle">
                        <Disc size={16} weight="duotone" />
                      </div>
                    )}
                    <div
                      className={`absolute inset-0 flex items-center justify-center bg-black/45 transition-opacity ${
                        isActive && isPlaying
                          ? "opacity-100"
                          : "opacity-0 group-hover:opacity-100"
                      }`}
                    >
                      <Play size={14} weight="fill" className="text-white" />
                    </div>
                  </div>

                  <div className="relative z-10 min-w-0 flex-1">
                    <div
                      className={`truncate text-xs font-semibold sm:text-[13px] ${
                        isActive ? "text-accent" : "text-fg"
                      }`}
                    >
                      {row.title}
                    </div>
                    <div className="truncate text-[11px] text-muted sm:text-xs">
                      {row.artist}
                    </div>
                  </div>

                  <div className="relative z-10 shrink-0 text-right tabular-nums">
                    {sortBy === "plays" ? (
                      <>
                        <div className="font-mono text-xs font-bold text-fg">
                          {row.plays}×
                        </div>
                        <div className="font-mono text-[10px] text-subtle">
                          {formatDurationLong(row.seconds)}
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="font-mono text-xs font-bold text-fg">
                          {formatDurationLong(row.seconds)}
                        </div>
                        <div className="font-mono text-[10px] text-subtle">
                          {row.plays}×
                        </div>
                      </>
                    )}
                  </div>

                  <button
                    type="button"
                    aria-label={t("stats.eshchyo_deystviya")}
                    onClick={(e) => {
                      e.stopPropagation();
                      const rect = e.currentTarget.getBoundingClientRect();
                      onOpenTrackMenu(item, rect.right, rect.bottom, trackItems);
                    }}
                    className="relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-fg/10 hover:text-fg sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
                  >
                    <DotsThree size={18} weight="bold" />
                  </button>
                </div>
              );
            })}
          </div>
        ))}

      {tab === "artists" &&
        (artistRows.length === 0 ? (
          <div className="py-10 text-center text-xs text-muted">
            {t("stats.zdes_poyavyatsya_tvoi_samye_proslushivaemy")}
          </div>
        ) : (
          <div className="space-y-1.5">
            {artistRows.slice(0, visibleLimit).map((a, idx) => {
              const val = sortBy === "plays" ? a.plays : a.seconds;
              const sharePct = Math.max(
                4,
                Math.round((val / maxArtistMetric) * 100),
              );
              return (
                <button
                  key={a.artist}
                  type="button"
                  onClick={() =>
                    onNavigate({ view: "search", query: a.artist })
                  }
                  className="group relative flex w-full items-center gap-3 overflow-hidden rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-hover/80"
                >
                  <div
                    style={{ width: `${sharePct}%` }}
                    className="pointer-events-none absolute inset-y-0 left-0 bg-accent/[0.06] transition-all duration-300"
                    aria-hidden="true"
                  />
                  <span
                    className={`relative z-10 w-5 shrink-0 text-right font-mono text-xs font-bold tabular-nums ${
                      idx === 0 ? "text-accent" : "text-subtle"
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <div className="relative z-10 h-10 w-10 shrink-0 overflow-hidden rounded-full bg-surface-2">
                    {a.coverUrl ? (
                      <img
                        src={a.coverUrl}
                        alt=""
                        className="h-full w-full object-cover"
                        loading="lazy"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-subtle">
                        <User size={16} weight="duotone" />
                      </div>
                    )}
                  </div>
                  <div className="relative z-10 min-w-0 flex-1">
                    <div className="truncate text-xs font-semibold text-fg transition-colors group-hover:text-accent sm:text-[13px]">
                      {a.artist}
                    </div>
                    <div className="text-[11px] text-muted sm:text-xs">
                      {a.plays} {t("stats.proslushivaniy")}
                    </div>
                  </div>
                  <div className="relative z-10 shrink-0 text-right tabular-nums">
                    {sortBy === "plays" ? (
                      <>
                        <div className="font-mono text-xs font-bold text-fg">
                          {a.plays}×
                        </div>
                        <div className="font-mono text-[10px] text-subtle">
                          {formatDurationLong(a.seconds)}
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="font-mono text-xs font-bold text-fg">
                          {formatDurationLong(a.seconds)}
                        </div>
                        <div className="font-mono text-[10px] text-subtle">
                          {a.plays}×
                        </div>
                      </>
                    )}
                  </div>
                  <CaretRight
                    size={14}
                    weight="bold"
                    className="relative z-10 shrink-0 text-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-fg"
                  />
                </button>
              );
            })}
          </div>
        ))}

      {tab === "albums" &&
        (albumRows.length === 0 ? (
          <div className="py-10 text-center text-xs text-muted">
            {t("stats.zdes_poyavyatsya_tvoi_samye_proslushivaemye_albomy")}
          </div>
        ) : (
          <div className="space-y-1.5">
            {albumRows.slice(0, visibleLimit).map((al, idx) => {
              const val = sortBy === "plays" ? al.plays : al.seconds;
              const sharePct = Math.max(
                4,
                Math.round((val / maxAlbumMetric) * 100),
              );
              const query = `${al.artist} ${al.album}`.trim();
              return (
                <button
                  key={`${al.album}::${al.artist}`}
                  type="button"
                  onClick={() => onNavigate({ view: "search", query })}
                  className="group relative flex w-full items-center gap-3 overflow-hidden rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-hover/80"
                >
                  <div
                    style={{ width: `${sharePct}%` }}
                    className="pointer-events-none absolute inset-y-0 left-0 bg-accent/[0.06] transition-all duration-300"
                    aria-hidden="true"
                  />
                  <span
                    className={`relative z-10 w-5 shrink-0 text-right font-mono text-xs font-bold tabular-nums ${
                      idx === 0 ? "text-accent" : "text-subtle"
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <div className="relative z-10 h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-surface-2">
                    {al.coverUrl ? (
                      <img
                        src={al.coverUrl}
                        alt=""
                        className="h-full w-full object-cover"
                        loading="lazy"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-subtle">
                        <VinylRecord size={17} weight="duotone" />
                      </div>
                    )}
                  </div>
                  <div className="relative z-10 min-w-0 flex-1">
                    <div className="truncate text-xs font-semibold text-fg transition-colors group-hover:text-accent sm:text-[13px]">
                      {al.album}
                    </div>
                    <div className="truncate text-[11px] text-muted sm:text-xs">
                      {al.artist}
                    </div>
                  </div>
                  <div className="relative z-10 shrink-0 text-right tabular-nums">
                    {sortBy === "plays" ? (
                      <>
                        <div className="font-mono text-xs font-bold text-fg">
                          {al.plays}×
                        </div>
                        <div className="font-mono text-[10px] text-subtle">
                          {formatDurationLong(al.seconds)}
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="font-mono text-xs font-bold text-fg">
                          {formatDurationLong(al.seconds)}
                        </div>
                        <div className="font-mono text-[10px] text-subtle">
                          {al.plays}×
                        </div>
                      </>
                    )}
                  </div>
                  <CaretRight
                    size={14}
                    weight="bold"
                    className="relative z-10 shrink-0 text-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-fg"
                  />
                </button>
              );
            })}
          </div>
        ))}

      {totalCount > INITIAL_LIMIT && (
        <div className="flex justify-center pt-1">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-full bg-bg/55 px-4 py-1.5 text-xs font-semibold text-fg/85 ring-1 ring-border/45 transition-colors hover:bg-hover hover:text-fg"
          >
            {expanded ? (
              <>
                <CaretUp size={13} weight="bold" />
                {t("stats.svernut")}
              </>
            ) : (
              <>
                <CaretDown size={13} weight="bold" />
                {t("stats.pokazat_eshchyo")} ({totalCount - INITIAL_LIMIT})
              </>
            )}
          </button>
        </div>
      )}
    </section>
  );
}
