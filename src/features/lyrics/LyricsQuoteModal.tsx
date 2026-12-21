import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  Copy,
  DownloadSimple,
  Quotes,
  ShareNetwork,
  X,
} from "@phosphor-icons/react";
import { useTranslation } from "react-i18next";
import { extractCoverPalette, type CoverPalette } from "../../utils/coverPalette";
import {
  canCopyPngToClipboard,
  canNativeSharePng,
  exportPngCard,
  type ShareCardAspect,
} from "../../utils/shareImage";
import { renderQuoteCardCanvas, type QuoteCardTheme } from "./quoteCanvas";

interface LyricsQuoteModalProps {
  open: boolean;
  onClose: () => void;
  lines: string[];
  initialActiveIndex: number;
  trackTitle: string;
  trackArtist: string;
  coverUrl: string | null;
}

const MAX_SELECTED_LINES = 6;

const THEMES: { id: QuoteCardTheme; labelKey: string; defaultLabel: string }[] = [
  { id: "cover", labelKey: "quote.theme_cover", defaultLabel: "Обложка" },
  { id: "obsidian", labelKey: "quote.theme_obsidian", defaultLabel: "Обсидиан" },
  { id: "light", labelKey: "quote.theme_light", defaultLabel: "Светлая" },
  { id: "neon", labelKey: "quote.theme_neon", defaultLabel: "Неон" },
];

