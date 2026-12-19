import { useEffect, useMemo, useState } from "react";
import {
  ArrowCircleUp,
  ArrowsClockwise,
  CheckCircle,
  DownloadSimple,
  Globe,
  MagnifyingGlass,
  Plus,
  PuzzlePiece,
  Trash,
  WarningCircle,
} from "@phosphor-icons/react";
import { useTranslation } from "react-i18next";
import { isTauriRuntime } from "../../api/tauriApi";
import { addonRuntime } from "../addonRuntime";
import { useAddonStore } from "../addonStore";
import { getHighestRisk } from "../permissions";
import type {
  CatalogAddonEntry,
  InstalledAddon,
  PermissionRisk,
} from "../types";

function riskPillClass(risk: PermissionRisk): string {
  switch (risk) {
    case "safe":
      return "bg-emerald-500/12 text-emerald-300 ring-emerald-500/25";
    case "standard":
      return "bg-sky-500/12 text-sky-300 ring-sky-500/25";
    case "elevated":
      return "bg-amber-500/15 text-amber-300 ring-amber-500/30";
    case "dangerous":
      return "bg-danger/15 text-danger ring-danger/35";
  }
}

export function AddonCatalogView({
  onInstalled,
}: {
  onInstalled: (addon: InstalledAddon) => void;
}) {
  const { t } = useTranslation();
  const catalog = useAddonStore((s) => s.catalog);
  const catalogLoading = useAddonStore((s) => s.catalogLoading);
  const installedAddons = useAddonStore((s) => s.addons);
  const updates = useAddonStore((s) => s.updates);
  const officialRegistryUrl = useAddonStore((s) => s.officialRegistryUrl);
  const customRegistries = useAddonStore((s) => s.customRegistries);

  const [query, setQuery] = useState("");
  const [onlyCompatible, setOnlyCompatible] = useState(true);
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [showRegistries, setShowRegistries] = useState(false);
  const [newRegUrl, setNewRegUrl] = useState("");
  const [installingId, setInstallingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!catalog && !catalogLoading && isTauriRuntime()) {
      void addonRuntime.fetchCatalog().catch((err) => {
        setError(err instanceof Error ? err.message : String(err));
      });
    }
  }, [catalog, catalogLoading]);

  const installedById = useMemo(() => {
    const map = new Map<string, InstalledAddon>();
    for (const a of installedAddons) map.set(a.id, a);
    return map;
  }, [installedAddons]);

  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const a of catalog?.addons ?? []) {
      for (const tag of a.tags ?? []) {
        if (tag.trim()) set.add(tag.trim());
      }
    }
    return Array.from(set).sort();
  }, [catalog]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (catalog?.addons ?? []).filter((item) => {
      if (onlyCompatible && !item.compatible) return false;
      if (selectedTag && !(item.tags ?? []).includes(selectedTag)) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.author.toLowerCase().includes(q) ||
        (item.tags ?? []).some((tg) => tg.toLowerCase().includes(q))
      );
    });
  }, [catalog, query, onlyCompatible, selectedTag]);

  async function handleInstall(entry: CatalogAddonEntry) {
    setInstallingId(entry.id);
    setError(null);
    try {
      const installed = await addonRuntime.installFromUrl(
        entry.downloadUrl,
        entry.sha256,
        entry.registryUrl,
      );
      onInstalled(installed);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setInstallingId(null);
    }
  }

  async function handleAddRegistry(e: React.FormEvent) {
    e.preventDefault();
    const url = newRegUrl.trim();
    if (!url) return;
    setError(null);
    try {
      await addonRuntime.addRegistry(url);
      setNewRegUrl("");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <MagnifyingGlass
            size={14}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("addons.catalog_search", {
              defaultValue: "Search catalog addons...",
            })}
            className="w-full rounded-xl bg-surface/70 py-1.5 pl-8 pr-3 text-xs text-fg ring-1 ring-border/55 focus:outline-none focus:ring-accent"
          />
        </div>

        <button
          type="button"
          onClick={() => setOnlyCompatible((v) => !v)}
          className={`rounded-xl px-3 py-1.5 text-xs font-medium ring-1 transition-colors ${
            onlyCompatible
              ? "bg-accent/15 text-accent ring-accent/40"
              : "bg-surface text-muted ring-border/55 hover:text-fg"
          }`}
        >
          {t("addons.compatible_only", { defaultValue: "Compatible only" })}
        </button>

        <button
          type="button"
          onClick={() => setShowRegistries((v) => !v)}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium ring-1 transition-colors ${
            showRegistries
              ? "bg-accent/15 text-accent ring-accent/40"
              : "bg-surface text-fg/85 ring-border/55 hover:bg-hover"
          }`}
        >
          <Globe size={14} weight="bold" />
          <span>{t("addons.registries", { defaultValue: "Registries" })}</span>
        </button>

        <button
          type="button"
          disabled={catalogLoading || !isTauriRuntime()}
          onClick={() => {
            setError(null);
            void addonRuntime.fetchCatalog().catch((err) => {
              setError(err instanceof Error ? err.message : String(err));
            });
          }}
          className="inline-flex items-center gap-1.5 rounded-xl bg-surface px-3 py-1.5 text-xs font-medium text-fg/85 ring-1 ring-border/55 hover:bg-hover disabled:opacity-50"
        >
          <ArrowsClockwise
            size={14}
            weight="bold"
            className={catalogLoading ? "animate-spin" : ""}
          />
          <span>{t("addons.refresh", { defaultValue: "Refresh" })}</span>
        </button>
      </div>

      {allTags.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedTag(null)}
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ring-1 transition-colors ${
              selectedTag === null
                ? "bg-accent/15 text-accent ring-accent/40"
                : "bg-surface/60 text-muted ring-border/45 hover:text-fg"
            }`}
          >
            {t("addons.all_tags", { defaultValue: "All" })}
          </button>
          {allTags.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() =>
                setSelectedTag((cur) => (cur === tag ? null : tag))
              }
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ring-1 transition-colors ${
                selectedTag === tag
                  ? "bg-accent/15 text-accent ring-accent/40"
                  : "bg-surface/60 text-muted ring-border/45 hover:text-fg"
              }`}
            >
              #{tag}
            </button>
          ))}
        </div>
      )}

      {showRegistries && (
        <div className="space-y-3 rounded-2xl bg-surface/55 p-4 ring-1 ring-border/45">
          <div className="text-xs font-bold text-fg">
            {t("addons.manage_registries", {
              defaultValue: "Addon registries",
            })}
          </div>
          <div className="space-y-2">
            {(catalog?.registries ?? []).map((reg) => {
              const isCustom = customRegistries.includes(reg.url);
              return (
                <div
                  key={reg.url}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-bg/60 px-3 py-2 text-xs ring-1 ring-border/40"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-fg">{reg.name}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ${
                          reg.ok
                            ? "bg-emerald-500/12 text-emerald-300 ring-emerald-500/25"
                            : "bg-danger/15 text-danger ring-danger/30"
                        }`}
                      >
                        {reg.ok ? `${reg.addonCount} addons` : "Error"}
                      </span>
                      {reg.url === officialRegistryUrl && (
                        <span className="rounded-full bg-bg/80 px-2 py-0.5 text-[10px] text-muted ring-1 ring-border/45">
                          Official
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 truncate font-mono text-[10px] text-muted">
                      {reg.url}
                    </div>
                    {reg.error && (
                      <div className="mt-0.5 text-[10px] text-danger">
                        {reg.error}
                      </div>
                    )}
                  </div>
                  {isCustom && (
                    <button
                      type="button"
                      onClick={() => {
                        void addonRuntime.removeRegistry(reg.url).catch((err) => {
                          setError(err instanceof Error ? err.message : String(err));
                        });
                      }}
                      className="rounded-lg p-1.5 text-muted hover:bg-danger/15 hover:text-danger"
                      aria-label="Remove registry"
                    >
                      <Trash size={14} weight="bold" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          <form onSubmit={(e) => void handleAddRegistry(e)} className="flex gap-2">
            <input
              type="url"
              value={newRegUrl}
              onChange={(e) => setNewRegUrl(e.target.value)}
              placeholder="https://raw.githubusercontent.com/.../registry.json"
              className="min-w-0 flex-1 rounded-xl bg-bg/85 px-3 py-1.5 font-mono text-xs text-fg ring-1 ring-border/55 focus:outline-none focus:ring-accent"
            />
            <button
              type="submit"
              className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-accent px-3 py-1.5 text-xs font-semibold text-accent-fg hover:opacity-90"
            >
              <Plus size={14} weight="bold" />
              <span>{t("addons.add", { defaultValue: "Add" })}</span>
            </button>
          </form>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2.5 rounded-2xl bg-danger/12 px-4 py-3 text-xs text-danger ring-1 ring-danger/30">
          <WarningCircle size={16} weight="fill" className="mt-0.5 shrink-0" />
          <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">{error}</div>
        </div>
      )}

      {catalogLoading && !catalog ? (
        <div className="rounded-2xl bg-surface/45 py-10 text-center text-xs text-muted ring-1 ring-border/40">
          {t("addons.loading_catalog", { defaultValue: "Loading catalog..." })}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl bg-surface/55 px-5 py-10 text-center ring-1 ring-border/45">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-surface-2 text-accent/80 ring-1 ring-border/45">
            <PuzzlePiece size={24} weight="duotone" />
          </div>
          <h3 className="mt-3 text-sm font-bold text-fg">
            {t("addons.catalog_empty_title", {
              defaultValue: "No addons found in catalog",
            })}
          </h3>
          <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-muted">
            {t("addons.catalog_empty_desc", {
              defaultValue:
                "Try changing filters, adding a custom registry URL, or installing an addon directly from a URL or GitHub repository in the Installed tab.",
            })}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => {
            const installed = installedById.get(item.id);
            const upd = updates[item.id];
            const highestRisk = getHighestRisk(item.permissions ?? []);
            const isBusy = installingId === item.id;
            return (
              <div
                key={item.id}
                className="flex flex-wrap items-start justify-between gap-3 rounded-2xl bg-surface/55 px-4 py-3.5 ring-1 ring-border/45 sm:px-5"
              >
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-surface-2 text-accent ring-1 ring-border/45">
                    {item.iconUrl ? (
                      <img
                        src={item.iconUrl}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <PuzzlePiece size={20} weight="duotone" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-bold text-fg">
                        {item.name}
                      </span>
                      <span className="rounded-md bg-bg/70 px-1.5 py-0.5 font-mono text-[10px] text-muted">
                        v{item.version}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ${riskPillClass(
                          highestRisk,
                        )}`}
                      >
                        {highestRisk}
                      </span>
                      <span className="rounded-full bg-bg/70 px-2 py-0.5 text-[10px] text-fg/75 ring-1 ring-border/45">
                        {item.platform === "both"
                          ? "Windows & Android"
                          : item.platform}
                      </span>
                    </div>
                    {item.description && (
                      <p className="mt-1 text-xs text-fg/75">
                        {item.description}
                      </p>
                    )}
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
                      <span className="font-mono">{item.id}</span>
                      {item.author && <span>by {item.author}</span>}
                      <span>{item.registryName}</span>
                      <span>{(item.permissions ?? []).length} permissions</span>
                    </div>
                    {!item.compatible && item.incompatibleReason && (
                      <div className="mt-1.5 text-[11px] text-danger">
                        {item.incompatibleReason}
                      </div>
                    )}
                  </div>
                </div>

                <div className="shrink-0">
                  {!item.compatible ? (
                    <span className="inline-flex rounded-xl bg-danger/12 px-3 py-1.5 text-xs font-semibold text-danger ring-1 ring-danger/25">
                      {t("addons.status_incompatible", {
                        defaultValue: "Incompatible",
                      })}
                    </span>
                  ) : installed && upd ? (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleInstall(item)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500/20 px-3 py-1.5 text-xs font-semibold text-amber-200 ring-1 ring-amber-500/40 hover:bg-amber-500/30 disabled:opacity-50"
                    >
                      <ArrowCircleUp size={14} weight="bold" />
                      <span>
                        {isBusy ? "..." : `Update v${upd.latestVersion}`}
                      </span>
                    </button>
                  ) : installed ? (
                    <span className="inline-flex items-center gap-1 rounded-xl bg-emerald-500/12 px-3 py-1.5 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-500/25">
                      <CheckCircle size={14} weight="fill" />
                      <span>
                        {t("addons.installed_badge", {
                          defaultValue: "Installed",
                        })}
                      </span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleInstall(item)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-3 py-1.5 text-xs font-semibold text-accent-fg hover:opacity-90 disabled:opacity-50"
                    >
                      <DownloadSimple size={14} weight="bold" />
                      <span>
                        {isBusy
                          ? "..."
                          : t("addons.install_btn", { defaultValue: "Install" })}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
