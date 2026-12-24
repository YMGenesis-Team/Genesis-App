import { useEffect, useId } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useTranslation } from "react-i18next";
import { Check, X } from "../../icons";
import { isTauriRuntime, type LyricAnnotation } from "../../api/tauriApi";
import { BottomSheet } from "../../components/BottomSheet";
import { useIsMobile } from "../../utils/isMobile";

interface LyricAnnotationModalProps {
  open: boolean;
  annotations: LyricAnnotation[];
  sourceLabel?: string | null;
  onClose: () => void;
}

function getSafeHttpUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

export function LyricAnnotationModal({
  open,
  annotations,
  sourceLabel,
  onClose,
}: LyricAnnotationModalProps) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const headingId = useId();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open || annotations.length === 0) return null;

  const heading = sourceLabel
    ? `${sourceLabel} · ${t("lyrics.annotatsiya", { defaultValue: "Аннотация" })}`
    : t("lyrics.annotatsiya", { defaultValue: "Аннотация" });

  const content = (
    <div className="space-y-3">
      {annotations.map((ann) => {
        const safeUrl = getSafeHttpUrl(ann.url);
        return (
          <div
            key={String(ann.id)}
            className="space-y-3 rounded-2xl bg-surface/75 p-4 ring-1 ring-border/50"
          >
            <blockquote className="border-l-2 border-accent/70 pl-3 text-sm font-medium text-fg whitespace-pre-wrap">
              {ann.fragment}
            </blockquote>

            {(ann.verified || typeof ann.votesTotal === "number") && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {ann.verified && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5 font-medium text-accent ring-1 ring-accent/30">
                    <Check size={12} weight="bold" />
                    {t("lyrics.provereno_ispolnitelem", {
                      defaultValue: "Проверено исполнителем",
                    })}
                  </span>
                )}
                {typeof ann.votesTotal === "number" && (
                  <span className="rounded-full bg-surface-2 px-2 py-0.5 text-muted">
                    {ann.votesTotal >= 0 ? `+${ann.votesTotal}` : ann.votesTotal}
                  </span>
                )}
              </div>
            )}

            <p className="whitespace-pre-wrap text-sm leading-relaxed text-fg/85">
              {ann.body}
            </p>

            {(Boolean(ann.authors?.length) || safeUrl) && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/45 pt-2 text-xs text-muted">
                <div className="flex flex-wrap items-center gap-2">
                  {(ann.authors ?? []).slice(0, 3).map((author, idx) => (
                    <span key={`${author.name}-${idx}`} className="inline-flex items-center gap-1">
                      <span className={author.isVerifiedArtist ? "font-semibold text-accent" : ""}>
                        {author.name}
                      </span>
                      {author.iq ? <span className="opacity-70">({author.iq})</span> : null}
                    </span>
                  ))}
                </div>
                {safeUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      if (isTauriRuntime()) {
                        void openUrl(safeUrl);
                      } else {
                        window.open(safeUrl, "_blank", "noopener,noreferrer");
                      }
                    }}
                    className="font-medium text-accent transition-opacity hover:opacity-80"
                  >
                    {t("lyrics.otkryt_istochnik", { defaultValue: "Открыть" })} ↗
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );

  if (isMobile) {
    return (
      <BottomSheet open={open} onClose={onClose} ariaLabelledBy={headingId}>
        <div className="flex items-center justify-between gap-2 px-4 pb-2 pt-1">
          <h3 id={headingId} className="truncate text-sm font-bold text-fg">
            {heading}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("common.zakryt", { defaultValue: "Закрыть" })}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-muted transition-colors hover:bg-hover hover:text-fg"
          >
            <X size={16} weight="bold" />
          </button>
        </div>
        <div className="max-h-[75vh] overflow-y-auto px-4 pb-6 pt-1">{content}</div>
      </BottomSheet>
    );
  }

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-bg/70 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        className="flex max-h-[82vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-bg/95 shadow-2xl ring-1 ring-border-strong backdrop-blur-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-border/45 px-5 py-3.5">
          <h3 id={headingId} className="truncate text-sm font-bold text-fg">
            {heading}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("common.zakryt", { defaultValue: "Закрыть" })}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-muted transition-colors hover:bg-hover hover:text-fg"
          >
            <X size={16} weight="bold" />
          </button>
        </div>
        <div className="overflow-y-auto p-5">{content}</div>
      </div>
    </div>
  );
}
