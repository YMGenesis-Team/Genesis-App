import { ArrowsClockwise, PuzzlePiece } from "@phosphor-icons/react";
import { useTranslation } from "react-i18next";
import { addonRuntime } from "../addonRuntime";
import { useAddonStore } from "../addonStore";
import { AddonIcon } from "../icons";
import { AddonIframeView } from "./AddonIframeView";

export function AddonPageView({
  addonId,
  pageId,
}: {
  addonId: string;
  pageId: string;
}) {
  const { t } = useTranslation();
  const page = useAddonStore((s) =>
    s.pages.find((p) => p.addonId === addonId && p.id === pageId),
  );
  const addon = useAddonStore((s) => s.addons.find((a) => a.id === addonId));

  if (!page) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 px-6 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-surface text-muted ring-1 ring-border/45">
          <PuzzlePiece size={24} weight="duotone" />
        </div>
        <div className="text-sm font-semibold text-fg">
          {t("addons.page_not_found", {
            defaultValue: "Addon page is not active",
          })}
        </div>
        <p className="max-w-sm text-xs text-muted">
          {t("addons.page_not_found_desc", {
            defaultValue:
              "This addon may be disabled or did not register the requested page.",
          })}
        </p>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-[calc(100vh-140px)] flex-col">
      <div className="flex items-center justify-between gap-3 border-b border-border/35 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-accent/12 text-accent">
            <AddonIcon name={page.icon} size={17} weight="duotone" />
          </span>
          <div className="min-w-0">
            <h1 className="font-display truncate text-base font-bold text-fg">
              {page.title}
            </h1>
            {addon?.manifest?.name && (
              <div className="truncate text-[11px] text-muted">
                {addon.manifest.name} · v{addon.manifest.version}
              </div>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={() => void addonRuntime.reloadAddon(addonId)}
          title={t("addons.reload", { defaultValue: "Reload addon" })}
          className="inline-flex items-center gap-1.5 rounded-xl bg-surface/80 px-3 py-1.5 text-xs font-medium text-fg/80 ring-1 ring-border/50 transition-colors hover:bg-hover hover:text-fg"
        >
          <ArrowsClockwise size={14} weight="bold" />
          <span>{t("addons.reload_short", { defaultValue: "Reload" })}</span>
        </button>
      </div>
      <div className="min-h-0 flex-1">
        <AddonIframeView
          addonId={addonId}
          file={page.file}
          viewId={`page:${pageId}`}
          className="h-full min-h-[calc(100vh-210px)] w-full"
        />
      </div>
    </div>
  );
}
