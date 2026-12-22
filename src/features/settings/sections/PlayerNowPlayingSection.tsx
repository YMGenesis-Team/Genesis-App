import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useShallow } from "zustand/react/shallow";
import { ArrowClockwise, Faders, Sparkle, Stack } from "../../../icons";
import { isTauriRuntime, tauriApi, type MonitorInfo } from "../../../api/tauriApi";
import { useAppStore } from "../../../store/appStore";
import { useIsMobile } from "../../../utils/isMobile";
import {
  SettingsGroup,
  SettingsNavRow,
  SettingsRow,
  SettingsSectionHeader,
  SettingsSegmented,
  SettingsSubpageHeader,
  SettingsSwitch,
} from "../SettingsPrimitives";
import type { SettingsSubpageId } from "../settingsNavigation";
import { AccentAndBackdropModule } from "../modules/AccentAndBackdropModule";
import { NowPlayingCoverModule } from "../modules/NowPlayingCoverModule";
import { NowPlayingViewModule } from "../modules/NowPlayingViewModule";
import { NpButtonLayoutEditor } from "../modules/NpButtonLayoutEditor";
import { PlayerBarModule, TimelineModule } from "../modules/PlayerBarModule";

export function NpFocusSubpage({
  onBack,
  highlightedId,
}: {
  onBack: () => void;
  highlightedId: string | null;
}) {
  const { t } = useTranslation();

  return (
    <div className="space-y-6">
      <SettingsSubpageHeader
        backLabel={t("settings.nav_player", { defaultValue: "Плеер и «Сейчас играет»" })}
        onBack={onBack}
        title={t("settings.vid_seychas_igraet_i_fokus", { defaultValue: "Вид и фокус" })}
      />
      <NowPlayingViewModule highlightedId={highlightedId} />
    </div>
  );
}

export function NpCoverSubpage({
  onBack,
  highlightedId,
}: {
  onBack: () => void;
  highlightedId: string | null;
}) {
  const { t } = useTranslation();

  return (
    <div className="space-y-6">
      <SettingsSubpageHeader
        backLabel={t("settings.nav_player", { defaultValue: "Плеер и «Сейчас играет»" })}
        onBack={onBack}
        title={t("settings.effekt_oblozhki")}
      />
      <NowPlayingCoverModule highlightedId={highlightedId} />
    </div>
  );
}

export function NpButtonsSubpage({
  onBack,
}: {
  onBack: () => void;
}) {
  const { t } = useTranslation();

  return (
    <div className="space-y-6">
      <SettingsSubpageHeader
        backLabel={t("settings.nav_player", { defaultValue: "Плеер и «Сейчас играет»" })}
        onBack={onBack}
        title={t("settings.raspolozhenie_knopok_np", { defaultValue: "Расположение кнопок" })}
      />
      <NpButtonLayoutEditor />
    </div>
  );
}

