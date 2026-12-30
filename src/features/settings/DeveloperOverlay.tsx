import { useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { ArrowClockwise, Check, Copy, X } from "../../icons";
import { useAppStore } from "../../store/appStore";
import {
  DEFAULT_DEVELOPER_CONFIG,
  parseDeveloperConfig,
  serializeDeveloperConfig,
  type DeveloperConfig,
} from "../../utils/developerConfig";
import {
  AUDIO_REACTIVE_FIELDS,
  COVER_PALETTE_FIELDS,
  COVER_SHADER_FIELDS,
  LIQUID_CHROME_FIELDS,
  LYRICS_COLOR_FIELDS,
  LYRICS_FIELDS,
  PROGRESS_WAVE_FIELDS,
  WAVE_ORB_FIELDS,
  type SliderFieldDef,
} from "./sections/DeveloperSection";

type DevOverlayTab = keyof DeveloperConfig | "json";

const TABS: { id: DevOverlayTab; label: string }[] = [
  { id: "liquidChrome", label: "Хром" },
  { id: "coverShader", label: "Шейдер" },
  { id: "waveOrb", label: "Орб" },
  { id: "audioReactive", label: "Аудио" },
  { id: "progressWave", label: "Волна" },
  { id: "coverPalette", label: "Обложка" },
  { id: "lyrics", label: "Лирики" },
  { id: "json", label: "JSON" },
];

const SECTION_FIELDS: {
  [K in Exclude<keyof DeveloperConfig, "lyrics">]: SliderFieldDef<K>[];
} = {
  liquidChrome: LIQUID_CHROME_FIELDS,
  coverShader: COVER_SHADER_FIELDS,
  waveOrb: WAVE_ORB_FIELDS,
  audioReactive: AUDIO_REACTIVE_FIELDS,
  progressWave: PROGRESS_WAVE_FIELDS,
  coverPalette: COVER_PALETTE_FIELDS,
};

function clampPos(x: number, y: number, width: number) {
  const maxX = Math.max(8, window.innerWidth - Math.min(width, window.innerWidth - 16) - 8);
  const maxY = Math.max(8, window.innerHeight - 48);
  return {
    x: Math.min(Math.max(8, x), maxX),
    y: Math.min(Math.max(8, y), maxY),
  };
}

export function DeveloperOverlay() {
  const {
    developerMode,
    developerConfig,
    setDeveloperConfig,
    patchDeveloperConfig,
    resetDeveloperConfig,
  } = useAppStore(
    useShallow((s) => ({
      developerMode: s.developerMode,
      developerConfig: s.developerConfig,
      setDeveloperConfig: s.setDeveloperConfig,
      patchDeveloperConfig: s.patchDeveloperConfig,
      resetDeveloperConfig: s.resetDeveloperConfig,
    })),
  );

  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [activeTab, setActiveTab] = useState<DevOverlayTab>("liquidChrome");
  const [pos, setPos] = useState(() =>
    clampPos(
      typeof window !== "undefined" ? window.innerWidth - 374 : 24,
      68,
      350,
    ),
  );
  const [jsonText, setJsonText] = useState(() =>
    serializeDeveloperConfig(developerConfig),
  );
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [applied, setApplied] = useState(false);
  const dragRef = useRef<{
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  useEffect(() => {
    setJsonText(serializeDeveloperConfig(developerConfig));
  }, [developerConfig]);

  useEffect(() => {
    if (!developerMode) {
      setOpen(false);
    }
  }, [developerMode]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!developerMode) return;
      const isF9 = e.key === "F9";
      const isCtrlAltD =
        e.ctrlKey &&
        e.altKey &&
        (e.code === "KeyD" || e.key.toLowerCase() === "d");
      if (!isF9 && !isCtrlAltD) return;
      e.preventDefault();
      setOpen((prev) => !prev);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [developerMode]);

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      setPos(
        clampPos(
          drag.originX + (e.clientX - drag.startX),
          drag.originY + (e.clientY - drag.startY),
          350,
        ),
      );
    };
    const onPointerUp = () => {
      dragRef.current = null;
    };
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
    };
  }, []);

  if (!developerMode || !open) return null;

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(serializeDeveloperConfig(developerConfig));
      setCopied(true);
      setJsonError(null);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setJsonError("Не удалось скопировать в буфер обмена");
    }
  }

  async function handlePaste() {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        setJsonError("Буфер обмена пуст");
        return;
      }
      setJsonText(text);
      const parsed = parseDeveloperConfig(text);
      if (!parsed.ok) {
        setJsonError(parsed.error);
        return;
      }
      setDeveloperConfig(parsed.config);
      setJsonError(null);
      setApplied(true);
      window.setTimeout(() => setApplied(false), 1600);
    } catch {
      setJsonError("Нет доступа к буферу — вставьте JSON вручную");
    }
  }

  function handleApplyJson() {
    const parsed = parseDeveloperConfig(jsonText);
    if (!parsed.ok) {
      setJsonError(parsed.error);
      return;
    }
    setDeveloperConfig(parsed.config);
    setJsonError(null);
    setApplied(true);
    window.setTimeout(() => setApplied(false), 1600);
  }

  function renderFields<K extends Exclude<keyof DeveloperConfig, "lyrics">>(section: K) {
    const fields = SECTION_FIELDS[section];
    const values = developerConfig[section];
    const defaults = DEFAULT_DEVELOPER_CONFIG[section];
    return (
      <div className="space-y-2.5 p-3">
        <div className="flex items-center justify-end">
          <button
            type="button"
            onClick={() => resetDeveloperConfig(section)}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-fg/65 transition-colors hover:bg-hover hover:text-fg"
          >
            <ArrowClockwise size={12} weight="bold" />
            <span>Сбросить</span>
          </button>
        </div>

        {fields.map((field) => {
          const val = Number(values[field.key]);
          const defVal = Number(defaults[field.key]);
          const isModified = Math.abs(val - defVal) > 1e-6;
          return (
            <div key={`${section}.${field.key}`} className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="inline-flex min-w-0 items-center gap-1.5 truncate font-medium text-fg/90">
                  <span className="truncate">{field.label}</span>
                  {isModified && (
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                  )}
                </span>
                <input
                  type="number"
                  min={field.min}
                  max={field.max}
                  step={field.step}
                  value={Number(val.toFixed(3))}
                  aria-label={field.label}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    if (Number.isFinite(next)) {
                      patchDeveloperConfig(section, {
                        [field.key]: next,
                      } as Partial<DeveloperConfig[K]>);
                    }
                  }}
                  className="w-[62px] shrink-0 rounded-md bg-bg/80 px-1.5 py-0.5 text-right font-mono text-[11px] text-fg ring-1 ring-border/45 focus:outline-none focus:ring-accent"
                />
              </div>
              <input
                type="range"
                min={field.min}
                max={field.max}
                step={field.step}
                value={val}
                aria-label={`${field.label} slider`}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  if (Number.isFinite(next)) {
                    patchDeveloperConfig(section, {
                      [field.key]: next,
                    } as Partial<DeveloperConfig[K]>);
                  }
                }}
                className="h-1.5 w-full cursor-pointer accent-accent"
              />
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div
      style={{ left: pos.x, top: pos.y }}
      className="fixed z-[95] w-[350px] max-w-[calc(100vw-24px)] overflow-hidden rounded-2xl border border-white/15 bg-surface/85 shadow-2xl backdrop-blur-xl"
    >
      <div
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest("button")) return;
          dragRef.current = {
            startX: e.clientX,
            startY: e.clientY,
            originX: pos.x,
            originY: pos.y,
          };
        }}
        className="flex cursor-grab select-none items-center justify-between gap-2 border-b border-white/10 px-3 py-2 active:cursor-grabbing"
      >
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-fg">Dev · Шейдеры</span>
          <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-fg/75">
            F9
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            title={collapsed ? "Развернуть" : "Свернуть"}
            aria-label={collapsed ? "Развернуть" : "Свернуть"}
            className="flex h-6 w-6 items-center justify-center rounded-lg text-xs font-bold text-fg/75 transition-colors hover:bg-white/10 hover:text-fg"
          >
            {collapsed ? "+" : "−"}
          </button>
          <button
            type="button"
            onClick={() => setOpen(false)}
            title="Закрыть (F9 / Ctrl+Alt+D)"
            aria-label="Закрыть"
            className="flex h-6 w-6 items-center justify-center rounded-lg text-fg/75 transition-colors hover:bg-white/10 hover:text-fg"
          >
            <X size={13} weight="bold" />
          </button>
        </div>
      </div>

      {!collapsed && (
        <>
          <div className="flex flex-wrap items-center gap-1 border-b border-white/10 px-2 py-1.5">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition-colors ${
                  activeTab === tab.id
                    ? "bg-accent text-accent-fg"
                    : "text-fg/70 hover:bg-white/10 hover:text-fg"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="max-h-[62vh] overflow-y-auto">
            {activeTab === "json" ? (
              <div className="space-y-2.5 p-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleCopy()}
                    className="inline-flex items-center gap-1 rounded-lg bg-accent px-2.5 py-1 text-[11px] font-semibold text-accent-fg"
                  >
                    {copied ? <Check size={12} weight="bold" /> : <Copy size={12} weight="bold" />}
                    <span>{copied ? "Скопировано" : "Копировать"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handlePaste()}
                    className="rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-fg hover:bg-white/15"
                  >
                    Вставить
                  </button>
                  <button
                    type="button"
                    onClick={handleApplyJson}
                    className="inline-flex items-center gap-1 rounded-lg bg-bg/70 px-2.5 py-1 text-[11px] font-semibold text-fg/90 ring-1 ring-border/45 hover:bg-hover"
                  >
                    {applied && <Check size={12} weight="bold" className="text-accent" />}
                    <span>{applied ? "OK" : "Применить"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      resetDeveloperConfig();
                      setJsonError(null);
                    }}
                    className="ml-auto inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-fg/65 hover:bg-white/10 hover:text-fg"
                  >
                    <ArrowClockwise size={12} weight="bold" />
                    <span>Сброс</span>
                  </button>
                </div>

                <textarea
                  value={jsonText}
                  onChange={(e) => {
                    setJsonText(e.target.value);
                    setJsonError(null);
                  }}
                  spellCheck={false}
                  rows={12}
                  aria-label="JSON конфиг"
                  className="w-full rounded-xl bg-bg/80 p-2.5 font-mono text-[10.5px] leading-relaxed text-fg/90 ring-1 ring-border/45 focus:outline-none focus:ring-accent"
                />

                {jsonError && (
                  <div className="rounded-lg border border-red-400/35 bg-red-500/10 px-2.5 py-1.5 text-[11px] text-red-200">
                    {jsonError}
                  </div>
                )}
              </div>
            ) : activeTab === "lyrics" ? (
              <div className="space-y-2.5 p-3">
                <div className="flex items-center justify-end">
                  <button
                    type="button"
                    onClick={() => resetDeveloperConfig("lyrics")}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-fg/65 transition-colors hover:bg-hover hover:text-fg"
                  >
                    <ArrowClockwise size={12} weight="bold" />
                    <span>Сбросить</span>
                  </button>
                </div>
                {LYRICS_COLOR_FIELDS.map((field) => {
                  const val = developerConfig.lyrics[field.key];
                  return (
                    <div key={`lyrics.${field.key}`} className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="truncate font-medium text-fg/90">{field.label}</span>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="color"
                          value={val || field.fallbackHex}
                          aria-label={field.label}
                          onChange={(e) =>
                            patchDeveloperConfig("lyrics", {
                              [field.key]: e.target.value,
                            })
                          }
                          className="h-6 w-8 cursor-pointer rounded border-0 bg-transparent p-0"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            patchDeveloperConfig("lyrics", {
                              [field.key]: "",
                            })
                          }
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            !val
                              ? "bg-accent/25 text-accent"
                              : "bg-bg/80 text-fg/70 ring-1 ring-border/45"
                          }`}
                        >
                          Авто
                        </button>
                      </div>
                    </div>
                  );
                })}
                {LYRICS_FIELDS.map((field) => {
                  const val = Number(developerConfig.lyrics[field.key]);
                  const defVal = Number(DEFAULT_DEVELOPER_CONFIG.lyrics[field.key]);
                  const isModified = Math.abs(val - defVal) > 1e-6;
                  return (
                    <div key={`lyrics.${field.key}`} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="inline-flex min-w-0 items-center gap-1.5 truncate font-medium text-fg/90">
                          <span className="truncate">{field.label}</span>
                          {isModified && (
                            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                          )}
                        </span>
                        <input
                          type="number"
                          min={field.min}
                          max={field.max}
                          step={field.step}
                          value={Number(val.toFixed(3))}
                          aria-label={field.label}
                          onChange={(e) => {
                            const next = Number(e.target.value);
                            if (Number.isFinite(next)) {
                              patchDeveloperConfig("lyrics", {
                                [field.key]: next,
                              });
                            }
                          }}
                          className="w-[62px] shrink-0 rounded-md bg-bg/80 px-1.5 py-0.5 text-right font-mono text-[11px] text-fg ring-1 ring-border/45 focus:outline-none focus:ring-accent"
                        />
                      </div>
                      <input
                        type="range"
                        min={field.min}
                        max={field.max}
                        step={field.step}
                        value={val}
                        aria-label={`${field.label} slider`}
                        onChange={(e) => {
                          const next = Number(e.target.value);
                          if (Number.isFinite(next)) {
                            patchDeveloperConfig("lyrics", {
                              [field.key]: next,
                            });
                          }
                        }}
                        className="h-1.5 w-full cursor-pointer accent-accent"
                      />
                    </div>
                  );
                })}
              </div>
            ) : (
              renderFields(activeTab)
            )}
          </div>
        </>
      )}
    </div>
  );
}
