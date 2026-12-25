import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useShallow } from "zustand/react/shallow";
import {
  Desktop,
  DeviceMobile,
  Globe,
  Screencast,
  SpeakerHigh,
  Television,
} from "../../icons";
import { useAppStore } from "../../store/appStore";
import { isLocalOnlyDeviceId, resolveDeviceCategory } from "../../utils/deviceSync";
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

  const buttonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ bottom?: number; top?: number; right: number }>({
    bottom: 72,
    right: 16,
  });

  const updatePos = useCallback(() => {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    if (rect.top < 320) {
      setPos({
        top: rect.bottom + 10,
        right: Math.max(8, window.innerWidth - rect.right),
      });
    } else {
      setPos({
        bottom: Math.max(8, window.innerHeight - rect.top + 10),
        right: Math.max(8, window.innerWidth - rect.right),
      });
    }
  }, []);

  const ourId = bootstrap?.deviceId;
  const isRemoteControlling = Boolean(
    ynisonControlTargetId &&
      ourId &&
      ynisonControlTargetId !== ourId &&
      (isLocalOnlyDeviceId(ynisonControlTargetId) ||
        ynisonState?.connectionState !== "disconnected"),
  );
  const remoteTarget = isRemoteControlling
    ? ynisonState?.devices.find((d) => d.deviceId === ynisonControlTargetId) ??
      null
    : null;
  const targetCategory = remoteTarget
    ? resolveDeviceCategory(remoteTarget.deviceType, remoteTarget.rawDeviceType)
    : "desktop";

  useEffect(() => {
    if (!devicesPopoverOpen) return;
    updatePos();
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        buttonRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      setDevicesPopoverOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDevicesPopoverOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", updatePos);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", updatePos);
    };
  }, [devicesPopoverOpen, setDevicesPopoverOpen, updatePos]);

  return (
    <div className="relative">
      <button
        ref={buttonRef}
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
        {targetCategory === "speaker" ? (
          <SpeakerHigh
            size={18}
            weight={
              devicesPopoverOpen || isRemoteControlling ? "fill" : "regular"
            }
          />
        ) : targetCategory === "cast" ? (
          <Screencast
            size={18}
            weight={
              devicesPopoverOpen || isRemoteControlling ? "fill" : "regular"
            }
          />
        ) : targetCategory === "mobile" ? (
          <DeviceMobile
            size={18}
            weight={
              devicesPopoverOpen || isRemoteControlling ? "fill" : "regular"
            }
          />
        ) : targetCategory === "tv" ? (
          <Television
            size={18}
            weight={
              devicesPopoverOpen || isRemoteControlling ? "fill" : "regular"
            }
          />
        ) : targetCategory === "web" ? (
          <Globe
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

      {devicesPopoverOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={popoverRef}
            style={{
              top: pos.top,
              bottom: pos.bottom,
              right: pos.right,
              backgroundColor: "color-mix(in oklch, var(--bg) 92%, var(--fg) 4%)",
            }}
            className="animate-page-enter fixed z-[110] w-[296px] rounded-2xl p-2 shadow-2xl ring-1 ring-border-strong backdrop-blur-xl"
          >
            <DevicesDrawer />
          </div>,
          document.body,
        )}
    </div>
  );
}
