import { useEffect, useState } from "react";
import { Check, Copy, Database, Trash, X } from "@phosphor-icons/react";
import { useTranslation } from "react-i18next";
import { tauriApi } from "../../api/tauriApi";
import { addonRuntime } from "../addonRuntime";
import type { InstalledAddon } from "../types";

const MAX_STORAGE_KB = 2048;

export function AddonStorageModal({
  addon,
  onClose,
}: {
  addon: InstalledAddon;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [rawJson, setRawJson] = useState("{}");
  const [formatted, setFormatted] = useState("{}");
  const [byteSize, setByteSize] = useState(0);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  const loadStorage = async () => {
    setLoading(true);
    try {
      const raw = await tauriApi.addonStorageGet(addon.id);
      const safeRaw = raw || "{}";
      setRawJson(safeRaw);
      setByteSize(new Blob([safeRaw]).size);
      try {
        setFormatted(JSON.stringify(JSON.parse(safeRaw), null, 2));
      } catch {
        setFormatted(safeRaw);
      }
    } catch {
      setRawJson("{}");
      setFormatted("{}");
      setByteSize(2);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadStorage();
  }, [addon.id]);

  const handleCopy = () => {
    void navigator.clipboard.writeText(formatted);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const handleClear = async (preserveSettings: boolean) => {
    setBusy(true);
    try {
      await addonRuntime.clearAddonStorage(addon.id, preserveSettings);
      await loadStorage();
    } finally {
      setBusy(false);
    }
  };

  const usedKb = (byteSize / 1024).toFixed(1);
  const pct = Math.min(100, (byteSize / (MAX_STORAGE_KB * 1024)) * 100);

  return (
    <div className="fixed inset-0 z-[85] flex items-center justify-center p-4">
      <button
        type="button"
        onClick={onClose}
        aria-label="Close"
        className="absolute inset-0 bg-bg/75 backdrop-blur-sm"
      />
      <div className="relative z-10 flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-bg/95 shadow-2xl ring-1 ring-border-strong backdrop-blur-xl">
        <div className="flex items-center justify-between gap-3 border-b border-border/45 px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-accent ring-1 ring-border/45">
              <Database size={18} weight="duotone" />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                {t("addons.storage_inspector", {
                  defaultValue: "Storage inspector",
                })}
              </div>
              <h3 className="truncate text-sm font-bold text-fg">
                {addon.manifest?.name ?? addon.id}{" "}
                <span className="font-mono text-xs font-normal text-muted">
                  ({addon.id})
                </span>
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted hover:bg-hover hover:text-fg"
          >
            <X size={16} weight="bold" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-5">
          <div className="space-y-1.5 rounded-xl bg-surface/60 px-3.5 py-2.5 ring-1 ring-border/40">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-muted">
                {t("addons.storage_usage", { defaultValue: "Storage usage" })}
              </span>
              <span className="font-mono font-semibold text-fg">
                {usedKb} KB / {MAX_STORAGE_KB} KB
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-bg/80">
              <div
                className="h-full rounded-full bg-accent transition-all"
                style={{ width: `${Math.max(byteSize > 2 ? 2 : 0, pct)}%` }}
              />
            </div>
          </div>

          <div className="relative rounded-xl bg-bg/90 ring-1 ring-border/45">
            <div className="flex items-center justify-between border-b border-border/35 px-3 py-1.5">
              <span className="font-mono text-[10px] uppercase tracking-wider text-muted">
                JSON ({rawJson.length} chars)
              </span>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 rounded-md bg-surface px-2 py-0.5 text-[11px] font-medium text-fg/85 ring-1 ring-border/50 hover:bg-hover"
              >
                {copied ? <Check size={12} weight="bold" /> : <Copy size={12} />}
                <span>
                  {copied
                    ? t("addons.copied", { defaultValue: "Copied" })
                    : t("addons.copy_json", { defaultValue: "Copy JSON" })}
                </span>
              </button>
            </div>
            <pre className="max-h-80 overflow-auto p-3 font-mono text-[11px] leading-relaxed text-fg/90">
              {loading ? "..." : formatted}
            </pre>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/45 px-5 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy || loading}
              onClick={() => void handleClear(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-surface px-3 py-1.5 text-xs font-medium text-fg/85 ring-1 ring-border/50 hover:bg-hover disabled:opacity-50"
            >
              <Trash size={13} weight="bold" />
              <span>
                {t("addons.clear_data_keep_settings", {
                  defaultValue: "Clear data (keep settings)",
                })}
              </span>
            </button>
            <button
              type="button"
              disabled={busy || loading}
              onClick={() => void handleClear(false)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-danger/15 px-3 py-1.5 text-xs font-semibold text-danger ring-1 ring-danger/30 hover:bg-danger/25 disabled:opacity-50"
            >
              <Trash size={13} weight="bold" />
              <span>
                {t("addons.clear_all_storage", { defaultValue: "Clear all" })}
              </span>
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-accent px-4 py-1.5 text-xs font-semibold text-accent-fg hover:opacity-90"
          >
            {t("addons.close", { defaultValue: "Close" })}
          </button>
        </div>
      </div>
    </div>
  );
}
