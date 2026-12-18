import { CheckCircle, Info, Warning, WarningCircle, X } from "@phosphor-icons/react";
import { useAddonStore } from "../addonStore";

export function AddonToastHost() {
  const toasts = useAddonStore((s) => s.toasts);
  const dismissToast = useAddonStore((s) => s.dismissToast);

  if (toasts.length === 0) return null;

  return (
    <div className="pointer-events-none fixed bottom-24 right-4 z-[70] flex max-w-sm flex-col gap-2 sm:bottom-28 sm:right-6">
      {toasts.map((toast) => {
        const Icon =
          toast.kind === "success"
            ? CheckCircle
            : toast.kind === "warning"
              ? Warning
              : toast.kind === "error"
                ? WarningCircle
                : Info;
        const iconColor =
          toast.kind === "success"
            ? "text-emerald-400"
            : toast.kind === "warning"
              ? "text-amber-400"
              : toast.kind === "error"
                ? "text-danger"
                : "text-accent";

        return (
          <div
            key={toast.id}
            className="pointer-events-auto flex items-start gap-2.5 rounded-2xl bg-bg/92 px-3.5 py-2.5 shadow-2xl ring-1 ring-border-strong backdrop-blur-xl"
          >
            <Icon size={18} weight="fill" className={`mt-0.5 shrink-0 ${iconColor}`} />
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                {toast.addonName}
              </div>
              <div className="text-xs font-medium text-fg [overflow-wrap:anywhere]">
                {toast.message}
              </div>
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              className="rounded-lg p-1 text-muted transition-colors hover:bg-hover hover:text-fg"
              aria-label="Close"
            >
              <X size={13} weight="bold" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
