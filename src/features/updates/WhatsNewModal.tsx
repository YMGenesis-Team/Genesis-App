import { Fragment, useEffect, type ReactNode } from "react";
import { useShallow } from "zustand/react/shallow";
import { ArrowSquareOut, DownloadSimple, Sparkle, X } from "@phosphor-icons/react";
import { useAppStore } from "../../store/appStore";
import { openYandexMusicUrl } from "../../utils/yandexLinks";
import { useTranslation } from "react-i18next";

function renderInlineMarkdown(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const tokenRe = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      nodes.push(
        <strong key={`b-${idx++}`} className="font-semibold text-fg">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(
        <code
          key={`c-${idx++}`}
          className="rounded-md bg-fg/[0.08] px-1.5 py-0.5 font-mono text-[11px] text-accent"
        >
          {token.slice(1, -1)}
        </code>,
      );
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes.map((node, i) => <Fragment key={i}>{node}</Fragment>);
}

function ReleaseNotesMarkdown({ markdown }: { markdown: string }) {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let listItems: Array<{ text: string; nested: boolean }> = [];
  let keyCounter = 0;

  const flushList = () => {
    if (listItems.length === 0) return;
    const items = listItems;
    listItems = [];
    blocks.push(
      <ul
        key={`ul-${keyCounter++}`}
        className="space-y-1.5 pl-4 text-xs leading-relaxed text-fg/85"
      >
        {items.map((item, idx) => (
          <li
            key={idx}
            className={
              item.nested
                ? "relative ml-4 pl-1.5 before:absolute before:-left-3 before:top-[0.6em] before:h-1 before:w-1 before:rounded-full before:bg-fg/45"
                : "relative pl-1.5 before:absolute before:-left-3 before:top-[0.55em] before:h-1.5 before:w-1.5 before:rounded-full before:bg-accent/80"
            }
          >
            {renderInlineMarkdown(item.text)}
          </li>
        ))}
      </ul>,
    );
  };

  for (const rawLine of lines) {
    const isIndented = rawLine.startsWith("  ") || rawLine.startsWith("\t");
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushList();
      continue;
    }

    if (trimmed.startsWith("### ")) {
      flushList();
      blocks.push(
        <h3
          key={`h3-${keyCounter++}`}
          className="pt-2 text-xs font-bold uppercase tracking-wider text-accent"
        >
          {renderInlineMarkdown(trimmed.slice(4))}
        </h3>,
      );
      continue;
    }

    if (trimmed.startsWith("## ")) {
      flushList();
      blocks.push(
        <h2
          key={`h2-${keyCounter++}`}
          className="pt-2 font-display text-sm font-bold text-fg"
        >
          {renderInlineMarkdown(trimmed.slice(3))}
        </h2>,
      );
      continue;
    }

    if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
      listItems.push({ text: trimmed.slice(2).trim(), nested: isIndented });
      continue;
    }

    flushList();
    blocks.push(
      <p
        key={`p-${keyCounter++}`}
        className="text-xs leading-relaxed text-fg/80 [text-wrap:pretty]"
      >
        {renderInlineMarkdown(trimmed)}
      </p>,
    );
  }

  flushList();

  return <div className="space-y-2.5">{blocks}</div>;
}

