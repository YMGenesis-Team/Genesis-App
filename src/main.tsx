import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./i18n";
import "./index.css";
import { App } from "./App";
import { HotkeyOverlayWindow } from "./features/player/HotkeyOverlayWindow";
import { AddonHudWindow } from "./addons/components/AddonHudWindow";

const windowParam =
  typeof window !== "undefined"
    ? new URLSearchParams(window.location.search).get("window")
    : null;

const isDesignExport =
  import.meta.env.DEV &&
  typeof window !== "undefined" &&
  new URLSearchParams(window.location.search).has("designExport");

async function bootstrap() {
  if (isDesignExport) {
    const { initDesignExportHarness } = await import("./designExport/mockHarness");
    await initDesignExportHarness();
  }

  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      {windowParam === "hotkey-hud" ? (
        <HotkeyOverlayWindow />
      ) : windowParam === "addon-hud" ? (
        <AddonHudWindow />
      ) : (
        <App />
      )}
    </StrictMode>,
  );
}

void bootstrap();
