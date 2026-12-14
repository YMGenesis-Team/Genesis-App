import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { App } from "./App";
import { HotkeyOverlayWindow } from "./features/player/HotkeyOverlayWindow";

const isHotkeyOverlayWindow =
  typeof window !== "undefined" &&
  new URLSearchParams(window.location.search).get("window") === "hotkey-hud";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {isHotkeyOverlayWindow ? <HotkeyOverlayWindow /> : <App />}
  </StrictMode>,
);