export function LyricsQuoteModal({
  open,
  onClose,
  lines,
  initialActiveIndex,
  trackTitle,
  trackArtist,
  coverUrl,
}: LyricsQuoteModalProps) {
  const { t } = useTranslation();
  const [selectedIndices, setSelectedIndices] = useState<number[]>([]);
  const [aspect, setAspect] = useState<ShareCardAspect>("square");
  const [theme, setTheme] = useState<QuoteCardTheme>("cover");
  const [palette, setPalette] = useState<CoverPalette | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [rendering, setRendering] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const statusTimerRef = useRef<number | null>(null);

  // Initialize selection around current active lyric line
  useEffect(() => {
    if (!open) return;
    if (lines.length === 0) {
      setSelectedIndices([]);
      return;
    }
    const base =
      initialActiveIndex >= 0 && initialActiveIndex < lines.length
        ? initialActiveIndex
        : 0;
    const count = Math.min(3, lines.length - base);
    const start = count < 2 && base > 0 ? Math.max(0, lines.length - Math.min(3, lines.length)) : base;
    const picked: number[] = [];
    for (let i = start; i < lines.length && picked.length < 3; i++) {
      picked.push(i);
    }
    setSelectedIndices(picked);
    setStatus(null);
  }, [open, lines, initialActiveIndex]);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    void extractCoverPalette(coverUrl).then((p) => {
      if (alive) setPalette(p);
    });
    return () => {
      alive = false;
    };
  }, [open, coverUrl]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  useEffect(() => {
    return () => {
      if (statusTimerRef.current !== null) {
        window.clearTimeout(statusTimerRef.current);
      }
    };
  }, []);

  const showStatus = useCallback((msg: string) => {
    setStatus(msg);
    if (statusTimerRef.current !== null) {
      window.clearTimeout(statusTimerRef.current);
    }
    statusTimerRef.current = window.setTimeout(() => {
      statusTimerRef.current = null;
      setStatus(null);
    }, 2800);
  }, []);

  const selectedLines = useMemo(
    () =>
      selectedIndices
        .slice()
        .sort((a, b) => a - b)
        .map((i) => lines[i])
        .filter((s): s is string => Boolean(s)),
    [selectedIndices, lines],
  );

  // Debounced live canvas preview render
  useEffect(() => {
    if (!open || selectedLines.length === 0) {
      setPreviewUrl(null);
      return;
    }
    let alive = true;
    const timer = window.setTimeout(() => {
      setRendering(true);
      void renderQuoteCardCanvas({
        lines: selectedLines,
        title: trackTitle,
        artist: trackArtist,
        coverUrl,
        aspect,
        theme,
        palette,
        watermark: t("quote.watermark", { defaultValue: "Genesis" }),
      })
        .then((canvas) => {
          if (!alive) return;
          canvasRef.current = canvas;
          try {
            setPreviewUrl(canvas.toDataURL("image/png"));
          } catch {
            setPreviewUrl(null);
          }
        })
        .finally(() => {
          if (alive) setRendering(false);
        });
    }, 100);

    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [open, selectedLines, trackTitle, trackArtist, coverUrl, aspect, theme, palette, t]);

  const toggleLine = (idx: number) => {
    setSelectedIndices((prev) => {
      if (prev.includes(idx)) {
        return prev.filter((i) => i !== idx);
      }
      if (prev.length >= MAX_SELECTED_LINES) return prev;
      return [...prev, idx].sort((a, b) => a - b);
    });
  };

  const handleExport = useCallback(
    async (mode: "download" | "copy" | "share") => {
      const canvas = canvasRef.current;
      if (!canvas || selectedLines.length === 0) return;
      const fileName = `genesis-quote-${trackTitle}-${aspect}.png`;
      const result = await exportPngCard(canvas, fileName, mode, `${trackTitle} — ${trackArtist}`);
      if (result.ok) {
        if (result.kind === "saved") {
          showStatus(t("quote.status_saved", { defaultValue: "PNG сохранён" }));
        } else if (result.kind === "copied") {
          showStatus(t("quote.status_copied", { defaultValue: "Скопировано в буфер" }));
        } else {
          showStatus(t("quote.status_shared", { defaultValue: "Открыто меню отправки" }));
        }
      } else {
        showStatus(t("quote.status_failed", { defaultValue: "Не удалось экспортировать PNG" }));
      }
    },
    [aspect, selectedLines.length, showStatus, t, trackArtist, trackTitle],
  );

  if (!open) return null;

  const showCopy = canCopyPngToClipboard();
  const showShare = canNativeSharePng();

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t("quote.title", { defaultValue: "Карточка-цитата" })}
      className="fixed inset-0 z-[120] flex items-end justify-center bg-black/75 backdrop-blur-md sm:items-center sm:p-5"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}
        className="flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-3xl bg-bg/98 text-fg shadow-2xl ring-1 ring-border/60 sm:max-w-4xl sm:rounded-3xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-border/50 px-5 py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent">
              <Quotes size={18} weight="fill" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate font-display text-base font-bold text-fg">
                {t("quote.title", { defaultValue: "Карточка-цитата" })}
              </h2>
              <p className="truncate text-xs text-muted">
                {trackTitle} · {trackArtist}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("quote.close", { defaultValue: "Закрыть" })}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-2 text-muted transition-colors hover:bg-hover hover:text-fg"
          >
            <X size={16} weight="bold" />
          </button>
        </div>

        {/* Body */}
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-y-auto p-4 sm:p-5 lg:grid-cols-2 lg:gap-6">
          {/* Preview column */}
          <div className="flex flex-col items-center gap-3.5">
            <div
              className={`relative flex w-full max-w-[340px] items-center justify-center overflow-hidden rounded-2xl bg-surface shadow-xl ring-1 ring-border/50 ${
                aspect === "story" ? "aspect-[9/16] max-h-[42vh] lg:max-h-[54vh]" : "aspect-square max-h-[40vh] lg:max-h-[50vh]"
              }`}
            >
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt={trackTitle}
                  className={`h-full w-full object-contain transition-opacity ${
                    rendering ? "opacity-65" : "opacity-100"
                  }`}
                />
              ) : (
                <div className="px-6 text-center text-xs text-muted">
                  {selectedLines.length === 0
                    ? t("quote.pick_hint", { defaultValue: "Выбери хотя бы одну строку текста" })
                    : t("quote.generating", { defaultValue: "Создаём карточку..." })}
                </div>
              )}
            </div>

            {/* Aspect & theme pickers */}
            <div className="flex flex-wrap items-center justify-center gap-2">
              <div className="flex items-center gap-1 rounded-full bg-surface-2 p-1 ring-1 ring-border/40">
                {(["square", "story"] as ShareCardAspect[]).map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => setAspect(a)}
                    className={`rounded-full px-3 py-1 text-xs font-bold transition-colors ${
                      aspect === a
                        ? "bg-accent text-accent-fg"
                        : "text-muted hover:text-fg"
                    }`}
                  >
                    {a === "square" ? "1:1" : "9:16"}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1 rounded-full bg-surface-2 p-1 ring-1 ring-border/40">
                {THEMES.map((th) => (
                  <button
                    key={th.id}
                    type="button"
                    onClick={() => setTheme(th.id)}
                    className={`rounded-full px-2.5 py-1 text-xs font-semibold transition-colors ${
                      theme === th.id
                        ? "bg-fg text-bg"
                        : "text-muted hover:text-fg"
                    }`}
                  >
                    {t(th.labelKey, { defaultValue: th.defaultLabel })}
                  </button>
                ))}
              </div>
            </div>

            {/* Export buttons */}
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                disabled={!previewUrl || rendering || selectedLines.length === 0}
                onClick={() => void handleExport("download")}
                className="inline-flex items-center gap-1.5 rounded-full bg-accent px-4 py-2 text-xs font-bold text-accent-fg transition-opacity hover:opacity-90 disabled:opacity-45"
              >
                <DownloadSimple size={15} weight="bold" />
                {t("quote.save_png", { defaultValue: "Сохранить PNG" })}
              </button>
              {showCopy && (
                <button
                  type="button"
                  disabled={!previewUrl || rendering || selectedLines.length === 0}
                  onClick={() => void handleExport("copy")}
                  className="inline-flex items-center gap-1.5 rounded-full bg-surface-2 px-4 py-2 text-xs font-semibold text-fg ring-1 ring-border/50 transition-colors hover:bg-hover disabled:opacity-45"
                >
                  <Copy size={15} weight="bold" />
                  {t("quote.copy", { defaultValue: "Копировать" })}
                </button>
              )}
              {showShare && (
                <button
                  type="button"
                  disabled={!previewUrl || rendering || selectedLines.length === 0}
                  onClick={() => void handleExport("share")}
                  className="inline-flex items-center gap-1.5 rounded-full bg-surface-2 px-4 py-2 text-xs font-semibold text-fg ring-1 ring-border/50 transition-colors hover:bg-hover disabled:opacity-45"
                >
                  <ShareNetwork size={15} weight="bold" />
                  {t("quote.share", { defaultValue: "Поделиться" })}
                </button>
              )}
            </div>

            {status && (
              <div className="rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-400 ring-1 ring-emerald-500/30">
                {status}
              </div>
            )}
          </div>

          {/* Line selector column */}
          <div className="flex min-h-0 flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-muted">
                {t("quote.select_lines", { defaultValue: "Выбери строки" })}
              </span>
              <span className="rounded-full bg-surface-2 px-2.5 py-0.5 text-[11px] font-bold text-fg">
                {selectedIndices.length} / {MAX_SELECTED_LINES}
              </span>
            </div>

            <div className="flex-1 space-y-1.5 overflow-y-auto pr-1 [scrollbar-width:thin] max-h-[34vh] lg:max-h-[56vh]">
              {lines.map((line, i) => {
                const isSelected = selectedIndices.includes(i);
                const disabled = !isSelected && selectedIndices.length >= MAX_SELECTED_LINES;
                return (
                  <button
                    key={`${i}-${line.slice(0, 12)}`}
                    type="button"
                    disabled={disabled}
                    onClick={() => toggleLine(i)}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm transition-colors ${
                      isSelected
                        ? "bg-accent/18 font-semibold text-fg ring-1 ring-accent/45"
                        : "bg-surface/65 text-fg/80 hover:bg-hover disabled:opacity-40"
                    }`}
                  >
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                        isSelected
                          ? "border-accent bg-accent text-accent-fg"
                          : "border-border/70 bg-transparent"
                      }`}
                    >
                      {isSelected && <Check size={12} weight="bold" />}
                    </span>
                    <span className="min-w-0 flex-1 break-words">{line}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
