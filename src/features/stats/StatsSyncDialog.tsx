import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowsLeftRight,
  Check,
  Copy,
  LinkBreak,
  WifiHigh,
  X,
} from "@phosphor-icons/react";
import { useTranslation } from "react-i18next";
import type { StatsSyncStatus, SyncPreferences } from "../../api/tauriApi";
import type { AppRoute } from "../../store/appStore";
import { formatSyncTimeAgo } from "./statsUtils";

interface StatsSyncDialogProps {
  open: boolean;
  onClose: () => void;
  statsSyncStatus: StatsSyncStatus | null;
  syncPreferences: SyncPreferences;
  syncing: boolean;
  syncMessage: string | null;
  onSyncNow: () => Promise<void>;
  onSyncPeer: (addr: string) => Promise<void>;
  onRemovePeer: (peerDeviceId: string) => Promise<void>;
  onNavigate: (route: AppRoute) => void;
}

export function StatsSyncDialog({
  open,
  onClose,
  statsSyncStatus,
  syncPreferences,
  syncing,
  syncMessage,
  onSyncNow,
  onSyncPeer,
  onRemovePeer,
  onNavigate,
}: StatsSyncDialogProps) {
  const { t } = useTranslation();
  const [manualAddr, setManualAddr] = useState("");
  const [copiedAddr, setCopiedAddr] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const localEndpoint =
    statsSyncStatus && statsSyncStatus.localPort > 0
      ? `${statsSyncStatus.localAddr}:${statsSyncStatus.localPort}`
      : "—";

  async function handleCopyEndpoint() {
    if (localEndpoint === "—") return;
    try {
      await navigator.clipboard.writeText(localEndpoint);
      setCopiedAddr(true);
      window.setTimeout(() => setCopiedAddr(false), 1600);
    } catch {
      // ignore clipboard errors
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("stats.sinkhronizatsiya_mezhdu_ustroystvami")}
        onClick={(e) => e.stopPropagation()}
        style={{ paddingBottom: "max(1.25rem, env(safe-area-inset-bottom))" }}
        className="flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-bg/95 ring-1 ring-border/60 shadow-2xl sm:max-w-xl sm:rounded-2xl sm:pb-0"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-border/45 px-5 py-4">
          <div className="flex items-start gap-2.5">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent">
              <WifiHigh size={17} weight="duotone" />
            </div>
            <div>
              <h2 className="font-display text-sm font-bold text-fg">
                {t("stats.sinkhronizatsiya_mezhdu_ustroystvami")}
              </h2>
              <p className="mt-0.5 text-xs text-muted">
                {t("stats.pryamoy_obmen_po_wi_fi")}
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label={t("stats.otmena")}
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-hover hover:text-fg"
          >
            <X size={16} weight="bold" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {/* Status badges & local IP */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-surface/65 p-3.5 ring-1 ring-border/45">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span
                className={`rounded-full px-2 py-0.5 font-medium ${
                  syncPreferences.syncStats
                    ? "bg-accent/15 text-accent"
                    : "bg-surface-2 text-subtle"
                }`}
              >
                {t("stats.statistika_a04dc")}{" "}
                {syncPreferences.syncStats ? t("stats.vkl") : t("stats.vykl")}
              </span>
              <span
                className={`rounded-full px-2 py-0.5 font-medium ${
                  syncPreferences.syncLyrics
                    ? "bg-accent/15 text-accent"
                    : "bg-surface-2 text-subtle"
                }`}
              >
                {t("stats.subtitry")}{" "}
                {syncPreferences.syncLyrics ? t("stats.vkl") : t("stats.vykl")}
              </span>
              <span
                className={`rounded-full px-2 py-0.5 font-medium ${
                  syncPreferences.syncPins
                    ? "bg-accent/15 text-accent"
                    : "bg-surface-2 text-subtle"
                }`}
              >
                {t("stats.zakrepy")}{" "}
                {syncPreferences.syncPins ? t("stats.vkl") : t("stats.vykl")}
              </span>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onNavigate({ view: "settings", tab: "general" });
                }}
                className="rounded-full bg-fg/[0.08] px-2.5 py-0.5 font-semibold text-fg/85 transition-colors hover:bg-fg/[0.14]"
              >
                {t("stats.nastroit")}
              </button>
            </div>

            <div className="flex items-center gap-2 rounded-lg bg-bg/60 px-2.5 py-1 text-xs ring-1 ring-border/40">
              <span className="text-muted">{t("stats.adres")}</span>
              <span className="font-mono font-semibold text-fg">
                {localEndpoint}
              </span>
              <button
                type="button"
                aria-label={t("stats.skopirovat_adres")}
                onClick={() => void handleCopyEndpoint()}
                className="flex h-6 w-6 items-center justify-center rounded-md text-muted transition-colors hover:bg-hover hover:text-fg"
              >
                {copiedAddr ? (
                  <Check size={13} weight="bold" className="text-emerald-400" />
                ) : (
                  <Copy size={13} />
                )}
              </button>
            </div>
          </div>

          {/* Sync Now CTA */}
          <button
            type="button"
            disabled={syncing}
            onClick={() => void onSyncNow()}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-xs font-semibold text-accent-fg transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            <ArrowsLeftRight
              size={15}
              weight="bold"
              className={syncing ? "animate-pulse" : ""}
            />
            {syncing
              ? t("stats.sinkhronizatsiya")
              : t("stats.sinkhronizirovat_seychas")}
          </button>

          {(statsSyncStatus?.discoveredPeers.length ?? 0) > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-subtle">
                {t("stats.naydeny_v_seti")}
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {statsSyncStatus!.discoveredPeers.map((peer) => (
                  <div
                    key={peer.deviceId}
                    className="flex items-center justify-between gap-3 rounded-xl bg-surface/75 px-3.5 py-2.5 text-xs ring-1 ring-border/40"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold text-fg">
                        {peer.deviceName}
                      </div>
                      <div className="truncate font-mono text-[11px] text-muted">
                        {peer.address}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={syncing}
                      onClick={() => void onSyncPeer(peer.address)}
                      className="shrink-0 rounded-full bg-accent/15 px-3 py-1 text-xs font-semibold text-accent transition-colors hover:bg-accent hover:text-accent-fg disabled:opacity-50"
                    >
                      {t("stats.sinkhr")}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {(statsSyncStatus?.syncedPeers.length ?? 0) > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-subtle">
                {t("stats.istoriya_soedineniy")}
              </div>
              <div className="space-y-1.5">
                {statsSyncStatus!.syncedPeers.map((peer) => (
                  <div
                    key={peer.peerDeviceId}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-surface/55 px-3.5 py-2.5 text-xs ring-1 ring-border/35"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold text-fg">
                        {peer.peerName}
                      </div>
                      <div className="truncate text-[11px] text-muted">
                        {formatSyncTimeAgo(peer.lastSyncAt)} · +
                        {peer.totalSyncedIn} {t("stats.polucheno")}
                        {peer.totalSyncedOut} {t("stats.otpravleno")}
                        {peer.lastAddr ? ` · ${peer.lastAddr}` : ""}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {peer.lastAddr && (
                        <button
                          type="button"
                          disabled={syncing}
                          onClick={() => void onSyncPeer(peer.lastAddr)}
                          className="rounded-full bg-fg/10 px-3 py-1 text-xs font-semibold text-fg/90 transition-colors hover:bg-accent hover:text-accent-fg disabled:opacity-50"
                        >
                          {t("stats.obnovit")}
                        </button>
                      )}
                      <button
                        type="button"
                        title={t("stats.otvyazat_ustroystvo_iz_istorii_sinkhroniza")}
                        onClick={() => void onRemovePeer(peer.peerDeviceId)}
                        className="inline-flex items-center gap-1 rounded-full bg-danger/12 px-2.5 py-1 text-xs font-semibold text-danger transition-colors hover:bg-danger hover:text-white"
                      >
                        <LinkBreak size={13} weight="bold" />
                        {t("stats.otvyazat")}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (manualAddr.trim()) {
                void onSyncPeer(manualAddr.trim()).then(() => setManualAddr(""));
              }
            }}
            className="flex flex-wrap items-center gap-2"
          >
            <input
              type="text"
              value={manualAddr}
              onChange={(e) => setManualAddr(e.target.value)}
              placeholder={t("stats.podklyuchit_po_ip_port_naprimer")}
              className="min-w-[200px] flex-1 rounded-xl bg-surface/65 px-3 py-2 font-mono text-xs text-fg ring-1 ring-border/45 placeholder:font-sans placeholder:text-subtle focus:outline-none focus:ring-accent"
            />
            <button
              type="submit"
              disabled={syncing || !manualAddr.trim()}
              className="rounded-xl bg-surface-2 px-4 py-2 text-xs font-semibold text-fg ring-1 ring-border/45 transition-colors hover:bg-accent hover:text-accent-fg disabled:opacity-45"
            >
              {t("stats.podklyuchit")}
            </button>
          </form>

          {syncMessage && (
            <div className="rounded-xl bg-surface-2/85 px-3 py-2 text-xs text-fg/85">
              {syncMessage}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
