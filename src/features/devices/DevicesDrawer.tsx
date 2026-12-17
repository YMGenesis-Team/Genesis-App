import { useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  ArrowClockwise,
  Check,
  Desktop,
  DeviceMobile,
  Eye,
  Globe,
  Plugs,
  PlugsConnected,
  Screencast,
  SpeakerHigh,
  Television,
  X,
} from "@phosphor-icons/react";
import { isTauriRuntime, type YnisonDevice } from "../../api/tauriApi";
import { useAppStore } from "../../store/appStore";
import { useTranslation } from "react-i18next";
import i18n from "../../i18n";

function renderDeviceIcon(type: string) {
  switch (type) {
    case "speaker":
      return <SpeakerHigh size={17} weight="duotone" />;
    case "mobile":
      return <DeviceMobile size={17} weight="duotone" />;
    case "tv":
      return <Television size={17} weight="duotone" />;
    case "web":
      return <Globe size={17} weight="duotone" />;
    case "dlna":
    case "chromecast":
      return <Screencast size={17} weight="duotone" />;
    default:
      return <Desktop size={17} weight="duotone" />;
  }
}

function deviceTypeLabel(dev: YnisonDevice): string {
  if (dev.isCurrent) return i18n.t("devices.eto_ustroystvo");
  switch (dev.deviceType) {
    case "speaker":
      return i18n.t("devices.yandeks_stantsiya");
    case "mobile":
      return dev.appName ? i18n.t("devices.telefon_arg0", { arg0: dev.appName }) : i18n.t("devices.mobilnoe_ustroystvo");
    case "tv":
      return i18n.t("devices.televizor");
    case "web":
      return i18n.t("devices.brauzer");
    case "dlna":
      return "DLNA";
    case "chromecast":
      return "Chromecast";
    default:
      return dev.appName ? i18n.t("devices.pk_arg0", { arg0: dev.appName }) : i18n.t("devices.kompyuter");
  }
}

