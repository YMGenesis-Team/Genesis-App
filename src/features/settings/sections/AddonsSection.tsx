import { useEffect, useRef, useState } from "react";
import {
  ArrowCircleUp,
  ArrowsClockwise,
  Check,
  Copy,
  Database,
  FolderOpen,
  GearSix,
  Globe,
  LinkSimple,
  Package,
  Plus,
  PuzzlePiece,
  ShieldWarning,
  TerminalWindow,
  Trash,
  UploadSimple,
  WarningCircle,
} from "../../../icons";
import { useTranslation } from "react-i18next";
import { isTauriRuntime, tauriApi } from "../../../api/tauriApi";
import { useAppStore } from "../../../store/appStore";
import { useIsMobile } from "../../../utils/isMobile";
import { addonRuntime } from "../../../addons/addonRuntime";
import { useAddonStore } from "../../../addons/addonStore";
import { AddonCatalogView } from "../../../addons/components/AddonCatalogView";
import { AddonCreateModal } from "../../../addons/components/AddonCreateModal";
import { AddonPermissionModal } from "../../../addons/components/AddonPermissionModal";
import { AddonSettingsModal } from "../../../addons/components/AddonSettingsForm";
import { AddonStorageModal } from "../../../addons/components/AddonStorageModal";
import { OfficialAddonBadge } from "../../../addons/components/OfficialAddonBadge";
import type {
  AddonPackResult,
  InstalledAddon,
} from "../../../addons/types";
import {
  SettingsGroup,
  SettingsRow,
  SettingsSectionHeader,
  SettingsSwitch,
} from "../SettingsPrimitives";

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function AddonsSection() {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const bootstrap = useAppStore((s) => s.bootstrap);
  const isAndroid = bootstrap?.platform === "android";

  const globalEnabled = useAddonStore((s) => s.globalEnabled);
  const autoUpdate = useAddonStore((s) => s.autoUpdate);
  const safeMode = useAddonStore((s) => s.safeMode);
  const safeModeReason = useAddonStore((s) => s.safeModeReason);
  const devMode = useAddonStore((s) => s.devMode);
  const addonsDir = useAddonStore((s) => s.addonsDir);
  const addons = useAddonStore((s) => s.addons);
  const updates = useAddonStore((s) => s.updates);
  const updatingAddonIds = useAddonStore((s) => s.updatingAddonIds);
  const checkingUpdates = useAddonStore((s) => s.checkingUpdates);
  const loading = useAddonStore((s) => s.loading);
  const runtimeStatus = useAddonStore((s) => s.runtimeStatus);
  const runtimeErrors = useAddonStore((s) => s.runtimeErrors);
  const logs = useAddonStore((s) => s.logs);
  const servers = useAddonStore((s) => s.servers);
  const clearLogs = useAddonStore((s) => s.clearLogs);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [activeTab, setActiveTab] = useState<"installed" | "catalog">("installed");
  const [showUrlInstall, setShowUrlInstall] = useState(false);
  const [installUrlInput, setInstallUrlInput] = useState("");
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [updatingAll, setUpdatingAll] = useState(false);
  const [updateStatusMessage, setUpdateStatusMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    void addonRuntime.checkUpdates(false, { silent: true }).catch(() => {});
  }, []);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pendingApproveAddon, setPendingApproveAddon] =
    useState<InstalledAddon | null>(null);
  const [inspectPermissionsAddon, setInspectPermissionsAddon] =
    useState<InstalledAddon | null>(null);
  const [settingsAddon, setSettingsAddon] = useState<InstalledAddon | null>(
    null,
  );
  const [storageAddon, setStorageAddon] = useState<InstalledAddon | null>(null);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [packResults, setPackResults] = useState<
    Record<string, AddonPackResult>
  >({});
  const [packingId, setPackingId] = useState<string | null>(null);
  const [copiedSha, setCopiedSha] = useState<string | null>(null);
  const [logLevelFilter, setLogLevelFilter] = useState<
    "all" | "info" | "warn" | "error"
  >("all");
  const [logSearch, setLogSearch] = useState("");
  const [copiedLogsId, setCopiedLogsId] = useState<string | null>(null);
  const [openLogsId, setOpenLogsId] = useState<string | null>(null);
  const [confirmUninstallId, setConfirmUninstallId] = useState<string | null>(
    null,
  );
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);

  async function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) {
      setActionError(
        t("addons.archive_too_large", {
          defaultValue: "Addon archive exceeds 20 MB limit.",
        }),
      );
      return;
    }
    setBusy(true);
    setActionError(null);
    try {
      const buf = await file.arrayBuffer();
      const b64 = arrayBufferToBase64(buf);
      const installed = await addonRuntime.installZip(b64);
      if (installed.valid && installed.compatible && !installed.enabled) {
        setPendingApproveAddon(installed);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleAddon(addon: InstalledAddon, nextEnabled: boolean) {
    setActionError(null);
    if (nextEnabled && addon.needsPermissionApproval) {
      setPendingApproveAddon(addon);
      return;
    }
    try {
      await addonRuntime.setAddonEnabled(addon.id, nextEnabled, false);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleApproveAndEnable() {
    if (!pendingApproveAddon) return;
    const target = pendingApproveAddon;
    setPendingApproveAddon(null);
    setActionError(null);
    try {
      await addonRuntime.setAddonEnabled(target.id, true, true);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleOpenFolder() {
    setActionError(null);
    try {
      await tauriApi.addonOpenFolder();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleUninstall(addonId: string) {
    setConfirmUninstallId(null);
    setActionError(null);
    try {
      await addonRuntime.uninstallAddon(addonId);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    }
  }

  async function handlePackGaddon(addonId: string) {
    setPackingId(addonId);
    setActionError(null);
    try {
      const result = await tauriApi.addonPackGaddon(addonId);
      setPackResults((prev) => ({ ...prev, [addonId]: result }));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setPackingId(null);
    }
  }

  async function handleInstallFromUrl(e: React.FormEvent) {
    e.preventDefault();
    const url = installUrlInput.trim();
    if (!url) return;
    setBusy(true);
    setActionError(null);
    try {
      const installed = await addonRuntime.installFromUrl(url);
      setInstallUrlInput("");
      setShowUrlInstall(false);
      if (installed.valid && installed.compatible && !installed.enabled) {
        setPendingApproveAddon(installed);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleCheckUpdates() {
    setActionError(null);
    setUpdateStatusMessage(null);
    try {
      const summary = await addonRuntime.checkUpdates(true, { silent: false });
      if (summary.autoUpdatedIds.length > 0 && summary.pendingCount === 0) {
        setUpdateStatusMessage(
          t("addons.auto_updated_many_toast", {
            count: summary.autoUpdatedIds.length,
            defaultValue: `Автоматически обновлено аддонов: ${summary.autoUpdatedIds.length}`,
          }),
        );
      } else if (summary.foundCount === 0) {
        setUpdateStatusMessage(
          t("addons.up_to_date_toast", {
            defaultValue: "Все установленные аддоны актуальны",
          }),
        );
      } else if (summary.pendingCount > 0) {
        setUpdateStatusMessage(
          t("addons.updates_available_toast", {
            count: summary.pendingCount,
            defaultValue: `Доступно обновлений аддонов: ${summary.pendingCount}`,
          }),
        );
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleUpdateAll() {
    const entries = Object.values(updates);
    if (entries.length === 0) return;
    setUpdatingAll(true);
    setActionError(null);
    setUpdateStatusMessage(null);
    try {
      for (const upd of entries) {
        setUpdatingId(upd.addonId);
        try {
          const installed = await addonRuntime.installFromUrl(
            upd.downloadUrl,
            upd.sha256,
            upd.registryUrl,
          );
          if (installed.valid && installed.compatible && !installed.enabled) {
            setPendingApproveAddon(installed);
            break;
          }
        } catch (err) {
          setActionError(err instanceof Error ? err.message : String(err));
          break;
        }
      }
    } finally {
      setUpdatingId(null);
      setUpdatingAll(false);
    }
  }

  async function handleApplyUpdate(addonId: string) {
    const upd = updates[addonId];
    if (!upd) return;
    setUpdatingId(addonId);
    setActionError(null);
    setUpdateStatusMessage(null);
    try {
      const installed = await addonRuntime.installFromUrl(
        upd.downloadUrl,
        upd.sha256,
        upd.registryUrl,
      );
      if (installed.valid && installed.compatible && !installed.enabled) {
        setPendingApproveAddon(installed);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setUpdatingId(null);
    }
  }

  const updateCount = Object.keys(updates).length;

  return (
    <div className="space-y-5">
      <SettingsSectionHeader
        title={t("addons.title", { defaultValue: "Addons" })}
      />

      <input
        ref={fileInputRef}
        type="file"
        accept=".zip,.gaddon"
        onChange={(e) => void handleFileSelected(e)}
        className="hidden"
      />

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setActiveTab("installed")}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold ring-1 transition-colors ${
            activeTab === "installed"
              ? "bg-accent text-accent-fg ring-accent"
              : "bg-surface/70 text-fg/80 ring-border/55 hover:bg-hover"
          }`}
        >
          <span>Установленные</span>
          <span
            className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
              activeTab === "installed"
                ? "bg-black/20 text-accent-fg"
                : "bg-bg/70 text-muted"
            }`}
          >
            {addons.length}
          </span>
          {updateCount > 0 && (
            <span className="rounded-full bg-amber-500/25 px-1.5 py-0.5 text-[10px] font-bold text-amber-200 ring-1 ring-amber-400/40">
              +{updateCount}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("catalog")}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold ring-1 transition-colors ${
            activeTab === "catalog"
              ? "bg-accent text-accent-fg ring-accent"
              : "bg-surface/70 text-fg/80 ring-border/55 hover:bg-hover"
          }`}
        >
          <Globe size={14} weight="bold" />
          <span>Каталог</span>
        </button>
      </div>

      {activeTab === "catalog" ? (
        <AddonCatalogView
          onInstalled={(installed) => {
            if (installed.valid && installed.compatible && !installed.enabled) {
              setPendingApproveAddon(installed);
            }
          }}
        />
      ) : (
        <>

      <SettingsGroup>
        <SettingsRow
          title="Включить систему аддонов"
          control={
            <SettingsSwitch
              checked={globalEnabled}
              label="Включить систему аддонов"
              onChange={(checked) => {
                setActionError(null);
                void addonRuntime.setGlobalEnabled(checked).catch((err) => {
                  setActionError(
                    err instanceof Error ? err.message : String(err),
                  );
                });
              }}
            />
          }
        />

        <SettingsRow
          title={t("addons.auto_update", {
            defaultValue: "Автообновление аддонов",
          })}
          description={t("addons.auto_update_desc", {
            defaultValue:
              "Автоматически устанавливать совместимые обновления без новых прав",
          })}
          control={
            <SettingsSwitch
              checked={autoUpdate}
              label={t("addons.auto_update", {
                defaultValue: "Автообновление аддонов",
              })}
              onChange={(checked) => {
                setActionError(null);
                setUpdateStatusMessage(null);
                void addonRuntime.setAutoUpdate(checked).catch((err) => {
                  setActionError(
                    err instanceof Error ? err.message : String(err),
                  );
                });
              }}
            />
          }
        />

        <SettingsRow
          stacked={isMobile}
          title="Установка и управление"
          description={updateStatusMessage ?? undefined}
          control={
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                disabled={busy || !isTauriRuntime()}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-3 py-1.5 text-xs font-semibold text-accent-fg transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                <UploadSimple size={14} weight="bold" />
                <span>Установить .gaddon</span>
              </button>

              <button
                type="button"
                disabled={busy || !isTauriRuntime()}
                onClick={() => setShowUrlInstall((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-surface px-3 py-1.5 text-xs font-medium text-fg/85 ring-1 ring-border/60 transition-colors hover:bg-hover disabled:opacity-50"
              >
                <LinkSimple size={14} weight="bold" />
                <span>По ссылке</span>
              </button>

              <button
                type="button"
                disabled={checkingUpdates || updatingAll || !isTauriRuntime()}
                onClick={() => void handleCheckUpdates()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-surface px-3 py-1.5 text-xs font-medium text-fg/85 ring-1 ring-border/60 transition-colors hover:bg-hover disabled:opacity-50"
              >
                <ArrowCircleUp
                  size={14}
                  weight="bold"
                  className={checkingUpdates ? "animate-pulse" : ""}
                />
                <span>Обновления</span>
              </button>

              {updateCount > 1 && (
                <button
                  type="button"
                  disabled={updatingAll || !isTauriRuntime()}
                  onClick={() => void handleUpdateAll()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500/20 px-3 py-1.5 text-xs font-semibold text-amber-200 ring-1 ring-amber-500/40 transition-colors hover:bg-amber-500/30 disabled:opacity-50"
                >
                  <ArrowCircleUp size={14} weight="bold" />
                  <span>
                    {updatingAll
                      ? "..."
                      : t("addons.update_all", {
                          count: updateCount,
                          defaultValue: `Обновить все (${updateCount})`,
                        })}
                  </span>
                </button>
              )}

              {!isAndroid && !isMobile && (
                <button
                  type="button"
                  title={addonsDir || undefined}
                  disabled={!isTauriRuntime()}
                  onClick={() => void handleOpenFolder()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-surface px-3 py-1.5 text-xs font-medium text-fg/85 ring-1 ring-border/60 transition-colors hover:bg-hover disabled:opacity-50"
                >
                  <FolderOpen size={14} weight="bold" />
                  <span>Папка</span>
                </button>
              )}

              <button
                type="button"
                title="Перезагрузить все аддоны"
                disabled={loading || !isTauriRuntime()}
                onClick={() => void addonRuntime.reloadAll()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-surface px-3 py-1.5 text-xs font-medium text-fg/85 ring-1 ring-border/60 transition-colors hover:bg-hover disabled:opacity-50"
              >
                <ArrowsClockwise
                  size={14}
                  weight="bold"
                  className={loading ? "animate-spin" : ""}
                />
              </button>
            </div>
          }
        />

        <SettingsRow
          title={
            <span className="inline-flex items-center gap-2">
              <span>Режим разработчика</span>
              {devMode && !isAndroid && (
                <span className="rounded-full bg-emerald-500/12 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 ring-1 ring-emerald-500/25">
                  Hot-Reload
                </span>
              )}
            </span>
          }
          description={
            devMode && addonsDir
              ? `Папка: ${addonsDir}`
              : "Горячая перезагрузка, упаковка .gaddon и шаблон аддона"
          }
          control={
            <div className="flex items-center gap-2.5">
              {devMode && (
                <button
                  type="button"
                  disabled={!isTauriRuntime()}
                  onClick={() => setCreateModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-surface px-2.5 py-1 text-xs font-medium text-fg/85 ring-1 ring-border/60 transition-colors hover:bg-hover disabled:opacity-50"
                >
                  <Plus size={13} weight="bold" />
                  <span>Создать</span>
                </button>
              )}
              <SettingsSwitch
                checked={devMode}
                label="Режим разработчика"
                onChange={(checked) => {
                  setActionError(null);
                  void addonRuntime.setDevMode(checked).catch((err) => {
                    setActionError(
                      err instanceof Error ? err.message : String(err),
                    );
                  });
                }}
              />
            </div>
          }
        />
      </SettingsGroup>

      {showUrlInstall && (
        <form
          onSubmit={(e) => void handleInstallFromUrl(e)}
          className="flex flex-wrap items-center gap-2 rounded-2xl bg-surface/60 p-3.5 ring-1 ring-border/50"
        >
          <input
            type="url"
            value={installUrlInput}
            onChange={(e) => setInstallUrlInput(e.target.value)}
            placeholder="https://github.com/owner/repo  or  https://.../addon.gaddon"
            className="min-w-[220px] flex-1 rounded-xl bg-bg/85 px-3 py-1.5 font-mono text-xs text-fg ring-1 ring-border/55 focus:outline-none focus:ring-accent"
          />
          <button
            type="submit"
            disabled={busy || !installUrlInput.trim()}
            className="rounded-xl bg-accent px-4 py-1.5 text-xs font-semibold text-accent-fg hover:opacity-90 disabled:opacity-50"
          >
            {busy ? "..." : t("addons.install_btn", { defaultValue: "Install" })}
          </button>
        </form>
      )}

      {safeMode && (
        <div className="flex flex-wrap items-start justify-between gap-3 rounded-2xl bg-amber-500/12 px-4 py-3 text-xs text-amber-200 ring-1 ring-amber-500/35">
          <div className="flex min-w-0 flex-1 items-start gap-2.5">
            <ShieldWarning
              size={18}
              weight="fill"
              className="mt-0.5 shrink-0 text-amber-300"
            />
            <div className="min-w-0 space-y-0.5">
              <div className="font-bold text-amber-200">
                {t("addons.safe_mode_title", {
                  defaultValue: "Addon Safe Mode is active",
                })}
              </div>
              <div className="text-[11px] leading-relaxed text-amber-100/85">
                {safeModeReason === "cli"
                  ? t("addons.safe_mode_cli_desc", {
                      defaultValue:
                        "Genesis was started with --safe-mode, so addons and injected CSS are temporarily disabled.",
                    })
                  : t("addons.safe_mode_crash_desc", {
                      defaultValue:
                        "Addons were automatically disabled after repeated startup crashes. Disable any problematic addon before re-enabling.",
                    })}{" "}
                {t("addons.safe_mode_shortcut_hint", {
                  defaultValue:
                    "Tip: press Ctrl+Shift+Alt+A anytime to immediately disable all addons.",
                })}
              </div>
            </div>
          </div>
          <button
            type="button"
            disabled={!isTauriRuntime()}
            onClick={() => {
              setActionError(null);
              void addonRuntime.setGlobalEnabled(true).catch((err) => {
                setActionError(
                  err instanceof Error ? err.message : String(err),
                );
              });
            }}
            className="shrink-0 rounded-xl bg-amber-500/20 px-3 py-1.5 text-[11px] font-semibold text-amber-200 ring-1 ring-amber-500/40 transition-colors hover:bg-amber-500/30 disabled:opacity-50"
          >
            {t("addons.reenable_addons", { defaultValue: "Re-enable addons" })}
          </button>
        </div>
      )}

      {actionError && (
        <div className="flex items-start gap-2.5 rounded-2xl bg-danger/12 px-4 py-3 text-xs text-danger ring-1 ring-danger/30">
          <WarningCircle size={16} weight="fill" className="mt-0.5 shrink-0" />
          <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
            {actionError}
          </div>
        </div>
      )}

      {addons.length === 0 ? (
        <div className="rounded-2xl bg-surface/55 px-5 py-10 text-center ring-1 ring-border/45">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-surface-2 text-accent/80 ring-1 ring-border/45">
            <PuzzlePiece size={24} weight="duotone" />
          </div>
          <h3 className="mt-3 text-sm font-bold text-fg">
            {t("addons.empty_title", { defaultValue: "No addons installed" })}
          </h3>
          <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-muted">
            {t("addons.empty_desc", {
              defaultValue:
                "Install a .zip or .gaddon package, or place an addon folder with manifest.json inside the addons directory. See docs/ADDONS.md to build your own.",
            })}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {addons.map((addon) => {
            const m = addon.manifest;
            const status = runtimeStatus[addon.id] ?? "stopped";
            const rtErr = runtimeErrors[addon.id];
            const addonLogs = logs[addon.id] ?? [];
            const addonServers = servers[addon.id] ?? [];
            const hasSettings = Boolean(
              m &&
                (m.settingsSchema.length > 0 ||
                  (m.settingsPage && addon.enabled)),
            );
            const logsOpen = openLogsId === addon.id;
            const confirmingUninstall = confirmUninstallId === addon.id;
            const platformLabel =
              m?.platform === "windows"
                ? t("addons.platform_windows", { defaultValue: "Windows" })
                : m?.platform === "android"
                  ? t("addons.platform_android", { defaultValue: "Android" })
                  : t("addons.platform_both", {
                      defaultValue: "Windows & Android",
                    });

            return (
              <div
                key={addon.id}
                className="overflow-hidden rounded-2xl bg-surface/60 ring-1 ring-border/50 transition-colors hover:bg-surface/75"
              >
                <div className="flex flex-wrap items-start justify-between gap-3 px-4 py-4 sm:px-5">
                  <div className="flex min-w-0 flex-1 items-start gap-3.5">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-surface-2 p-2 text-accent ring-1 ring-border/55">
                      {addon.iconDataUrl ? (
                        <img
                          src={addon.iconDataUrl}
                          alt=""
                          className="h-full w-full object-contain"
                        />
                      ) : (
                        <PuzzlePiece size={20} weight="duotone" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-bold text-fg">
                          {m?.name ?? addon.folderName}
                        </span>
                        {m && (
                          <span className="font-mono text-[11px] text-muted">
                            v{m.version}
                          </span>
                        )}
                        {addon.official && <OfficialAddonBadge />}
                        {!addon.valid ? (
                          <span className="rounded-full bg-danger/12 px-2 py-0.5 text-[10px] font-semibold text-danger ring-1 ring-danger/25">
                            Недействителен
                          </span>
                        ) : !addon.compatible ? (
                          <span className="rounded-full bg-danger/12 px-2 py-0.5 text-[10px] font-semibold text-danger ring-1 ring-danger/25">
                            Несовместим
                          </span>
                        ) : addon.needsPermissionApproval ? (
                          <span className="rounded-full bg-amber-500/12 px-2 py-0.5 text-[10px] font-semibold text-amber-300 ring-1 ring-amber-500/25">
                            Нужны права
                          </span>
                        ) : status === "running" ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 ring-1 ring-emerald-500/25">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                            <span>Работает</span>
                          </span>
                        ) : status === "error" ? (
                          <span className="rounded-full bg-danger/12 px-2 py-0.5 text-[10px] font-semibold text-danger ring-1 ring-danger/25">
                            Ошибка
                          </span>
                        ) : (
                          <span className="rounded-full bg-bg/70 px-2 py-0.5 text-[10px] font-semibold text-muted ring-1 ring-border/45">
                            Отключён
                          </span>
                        )}
                      </div>

                      {m?.description && (
                        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-fg/75 [text-wrap:pretty]">
                          {m.description}
                        </p>
                      )}

                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted">
                        {m?.author && <span>{m.author}</span>}
                        {m && <span>·</span>}
                        {m && <span>{platformLabel}</span>}
                        {m && m.permissions.length > 0 && (
                          <>
                            <span>·</span>
                            <button
                              type="button"
                              onClick={() => setInspectPermissionsAddon(addon)}
                              className="inline-flex items-center gap-1 text-fg/75 underline-offset-2 transition-colors hover:text-fg hover:underline"
                            >
                              <ShieldWarning size={11} weight="bold" />
                              <span>
                                {m.permissions.length} разр.
                              </span>
                            </button>
                          </>
                        )}
                      </div>

                      {(addon.error || addon.incompatibleReason || rtErr) && (
                        <div className="mt-2 rounded-xl bg-danger/10 px-3 py-2 text-[11px] text-danger ring-1 ring-danger/25">
                          {addon.error ?? addon.incompatibleReason ?? rtErr}
                        </div>
                      )}

                      {packResults[addon.id] && (
                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-200 ring-1 ring-emerald-500/30">
                          <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                            <span className="font-semibold">
                              {packResults[addon.id].fileName}
                            </span>{" "}
                            <span className="text-emerald-200/75">
                              ({(packResults[addon.id].sizeBytes / 1024).toFixed(1)} KB)
                            </span>
                            <div className="mt-0.5 font-mono text-[10px] text-emerald-100/80">
                              {packResults[addon.id].outputPath}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              const sha = packResults[addon.id].sha256;
                              void navigator.clipboard.writeText(sha);
                              setCopiedSha(sha);
                              window.setTimeout(
                                () =>
                                  setCopiedSha((cur) =>
                                    cur === sha ? null : cur,
                                  ),
                                1800,
                              );
                            }}
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-bg/75 px-2 py-1 font-mono text-[10px] text-emerald-200 ring-1 ring-emerald-500/35 hover:bg-hover"
                          >
                            {copiedSha === packResults[addon.id].sha256 ? (
                              <Check size={11} weight="bold" />
                            ) : (
                              <Copy size={11} />
                            )}
                            <span>
                              SHA-256: {packResults[addon.id].sha256.slice(0, 12)}…
                            </span>
                          </button>
                        </div>
                      )}

                      {addonServers.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {addonServers.map((srv) => {
                            const isCopied = copiedUrl === srv.url;
                            return (
                              <button
                                key={srv.serverId}
                                type="button"
                                onClick={() => {
                                  void navigator.clipboard.writeText(srv.url);
                                  setCopiedUrl(srv.url);
                                  window.setTimeout(
                                    () =>
                                      setCopiedUrl((cur) =>
                                        cur === srv.url ? null : cur,
                                      ),
                                    1800,
                                  );
                                }}
                                title={t("addons.copy_server_url", {
                                  defaultValue: "Copy local server URL",
                                })}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-bg/80 px-2.5 py-1 font-mono text-[11px] text-accent ring-1 ring-border/60 transition-colors hover:bg-hover"
                              >
                                <Globe size={12} weight="bold" />
                                <span>{srv.url}</span>
                                {isCopied ? (
                                  <Check size={12} weight="bold" />
                                ) : (
                                  <Copy size={12} />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {addon.valid && (
                      <SettingsSwitch
                        checked={
                          addon.enabled &&
                          addon.compatible &&
                          !addon.needsPermissionApproval
                        }
                        label={m?.name ?? addon.id}
                        disabled={!globalEnabled || !addon.compatible}
                        onChange={(checked) =>
                          void handleToggleAddon(addon, checked)
                        }
                      />
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/35 bg-bg/25 px-4 py-2 sm:px-5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {updates[addon.id] && (() => {
                      const upd = updates[addon.id];
                      const isUpdating =
                        updatingId === addon.id || Boolean(updatingAddonIds[addon.id]);
                      return (
                        <button
                          type="button"
                          disabled={isUpdating || updatingAll}
                          title={
                            upd.requiresPermissionApproval
                              ? t("addons.update_needs_permissions", {
                                  defaultValue:
                                    "Обновление запрашивает новые разрешения — потребуется подтверждение",
                                })
                              : undefined
                          }
                          onClick={() => void handleApplyUpdate(addon.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-amber-500/20 px-2.5 py-1 text-[11px] font-semibold text-amber-200 ring-1 ring-amber-500/40 hover:bg-amber-500/30 disabled:opacity-50"
                        >
                          <ArrowCircleUp
                            size={13}
                            weight="bold"
                            className={isUpdating ? "animate-pulse" : ""}
                          />
                          <span>
                            {isUpdating
                              ? t("addons.updating_btn", {
                                  defaultValue: "Обновление...",
                                })
                              : t("addons.update_to_version", {
                                  version: upd.latestVersion,
                                  defaultValue: `Обновить до v${upd.latestVersion}`,
                                })}
                          </span>
                        </button>
                      );
                    })()}

                    {addon.valid &&
                      addon.compatible &&
                      addon.needsPermissionApproval && (
                      <button
                        type="button"
                        onClick={() => setPendingApproveAddon(addon)}
                        className="inline-flex items-center gap-1 rounded-lg bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-300 ring-1 ring-amber-500/30 hover:bg-amber-500/25"
                      >
                        <ShieldWarning size={13} weight="bold" />
                        <span>
                          {t("addons.review_permissions", {
                            defaultValue: "Review permissions",
                          })}
                        </span>
                      </button>
                    )}

                    {hasSettings && addon.valid && (
                      <button
                        type="button"
                        onClick={() => setSettingsAddon(addon)}
                        className="inline-flex items-center gap-1 rounded-lg bg-surface px-2.5 py-1 text-[11px] font-medium text-fg/85 ring-1 ring-border/50 hover:bg-hover"
                      >
                        <GearSix size={13} weight="bold" />
                        <span>
                          {t("addons.settings_btn", {
                            defaultValue: "Settings",
                          })}
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        setOpenLogsId((cur) =>
                          cur === addon.id ? null : addon.id,
                        )
                      }
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium ring-1 transition-colors ${
                        logsOpen
                          ? "bg-accent/15 text-accent ring-accent/35"
                          : "bg-surface text-fg/85 ring-border/50 hover:bg-hover"
                      }`}
                    >
                      <TerminalWindow size={13} weight="bold" />
                      <span>
                        {t("addons.logs_btn", { defaultValue: "Logs" })} (
                        {addonLogs.length})
                      </span>
                    </button>

                    {addon.valid && addon.enabled && (
                      <button
                        type="button"
                        onClick={() => void addonRuntime.reloadAddon(addon.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-surface px-2.5 py-1 text-[11px] font-medium text-fg/85 ring-1 ring-border/50 hover:bg-hover"
                      >
                        <ArrowsClockwise size={13} weight="bold" />
                        <span>
                          {t("addons.reload_short", { defaultValue: "Reload" })}
                        </span>
                      </button>
                    )}

                    {devMode && addon.valid && (
                      <>
                        <button
                          type="button"
                          onClick={() => setStorageAddon(addon)}
                          className="inline-flex items-center gap-1 rounded-lg bg-surface px-2.5 py-1 text-[11px] font-medium text-fg/85 ring-1 ring-border/50 hover:bg-hover"
                        >
                          <Database size={13} weight="bold" />
                          <span>
                            {t("addons.storage_btn", {
                              defaultValue: "Storage",
                            })}
                          </span>
                        </button>
                        <button
                          type="button"
                          disabled={packingId === addon.id}
                          onClick={() => void handlePackGaddon(addon.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-surface px-2.5 py-1 text-[11px] font-medium text-fg/85 ring-1 ring-border/50 hover:bg-hover disabled:opacity-50"
                        >
                          <Package size={13} weight="bold" />
                          <span>
                            {packingId === addon.id
                              ? "..."
                              : t("addons.pack_btn", {
                                  defaultValue: "Pack .gaddon",
                                })}
                          </span>
                        </button>
                      </>
                    )}
                  </div>

                  <div>
                    {confirmingUninstall ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleUninstall(addon.id)}
                          className="rounded-lg bg-danger px-2.5 py-1 text-[11px] font-semibold text-white hover:opacity-90"
                        >
                          {t("addons.confirm_uninstall", {
                            defaultValue: "Confirm delete",
                          })}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmUninstallId(null)}
                          className="rounded-lg bg-surface px-2.5 py-1 text-[11px] font-medium text-muted ring-1 ring-border/50 hover:text-fg"
                        >
                          {t("addons.cancel", { defaultValue: "Cancel" })}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmUninstallId(addon.id)}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-muted transition-colors hover:bg-danger/12 hover:text-danger"
                      >
                        <Trash size={13} weight="bold" />
                        <span>
                          {t("addons.uninstall", { defaultValue: "Uninstall" })}
                        </span>
                      </button>
                    )}
                  </div>
                </div>

                {logsOpen && (() => {
                  const query = logSearch.trim().toLowerCase();
                  const filteredLogs = addonLogs.filter((entry) => {
                    if (logLevelFilter !== "all" && entry.level !== logLevelFilter) {
                      return false;
                    }
                    if (!query) return true;
                    return (
                      entry.message.toLowerCase().includes(query) ||
                      entry.source.toLowerCase().includes(query)
                    );
                  });
                  return (
                    <div className="border-t border-border/35 bg-bg/70 px-4 py-3 sm:px-5">
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-muted">
                            {t("addons.console_logs", {
                              defaultValue: "Runtime console",
                            })}
                          </span>
                          {(["all", "info", "warn", "error"] as const).map(
                            (lvl) => (
                              <button
                                key={lvl}
                                type="button"
                                onClick={() => setLogLevelFilter(lvl)}
                                className={`rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase ring-1 transition-colors ${
                                  logLevelFilter === lvl
                                    ? "bg-accent/15 text-accent ring-accent/40"
                                    : "bg-surface text-muted ring-border/45 hover:text-fg"
                                }`}
                              >
                                {lvl}
                              </button>
                            ),
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={logSearch}
                            onChange={(e) => setLogSearch(e.target.value)}
                            placeholder={t("addons.filter_logs", {
                              defaultValue: "Filter...",
                            })}
                            className="w-28 rounded-md bg-bg/90 px-2 py-0.5 text-[11px] text-fg ring-1 ring-border/50 focus:outline-none focus:ring-accent sm:w-36"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const text = filteredLogs
                                .map(
                                  (e) =>
                                    `[${new Date(e.ts).toLocaleTimeString()}] [${e.level.toUpperCase()}] [${e.source}] ${e.message}`,
                                )
                                .join("\n");
                              void navigator.clipboard.writeText(text);
                              setCopiedLogsId(addon.id);
                              window.setTimeout(
                                () =>
                                  setCopiedLogsId((cur) =>
                                    cur === addon.id ? null : cur,
                                  ),
                                1500,
                              );
                            }}
                            className="inline-flex items-center gap-1 text-[11px] text-muted hover:text-fg"
                          >
                            {copiedLogsId === addon.id ? (
                              <Check size={11} weight="bold" />
                            ) : (
                              <Copy size={11} />
                            )}
                            <span>
                              {t("addons.copy_logs", { defaultValue: "Copy" })}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => clearLogs(addon.id)}
                            className="text-[11px] text-muted hover:text-fg"
                          >
                            {t("addons.clear_logs", { defaultValue: "Clear" })}
                          </button>
                        </div>
                      </div>
                      <div className="max-h-48 space-y-1 overflow-y-auto rounded-xl bg-bg/90 p-2.5 font-mono text-[11px] ring-1 ring-border/40">
                        {filteredLogs.length === 0 ? (
                          <div className="text-subtle">
                            {t("addons.no_logs", {
                              defaultValue: "No log entries yet.",
                            })}
                          </div>
                        ) : (
                          filteredLogs.map((entry) => (
                            <div
                              key={entry.id}
                              className={`flex gap-2 [overflow-wrap:anywhere] ${
                                entry.level === "error"
                                  ? "text-danger"
                                  : entry.level === "warn"
                                    ? "text-amber-300"
                                    : entry.level === "info"
                                      ? "text-sky-300"
                                      : "text-fg/80"
                              }`}
                            >
                              <span className="shrink-0 text-subtle">
                                {new Date(entry.ts).toLocaleTimeString()}
                              </span>
                              <span className="shrink-0 text-muted">
                                [{entry.source}]
                              </span>
                              <span>{entry.message}</span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  );
                })()}
              </div>
            );
          })}
        </div>
      )}
        </>
      )}

      {pendingApproveAddon && (
        <AddonPermissionModal
          addon={pendingApproveAddon}
          mode="approve"
          onCancel={() => setPendingApproveAddon(null)}
          onApprove={() => void handleApproveAndEnable()}
        />
      )}

      {inspectPermissionsAddon && (
        <AddonPermissionModal
          addon={inspectPermissionsAddon}
          mode="inspect"
          onCancel={() => setInspectPermissionsAddon(null)}
          onDisable={
            inspectPermissionsAddon.enabled
              ? () => {
                  const target = inspectPermissionsAddon;
                  setInspectPermissionsAddon(null);
                  void handleToggleAddon(target, false);
                }
              : undefined
          }
        />
      )}

      {settingsAddon && (
        <AddonSettingsModal
          addon={addons.find((a) => a.id === settingsAddon.id) ?? settingsAddon}
          onClose={() => setSettingsAddon(null)}
        />
      )}

      {storageAddon && (
        <AddonStorageModal
          addon={storageAddon}
          onClose={() => setStorageAddon(null)}
        />
      )}

      {createModalOpen && (
        <AddonCreateModal
          onClose={() => setCreateModalOpen(false)}
          onCreated={() => setCreateModalOpen(false)}
        />
      )}
    </div>
  );
}
