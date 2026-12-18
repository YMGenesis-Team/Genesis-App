import { Desktop, DeviceMobile, Devices, WifiHigh } from "@phosphor-icons/react";
import { useTranslation } from "react-i18next";
import type { StatDeviceSummary } from "../../api/tauriApi";
import { formatDurationLong } from "./statsUtils";

interface StatsDevicesSectionProps {
  deviceStats: StatDeviceSummary[];
  onOpenSync: () => void;
}

const DEVICE_BAR_COLORS = [
  "bg-accent",
  "bg-sky-400",
  "bg-emerald-400",
  "bg-amber-400",
  "bg-violet-400",
] as const;

function isMobileDevicePlatform(platform: string): boolean {
  const p = platform.toLowerCase();
  return p === "android" || p === "ios" || p === "mobile";
}

export function StatsDevicesSection({
  deviceStats,
  onOpenSync,
}: StatsDevicesSectionProps) {
  const { t } = useTranslation();

  if (deviceStats.length === 0) {
    return null;
  }

  const totalSeconds = Math.max(
    1,
    deviceStats.reduce((sum, d) => sum + d.seconds, 0),
  );
  const maxDeviceSeconds = Math.max(
    1,
    ...deviceStats.map((d) => d.seconds),
  );

  return (
    <section className="space-y-4 rounded-2xl bg-surface/65 p-4 ring-1 ring-border/45 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Devices size={17} weight="duotone" className="text-accent" />
          <div>
            <h2 className="font-display text-sm font-bold text-fg">
              {t("stats.sravnenie_ustroystv")}
            </h2>
            <p className="text-[11px] text-subtle">
              {deviceStats.length > 1
                ? t("stats.ustroystv_arg0", { arg0: deviceStats.length })
                : t("stats.sinkhroniziruy_dlya_sravneniya")}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenSync}
          className="inline-flex items-center gap-1.5 rounded-full bg-bg/55 px-3 py-1.5 text-xs font-semibold text-fg/85 ring-1 ring-border/45 transition-colors hover:bg-hover hover:text-accent"
        >
          <WifiHigh size={14} weight="duotone" className="text-accent" />
          {deviceStats.length <= 1
            ? t("stats.dobavit_ustroystvo")
            : t("stats.sinkhronizirovat")}
        </button>
      </div>

      {/* Stacked proportion bar */}
      <div className="flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full bg-surface-2">
        {deviceStats.map((dev, idx) => {
          const pct = Math.max(3, Math.round((dev.seconds / totalSeconds) * 100));
          const colorCls = DEVICE_BAR_COLORS[idx % DEVICE_BAR_COLORS.length];
          return (
            <div
              key={dev.deviceId}
              style={{ width: `${pct}%` }}
              className={`h-full transition-all duration-300 first:rounded-l-full last:rounded-r-full ${colorCls}`}
              title={`${dev.deviceName || t("stats.eto_ustroystvo")}: ${formatDurationLong(dev.seconds)}`}
            />
          );
        })}
      </div>

      {/* Device comparison cards */}
      <div
        className={`grid grid-cols-1 gap-3 sm:grid-cols-2 ${
          deviceStats.length >= 3 ? "lg:grid-cols-3" : ""
        }`}
      >
        {deviceStats.map((dev, idx) => {
          const sharePct = Math.round((dev.seconds / totalSeconds) * 100);
          const relPct = Math.max(
            4,
            Math.round((dev.seconds / maxDeviceSeconds) * 100),
          );
          const colorCls = DEVICE_BAR_COLORS[idx % DEVICE_BAR_COLORS.length];
          const mobile = isMobileDevicePlatform(dev.platform);
          const displayName = dev.deviceName.trim() || t("stats.eto_ustroystvo");

          return (
            <div
              key={dev.deviceId}
              className="flex flex-col justify-between gap-3 rounded-xl bg-bg/45 p-3.5 ring-1 ring-border/40"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className={`h-2.5 w-2.5 shrink-0 rounded-full ${colorCls}`}
                  />
                  <span className="shrink-0 text-muted">
                    {mobile ? (
                      <DeviceMobile size={16} weight="duotone" />
                    ) : (
                      <Desktop size={16} weight="duotone" />
                    )}
                  </span>
                  <span className="truncate text-xs font-semibold text-fg">
                    {displayName}
                  </span>
                  {dev.isCurrent && (
                    <span className="shrink-0 rounded-full bg-accent/15 px-2 py-0.5 text-[10px] font-semibold text-accent">
                      {t("stats.eto_ustroystvo")}
                    </span>
                  )}
                </div>

                <span className="shrink-0 font-mono text-xs font-bold tabular-nums text-fg/85">
                  {sharePct}%
                </span>
              </div>

              <div>
                <div className="font-display text-lg font-bold tabular-nums text-fg">
                  {formatDurationLong(dev.seconds)}
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
                  <div
                    style={{ width: `${relPct}%` }}
                    className={`h-full rounded-full transition-all duration-300 ${colorCls}`}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted tabular-nums">
                <span>
                  {dev.plays} {t("stats.zapuskov")}
                </span>
                <span>·</span>
                <span>
                  {dev.uniqueTracks} {t("stats.trekov_n")}
                </span>
                <span>·</span>
                <span>
                  {dev.activeDays} {t("stats.dn_n")}
                </span>
              </div>

              {(dev.topArtist || dev.peakHour !== null) && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/35 pt-2 text-[11px] text-subtle">
                  {dev.topArtist && (
                    <span className="min-w-0 truncate">
                      {t("stats.top_artist")}:{" "}
                      <span className="font-medium text-fg/85">
                        {dev.topArtist}
                      </span>
                    </span>
                  )}
                  {dev.peakHour !== null && (
                    <span className="shrink-0 font-mono">
                      {t("stats.pik_chas")}:{" "}
                      <span className="font-medium text-fg/85">
                        {String(dev.peakHour).padStart(2, "0")}:00
                      </span>
                    </span>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