export function DevicesDrawer({ onSelected }: { onSelected?: () => void }) {
  const { t } = useTranslation();
  const {
    bootstrap,
    ynisonState,
    ynisonControlTargetId,
    hiddenYnisonDeviceIds,
    refreshYnisonState,
    selectYnisonDevice,
    setRemoteDeviceVolume,
    hideYnisonDevice,
    unhideAllYnisonDevices,
    disconnectYnison,
    reconnectYnison,
  } = useAppStore(
    useShallow((s) => ({
      bootstrap: s.bootstrap,
      ynisonState: s.ynisonState,
      ynisonControlTargetId: s.ynisonControlTargetId,
      hiddenYnisonDeviceIds: s.hiddenYnisonDeviceIds,
      refreshYnisonState: s.refreshYnisonState,
      selectYnisonDevice: s.selectYnisonDevice,
      setRemoteDeviceVolume: s.setRemoteDeviceVolume,
      hideYnisonDevice: s.hideYnisonDevice,
      unhideAllYnisonDevices: s.unhideAllYnisonDevices,
      disconnectYnison: s.disconnectYnison,
      reconnectYnison: s.reconnectYnison,
    })),
  );

  const [refreshing, setRefreshing] = useState(false);
  const [statusHint, setStatusHint] = useState<string | null>(null);
  const statusTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (statusTimerRef.current !== null) {
        window.clearTimeout(statusTimerRef.current);
      }
    };
  }, []);

  async function refresh(showFeedback = false) {
    if (!isTauriRuntime() || refreshing) return;
    setRefreshing(true);
    if (showFeedback) {
      setStatusHint(t("devices.poisk_ustroystv_9f203"));
    }
    try {
      await Promise.all([
        refreshYnisonState(),
        new Promise((resolve) => window.setTimeout(resolve, 450)),
      ]);
      if (showFeedback) {
        const count =
          useAppStore.getState().ynisonState?.devices.length ?? 0;
        setStatusHint(t("devices.naydeno_arg0", { arg0: count }));
        if (statusTimerRef.current !== null) {
          window.clearTimeout(statusTimerRef.current);
        }
        statusTimerRef.current = window.setTimeout(() => {
          setStatusHint(null);
        }, 2500);
      }
    } finally {
      setRefreshing(false);
    }
  }

  useEffect(() => {
    void refresh(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const devices = ynisonState?.devices ?? [];
  const ourId = bootstrap?.deviceId;
  const controlTargetId =
    ynisonControlTargetId ?? ynisonState?.activeDeviceId ?? ourId ?? null;
  const connState = ynisonState?.connectionState ?? "disconnected";

  const hiddenSet = new Set(hiddenYnisonDeviceIds);
  const visibleDevices = devices.filter(
    (dev) =>
      dev.isCurrent ||
      controlTargetId === dev.deviceId ||
      !hiddenSet.has(dev.deviceId),
  );
  const hiddenCount = devices.length - visibleDevices.length;

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-2 px-0.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="text-xs font-semibold text-fg">{t("devices.podklyuchenie")}</span>
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
              connState === "connected"
                ? "bg-emerald-500/15 text-emerald-400"
                : connState === "connecting"
                  ? "bg-amber-500/15 text-amber-300"
                  : "bg-fg/10 text-muted"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                connState === "connected"
                  ? "bg-emerald-400"
                  : connState === "connecting"
                    ? "bg-amber-300 animate-pulse"
                    : "bg-muted"
              }`}
            />
            {connState === "connected"
              ? t("devices.onlayn")
              : connState === "connecting"
                ? t("devices.podklyuchenie")
                : t("devices.oflayn")}
          </span>
        </div>

        <button
          type="button"
          aria-label={t("devices.poisk_ustroystv")}
          disabled={refreshing}
          onClick={() => void refresh(true)}
          className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-xl bg-fg/[0.08] px-3 text-[11px] font-semibold text-fg/90 transition-all hover:bg-fg/[0.15] active:scale-95 disabled:opacity-65"
        >
          <ArrowClockwise
            size={14}
            weight="bold"
            className={refreshing ? "animate-spin text-accent" : ""}
          />
          <span>{refreshing ? t("devices.poisk_dd4c3") : t("devices.poisk")}</span>
        </button>
      </div>

      {statusHint && (
        <div className="px-1 text-[11px] font-medium text-accent">
          {statusHint}
        </div>
      )}

      {ynisonState?.lastError && connState === "disconnected" && (
        <div className="rounded-xl bg-danger/10 px-3 py-2 text-[11px] text-danger">
          {ynisonState.lastError}
        </div>
      )}

      <div className="max-h-72 space-y-1.5 overflow-y-auto pr-0.5">
        {visibleDevices.length === 0 ? (
          <div className="rounded-xl bg-bg/45 px-3 py-4 text-center text-xs text-muted">
            {t("devices.net_aktivnykh_ustroystv_voydi_v")}
          </div>
        ) : (
          visibleDevices.map((dev) => {
            const isSelected = controlTargetId === dev.deviceId;
            return (
              <div
                key={dev.deviceId}
                className={`rounded-xl px-2.5 py-2 transition-colors ${
                  isSelected
                    ? "bg-accent/14 ring-1 ring-accent/40"
                    : "bg-bg/45 hover:bg-hover"
                } ${dev.isOffline ? "opacity-50" : ""}`}
              >
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={!dev.canBePlayer || dev.isOffline}
                    onClick={() => {
                      void selectYnisonDevice(dev.deviceId);
                      onSelected?.();
                    }}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left disabled:cursor-default"
                  >
                    <div
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                        isSelected
                          ? "bg-accent text-accent-fg"
                          : "bg-fg/[0.07] text-fg/80"
                      }`}
                    >
                      {renderDeviceIcon(dev.deviceType)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-semibold text-fg">
                        {dev.title}
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] text-muted">
                        <span className="truncate">{deviceTypeLabel(dev)}</span>
                        {dev.isActive && (
                          <span className="shrink-0 text-accent">{t("devices.igraet")}</span>
                        )}
                      </div>
                    </div>
                    {isSelected && (
                      <Check
                        size={15}
                        weight="bold"
                        className="shrink-0 text-accent"
                      />
                    )}
                  </button>

                  {!dev.isCurrent && !isSelected && (
                    <button
                      type="button"
                      title={t("devices.skryt_ustroystvo_iz_spiska")}
                      aria-label={t("devices.skryt_arg0", { arg0: dev.title })}
                      onClick={() => hideYnisonDevice(dev.deviceId)}
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-muted/75 transition-colors hover:bg-fg/10 hover:text-fg"
                    >
                      <X size={13} weight="bold" />
                    </button>
                  )}
                </div>

                {!dev.isCurrent && !dev.isOffline && (
                  <div className="mt-2 flex items-center gap-2 border-t border-border/30 pt-2">
                    <SpeakerHigh size={13} className="shrink-0 text-muted" />
                    <input
                      type="range"
                      min={0}
                      max={100}
                      aria-label={t("devices.gromkost_arg0", { arg0: dev.title })}
                      value={Math.round(dev.volume * 100)}
                      onChange={(e) =>
                        setRemoteDeviceVolume(
                          dev.deviceId,
                          Number(e.target.value) / 100,
                        )
                      }
                      className="genesis-slider h-3 flex-1"
                    />
                    <span className="w-8 text-right font-mono text-[10px] tabular-nums text-muted">
                      {Math.round(dev.volume * 100)}%
                    </span>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/35 pt-2">
        {hiddenCount > 0 ? (
          <button
            type="button"
            onClick={unhideAllYnisonDevices}
            className="inline-flex min-h-[30px] items-center gap-1.5 rounded-lg px-2 text-[11px] font-medium text-muted transition-colors hover:bg-fg/[0.06] hover:text-fg"
          >
            <Eye size={13} weight="bold" />
            <span>{t("devices.pokazat_skrytye")}{hiddenCount})</span>
          </button>
        ) : (
          <span />
        )}

        {connState === "disconnected" ? (
          <button
            type="button"
            onClick={() => void reconnectYnison()}
            className="inline-flex min-h-[30px] items-center gap-1.5 rounded-xl bg-accent/15 px-3 text-[11px] font-semibold text-accent transition-colors hover:bg-accent/25"
          >
            <PlugsConnected size={14} weight="bold" />
            <span>{t("devices.podklyuchitsya")}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void disconnectYnison()}
            className="inline-flex min-h-[30px] items-center gap-1.5 rounded-xl bg-danger/12 px-3 text-[11px] font-semibold text-danger transition-colors hover:bg-danger/22"
          >
            <Plugs size={14} weight="bold" />
            <span>{t("devices.otklyuchitsya")}</span>
          </button>
        )}
      </div>
    </div>
  );
}
