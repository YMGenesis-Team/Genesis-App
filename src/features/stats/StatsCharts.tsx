import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { ListeningStats, StatsPeriod } from "../../api/tauriApi";
import {
  buildActivitySeries,
  buildHeatmapGrid,
  formatDurationLong,
  getTimeOfDayKey,
  parseDayKeyToDate,
  type CustomDateRange,
  type HeatmapCell,
} from "./statsUtils";

interface StatsChartsProps {
  period: StatsPeriod;
  periodLabel: string;
  customRange?: CustomDateRange | null;
  stats: ListeningStats | null;
}

const HEATMAP_LEVEL_CLASSES: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: "bg-surface-2/85 ring-1 ring-border/25",
  1: "bg-accent/25",
  2: "bg-accent/45",
  3: "bg-accent/70",
  4: "bg-accent",
};

export function StatsCharts({
  period,
  periodLabel,
  customRange,
  stats,
}: StatsChartsProps) {
  const { t } = useTranslation();
  const [activeBarIdx, setActiveBarIdx] = useState<number | null>(null);
  const [activeHour, setActiveHour] = useState<number | null>(null);
  const [activeCell, setActiveCell] = useState<HeatmapCell | null>(null);
  const heatmapScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setActiveBarIdx(null);
    setActiveHour(null);
    setActiveCell(null);
  }, [period, customRange?.start, customRange?.end]);

  const hideActivityChart =
    period === "today" ||
    (period === "custom" &&
      Boolean(customRange) &&
      customRange!.start === customRange!.end);

  const activityBars = useMemo(
    () =>
      hideActivityChart
        ? []
        : buildActivitySeries(
            period,
            stats?.dailyActivity ?? [],
            stats?.hourlyActivity ?? [],
            customRange,
          ),
    [
      hideActivityChart,
      period,
      stats?.dailyActivity,
      stats?.hourlyActivity,
      customRange,
    ],
  );

  const hasActivity = useMemo(
    () => activityBars.some((b) => b.seconds > 0),
    [activityBars],
  );

  const maxActivitySec = useMemo(
    () => Math.max(1, ...activityBars.map((b) => b.seconds)),
    [activityBars],
  );

  const hours = useMemo(
    () =>
      stats?.hourlyActivity ??
      Array.from({ length: 24 }, (_, hour) => ({ hour, seconds: 0 })),
    [stats?.hourlyActivity],
  );

  const maxHourSec = useMemo(
    () => Math.max(1, ...hours.map((h) => h.seconds)),
    [hours],
  );

  const peakHour = useMemo(() => {
    let best: { hour: number; seconds: number } | null = null;
    for (const h of hours) {
      if (h.seconds > 0 && (!best || h.seconds > best.seconds)) {
        best = h;
      }
    }
    return best;
  }, [hours]);

  const heatmap = useMemo(
    () => buildHeatmapGrid(stats?.dailyActivity ?? [], period, customRange),
    [stats?.dailyActivity, period, customRange],
  );

  useEffect(() => {
    const el = heatmapScrollRef.current;
    if (!el) return;
    el.scrollLeft = el.scrollWidth;
  }, [heatmap.weeks.length]);

  const inspectedBar =
    activeBarIdx !== null ? activityBars[activeBarIdx] ?? null : null;
  const inspectedHour =
    activeHour !== null ? hours.find((h) => h.hour === activeHour) ?? null : null;

  const isCustomMonthly = useMemo(() => {
    if (period !== "custom" || !customRange) return false;
    const s = parseDayKeyToDate(customRange.start);
    const e = parseDayKeyToDate(customRange.end);
    if (!s || !e) return false;
    return Math.round((e.getTime() - s.getTime()) / 86_400_000) + 1 > 45;
  }, [period, customRange]);

  const activitySubtitle =
    period === "year" || period === "all" || isCustomMonthly
      ? t("stats.po_mesyatsam")
      : t("stats.poslednie_dni");

  return (
    <div className="space-y-4">
      <div
        className={`grid grid-cols-1 gap-4 ${
          hideActivityChart ? "" : "lg:grid-cols-2"
        }`}
      >
        {/* Activity Bar Chart (hidden on single-day periods where Hourly Rhythm covers it) */}
        {!hideActivityChart && (
          <section className="flex flex-col justify-between gap-3 rounded-2xl bg-surface/65 p-4 ring-1 ring-border/45 sm:p-5">
            <div className="flex min-h-[38px] flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="font-display text-sm font-bold text-fg">
                  {t("stats.aktivnost")}
                </h2>
                <p className="text-[11px] text-subtle">{activitySubtitle}</p>
              </div>
              <div className="text-right text-xs tabular-nums">
                {inspectedBar ? (
                  <div>
                    <div className="font-semibold text-fg">
                      {inspectedBar.fullLabel}
                    </div>
                    <div className="font-mono text-[11px] text-accent">
                      {formatDurationLong(inspectedBar.seconds)}
                      {inspectedBar.plays !== null
                        ? ` · ${inspectedBar.plays} ${t("stats.zapuskov")}`
                        : ""}
                    </div>
                  </div>
                ) : (
                  <span className="text-[11px] text-subtle">
                    {hasActivity ? t("stats.vyberi_stolbets_dlya_detaley") : ""}
                  </span>
                )}
              </div>
            </div>

            {!hasActivity ? (
              <div className="flex h-36 items-center justify-center text-xs text-muted">
                {t("stats.poka_net_dannykh_za_vybrannyy")}
              </div>
            ) : (
              <div
                className="flex h-36 items-end gap-[3px] px-1 pt-2 sm:gap-1"
                onMouseLeave={() => setActiveBarIdx(null)}
              >
                {activityBars.map((bar, idx) => {
                  const pct =
                    bar.seconds > 0
                      ? Math.max(8, Math.round((bar.seconds / maxActivitySec) * 100))
                      : 4;
                  const isSelected = activeBarIdx === idx;
                  return (
                    <button
                      key={bar.key}
                      type="button"
                      aria-label={`${bar.fullLabel}: ${formatDurationLong(bar.seconds)}`}
                      onMouseEnter={() => setActiveBarIdx(idx)}
                      onFocus={() => setActiveBarIdx(idx)}
                      onClick={() =>
                        setActiveBarIdx((cur) => (cur === idx ? null : idx))
                      }
                      className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5 focus:outline-none"
                    >
                      <div
                        style={{ height: `${pct}%` }}
                        className={`w-full max-w-[26px] rounded-t-sm transition-colors ${
                          bar.seconds === 0
                            ? isSelected
                              ? "bg-fg/20"
                              : "bg-surface-2/85"
                            : isSelected
                              ? "bg-accent"
                              : activeBarIdx !== null
                                ? "bg-accent/45"
                                : "bg-accent/80 group-hover:bg-accent"
                        }`}
                      />
                      <span
                        className={`h-3 whitespace-nowrap font-mono text-[9px] leading-none ${
                          isSelected ? "font-semibold text-fg" : "text-subtle"
                        }`}
                      >
                        {bar.showTick ? bar.label : ""}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* Hourly Rhythm Chart */}
        <section className="flex flex-col justify-between gap-3 rounded-2xl bg-surface/65 p-4 ring-1 ring-border/45 sm:p-5">
          <div className="flex min-h-[38px] flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-bold text-fg">
                {t("stats.ritm_po_chasam_sutok")}
              </h2>
              <p className="text-[11px] text-subtle">
                {peakHour
                  ? t("stats.pik_arg0", {
                      arg0: `${String(peakHour.hour).padStart(2, "0")}:00 (${t(
                        getTimeOfDayKey(peakHour.hour),
                      )})`,
                    })
                  : "00:00 — 23:00"}
              </p>
            </div>
            <div className="text-right text-xs tabular-nums">
              {inspectedHour ? (
                <div>
                  <div className="font-semibold text-fg">
                    {String(inspectedHour.hour).padStart(2, "0")}:00 —{" "}
                    {String(inspectedHour.hour).padStart(2, "0")}:59
                  </div>
                  <div className="font-mono text-[11px] text-accent">
                    {formatDurationLong(inspectedHour.seconds)}
                  </div>
                </div>
              ) : (
                <span className="text-[11px] text-subtle">
                  {peakHour ? t("stats.vyberi_stolbets_dlya_detaley") : ""}
                </span>
              )}
            </div>
          </div>

          <div
            className="flex h-36 items-end gap-[3px] px-1 pt-2"
            onMouseLeave={() => setActiveHour(null)}
          >
            {hours.map((h) => {
              const pct =
                h.seconds > 0
                  ? Math.max(8, Math.round((h.seconds / maxHourSec) * 100))
                  : 4;
              const isPeak = peakHour?.hour === h.hour;
              const isSelected = activeHour === h.hour;
              return (
                <button
                  key={h.hour}
                  type="button"
                  aria-label={`${String(h.hour).padStart(2, "0")}:00 — ${formatDurationLong(h.seconds)}`}
                  onMouseEnter={() => setActiveHour(h.hour)}
                  onFocus={() => setActiveHour(h.hour)}
                  onClick={() =>
                    setActiveHour((cur) => (cur === h.hour ? null : h.hour))
                  }
                  className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5 focus:outline-none"
                >
                  <div
                    style={{ height: `${pct}%` }}
                    className={`w-full rounded-t-sm transition-colors ${
                      h.seconds === 0
                        ? isSelected
                          ? "bg-fg/20"
                          : "bg-surface-2/85"
                        : isSelected || (activeHour === null && isPeak)
                          ? "bg-accent"
                          : activeHour !== null
                            ? "bg-accent/45"
                            : "bg-accent/70 group-hover:bg-accent"
                    }`}
                  />
                  <span
                    className={`h-3 whitespace-nowrap font-mono text-[9px] leading-none ${
                      isSelected ? "font-semibold text-fg" : "text-subtle"
                    }`}
                  >
                    {h.hour % 6 === 0 ? String(h.hour).padStart(2, "0") : ""}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* Period-scoped Calendar Heatmap (starts from first active day, no leading empty cells) */}
      <section className="space-y-3 rounded-2xl bg-surface/65 p-4 ring-1 ring-border/45 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-bold text-fg">
              {t("stats.kalendar_aktivnosti")}
            </h2>
            <p className="text-[11px] text-subtle">
              {periodLabel} ·{" "}
              {t("stats.aktivnykh_dney_arg0", { arg0: heatmap.activeDays })}
            </p>
          </div>
          <div className="text-right text-xs tabular-nums">
            {activeCell ? (
              <div>
                <div className="font-semibold text-fg">
                  {activeCell.fullLabel}
                </div>
                <div className="font-mono text-[11px] text-accent">
                  {activeCell.seconds > 0
                    ? `${formatDurationLong(activeCell.seconds)} · ${activeCell.plays} ${t("stats.zapuskov")}`
                    : t("stats.net_dannykh")}
                </div>
              </div>
            ) : (
              <span className="text-[11px] text-subtle">
                {heatmap.weeks.length > 0
                  ? t("stats.vyberi_den_dlya_detaley")
                  : ""}
              </span>
            )}
          </div>
        </div>

        {heatmap.weeks.length === 0 ? (
          <div className="flex h-24 items-center justify-center text-xs text-muted">
            {t("stats.poka_net_dannykh_za_vybrannyy")}
          </div>
        ) : (
          <>
            <div className="flex gap-2.5">
              {/* Weekday labels column */}
              <div className="grid shrink-0 grid-rows-7 gap-1 pt-[26px] text-[10px] font-medium text-subtle">
                <span className="flex h-4 items-center">{t("stats.pn")}</span>
                <span className="h-4" />
                <span className="flex h-4 items-center">{t("stats.sr")}</span>
                <span className="h-4" />
                <span className="flex h-4 items-center">{t("stats.pt")}</span>
                <span className="h-4" />
                <span className="h-4" />
              </div>

              <div
                ref={heatmapScrollRef}
                className="-my-1 min-w-0 flex-1 overflow-x-auto px-1.5 py-2"
                onMouseLeave={() => setActiveCell(null)}
              >
                <div className="inline-block min-w-max">
                  {/* Month labels row */}
                  <div
                    className="relative mb-1.5 h-4 text-[11px] text-subtle"
                    style={{
                      minWidth: `${Math.max(48, heatmap.weeks.length * 20 - 4)}px`,
                    }}
                  >
                    {heatmap.monthLabels.map((m) => (
                      <span
                        key={`${m.weekIndex}-${m.label}`}
                        style={{ left: `${m.weekIndex * 20}px` }}
                        className="absolute top-0 whitespace-nowrap capitalize leading-none"
                      >
                        {m.label}
                      </span>
                    ))}
                  </div>

                  {/* Week columns × 7 rows */}
                  <div className="flex gap-1">
                    {heatmap.weeks.map((week, wIdx) => (
                      <div key={wIdx} className="grid grid-rows-7 gap-1">
                        {week.map((cell) => {
                          if (cell.isHidden) {
                            return (
                              <div
                                key={cell.dayKey}
                                className="h-4 w-4"
                                aria-hidden="true"
                              />
                            );
                          }
                          const isSelected = activeCell?.dayKey === cell.dayKey;
                          return (
                            <button
                              key={cell.dayKey}
                              type="button"
                              aria-label={`${cell.fullLabel}: ${formatDurationLong(cell.seconds)}`}
                              onMouseEnter={() => setActiveCell(cell)}
                              onFocus={() => setActiveCell(cell)}
                              onClick={() =>
                                setActiveCell((cur) =>
                                  cur?.dayKey === cell.dayKey ? null : cell,
                                )
                              }
                              className={`h-4 w-4 rounded-[4px] transition-transform focus:outline-none ${
                                HEATMAP_LEVEL_CLASSES[cell.level]
                              } ${
                                isSelected
                                  ? "scale-125 ring-1 ring-fg"
                                  : "hover:scale-110"
                              }`}
                            />
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-1.5 text-[11px] text-subtle">
              <span>{t("stats.menshe")}</span>
              {([0, 1, 2, 3, 4] as const).map((lvl) => (
                <span
                  key={lvl}
                  className={`h-3.5 w-3.5 rounded-[3px] ${HEATMAP_LEVEL_CLASSES[lvl]}`}
                />
              ))}
              <span>{t("stats.bolshe")}</span>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
