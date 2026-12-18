import { useMemo, useState } from "react";
import { CaretDown, CaretUp, ClockCounterClockwise, Disc, Play } from "@phosphor-icons/react";
import { useTranslation } from "react-i18next";
import type { StatRecentPlay, TrackItem } from "../../api/tauriApi";
import {
  formatDurationLong,
  formatRelativeTime,
  recentToTrackItem,
} from "./statsUtils";

interface StatsRecentSectionProps {
  recentPlays: StatRecentPlay[];
  knownTrackMap: Map<string, TrackItem>;
  currentTrackId: string;
  onPlayTrack: (track: TrackItem, list?: TrackItem[]) => Promise<void>;
}

const INITIAL_COUNT = 6;

export function StatsRecentSection({
  recentPlays,
  knownTrackMap,
  currentTrackId,
  onPlayTrack,
}: StatsRecentSectionProps) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);

  const trackItems = useMemo(
    () => recentPlays.map((r) => recentToTrackItem(r, knownTrackMap)),
    [recentPlays, knownTrackMap],
  );

  const visible = expanded
    ? recentPlays
    : recentPlays.slice(0, INITIAL_COUNT);

  return (
    <section className="space-y-3 rounded-2xl bg-surface/65 p-4 ring-1 ring-border/45 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ClockCounterClockwise
            size={16}
            weight="duotone"
            className="text-accent"
          />
          <h2 className="font-display text-sm font-bold text-fg">
            {t("stats.nedavno_proslushano")}
          </h2>
        </div>
        {recentPlays.length > INITIAL_COUNT && (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold text-accent transition-opacity hover:opacity-80"
          >
            {expanded ? (
              <>
                <CaretUp size={13} weight="bold" />
                {t("stats.svernut")}
              </>
            ) : (
              <>
                <CaretDown size={13} weight="bold" />
                {t("stats.pokazat_eshchyo")}
              </>
            )}
          </button>
        )}
      </div>

      {recentPlays.length === 0 ? (
        <div className="py-8 text-center text-xs text-muted">
          {t("stats.poka_net_proslushivaniy")}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
          {visible.map((rec, idx) => {
            const item = trackItems[idx];
            const isActive = currentTrackId === rec.trackId;
            return (
              <button
                key={`${rec.trackId}-${rec.playedAt}-${idx}`}
                type="button"
                onClick={() => void onPlayTrack(item, trackItems)}
                className={`group flex items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors ${
                  isActive
                    ? "bg-accent/12 ring-1 ring-accent/35"
                    : "hover:bg-hover/80"
                }`}
              >
                <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-surface-2">
                  {rec.coverUrl ? (
                    <img
                      src={rec.coverUrl}
                      alt=""
                      className="h-full w-full object-cover"
                      loading="lazy"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-subtle">
                      <Disc size={16} weight="duotone" />
                    </div>
                  )}
                  <div className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 transition-opacity group-hover:opacity-100">
                    <Play size={14} weight="fill" className="text-white" />
                  </div>
                </div>
                <div className="min-w-0 flex-1">
                  <div
                    className={`truncate text-xs font-semibold ${
                      isActive ? "text-accent" : "text-fg"
                    }`}
                  >
                    {rec.title}
                  </div>
                  <div className="truncate text-[11px] text-muted">
                    {rec.artist}
                  </div>
                </div>
                <div className="shrink-0 text-right tabular-nums">
                  <div className="text-[11px] font-medium text-fg/85">
                    {formatRelativeTime(rec.playedAt)}
                  </div>
                  <div className="font-mono text-[10px] text-subtle">
                    {formatDurationLong(rec.playedSec)}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
