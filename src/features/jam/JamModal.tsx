import { useEffect } from "react";
import { createPortal } from "react-dom";
import { useAppStore } from "../../store/appStore";
import { isMobilePlatform } from "../../utils/isMobile";
import { JamDrawerContent } from "./JamDrawerContent";

export function JamModal() {
  const jamModalOpen = useAppStore((s) => s.jamModalOpen);
  const setJamModalOpen = useAppStore((s) => s.setJamModalOpen);

  useEffect(() => {
    if (!jamModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setJamModalOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [jamModalOpen, setJamModalOpen]);

  if (!jamModalOpen || !isMobilePlatform()) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Jam-комната"
      onClick={() => setJamModalOpen(false)}
      className="fixed inset-0 z-[120] flex items-end justify-center bg-black/75 backdrop-blur-md"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}
        className="flex h-[88vh] w-full flex-col overflow-hidden rounded-t-3xl bg-bg/98 p-4 text-fg shadow-2xl ring-1 ring-border/60"
      >
        <JamDrawerContent onClose={() => setJamModalOpen(false)} />
      </div>
    </div>,
    document.body,
  );
}
