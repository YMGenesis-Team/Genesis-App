import { useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { ArrowCounterClockwise } from "@phosphor-icons/react";
import { EQ_FREQUENCIES } from "../../audio/audioEngine";
import { useAppStore } from "../../store/appStore";
import { SettingsSwitch } from "./SettingsPrimitives";
import { useTranslation } from "react-i18next";

const RU_PRESETS: { id: string; labelKey: string; gains: number[] }[] = [
  { id: "flat", labelKey: "settings.rovnyy", gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  {
    id: "bass",
    labelKey: "settings.usilenie_basa",
    gains: [6, 5, 3.5, 1.5, 0, 0, 0, 0.5, 1, 1.5],
  },
  {
    id: "vocal",
    labelKey: "settings.vokal",
    gains: [-2, -1, 0, 2, 4, 4, 2.5, 1, 0, -1],
  },
  {
    id: "electronic",
    labelKey: "settings.elektronika",
    gains: [4.5, 3.5, 1, 0, -1.5, 1, 2.5, 3.5, 4, 4.5],
  },
  {
    id: "rock",
    labelKey: "settings.rok",
    gains: [4, 3, 1.5, -1, -1.5, 0.5, 2.5, 3.5, 3.5, 3],
  },
];

function gainToY(gainDb: number, height: number, padY: number): number {
  const usable = height - padY * 2;
  const norm = (12 - Math.max(-12, Math.min(12, gainDb))) / 24;
  return padY + norm * usable;
}

function buildSmoothCurvePath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;

  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;

    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

export function GraphicEqualizer() {
  const { t } = useTranslation();
  const { eqEnabled, eqBands, setEqEnabled, setEqBand, setEqPreset } =
    useAppStore(
      useShallow((s) => ({
        eqEnabled: s.eqEnabled,
        eqBands: s.eqBands,
        setEqEnabled: s.setEqEnabled,
        setEqBand: s.setEqBand,
        setEqPreset: s.setEqPreset,
      })),
    );
  const [draggingIdx, setDraggingIdx] = useState<number | null>(null);
  const faderRefs = useRef<(HTMLDivElement | null)[]>([]);

  const svgW = 600;
  const svgH = 180;
  const padY = 18;
  const colW = svgW / EQ_FREQUENCIES.length;

  const pts = eqBands.map((gain, i) => ({
    x: colW * i + colW / 2,
    y: gainToY(eqEnabled ? gain : 0, svgH, padY),
  }));

  const curvePath = buildSmoothCurvePath(pts);
  const midY = gainToY(0, svgH, padY);
  const areaPath =
    pts.length > 1
      ? `${curvePath} L ${pts[pts.length - 1].x.toFixed(1)} ${midY.toFixed(1)} L ${pts[0].x.toFixed(1)} ${midY.toFixed(1)} Z`
      : "";

  function updateBandFromPointer(idx: number, clientY: number) {
    const el = faderRefs.current[idx];
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const usable = rect.height - 36;
    const rel = (clientY - (rect.top + 18)) / Math.max(1, usable);
    const clamped = Math.max(0, Math.min(1, rel));
    const db = Math.round((12 - clamped * 24) * 2) / 2;
    setEqBand(idx, db);
  }

  const activePresetId = RU_PRESETS.find((p) =>
    p.gains.every((g, i) => Math.abs(g - eqBands[i]) < 0.05),
  )?.id;

  return (
    <div className="space-y-5">
      {/* Header: Pill Switch + Presets */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <SettingsSwitch
            checked={eqEnabled}
            label={t("settings.vklyuchit_ekvalayzer")}
            onChange={setEqEnabled}
          />
          <span className="text-sm font-semibold text-fg">
            {eqEnabled ? t("settings.ekvalayzer_aktiven") : t("settings.ekvalayzer_vyklyuchen")}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {RU_PRESETS.map((preset) => {
            const active = activePresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  if (!eqEnabled) setEqEnabled(true);
                  setEqPreset(preset.gains);
                }}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                  active
                    ? "bg-accent text-accent-fg"
                    : "bg-fg/[0.06] text-muted ring-1 ring-border/45 hover:bg-fg/10 hover:text-fg"
                }`}
              >
                {t(preset.labelKey)}
              </button>
            );
          })}

          <button
            type="button"
            aria-label={t("settings.sbrosit_polosy_v_0_db")}
            title={t("settings.sbrosit_polosy_v_0_db")}
            onClick={() => setEqPreset(RU_PRESETS[0].gains)}
            className="ml-1 flex h-7 w-7 items-center justify-center rounded-full bg-fg/[0.06] text-muted ring-1 ring-border/45 transition-colors hover:bg-fg/10 hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <ArrowCounterClockwise size={14} weight="bold" />
          </button>
        </div>
      </div>

      {/* Interactive Frequency Curve & Custom 2px Faders */}
      <div
        className={`relative rounded-2xl bg-surface/55 px-4 pb-4 pt-5 ring-1 ring-border/45 transition-opacity ${
          eqEnabled ? "opacity-100" : "opacity-50"
        }`}
      >
        <div className="flex items-stretch gap-2">
          {/* dB Scale */}
          <div className="flex w-10 shrink-0 flex-col justify-between py-[14px] text-right font-mono text-xs tabular-nums text-subtle">
            <span>+12</span>
            <span>0</span>
            <span>−12</span>
          </div>

          {/* Graph + Overlaid Pointer Faders */}
          <div className="relative h-[180px] flex-1">
            {/* SVG Gridlines + Smooth Spline Response Curve */}
            <svg
              aria-hidden="true"
              viewBox={`0 0 ${svgW} ${svgH}`}
              preserveAspectRatio="none"
              className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
            >
              <defs>
                <linearGradient id="eqAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="0%"
                    stopColor="var(--accent)"
                    stopOpacity="0.24"
                  />
                  <stop
                    offset="50%"
                    stopColor="var(--accent)"
                    stopOpacity="0.04"
                  />
                  <stop
                    offset="100%"
                    stopColor="var(--accent)"
                    stopOpacity="0.2"
                  />
                </linearGradient>
              </defs>

              {/* Horizontal dB reference lines */}
              {[12, 6, 0, -6, -12].map((db) => {
                const y = gainToY(db, svgH, padY);
                return (
                  <line
                    key={db}
                    x1={0}
                    y1={y}
                    x2={svgW}
                    y2={y}
                    stroke="var(--border)"
                    strokeWidth={db === 0 ? 1.5 : 1}
                    strokeDasharray={db === 0 ? undefined : "3 4"}
                  />
                );
              })}

              {areaPath && <path d={areaPath} fill="url(#eqAreaGrad)" />}
              {curvePath && (
                <path
                  d={curvePath}
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth={2.25}
                  strokeLinecap="round"
                />
              )}
            </svg>

            {/* 10 Custom Vertical Fader Columns */}
            <div className="relative z-10 grid h-full grid-cols-10">
              {EQ_FREQUENCIES.map((freq, idx) => {
                const gain = eqEnabled ? eqBands[idx] : 0;
                const pctFromTop = ((12 - gain) / 24) * 100;
                const isDragging = draggingIdx === idx;

                return (
                  <div
                    key={freq}
                    ref={(el) => {
                      faderRefs.current[idx] = el;
                    }}
                    role="slider"
                    tabIndex={0}
                    aria-label={t("settings.arg0_gts", { arg0: freq })}
                    aria-valuemin={-12}
                    aria-valuemax={12}
                    aria-valuenow={eqBands[idx]}
                    onDoubleClick={() => setEqBand(idx, 0)}
                    onPointerDown={(e) => {
                      if (!eqEnabled) setEqEnabled(true);
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setDraggingIdx(idx);
                      updateBandFromPointer(idx, e.clientY);
                    }}
                    onPointerMove={(e) => {
                      if (draggingIdx === idx) {
                        updateBandFromPointer(idx, e.clientY);
                      }
                    }}
                    onPointerUp={(e) => {
                      if (draggingIdx === idx) {
                        updateBandFromPointer(idx, e.clientY);
                        setDraggingIdx(null);
                      }
                    }}
                    onPointerCancel={() => setDraggingIdx(null)}
                    className="group relative flex h-full cursor-ns-resize items-center justify-center select-none touch-none py-[18px]"
                  >
                    {/* Sleek 2px vertical stem */}
                    <div className="relative h-full w-[2px] rounded-full bg-fg/12 transition-colors group-hover:bg-fg/25">
                      {/* Draggable control point */}
                      <span
                        style={{ top: `${pctFromTop}%` }}
                        className={`absolute left-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent shadow-md ring-2 ring-bg transition-transform duration-100 ${
                          isDragging
                            ? "scale-125"
                            : "group-hover:scale-125"
                        }`}
                      />
                    </div>

                    {/* Floating dB badge on hover / drag */}
                    <span
                      className={`pointer-events-none absolute -top-1 rounded bg-surface-2 px-1.5 py-0.5 font-mono text-xs tabular-nums text-fg shadow transition-opacity ${
                        isDragging
                          ? "opacity-100"
                          : "opacity-0 group-hover:opacity-100"
                      }`}
                    >
                      {eqBands[idx] > 0 ? `+${eqBands[idx]}` : eqBands[idx]}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Frequency Labels Row */}
        <div className="mt-2 flex items-center gap-2">
          <div className="w-10 shrink-0 text-right font-mono text-xs text-subtle">
            {t("settings.gts")}
          </div>
          <div className="grid flex-1 grid-cols-10 text-center font-mono text-xs text-muted">
            {EQ_FREQUENCIES.map((freq) => (
              <span key={freq}>{freq >= 1000 ? `${freq / 1000}k` : freq}</span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
