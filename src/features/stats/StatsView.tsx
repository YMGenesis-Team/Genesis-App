import { useCallback, useEffect, useState } from "react";
import {
  ArrowsLeftRight,
  CaretRight,
  ChartBar,
  Check,
  Clock,
  Copy,
  Disc,
  Fire,
  LinkBreak,
  MusicNotes,
  Trash,
  User,
  WifiHigh,
} from "@phosphor-icons/react";
import {
  isTauriRuntime,
  tauriApi,
  type ListeningStats,
} from "../../api/tauriApi";
import { useAppStore } from "../../store/appStore";
import { formatLocaleDate, formatLocaleTime } from "../../utils/formatLocale";
import { useTranslation } from "react-i18next";
import i18n from "../../i18n";

type StatsPeriod = "week" | "month" | "year" | "all";

const PERIODS: { id: StatsPeriod; labelKey: string }[] = [
  { id: "week", labelKey: "stats.nedelya" },
  { id: "month", labelKey: "stats.mesyats" },
  { id: "year", labelKey: "stats.god" },
  { id: "all", labelKey: "stats.vsyo_vremya" },
];

function formatDurationLong(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return i18n.t("stats.arg0_ch_arg1_min", { arg0: h, arg1: m });
  if (m > 0) return i18n.t("stats.arg0_min", { arg0: m });
  return i18n.t("stats.arg0_sek", { arg0: s });
}

function formatDayShort(dayKey: string): string {
  const parts = dayKey.split("-");
  if (parts.length !== 3) return dayKey;
  return `${parts[2]}.${parts[1]}`;
}

function formatSyncTimeAgo(unixSec: number | null | undefined): string {
  if (!unixSec) return i18n.t("stats.eshchyo_ne_bylo");
  const diff = Math.max(0, Math.floor(Date.now() / 1000) - unixSec);
  if (diff < 30) return i18n.t("stats.tolko_chto");
  if (diff < 60) return i18n.t("stats.arg0_s_nazad", { arg0: diff });
  const mins = Math.floor(diff / 60);
  if (mins < 60) return i18n.t("stats.arg0_min_nazad", { arg0: mins });
  const hours = Math.floor(mins / 60);
  if (hours < 24) return i18n.t("stats.arg0_ch_nazad", { arg0: hours });
  return formatLocaleDate(unixSec * 1000, {
    day: "2-digit",
    month: "2-digit",
  });
}

