import { useEffect, useRef } from "react";
import { useShallow } from "zustand/react/shallow";
import { Desktop, Screencast, SpeakerHigh } from "@phosphor-icons/react";
import { useAppStore } from "../../store/appStore";
import { DevicesDrawer } from "./DevicesDrawer";
import { useTranslation } from "react-i18next";

export function DevicesPopoverButton() {
  const { t } = useTranslation();
  const {
    bootstrap,
    ynisonState,
    ynisonControlTargetId,
    devicesPopoverOpen,
    setDevicesPopoverOpen,
  } = useAppStore(
    useShallow((s) => ({
      bootstrap: s.bootstrap,
      ynisonState: s.ynisonState,
      ynisonControlTargetId: s.ynisonControlTargetId,
      devicesPopoverOpen: s.devicesPopoverOpen,
      setDevicesPopoverOpen: s.setDevicesPopoverOpen,
    })),
  );

  const containerRef = useRef<HTMLDivElement>(null);
  const ourId = bootstrap?.deviceId;
  const isRemoteControlling = Boolean(
    ynisonControlTargetId && ourId && ynisonControlTargetId !== ourId,
  );
  const remoteTarget = isRemoteControlling
    ? ynisonState?.devices.find((d) => d.deviceId === ynisonControlTargetId) ??
      null
    : null;

  useEffect(() => {
    if (!devicesPopoverOpen) return;
    const onDown = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setDevicesPopoverOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDevicesPopoverOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [devicesPopoverOpen, setDevicesPopoverOpen]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-label={t("devices.ustroystva_ynison")}
        title={
          isRemoteControlling
            ? t("devices.ustroystvo_arg0", { arg0: remoteTarget?.title ?? "Ynison" })
            : t("devices.ustroystva_ynison")
        }
        onClick={() => setDevicesPopoverOpen(!devicesPopoverOpen)}
        className={`relative flex h-9 w-9 items-center justify-center rounded-lg transition-colors hover:bg-hover ${
          devicesPopoverOpen || isRemoteControlling
            ? "text-accent"
            : "text-muted hover:text-fg"
        }`}
      >
        {remoteTarget?.deviceType === "speaker" ? (
          <SpeakerHigh
            size={18}
            weight={
              devicesPopoverOpen || isRemoteControlling ? "fill" : "regular"
            }
          />
        ) : remoteTarget?.deviceType === "dlna" ||
          remoteTarget?.deviceType === "chromecast" ? (
          <Screencast
            size={18}
            weight={
              devicesPopoverOpen || isRemoteControlling ? "fill" : "regular"
            }
          />
        ) : (
          <Desktop
            size={18}
            weight={
              devicesPopoverOpen || isRemoteControlling ? "fill" : "regular"
            }
          />
        )}
        {isRemoteControlling && (
          <span
            aria-hidden="true"
            className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-accent"
          />
        )}
      </button>

      {devicesPopoverOpen && (
        <div className="animate-page-enter absolute bottom-10 right-0 z-50 w-[304px] rounded-2xl bg-bg/92 p-2.5 shadow-2xl ring-1 ring-border-strong backdrop-blur-xl">
          <DevicesDrawer />
        </div>
      )}
    </div>
  );
}