export function WhatsNewModal() {
  const { t } = useTranslation();
  const {
    whatsNewModal,
    updateState,
    closeWhatsNew,
    checkForUpdates,
    installDownloadedUpdate,
  } = useAppStore(
    useShallow((s) => ({
      whatsNewModal: s.whatsNewModal,
      updateState: s.updateState,
      closeWhatsNew: s.closeWhatsNew,
      checkForUpdates: s.checkForUpdates,
      installDownloadedUpdate: s.installDownloadedUpdate,
    })),
  );

  useEffect(() => {
    if (!whatsNewModal?.open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeWhatsNew();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [whatsNewModal?.open, closeWhatsNew]);

  if (!whatsNewModal?.open) return null;

  const isAvailableMode = whatsNewModal.mode === "available";
  const isReadyToInstall =
    isAvailableMode &&
    updateState?.status === "ready" &&
    updateState.latestVersion === whatsNewModal.version;
  const isAvailableToDownload =
    isAvailableMode &&
    updateState?.status === "available" &&
    updateState.latestVersion === whatsNewModal.version;
  const isMobile =
    typeof window !== "undefined" && window.innerWidth < 768;
  const hasRange = Boolean(
    whatsNewModal.fromVersion &&
      whatsNewModal.fromVersion !== whatsNewModal.version,
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        aria-label={t("updates.zakryt_okno_izmeneniy")}
        onClick={closeWhatsNew}
        className="absolute inset-0 bg-bg/60 backdrop-blur-xs"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("updates.chto_novogo")}
        className="relative z-10 flex max-h-[82vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-border/60 bg-surface/95 shadow-2xl backdrop-blur-xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-border/50 px-6 py-5">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-accent/15 text-accent ring-1 ring-accent/25">
              {isAvailableMode ? (
                <DownloadSimple size={20} weight="duotone" />
              ) : (
                <Sparkle size={20} weight="duotone" />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-lg font-bold text-fg">
                {isAvailableMode ? t("updates.dostupno_obnovlenie") : t("updates.chto_novogo_v_genesis")}
              </h2>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted">
                <span className="break-words rounded-md bg-accent/15 px-2 py-0.5 font-mono text-[11px] font-bold text-accent">
                  {hasRange
                    ? `v${whatsNewModal.fromVersion} \u2192 v${whatsNewModal.version}`
                    : `v${whatsNewModal.version}`}
                </span>
                {isAvailableMode ? (
                  <span>{t("updates.spisok_izmeneniy_novoy_versii")}</span>
                ) : !hasRange ? (
                  <span>{t("updates.ustanovlennaya_versiya")}</span>
                ) : null}
              </div>
            </div>
          </div>

          <button
            type="button"
            aria-label={t("updates.zakryt")}
            onClick={closeWhatsNew}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-hover hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <X size={16} weight="bold" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          {whatsNewModal.notes.trim() ? (
            <ReleaseNotesMarkdown markdown={whatsNewModal.notes} />
          ) : (
            <p className="text-xs leading-relaxed text-muted">
              {t("updates.opisanie_izmeneniy_dlya_etoy_versii")}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/50 bg-bg/30 px-6 py-4">
          {whatsNewModal.releaseUrl ? (
            <button
              type="button"
              onClick={() => void openYandexMusicUrl(whatsNewModal.releaseUrl!)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted transition-colors hover:text-fg"
            >
              <ArrowSquareOut size={14} weight="bold" />
              {t("updates.otkryt_na_github")}
            </button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            {isReadyToInstall ? (
              <>
                <button
                  type="button"
                  onClick={closeWhatsNew}
                  className="rounded-full bg-fg/[0.08] px-4 py-2 text-xs font-semibold text-fg transition-colors hover:bg-fg/[0.14]"
                >
                  {t("updates.pozzhe")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    closeWhatsNew();
                    void installDownloadedUpdate(true);
                  }}
                  className="rounded-full bg-accent px-4 py-2 text-xs font-bold text-accent-fg transition-transform hover:scale-[1.02] active:scale-[0.98]"
                >
                  {isMobile ? t("updates.ustanovit") : t("updates.perezapustit_i_obnovit")}
                </button>
              </>
            ) : isAvailableToDownload ? (
              <>
                <button
                  type="button"
                  onClick={closeWhatsNew}
                  className="rounded-full bg-fg/[0.08] px-4 py-2 text-xs font-semibold text-fg transition-colors hover:bg-fg/[0.14]"
                >
                  {t("updates.zakryt")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    closeWhatsNew();
                    void checkForUpdates(true);
                  }}
                  className="rounded-full bg-accent px-4 py-2 text-xs font-bold text-accent-fg transition-transform hover:scale-[1.02] active:scale-[0.98]"
                >
                  {t("updates.skachat")}
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={closeWhatsNew}
                className="rounded-full bg-accent px-5 py-2 text-xs font-bold text-accent-fg transition-transform hover:scale-[1.02] active:scale-[0.98]"
              >
                {t("updates.ponyatno")}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
