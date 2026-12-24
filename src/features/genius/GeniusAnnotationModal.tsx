import { useEffect } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useTranslation } from "react-i18next";
import { Check, X } from "../../icons";
import type { GeniusReferent } from "../../api/tauriApi";
import { BottomSheet } from "../../components/BottomSheet";
import { useIsMobile } from "../../utils/isMobile";
import { formatGeniusCount } from "../../utils/geniusUtils";
import { GeniusBadge } from "./GeniusBadge";

interface GeniusAnnotationModalProps {
  open: boolean;
  referents: GeniusReferent[];
  onClose: () => void;
}

export function GeniusAnnotationModal({
  open,
  referents,
  onClose,
}: GeniusAnnotationModalProps) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open || referents.length === 0) return null;

  const content = (
    <div className="space-y-4">
      {referents.map((ref) => (
        <div
          key={ref.id}
          className="rounded-xl border border-white/10 bg-white/[0.04] p-4 space-y-3"
        >
          <blockquote className="border-l-2 border-[#F5E663]/70 pl-3 text-sm font-medium text-white/95 whitespace-pre-wrap">
            {ref.fragment}
          </blockquote>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {ref.verified && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 px-2 py-0.5 text-emerald-300 font-medium">
                <Check size={12} weight="bold" />
                {t("genius.verified_annotation", {
                  defaultValue: "Проверено исполнителем",
                })}
              </span>
            )}
            <span className="rounded-full bg-white/5 px-2 py-0.5 text-muted">
              {ref.votesTotal >= 0 ? `+${ref.votesTotal}` : ref.votesTotal}{" "}
              {t("genius.votes", { defaultValue: "голосов" })}
            </span>
          </div>

          <p className="text-sm leading-relaxed text-white/85 whitespace-pre-wrap">
            {ref.body}
          </p>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/10">
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
              {ref.authors.slice(0, 3).map((author, idx) => (
                <span key={`${author.name}-${idx}`} className="inline-flex items-center gap-1">
                  {author.avatarUrl && (
                    <img
                      src={author.avatarUrl}
                      alt=""
                      className="h-4 w-4 rounded-full object-cover"
                    />
                  )}
                  <span className={author.isVerifiedArtist ? "text-[#F5E663] font-medium" : ""}>
                    {author.name}
                  </span>
                  {author.iq ? (
                    <span className="text-[10px] opacity-70">
                      ({formatGeniusCount(author.iq)} IQ)
                    </span>
                  ) : null}
                </span>
              ))}
            </div>
            {ref.url && (
              <button
                type="button"
                onClick={() => void openUrl(ref.url)}
                className="text-xs font-medium text-[#F5E663] hover:underline cursor-pointer"
              >
                {t("genius.open_annotation", {
                  defaultValue: "Открыть на Genius",
                })}{" "}
                ↗
              </button>
            )}
          </div>
        </div>
      ))}
    </div>
  );

  if (isMobile) {
    return (
      <BottomSheet open={open} onClose={onClose}>
        <div className="flex items-center justify-between gap-2 px-4 pb-2 pt-1">
          <div className="flex items-center gap-2">
            <GeniusBadge compact />
            <h3 className="text-sm font-semibold text-white">
              {t("genius.annotation_title", { defaultValue: "Аннотация Genius" })}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("common.zakryt", { defaultValue: "Закрыть" })}
            className="rounded-lg p-1.5 text-muted hover:bg-white/10 hover:text-white"
          >
            <X size={16} />
          </button>
        </div>
        <div className="px-4 pb-6 pt-1 max-h-[75vh] overflow-y-auto">
          {content}
        </div>
      </BottomSheet>
    );
  }

  return (
    <div
      className="fixed inset-0 z-[140] flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-white/15 bg-[#121216]/95 shadow-2xl overflow-hidden flex flex-col max-h-[82vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <GeniusBadge />
            <h3 className="text-sm font-semibold text-white">
              {t("genius.annotation_title", { defaultValue: "Аннотация Genius" })}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("common.zakryt", { defaultValue: "Закрыть" })}
            className="rounded-lg p-1.5 text-muted hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>
        <div className="overflow-y-auto p-5">{content}</div>
      </div>
    </div>
  );
}
