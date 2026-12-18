import { useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { tauriApi } from "../../api/tauriApi";
import type { AddonHudInit } from "../types";

export function AddonHudWindow() {
  const [init, setInit] = useState<AddonHudInit | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    document.documentElement.style.background = "transparent";
    document.documentElement.style.colorScheme = "normal";
    document.body.style.background = "transparent";
    document.body.style.colorScheme = "normal";
    document.body.style.overflow = "hidden";
    document.body.style.margin = "0";
    document.body.style.userSelect = "none";
    const root = document.getElementById("root");
    if (root) {
      root.style.background = "transparent";
      root.style.overflow = "hidden";
    }

    const params = new URLSearchParams(window.location.search);
    const label = params.get("label") ?? "";
    if (!label) return;

    void tauriApi.addonHudGetInit(label).then((res) => {
      if (res) setInit(res);
    });

    let unlistenReload: (() => void) | null = null;
    void listen<AddonHudInit>("addon-hud:reload", (ev) => {
      if (ev.payload && ev.payload.label === label) {
        setInit(ev.payload);
      }
    }).then((fn) => {
      unlistenReload = fn;
    });

    return () => {
      unlistenReload?.();
    };
  }, []);

  useEffect(() => {
    if (!init) return;

    const onMessage = (ev: MessageEvent) => {
      const win = iframeRef.current?.contentWindow;
      if (!win || ev.source !== win) return;
      const msg = ev.data;
      if (!msg || msg.__genesis !== true || msg.token !== init.token) return;

      if (msg.type === "rpc" && msg.method === "hud.startDragging") {
        void getCurrentWindow()
          .startDragging()
          .then(() => {
            win.postMessage(
              {
                __genesis: true,
                token: init.token,
                type: "rpc-res",
                id: msg.id,
                ok: true,
                result: true,
              },
              "*",
            );
          })
          .catch((err) => {
            win.postMessage(
              {
                __genesis: true,
                token: init.token,
                type: "rpc-res",
                id: msg.id,
                ok: false,
                error: err instanceof Error ? err.message : String(err),
              },
              "*",
            );
          });
        return;
      }

      void tauriApi.addonHudRelayToMain({
        addonId: init.addonId,
        hudId: init.hudId,
        label: init.label,
        token: init.token,
        msg,
      });
    };

    window.addEventListener("message", onMessage);

    let unlistenToHud: (() => void) | null = null;
    void listen<unknown>("addon-hud:to-hud", (ev) => {
      iframeRef.current?.contentWindow?.postMessage(ev.payload, "*");
    }).then((fn) => {
      unlistenToHud = fn;
    });

    return () => {
      window.removeEventListener("message", onMessage);
      unlistenToHud?.();
    };
  }, [init]);

  if (!init) return null;

  return (
    <iframe
      ref={iframeRef}
      title={init.label}
      sandbox="allow-scripts"
      srcDoc={init.srcdoc}
      style={{ background: "transparent", colorScheme: "normal" }}
      className="fixed inset-0 h-screen w-screen border-0 bg-transparent"
    />
  );
}