export function StatsView() {
  const { t } = useTranslation();
  const {
    wideLayout,
    statsSyncStatus,
    syncPreferences,
    refreshStatsSyncStatus,
    syncStatsNow,
    syncStatsWithAddress,
    removeStatsSyncPeer,
    navigate,
  } = useAppStore();
  const [period, setPeriod] = useState<StatsPeriod>("month");
  const [stats, setStats] = useState<ListeningStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [manualAddr, setManualAddr] = useState("");
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [copiedAddr, setCopiedAddr] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const load = useCallback(async (p: StatsPeriod) => {
    if (!isTauriRuntime()) return;
    setLoading(true);
    try {
      const data = await tauriApi.getListeningStats(p);
      setStats(data);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(period);
  }, [period, load, statsSyncStatus?.lastSyncAt]);

  useEffect(() => {
    void refreshStatsSyncStatus();
  }, [refreshStatsSyncStatus]);

  async function handleSync() {
    if (!isTauriRuntime()) return;
    setSyncing(true);
    setSyncMessage(null);
    try {
      await syncStatsNow();
      await load(period);
      setSyncMessage(t("stats.sinkhronizatsiya_zavershena"));
    } catch (err) {
      setSyncMessage(String(err));
    } finally {
      setSyncing(false);
    }
  }

  async function handleSyncPeer(addr: string) {
    if (!isTauriRuntime()) return;
    setSyncing(true);
    setSyncMessage(null);
    try {
      await syncStatsWithAddress(addr);
      await load(period);
      setManualAddr("");
      setSyncMessage(t("stats.sinkhronizatsiya_s_arg0_vypolnena", { arg0: addr }));
    } catch (err) {
      setSyncMessage(String(err));
    } finally {
      setSyncing(false);
    }
  }

  const localEndpoint =
    statsSyncStatus && statsSyncStatus.localPort > 0
      ? `${statsSyncStatus.localAddr}:${statsSyncStatus.localPort}`
      : "—";

  async function handleCopyEndpoint() {
    if (localEndpoint === "—") return;
    try {
      await navigator.clipboard.writeText(localEndpoint);
      setCopiedAddr(true);
      window.setTimeout(() => setCopiedAddr(false), 1600);
    } catch {
      // ignore
    }
  }

  async function handleClear() {
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    setConfirmClear(false);
    if (!isTauriRuntime()) return;
    await tauriApi.clearListeningStats();
    void load(period);
  }

  const maxDaySec = Math.max(
    1,
    ...(stats?.dailyActivity.map((d) => d.seconds) ?? [1]),
  );
  const maxHourSec = Math.max(
    1,
    ...(stats?.hourlyActivity.map((h) => h.seconds) ?? [1]),
  );

  return (
    <div
      className={`mx-auto space-y-8 px-8 py-10 pb-16 lg:px-12 ${
        wideLayout ? "max-w-none" : "max-w-6xl"
      }`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-fg sm:text-4xl">
            {t("stats.statistika")}
          </h1>
          {statsSyncStatus?.lastSyncAt && (
            <p className="text-xs text-muted">
              {t("stats.poslednyaya_sinkhronizatsiya")}{" "}
              {formatLocaleTime(statsSyncStatus.lastSyncAt * 1000, {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={syncing}
            onClick={() => void handleSync()}
            className="flex items-center gap-1.5 rounded-full bg-surface/80 px-3.5 py-2 text-xs font-semibold text-fg transition-colors hover:bg-accent/15 hover:text-accent disabled:opacity-50"
          >
            <ArrowsLeftRight
              size={14}
              weight="bold"
              className={syncing ? "animate-pulse" : ""}
            />
            {syncing ? t("stats.sinkhronizatsiya") : t("stats.sinkhronizirovat")}
          </button>
          <div className="flex items-center gap-1 rounded-full bg-surface/80 p-1">
            {PERIODS.map((p) => (
              <button
                key={p.id}
                onClick={() => setPeriod(p.id)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  period === p.id
                    ? "bg-accent text-accent-fg"
                    : "text-muted hover:text-fg"
                }`}
              >
                {t(p.labelKey)}
              </button>
            ))}
          </div>

          <button
            onClick={() => void handleClear()}
            className={`flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition-colors ${
              confirmClear
                ? "bg-danger text-white"
                : "bg-surface/80 text-muted hover:bg-danger/15 hover:text-danger"
            }`}
          >
            <Trash size={14} weight="bold" />
            {confirmClear ? t("stats.tochno_sbrosit") : t("stats.sbrosit")}
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl bg-surface/75 ring-1 ring-border/55 p-5">
          <div className="flex items-center gap-2 text-xs font-semibold text-muted">
            <Clock size={15} weight="duotone" className="text-accent" />
            {t("stats.vremya_proslushivaniya")}
          </div>
          <div className="mt-2 font-display text-2xl font-extrabold tabular-nums text-fg">
            {loading && !stats
              ? "—"
              : formatDurationLong(stats?.totalSeconds ?? 0)}
          </div>
        </div>

        <div className="rounded-2xl bg-surface/75 ring-1 ring-border/55 p-5">
          <div className="flex items-center gap-2 text-xs font-semibold text-muted">
            <Fire size={15} weight="duotone" className="text-accent" />
            {t("stats.dney_podryad")}
          </div>
          <div className="mt-2 font-display text-2xl font-extrabold tabular-nums text-fg">
            {loading && !stats ? "—" : `${stats?.streakDays ?? 0}`}
          </div>
        </div>

        <div className="rounded-2xl bg-surface/75 ring-1 ring-border/55 p-5">
          <div className="flex items-center gap-2 text-xs font-semibold text-muted">
            <MusicNotes size={15} weight="duotone" className="text-accent" />
            {t("stats.proslushivaniy_ff56d")}
          </div>
          <div className="mt-2 font-display text-2xl font-extrabold tabular-nums text-fg">
            {loading && !stats ? "—" : `${stats?.totalPlays ?? 0}`}
          </div>
        </div>

        <div className="rounded-2xl bg-surface/75 ring-1 ring-border/55 p-5">
          <div className="flex items-center gap-2 text-xs font-semibold text-muted">
            <ChartBar size={15} weight="duotone" className="text-accent" />
            {t("stats.unikalnykh")}
          </div>
          <div className="mt-2 font-display text-2xl font-extrabold tabular-nums text-fg">
            {loading && !stats ? "—" : `${stats?.uniqueTracks ?? 0}`}
          </div>
          <div className="mt-0.5 text-xs text-muted">
            {stats?.uniqueArtists ?? 0} {t("stats.ispolniteley")}
          </div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Daily Activity */}
        <div className="space-y-4 rounded-2xl bg-surface/75 ring-1 ring-border/55 p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-bold text-fg">
              {t("stats.aktivnost_po_dnyam")}
            </h2>
            <span className="text-xs text-subtle">{t("stats.poslednie_dni")}</span>
          </div>
          {!stats || stats.dailyActivity.length === 0 ? (
            <div className="flex h-36 items-center justify-center text-xs text-muted">
              {t("stats.poka_net_dannykh_za_vybrannyy")}
            </div>
          ) : (
            <div className="flex h-36 items-end gap-2 pt-2">
              {stats.dailyActivity.map((d) => {
                const pct = Math.max(8, Math.round((d.seconds / maxDaySec) * 100));
                return (
                  <div
                    key={d.dayKey}
                    title={t("stats.arg0_arg1_arg2_trekov", { arg0: d.dayKey, arg1: formatDurationLong(d.seconds), arg2: d.plays })}
                    className="flex h-full flex-1 flex-col items-center justify-end gap-1.5"
                  >
                    <div
                      style={{ height: `${pct}%` }}
                      className="w-full max-w-[28px] rounded-t-md bg-accent/80 transition-opacity hover:opacity-100"
                    />
                    <span className="font-mono text-[10px] text-subtle">
                      {formatDayShort(d.dayKey)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Hourly Rhythm */}
        <div className="space-y-4 rounded-2xl bg-surface/75 ring-1 ring-border/55 p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-bold text-fg">
              {t("stats.ritm_po_chasam_sutok")}
            </h2>
            <span className="text-xs text-subtle">00:00 — 23:00</span>
          </div>
          <div className="flex h-36 items-end gap-1 pt-2">
            {(stats?.hourlyActivity ?? Array.from({ length: 24 }, (_, hour) => ({ hour, seconds: 0 }))).map(
              (h) => {
                const pct =
                  h.seconds > 0
                    ? Math.max(8, Math.round((h.seconds / maxHourSec) * 100))
                    : 4;
                return (
                  <div
                    key={h.hour}
                    title={`${String(h.hour).padStart(2, "0")}:00 — ${formatDurationLong(h.seconds)}`}
                    className="flex h-full flex-1 flex-col items-center justify-end gap-1.5"
                  >
                    <div
                      style={{ height: `${pct}%` }}
                      className={`w-full rounded-t-sm ${
                        h.seconds > 0 ? "bg-accent/80" : "bg-surface-2"
                      }`}
                    />
                    <span className="font-mono text-[9px] text-subtle">
                      {h.hour % 6 === 0 ? String(h.hour).padStart(2, "0") : ""}
                    </span>
                  </div>
                );
              },
            )}
          </div>
        </div>
      </div>

      {/* Top Tracks & Top Artists */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Top Tracks */}
        <div className="space-y-3 rounded-2xl bg-surface/75 ring-1 ring-border/55 p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-sm font-bold text-fg">
              {t("stats.top_trekov")}
            </h2>
            <button
              type="button"
              onClick={() => navigate({ view: "favorites" })}
              className="flex items-center gap-1 text-xs font-semibold text-accent transition-opacity hover:opacity-80"
            >
              {t("stats.vse_lyubimye_treki")}
              <CaretRight size={13} weight="bold" />
            </button>
          </div>
          {!stats || stats.topTracks.length === 0 ? (
            <div className="py-8 text-center text-xs text-muted">
              {t("stats.poslushay_neskolko_trekov_i_zdes")}
            </div>
          ) : (
            <div className="space-y-1.5">
              {stats.topTracks.map((t, idx) => (
                <div
                  key={t.trackId}
                  className="flex items-center gap-3 rounded-xl px-2.5 py-2 transition-colors hover:bg-hover"
                >
                  <span className="w-5 text-right font-mono text-xs font-bold text-subtle">
                    {idx + 1}
                  </span>
                  <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-surface-2">
                    {t.coverUrl ? (
                      <img
                        src={t.coverUrl}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-subtle">
                        <Disc size={16} weight="duotone" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-semibold text-fg">
                      {t.title}
                    </div>
                    <div className="truncate text-xs text-muted">
                      {t.artist}
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="font-mono text-xs font-bold tabular-nums text-fg">
                      {t.plays}×
                    </div>
                    <div className="font-mono text-[10px] tabular-nums text-subtle">
                      {formatDurationLong(t.seconds)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Top Artists */}
        <div className="space-y-3 rounded-2xl bg-surface/75 ring-1 ring-border/55 p-5">
          <h2 className="font-display text-sm font-bold text-fg">
            {t("stats.top_ispolniteley")}
          </h2>
          {!stats || stats.topArtists.length === 0 ? (
            <div className="py-8 text-center text-xs text-muted">
              {t("stats.zdes_poyavyatsya_tvoi_samye_proslushivaemy")}
            </div>
          ) : (
            <div className="space-y-1.5">
              {stats.topArtists.map((a, idx) => (
                <div
                  key={a.artist}
                  className="flex items-center gap-3 rounded-xl px-2.5 py-2 transition-colors hover:bg-hover"
                >
                  <span className="w-5 text-right font-mono text-xs font-bold text-subtle">
                    {idx + 1}
                  </span>
                  <div className="h-10 w-10 shrink-0 overflow-hidden rounded-full bg-surface-2">
                    {a.coverUrl ? (
                      <img
                        src={a.coverUrl}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-subtle">
                        <User size={16} weight="duotone" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-semibold text-fg">
                      {a.artist}
                    </div>
                    <div className="text-xs text-muted">
                      {a.plays} {t("stats.proslushivaniy")}
                    </div>
                  </div>
                  <div className="shrink-0 font-mono text-xs font-bold tabular-nums text-fg">
                    {formatDurationLong(a.seconds)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Bottom: LAN Stats Sync & Connection History */}
      <div className="space-y-4 rounded-2xl bg-surface/75 p-5 ring-1 ring-border/55">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <WifiHigh size={17} weight="duotone" className="text-accent" />
            <div>
              <h2 className="font-display text-sm font-bold text-fg">
                {t("stats.sinkhronizatsiya_mezhdu_ustroystvami")}
              </h2>
              <p className="text-xs text-muted">
                {t("stats.pryamoy_obmen_po_wi_fi")}
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                <span
                  className={`rounded-full px-2 py-0.5 font-medium ${
                    syncPreferences.syncStats
                      ? "bg-accent/15 text-accent"
                      : "bg-surface-2 text-subtle"
                  }`}
                >
                  {t("stats.statistika_a04dc")}{" "}{syncPreferences.syncStats ? t("stats.vkl") : t("stats.vykl")}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 font-medium ${
                    syncPreferences.syncLyrics
                      ? "bg-accent/15 text-accent"
                      : "bg-surface-2 text-subtle"
                  }`}
                >
                  {t("stats.subtitry")}{" "}{syncPreferences.syncLyrics ? t("stats.vkl") : t("stats.vykl")}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 font-medium ${
                    syncPreferences.syncPins
                      ? "bg-accent/15 text-accent"
                      : "bg-surface-2 text-subtle"
                  }`}
                >
                  {t("stats.zakrepy")}{" "}{syncPreferences.syncPins ? t("stats.vkl") : t("stats.vykl")}
                </span>
                <button
                  type="button"
                  onClick={() => navigate({ view: "settings", tab: "general" })}
                  className="rounded-full bg-fg/[0.06] px-2.5 py-0.5 font-semibold text-fg/80 transition-colors hover:bg-fg/[0.12] hover:text-fg"
                >
                  {t("stats.nastroit")}
                </button>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-xl bg-bg/55 px-3 py-1.5 text-xs ring-1 ring-border/45">
            <span className="text-muted">{t("stats.adres")}</span>
            <span className="font-mono font-semibold text-fg">
              {localEndpoint}
            </span>
            <button
              type="button"
              aria-label={t("stats.skopirovat_adres")}
              onClick={() => void handleCopyEndpoint()}
              className="flex h-6 w-6 items-center justify-center rounded-md text-muted transition-colors hover:bg-hover hover:text-fg"
            >
              {copiedAddr ? (
                <Check size={13} weight="bold" className="text-emerald-400" />
              ) : (
                <Copy size={13} />
              )}
            </button>
          </div>
        </div>

        {(statsSyncStatus?.discoveredPeers.length ?? 0) > 0 && (
          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-subtle">
              {t("stats.naydeny_v_seti")}
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {statsSyncStatus!.discoveredPeers.map((peer) => (
                <div
                  key={peer.deviceId}
                  className="flex items-center justify-between gap-3 rounded-xl bg-surface-2/70 px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold text-fg">
                      {peer.deviceName}
                    </div>
                    <div className="truncate font-mono text-[11px] text-muted">
                      {peer.address}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={syncing}
                    onClick={() => void handleSyncPeer(peer.address)}
                    className="shrink-0 rounded-full bg-accent/15 px-3 py-1 text-xs font-semibold text-accent transition-colors hover:bg-accent hover:text-accent-fg disabled:opacity-50"
                  >
                    {t("stats.sinkhr")}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {(statsSyncStatus?.syncedPeers.length ?? 0) > 0 && (
          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-subtle">
              {t("stats.istoriya_soedineniy")}
            </div>
            <div className="space-y-1.5">
              {statsSyncStatus!.syncedPeers.map((peer) => (
                <div
                  key={peer.peerDeviceId}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-bg/45 px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold text-fg">
                      {peer.peerName}
                    </div>
                    <div className="truncate text-[11px] text-muted">
                      {formatSyncTimeAgo(peer.lastSyncAt)} · +
                      {peer.totalSyncedIn} {t("stats.polucheno")}{peer.totalSyncedOut}{" "}
                      {t("stats.otpravleno")}
                      {peer.lastAddr ? ` · ${peer.lastAddr}` : ""}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {peer.lastAddr && (
                      <button
                        type="button"
                        disabled={syncing}
                        onClick={() => void handleSyncPeer(peer.lastAddr)}
                        className="rounded-full bg-fg/10 px-3 py-1 text-xs font-semibold text-fg/90 transition-colors hover:bg-accent hover:text-accent-fg disabled:opacity-50"
                      >
                        {t("stats.obnovit")}
                      </button>
                    )}
                    <button
                      type="button"
                      title={t("stats.otvyazat_ustroystvo_iz_istorii_sinkhroniza")}
                      onClick={() => void removeStatsSyncPeer(peer.peerDeviceId)}
                      className="inline-flex items-center gap-1 rounded-full bg-danger/12 px-2.5 py-1 text-xs font-semibold text-danger transition-colors hover:bg-danger hover:text-white"
                    >
                      <LinkBreak size={13} weight="bold" />
                      {t("stats.otvyazat")}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (manualAddr.trim()) {
              void handleSyncPeer(manualAddr.trim());
            }
          }}
          className="flex flex-wrap items-center gap-2"
        >
          <input
            type="text"
            value={manualAddr}
            onChange={(e) => setManualAddr(e.target.value)}
            placeholder={t("stats.podklyuchit_po_ip_port_naprimer")}
            className="min-w-[220px] flex-1 rounded-xl bg-bg/60 px-3 py-2 font-mono text-xs text-fg ring-1 ring-border/45 placeholder:font-sans placeholder:text-subtle focus:ring-accent"
          />
          <button
            type="submit"
            disabled={syncing || !manualAddr.trim()}
            className="rounded-xl bg-surface-2 px-4 py-2 text-xs font-semibold text-fg ring-1 ring-border/45 transition-colors hover:bg-accent hover:text-accent-fg disabled:opacity-45"
          >
            {t("stats.podklyuchit")}
          </button>
        </form>

        {syncMessage && (
          <div className="rounded-xl bg-surface-2/80 px-3 py-2 text-xs text-fg/85">
            {syncMessage}
          </div>
        )}
      </div>
    </div>
  );
}
