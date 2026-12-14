import { useShallow } from "zustand/react/shallow";
import { useAppStore } from "../../store/appStore";
import { HotkeyHudCard } from "./HotkeyHudCard";

export function HotkeyHud() {
  const { hotkeyHudVisible, hotkeyHudPayload, hotkeyHudLayout, hotkeyHudEdge } =
    useAppStore(
      useShallow((s) => ({
        hotkeyHudVisible: s.hotkeyHudVisible,
        hotkeyHudPayload: s.hotkeyHudPayload,
        hotkeyHudLayout: s.hotkeyHudLayout,
        hotkeyHudEdge: s.hotkeyHudEdge,
      })),
    );

  if (!hotkeyHudPayload) return null;

  const layout = hotkeyHudPayload.layout ?? hotkeyHudLayout;
  const edge = hotkeyHudPayload.edge ?? hotkeyHudEdge;
  const isVertical = layout === "edge_vertical";

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={hotkeyHudPayload.title}
      className={
        isVertical
          ? `pointer-events-none fixed inset-0 z-[90] flex items-center py-4 ${
              edge === "left" ? "justify-start pl-4" : "justify-end pr-4"
            }`
          : "pointer-events-none fixed inset-0 z-[90] flex items-center justify-center p-4"
      }
    >
      <HotkeyHudCard payload={hotkeyHudPayload} visible={hotkeyHudVisible} />
    </div>
  );
}
