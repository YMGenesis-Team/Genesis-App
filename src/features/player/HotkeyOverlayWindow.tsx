import { useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { tauriApi, type HotkeyHudShowEvent } from "../../api/tauriApi";
import { changeAppLanguage } from "../../i18n";
import { HotkeyHudCard } from "./HotkeyHudCard";

export function HotkeyOverlayWindow() {
  const [event, setEvent] = useState<HotkeyHudShowEvent | null>(null);
  const [visible, setVisible] = useState(false);
  const seqRef = useRef<number>(0);
  const visibleRef = useRef<boolean>(false);

  useEffect(() => {
    document.documentElement.style.background = "transparent";
    document.body.style.background = "transparent";
    document.body.style.overflow = "hidden";
    document.body.style.margin = "0";
    document.body.style.userSelect = "none";
    const root = document.getElementById("root");
    if (root) {
      root.style.background = "transparent";
      root.style.overflow = "hidden";
    }

    const applyShow = (data: HotkeyHudShowEvent) => {
      seqRef.current = data.seq;
      const theme = data.payload.theme || "obsidian";
      document.documentElement.setAttribute("data-theme", theme);
      if (data.payload.accentRgb) {
        document.documentElement.style.setProperty(
          "--accent",
          `rgb(${data.payload.accentRgb})`,
        );
        document.documentElement.style.setProperty(
          "--accent-rgb",
          data.payload.accentRgb,
        );
      }
      setEvent(data);
      if (visibleRef.current) {
        setVisible(true);
      } else {
        requestAnimationFrame(() => {
          visibleRef.current = true;
          setVisible(true);
        });
      }
    };

    const unlistenShow = listen<HotkeyHudShowEvent>("hotkey-hud:show", (e) => {
      applyShow(e.payload);
    });

    const unlistenHide = listen<number>("hotkey-hud:hide", (e) => {
      if (e.payload === seqRef.current) {
        visibleRef.current = false;
        setVisible(false);
      }
    });

    const unlistenLang = listen<string>("app:language-changed", (e) => {
      if (typeof e.payload === "string" && e.payload.trim()) {
        void changeAppLanguage(e.payload);
      }
    });

    void tauriApi
      .hotkeyHudReady()
      .then((pending) => {
        if (pending && pending.seq > seqRef.current) {
          applyShow(pending);
        }
      })
      .catch(() => {});

    return () => {
      unlistenShow.then((fn) => fn());
      unlistenHide.then((fn) => fn());
      unlistenLang.then((fn) => fn());
    };
  }, []);

  if (!event) return null;

  const isVertical = event.payload.layout === "edge_vertical";
  const edge = event.payload.edge === "left" ? "left" : "right";

  return (
    <div
      className={
        isVertical
          ? `flex h-dvh w-full items-center py-3 ${
              edge === "left" ? "justify-start pl-3" : "justify-end pr-3"
            }`
          : "flex h-dvh w-full items-center justify-center p-4"
      }
      style={{ background: "transparent" }}
    >
      <HotkeyHudCard payload={event.payload} visible={visible} />
    </div>
  );
}
