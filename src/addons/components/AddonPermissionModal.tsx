import { ShieldCheck, ShieldWarning, WarningOctagon, Globe, X } from "@phosphor-icons/react";
import { useTranslation } from "react-i18next";
import { getHighestRisk, PERMISSION_META } from "../permissions";
import type { InstalledAddon, PermissionRisk } from "../types";

function riskBadgeStyle(risk: PermissionRisk): string {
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

export function AddonPermissionModal({
  addon,
  mode = "approve",
  onCancel,
  onApprove,
  onDisable,
}: {
  addon: InstalledAddon;
  mode?: "approve" | "inspect";
  onCancel: () => void;
  onApprove?: () => void;
  onDisable?: () => void;
}) {
  const { t } = useTranslation();
  const manifest = addon.manifest;
  if (!manifest) return null;

  const isInspect = mode === "inspect";
  const perms = manifest.permissions ?? [];
  const domains = manifest.networkDomains ?? [];
  const approvedPerms = new Set(addon.approvedPermissions ?? []);
  const approvedDomains = new Set(
    (addon.approvedNetworkDomains ?? []).map((d) => d.trim().toLowerCase()),
  );
  const hasPreviousApproval =
    approvedPerms.size > 0 || approvedDomains.size > 0;
  const highestRisk = getHighestRisk(perms);
  const RiskIcon =
    highestRisk === "dangerous"
      ? WarningOctagon
      : highestRisk === "elevated"
        ? ShieldWarning
        : ShieldCheck;

  return (
    <div className="fixed inset-0 z-[85] flex items-center justify-center p-4">
      <button
        type="button"
        onClick={onCancel}
        aria-label="Close"
        className="absolute inset-0 bg-bg/75 backdrop-blur-sm"
      />
      <div className="relative z-10 flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-bg/95 shadow-2xl ring-1 ring-border-strong backdrop-blur-xl">
        <div className="flex items-start justify-between gap-3 border-b border-border/45 px-5 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-2 ring-1 ring-border/45">
              <RiskIcon
                size={22}
                weight="duotone"
                className={
                  highestRisk === "dangerous"
                    ? "text-danger"
                    : highestRisk === "elevated"
                      ? "text-amber-300"
                      : "text-accent"
                }
              />
            </div>
            <div className="min-w-0">
              <h3 className="truncate text-base font-bold text-fg">
                {isInspect
                  ? t("addons.perm_inspect_title", {
                      defaultValue: "Addon permissions",
                    })
                  : t("addons.perm_modal_title", {
                      defaultValue: "Approve addon permissions",
                    })}
              </h3>
              <p className="truncate text-xs text-muted">
                {manifest.name} · v{manifest.version}
                {manifest.author ? ` · ${manifest.author}` : ""}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg p-1.5 text-muted hover:bg-hover hover:text-fg"
          >
            <X size={16} weight="bold" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ${riskBadgeStyle(
                highestRisk,
              )}`}
            >
              {t(`addons.risk_${highestRisk}`, {
                defaultValue: `Risk: ${highestRisk}`,
              })}
            </span>
            <span className="text-[11px] text-muted">
              {t("addons.token_isolated_note", {
                defaultValue: "Account OAuth tokens are never accessible to addons.",
              })}
            </span>
          </div>

          {perms.length === 0 ? (
            <div className="rounded-xl bg-surface/60 p-3 text-xs text-muted ring-1 ring-border/40">
              {t("addons.no_permissions", {
                defaultValue: "This addon does not request any special permissions.",
              })}
            </div>
          ) : (
            <div className="space-y-2">
              {perms.map((p) => {
                const meta = PERMISSION_META[p];
                const risk = meta?.risk ?? "dangerous";
                const isApproved = approvedPerms.has(p);
                const isNew = !isInspect && hasPreviousApproval && !isApproved;
                return (
                  <div
                    key={p}
                    className={`rounded-xl px-3.5 py-2.5 ring-1 ${
                      isNew
                        ? "bg-amber-500/8 ring-amber-500/35"
                        : "bg-surface/60 ring-border/40"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="truncate text-xs font-semibold text-fg">
                          {meta
                            ? t(meta.labelKey, { defaultValue: meta.defaultLabel })
                            : p}
                        </span>
                        {isNew && (
                          <span className="shrink-0 rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-amber-300 ring-1 ring-amber-500/35">
                            {t("addons.perm_new", { defaultValue: "New" })}
                          </span>
                        )}
                        {isInspect && (
                          <span
                            className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-semibold ring-1 ${
                              isApproved
                                ? "bg-emerald-500/12 text-emerald-300 ring-emerald-500/25"
                                : "bg-bg/70 text-muted ring-border/45"
                            }`}
                          >
                            {isApproved
                              ? t("addons.perm_approved", {
                                  defaultValue: "Approved",
                                })
                              : t("addons.perm_pending", {
                                  defaultValue: "Not approved",
                                })}
                          </span>
                        )}
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ${riskBadgeStyle(
                          risk,
                        )}`}
                      >
                        {risk}
                      </span>
                    </div>
                    {meta && (
                      <p className="mt-0.5 text-[11px] text-muted">
                        {t(meta.descKey, { defaultValue: meta.defaultDesc })}
                      </p>
                    )}
                    <div className="mt-1 font-mono text-[10px] text-subtle">{p}</div>
                  </div>
                );
              })}
            </div>
          )}

          {domains.length > 0 && (
            <div className="rounded-xl bg-surface/60 px-3.5 py-2.5 ring-1 ring-border/40">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-fg">
                <Globe size={14} weight="bold" className="text-amber-300" />
                <span>
                  {isInspect
                    ? t("addons.allowed_domains_inspect", {
                        defaultValue: "Network domains",
                      })
                    : t("addons.allowed_domains", {
                        defaultValue: "Requested network domains",
                      })}
                </span>
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {domains.map((d) => {
                  const domApproved = approvedDomains.has(
                    d.trim().toLowerCase(),
                  );
                  const domNew =
                    !isInspect && hasPreviousApproval && !domApproved;
                  return (
                    <span
                      key={d}
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-[11px] ring-1 ${
                        domNew
                          ? "bg-amber-500/12 text-amber-200 ring-amber-500/35"
                          : "bg-bg/75 text-fg/85 ring-border/50"
                      }`}
                    >
                      <span>{d}</span>
                      {domNew && (
                        <span className="rounded bg-amber-500/25 px-1 text-[9px] font-sans font-bold uppercase text-amber-300">
                          {t("addons.perm_new", { defaultValue: "New" })}
                        </span>
                      )}
                      {isInspect && !domApproved && (
                        <span className="rounded bg-bg/80 px-1 text-[9px] font-sans text-muted">
                          {t("addons.perm_pending", {
                            defaultValue: "Not approved",
                          })}
                        </span>
                      )}
                    </span>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-border/45 px-5 py-3.5">
          {isInspect ? (
            <>
              {addon.enabled && onDisable && (
                <button
                  type="button"
                  onClick={onDisable}
                  className="rounded-xl bg-danger/15 px-4 py-2 text-xs font-semibold text-danger ring-1 ring-danger/30 transition-colors hover:bg-danger/25"
                >
                  {t("addons.disable_addon", { defaultValue: "Disable" })}
                </button>
              )}
              <button
                type="button"
                onClick={onCancel}
                className="rounded-xl bg-surface px-4 py-2 text-xs font-semibold text-fg/85 ring-1 ring-border/50 transition-colors hover:bg-hover"
              >
                {t("addons.close", { defaultValue: "Close" })}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onCancel}
                className="rounded-xl bg-surface px-4 py-2 text-xs font-semibold text-fg/80 ring-1 ring-border/50 transition-colors hover:bg-hover"
              >
                {t("addons.cancel", { defaultValue: "Cancel" })}
              </button>
              <button
                type="button"
                onClick={onApprove}
                className="rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-fg transition-opacity hover:opacity-90"
              >
                {t("addons.approve_and_enable", {
                  defaultValue: "Allow & Enable",
                })}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
