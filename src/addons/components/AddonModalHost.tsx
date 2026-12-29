import { X } from "../../icons";
import { useTranslation } from "react-i18next";
import { addonRuntime } from "../addonRuntime";
import { useAddonStore } from "../addonStore";
import { AddonIframeView } from "./AddonIframeView";
import { AddonPermissionModal } from "./AddonPermissionModal";

export function AddonModalHost() {
  const { t } = useTranslation();
  const activeModal = useAddonStore((s) => s.activeModal);
  const pendingPermissionAddon = useAddonStore((s) => s.pendingPermissionAddon);
  const setPendingPermissionAddon = useAddonStore(
    (s) => s.setPendingPermissionAddon,
  );
  const pushToast = useAddonStore((s) => s.pushToast);
  const dismissToast = useAddonStore((s) => s.dismissToast);

  const permissionModal = pendingPermissionAddon ? (
    <AddonPermissionModal
      addon={pendingPermissionAddon}
      mode="approve"
      onCancel={() => {
        const target = pendingPermissionAddon;
        setPendingPermissionAddon(null);
        const name = target.manifest?.name ?? target.id;
        const tid = pushToast({
          addonId: "__system__",
          addonName: t("addons.title", { defaultValue: "Аддоны" }),
          message: t("addons.file_installed_disabled_toast", {
            name,
            defaultValue: `Аддон «${name}» установлен, но отключён до одобрения разрешений`,
          }),
          kind: "info",
        });
        window.setTimeout(() => dismissToast(tid), 4500);
      }}
      onApprove={() => {
        const target = pendingPermissionAddon;
        setPendingPermissionAddon(null);
        const name = target.manifest?.name ?? target.id;
        void addonRuntime
          .setAddonEnabled(target.id, true, true)
          .then(() => {
            const tid = pushToast({
              addonId: "__system__",
              addonName: t("addons.title", { defaultValue: "Аддоны" }),
              message: t("addons.file_installed_enabled_toast", {
                name,
                defaultValue: `Аддон «${name}» установлен и включён`,
              }),
              kind: "success",
            });
            window.setTimeout(() => dismissToast(tid), 4000);
          })
          .catch((err) => {
            const msg = err instanceof Error ? err.message : String(err);
            const tid = pushToast({
              addonId: "__system__",
              addonName: t("addons.title", { defaultValue: "Аддоны" }),
              message: t("addons.file_install_error_toast", {
                error: msg,
                defaultValue: `Не удалось установить аддон: ${msg}`,
              }),
              kind: "error",
            });
            window.setTimeout(() => dismissToast(tid), 5500);
          });
      }}
    />
  ) : null;

  if (!activeModal) return permissionModal;

  const close = () => {
    if (activeModal.kind === "confirm") activeModal.resolve(false);
    else activeModal.resolve();
  };

  if (activeModal.kind === "iframe") {
    const w = activeModal.width ? Math.min(920, Math.max(280, activeModal.width)) : 520;
    const h = activeModal.height ? Math.min(720, Math.max(200, activeModal.height)) : 420;
    return (
      <>
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
          <button
            type="button"
            onClick={close}
            aria-label="Close modal"
            className="absolute inset-0 bg-bg/70 backdrop-blur-sm"
          />
          <div
            style={{ width: `min(94vw, ${w}px)` }}
            className="relative z-10 overflow-hidden rounded-2xl bg-bg/95 shadow-2xl ring-1 ring-border-strong backdrop-blur-xl"
          >
            <div className="flex items-center justify-between gap-3 border-b border-border/45 px-4 py-3">
              <div className="min-w-0">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                  {activeModal.addonName}
                </div>
                <div className="truncate text-sm font-bold text-fg">
                  {activeModal.title}
                </div>
              </div>
              <button
                type="button"
                onClick={close}
                className="flex h-8 w-8 items-center justify-center rounded-xl text-muted transition-colors hover:bg-hover hover:text-fg"
              >
                <X size={16} weight="bold" />
              </button>
            </div>
            <AddonIframeView
              addonId={activeModal.addonId}
              file={activeModal.file}
              viewId={`modal:${activeModal.requestId}`}
              data={activeModal.data}
              style={{ height: `min(75vh, ${h}px)`, width: "100%" }}
            />
          </div>
        </div>
        {permissionModal}
      </>
    );
  }

  return (
    <>
      <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
        <button
          type="button"
          onClick={close}
          aria-label="Close dialog"
          className="absolute inset-0 bg-bg/70 backdrop-blur-sm"
        />
        <div className="relative z-10 w-full max-w-md rounded-2xl bg-bg/95 p-5 shadow-2xl ring-1 ring-border-strong backdrop-blur-xl">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
            {activeModal.addonName}
          </div>
          <h3 className="mt-0.5 text-base font-bold text-fg">{activeModal.title}</h3>
          <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-fg/80">
            {activeModal.message}
          </p>
          <div className="mt-5 flex justify-end gap-2">
            {activeModal.kind === "confirm" && (
              <button
                type="button"
                onClick={() => activeModal.resolve(false)}
                className="rounded-xl bg-surface px-4 py-2 text-xs font-semibold text-fg/80 ring-1 ring-border/50 transition-colors hover:bg-hover"
              >
                {t("addons.cancel", { defaultValue: "Cancel" })}
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                activeModal.kind === "confirm"
                  ? activeModal.resolve(true)
                  : activeModal.resolve()
              }
              className="rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-fg transition-opacity hover:opacity-90"
            >
              {t("addons.ok", { defaultValue: "OK" })}
            </button>
          </div>
        </div>
      </div>
      {permissionModal}
    </>
  );
}