export function PlayerNowPlayingSection({
  highlightedId,
  onOpenSubpage,
}: {
  highlightedId: string | null;
  onOpenSubpage: (subpage: SettingsSubpageId) => void;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const [monitors, setMonitors] = useState<MonitorInfo[]>([]);

  const {
    npFocusDelaySec,
    npFocusMode,
    npCoverEffect,
    npCoverDissolveStrength,
    npCoverPulseStrength,
    npShowArtistAvatars,
    npButtonLayout,
    hotkeyHudLayout,
    hotkeyHudEdge,
    hotkeyHudMonitor,
    volume,
    setNpShowArtistAvatars,
    setHotkeyHudLayout,
    setHotkeyHudEdge,
    setHotkeyHudMonitor,
    triggerHotkeyHud,
  } = useAppStore(
    useShallow((s) => ({
      npFocusDelaySec: s.npFocusDelaySec,
      npFocusMode: s.npFocusMode,
      npCoverEffect: s.npCoverEffect,
      npCoverDissolveStrength: s.npCoverDissolveStrength,
      npCoverPulseStrength: s.npCoverPulseStrength,
      npShowArtistAvatars: s.npShowArtistAvatars,
      npButtonLayout: s.npButtonLayout,
      hotkeyHudLayout: s.hotkeyHudLayout,
      hotkeyHudEdge: s.hotkeyHudEdge,
      hotkeyHudMonitor: s.hotkeyHudMonitor,
      volume: s.volume,
      setNpShowArtistAvatars: s.setNpShowArtistAvatars,
      setHotkeyHudLayout: s.setHotkeyHudLayout,
      setHotkeyHudEdge: s.setHotkeyHudEdge,
      setHotkeyHudMonitor: s.setHotkeyHudMonitor,
      triggerHotkeyHud: s.triggerHotkeyHud,
    })),
  );

  function refreshMonitors() {
    if (isMobile || !isTauriRuntime()) return;
    void tauriApi
      .listMonitors()
      .then((list) => setMonitors(list))
      .catch(() => {});
  }

  useEffect(() => {
    refreshMonitors();
  }, [isMobile]);

  const focusModeLabel =
    !isMobile && npFocusMode === "custom"
      ? t("settings.svoy_konstruktor", { defaultValue: "Свой (Конструктор)" })
      : npFocusMode === "modern"
        ? t("settings.modern")
        : t("settings.standartnyy");

  const focusSummary =
    npFocusDelaySec <= 0
      ? `${focusModeLabel} · ${t("settings.vykl")}`
      : `${focusModeLabel} · ${t("settings.arg0_sek", { arg0: npFocusDelaySec })}`;

  const coverSummary =
    npCoverEffect === "dissolve"
      ? `Dissolve · ${Math.round(npCoverDissolveStrength * 100)}%`
      : npCoverEffect === "pulse"
        ? `${t("settings.puls_aura")} · ${Math.round(npCoverPulseStrength * 100)}%`
        : t("settings.standartnyy");

  const visibleButtonsCount =
    npButtonLayout.top.length +
    npButtonLayout.primary.length +
    npButtonLayout.capsule.length;

  return (
    <div className="space-y-6">
      <SettingsSectionHeader
        title={t("settings.nav_player", { defaultValue: "Плеер и «Сейчас играет»" })}
      />

      <PlayerBarModule highlightedId={highlightedId} />

      <TimelineModule highlightedId={highlightedId} />

      <SettingsGroup title={t("settings.seychas_igraet")}>
        <SettingsRow
          id="setting-np-artist-avatars"
          highlighted={highlightedId === "setting-np-artist-avatars"}
          title={t("settings.avatarki_ispolniteley")}
          control={
            <SettingsSwitch
              checked={npShowArtistAvatars}
              label={t("settings.pokazyvat_avatarki_ispolniteley_v_seychas")}
              onChange={setNpShowArtistAvatars}
            />
          }
        />

        <SettingsNavRow
          id="setting-np-focus-mode"
          highlighted={
            highlightedId === "setting-np-focus-mode" ||
            highlightedId === "setting-np-focus-delay" ||
            highlightedId === "setting-np-focus-gesture" ||
            highlightedId === "setting-np-focus-button-only" ||
            highlightedId === "setting-np-standard-clean-lyrics" ||
            highlightedId === "setting-np-controls-on-cover" ||
            highlightedId === "setting-np-modern-no-lyrics-pos"
          }
          icon={<Stack size={18} weight="duotone" />}
          title={t("settings.vid_seychas_igraet_i_fokus", { defaultValue: "Вид и фокус" })}
          value={focusSummary}
          onClick={() => onOpenSubpage("np-focus")}
        />

        <SettingsNavRow
          id="setting-np-button-layout"
          highlighted={highlightedId === "setting-np-button-layout"}
          icon={<Faders size={18} weight="duotone" />}
          title={t("settings.raspolozhenie_knopok_np", { defaultValue: "Расположение кнопок" })}
          value={String(visibleButtonsCount)}
          onClick={() => onOpenSubpage("np-buttons")}
        />

        <SettingsNavRow
          id="setting-np-cover-effect"
          highlighted={highlightedId === "setting-np-cover-effect"}
          icon={<Sparkle size={18} weight="duotone" />}
          title={t("settings.effekt_oblozhki")}
          value={coverSummary}
          onClick={() => onOpenSubpage("np-cover")}
        />
      </SettingsGroup>

      {/* Duplicated from Appearance section for easier discovery */}
      <AccentAndBackdropModule inModal />

      {!isMobile && (
        <SettingsGroup title={t("settings.uvedomleniya")}>
          <SettingsRow
            id="setting-hud-layout"
            highlighted={highlightedId === "setting-hud-layout"}
            stacked
            title={t("settings.vneshniy_vid_uvedomleniy")}
            control={
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 flex-1">
                  <SettingsSegmented
                    ariaLabel={t("settings.vneshniy_vid_uvedomleniy")}
                    columns={2}
                    value={hotkeyHudLayout}
                    onChange={setHotkeyHudLayout}
                    options={[
                      {
                        id: "center_horizontal",
                        label: t("settings.po_tsentru_gorizontalno"),
                      },
                      {
                        id: "edge_vertical",
                        label: t("settings.s_krayu_vertikalno"),
                      },
                    ]}
                  />
                </div>
                <button
                  type="button"
                  onClick={() =>
                    triggerHotkeyHud(
                      {
                        kind: "volume",
                        title: t("settings.gromkost"),
                        progress: Math.round(volume * 100),
                        forceShow: true,
                      },
                      isTauriRuntime() ? "global" : "app",
                    )
                  }
                  className="inline-flex min-h-[38px] shrink-0 items-center justify-center rounded-xl bg-bg/60 px-3.5 py-1.5 text-xs font-semibold text-fg/85 ring-1 ring-border/45 transition-colors hover:bg-hover hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  {t("settings.proverit")}
                </button>
              </div>
            }
          />

          <SettingsRow
            id="setting-hud-monitor"
            highlighted={highlightedId === "setting-hud-monitor"}
            title={t("settings.monitor_dlya_uvedomleniy")}
            control={
              <div className="flex items-center gap-2">
                <select
                  aria-label={t("settings.monitor_dlya_uvedomleniy")}
                  value={hotkeyHudMonitor}
                  onChange={(e) => setHotkeyHudMonitor(e.target.value)}
                  className="genesis-select max-w-[240px]"
                >
                  <option value="active">
                    {t("settings.aktivnyy_gde_fokus_kursor")}
                  </option>
                  <option value="primary">{t("settings.osnovnoy_monitor")}</option>
                  {monitors.map((mon) => (
                    <option key={mon.id} value={mon.id}>
                      {mon.name}
                    </option>
                  ))}
                  {hotkeyHudMonitor !== "active" &&
                    hotkeyHudMonitor !== "primary" &&
                    !monitors.some((m) => m.id === hotkeyHudMonitor) && (
                      <option value={hotkeyHudMonitor}>
                        {t("settings.otklyuchyonnyy_monitor_ispolzuetsya_osnovn")}
                      </option>
                    )}
                </select>
                <button
                  type="button"
                  onClick={refreshMonitors}
                  title={t("settings.obnovit_spisok_monitorov")}
                  aria-label={t("settings.obnovit_spisok_monitorov")}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-bg/60 text-fg/75 ring-1 ring-border/45 transition-colors hover:bg-hover hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  <ArrowClockwise size={15} weight="bold" />
                </button>
              </div>
            }
          />

          {hotkeyHudLayout === "edge_vertical" && (
            <SettingsRow
              id="setting-hud-edge"
              highlighted={highlightedId === "setting-hud-edge"}
              title={t("settings.kray_ekrana")}
              control={
                <SettingsSegmented
                  ariaLabel={t("settings.kray_ekrana")}
                  columns={2}
                  value={hotkeyHudEdge}
                  onChange={setHotkeyHudEdge}
                  options={[
                    { id: "left", label: t("settings.levyy_kray") },
                    { id: "right", label: t("settings.pravyy_kray") },
                  ]}
                />
              }
            />
          )}
        </SettingsGroup>
      )}
    </div>
  );
}
