import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useShallow } from "zustand/react/shallow";
import { ArrowClockwise, Sparkle, Stack } from "@phosphor-icons/react";
import { isTauriRuntime, tauriApi, type MonitorInfo } from "../../../api/tauriApi";
import { useAppStore } from "../../../store/appStore";
import { useIsMobile } from "../../../utils/isMobile";
import {
  SettingsGroup,
  SettingsNavRow,
  SettingsPickerRow,
  SettingsRow,
  SettingsSectionHeader,
  SettingsSegmented,
  SettingsSliderRow,
  SettingsSubpageHeader,
  SettingsSwitch,
  SettingsVisualGrid,
} from "../SettingsPrimitives";
import type { SettingsSubpageId } from "../settingsNavigation";

export function NpFocusSubpage({
  onBack,
  highlightedId,
}: {
  onBack: () => void;
  highlightedId: string | null;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();

  const {
    npFocusDelaySec,
    npFocusExitByGesture,
    npFocusMode,
    npFocusCoverScale,
    npFocusLyricsScale,
    npModernProgressPos,
    npModernLyricsAlign,
    setNpFocusDelaySec,
    setNpFocusExitByGesture,
    setNpFocusMode,
    setNpFocusCoverScale,
    setNpFocusLyricsScale,
    setNpModernProgressPos,
    setNpModernLyricsAlign,
  } = useAppStore(
    useShallow((s) => ({
      npFocusDelaySec: s.npFocusDelaySec,
      npFocusExitByGesture: s.npFocusExitByGesture,
      npFocusMode: s.npFocusMode,
      npFocusCoverScale: s.npFocusCoverScale,
      npFocusLyricsScale: s.npFocusLyricsScale,
      npModernProgressPos: s.npModernProgressPos,
      npModernLyricsAlign: s.npModernLyricsAlign,
      setNpFocusDelaySec: s.setNpFocusDelaySec,
      setNpFocusExitByGesture: s.setNpFocusExitByGesture,
      setNpFocusMode: s.setNpFocusMode,
      setNpFocusCoverScale: s.setNpFocusCoverScale,
      setNpFocusLyricsScale: s.setNpFocusLyricsScale,
      setNpModernProgressPos: s.setNpModernProgressPos,
      setNpModernLyricsAlign: s.setNpModernLyricsAlign,
    })),
  );

  return (
    <div className="space-y-6">
      <SettingsSubpageHeader
        backLabel={t("settings.nav_player", { defaultValue: "Плеер и «Сейчас играет»" })}
        onBack={onBack}
        title={t("settings.vid_fokusirovki")}
        description={t("settings.kak_vyglyadit_ekran_seychas_igraet")}
      />

      <SettingsGroup title={t("settings.np_focus_timing", { defaultValue: "Активация фокуса" })}>
        <SettingsSliderRow
          id="setting-np-focus-delay"
          highlighted={highlightedId === "setting-np-focus-delay"}
          title={t("settings.vremya_do_fokusirovki")}
          description={t("settings.cherez_skolko_sekund_bezdeystviya_skryvat")}
          min={0}
          max={30}
          step={1}
          value={Math.min(30, Math.max(0, npFocusDelaySec))}
          valueLabel={
            npFocusDelaySec <= 0
              ? t("settings.vykl")
              : t("settings.arg0_sek", { arg0: npFocusDelaySec })
          }
          onChange={setNpFocusDelaySec}
        />

        {!isMobile && (
          <SettingsRow
            id="setting-np-focus-gesture"
            highlighted={highlightedId === "setting-np-focus-gesture"}
            title={t("settings.vykhodit_iz_fokusa_zhestom")}
            description={t("settings.vyvodit_knopki_pri_bystrom_dvizhenii")}
            control={
              <SettingsSwitch
                checked={npFocusExitByGesture}
                label={t("settings.vykhodit_iz_fokusa_zhestom")}
                onChange={setNpFocusExitByGesture}
              />
            }
          />
        )}
      </SettingsGroup>

      <SettingsGroup title={t("settings.np_focus_layout", { defaultValue: "Отображение" })}>
        <SettingsPickerRow
          id="setting-np-focus-mode"
          highlighted={highlightedId === "setting-np-focus-mode"}
          title={t("settings.vid_fokusirovki")}
          description={t("settings.kak_vyglyadit_ekran_seychas_igraet")}
          columns={3}
          value={npFocusMode}
          onChange={setNpFocusMode}
          options={[
            { id: "standard", label: t("settings.standartnyy") },
            { id: "clean_lyrics", label: t("settings.chistyy_tekst") },
            { id: "modern", label: t("settings.modern") },
          ]}
        />

        {npFocusMode === "standard" && (
          <SettingsSliderRow
            title={t("settings.uvelichenie_oblozhki_v_fokuse")}
            description={t("settings.naskolko_uvelichivaetsya_oblozhka_pri_vkho")}
            min={100}
            max={135}
            step={5}
            value={Math.round(npFocusCoverScale * 100)}
            valueLabel={`${Math.round(npFocusCoverScale * 100)}%`}
            onChange={(v) => setNpFocusCoverScale(v / 100)}
          />
        )}

        {npFocusMode === "modern" && (
          <>
            <SettingsPickerRow
              title={t("settings.progress_v_rezhime_modern")}
              description={t("settings.kak_otobrazhaetsya_polosa_progressa_v")}
              columns={3}
              value={npModernProgressPos}
              onChange={setNpModernProgressPos}
              options={[
                { id: "title_fill", label: t("settings.na_nazvanii") },
                { id: "bottom", label: t("settings.snizu") },
                { id: "top", label: t("settings.sverkhu") },
              ]}
            />
            <SettingsPickerRow
              title={t("settings.pozitsiya_teksta_v_fokuse")}
              description={t("settings.gorizontalnoe_vyravnivanie_teksta_pesni_v")}
              columns={3}
              value={npModernLyricsAlign}
              onChange={setNpModernLyricsAlign}
              options={[
                { id: "left", label: t("settings.sleva") },
                { id: "center", label: t("settings.po_tsentru") },
                { id: "right", label: t("settings.sprava") },
              ]}
            />
          </>
        )}

        <SettingsSliderRow
          title={t("settings.uvelichenie_teksta_v_fokuse")}
          description={t("settings.masshtab_teksta_pesen_vo_vremya")}
          min={100}
          max={160}
          step={5}
          value={Math.round(npFocusLyricsScale * 100)}
          valueLabel={`${Math.round(npFocusLyricsScale * 100)}%`}
          onChange={(v) => setNpFocusLyricsScale(v / 100)}
        />
      </SettingsGroup>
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

  const {
    npCoverEffect,
    npCoverDissolveStrength,
    npCoverDissolveSpeed,
    npCoverDissolveAudioReactive,
    npCoverPulseStrength,
    setNpCoverEffect,
    setNpCoverDissolveStrength,
    setNpCoverDissolveSpeed,
    setNpCoverDissolveAudioReactive,
    setNpCoverPulseStrength,
  } = useAppStore(
    useShallow((s) => ({
      npCoverEffect: s.npCoverEffect,
      npCoverDissolveStrength: s.npCoverDissolveStrength,
      npCoverDissolveSpeed: s.npCoverDissolveSpeed,
      npCoverDissolveAudioReactive: s.npCoverDissolveAudioReactive,
      npCoverPulseStrength: s.npCoverPulseStrength,
      setNpCoverEffect: s.setNpCoverEffect,
      setNpCoverDissolveStrength: s.setNpCoverDissolveStrength,
      setNpCoverDissolveSpeed: s.setNpCoverDissolveSpeed,
      setNpCoverDissolveAudioReactive: s.setNpCoverDissolveAudioReactive,
      setNpCoverPulseStrength: s.setNpCoverPulseStrength,
    })),
  );

  return (
    <div className="space-y-6">
      <SettingsSubpageHeader
        backLabel={t("settings.nav_player", { defaultValue: "Плеер и «Сейчас играет»" })}
        onBack={onBack}
        title={t("settings.effekt_oblozhki")}
        description={t("settings.vizualnoe_oformlenie_oblozhki_na_ekrane")}
      />

      <SettingsGroup>
        <SettingsPickerRow
          id="setting-np-cover-effect"
          highlighted={highlightedId === "setting-np-cover-effect"}
          title={t("settings.effekt_oblozhki")}
          description={t("settings.vizualnoe_oformlenie_oblozhki_na_ekrane")}
          columns={3}
          value={npCoverEffect}
          onChange={setNpCoverEffect}
          options={[
            { id: "standard", label: t("settings.standartnyy") },
            { id: "dissolve", label: "Dissolve" },
            { id: "pulse", label: t("settings.puls_aura") },
          ]}
        />

        {npCoverEffect === "dissolve" && (
          <>
            <SettingsSliderRow
              title={t("settings.sila_dissolve")}
              description={t("settings.shirina_i_glubina_rastvoreniya_krayov")}
              min={20}
              max={100}
              step={5}
              value={Math.round(npCoverDissolveStrength * 100)}
              valueLabel={`${Math.round(npCoverDissolveStrength * 100)}%`}
              onChange={(v) => setNpCoverDissolveStrength(v / 100)}
            />
            <SettingsSliderRow
              title={t("settings.skorost_animatsii_dissolve")}
              description={t("settings.bazovaya_skorost_protsedurnogo_dvizheniya")}
              min={20}
              max={300}
              step={10}
              value={Math.round(npCoverDissolveSpeed * 100)}
              valueLabel={`${npCoverDissolveSpeed.toFixed(1)}×`}
              onChange={(v) => setNpCoverDissolveSpeed(v / 100)}
            />
            <SettingsRow
              title={t("settings.podstraivat_pod_ritm")}
              description={t("settings.uskoryaet_protsedurnuyu_animatsiyu_krayov")}
              control={
                <SettingsSwitch
                  checked={npCoverDissolveAudioReactive}
                  label={t("settings.podstraivat_dissolve_pod_ritm")}
                  onChange={setNpCoverDissolveAudioReactive}
                />
              }
            />
          </>
        )}

        {npCoverEffect === "pulse" && (
          <SettingsSliderRow
            title={t("settings.intensivnost_pulsatsii")}
            description={t("settings.yarkost_svecheniya_oreola_i_glubina")}
            min={30}
            max={100}
            step={5}
            value={Math.round(npCoverPulseStrength * 100)}
            valueLabel={`${Math.round(npCoverPulseStrength * 100)}%`}
            onChange={(v) => setNpCoverPulseStrength(v / 100)}
          />
        )}
      </SettingsGroup>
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
    playerBarStyle,
    playerFillEdgeEffect,
    playerBarInset,
    volumeDisplayMode,
    timelineWaveMode,
    timelineAccentColor,
    npFocusDelaySec,
    npFocusMode,
    npCoverEffect,
    npCoverDissolveStrength,
    npCoverPulseStrength,
    npShowArtistAvatars,
    hotkeyHudLayout,
    hotkeyHudEdge,
    hotkeyHudMonitor,
    volume,
    setPlayerBarStyle,
    setPlayerFillEdgeEffect,
    setPlayerBarInset,
    setVolumeDisplayMode,
    setTimelineWaveMode,
    setTimelineAccentColor,
    setNpShowArtistAvatars,
    setHotkeyHudLayout,
    setHotkeyHudEdge,
    setHotkeyHudMonitor,
    triggerHotkeyHud,
  } = useAppStore(
    useShallow((s) => ({
      playerBarStyle: s.playerBarStyle,
      playerFillEdgeEffect: s.playerFillEdgeEffect,
      playerBarInset: s.playerBarInset,
      volumeDisplayMode: s.volumeDisplayMode,
      timelineWaveMode: s.timelineWaveMode,
      timelineAccentColor: s.timelineAccentColor,
      npFocusDelaySec: s.npFocusDelaySec,
      npFocusMode: s.npFocusMode,
      npCoverEffect: s.npCoverEffect,
      npCoverDissolveStrength: s.npCoverDissolveStrength,
      npCoverPulseStrength: s.npCoverPulseStrength,
      npShowArtistAvatars: s.npShowArtistAvatars,
      hotkeyHudLayout: s.hotkeyHudLayout,
      hotkeyHudEdge: s.hotkeyHudEdge,
      hotkeyHudMonitor: s.hotkeyHudMonitor,
      volume: s.volume,
      setPlayerBarStyle: s.setPlayerBarStyle,
      setPlayerFillEdgeEffect: s.setPlayerFillEdgeEffect,
      setPlayerBarInset: s.setPlayerBarInset,
      setVolumeDisplayMode: s.setVolumeDisplayMode,
      setTimelineWaveMode: s.setTimelineWaveMode,
      setTimelineAccentColor: s.setTimelineAccentColor,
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
    npFocusMode === "modern"
      ? t("settings.modern")
      : npFocusMode === "clean_lyrics"
        ? t("settings.chistyy_tekst")
        : t("settings.standartnyy");

  const focusSummary =
    npFocusDelaySec <= 0
      ? t("settings.vykl")
      : `${focusModeLabel} · ${t("settings.arg0_sek", { arg0: npFocusDelaySec })}`;

  const coverSummary =
    npCoverEffect === "dissolve"
      ? `Dissolve · ${Math.round(npCoverDissolveStrength * 100)}%`
      : npCoverEffect === "pulse"
        ? `${t("settings.puls_aura")} · ${Math.round(npCoverPulseStrength * 100)}%`
        : t("settings.standartnyy");

  return (
    <div className="space-y-6">
      <SettingsSectionHeader
        title={t("settings.nav_player", { defaultValue: "Плеер и «Сейчас играет»" })}
        description={t("settings.player_section_desc", {
          defaultValue: "Нижняя панель, таймлайн, экран трека и уведомления",
        })}
      />

      <SettingsGroup title={t("settings.nizhniy_pleer_i_taymlayn", { defaultValue: "Нижний плеер и таймлайн" })}>
        {!isMobile && (
          <SettingsVisualGrid
            id="setting-player-style"
            highlighted={highlightedId === "setting-player-style"}
            title={t("settings.stil_nizhnego_pleera")}
            description={t("settings.klassicheskaya_polosa_progressa_ili_zapoln")}
            columns={2}
            value={playerBarStyle}
            onChange={setPlayerBarStyle}
            options={[
              {
                id: "classic",
                label: t("settings.klassicheskiy"),
                preview: (
                  <div className="flex h-12 w-full flex-col justify-between bg-bg/85 p-2">
                    <div className="h-1 w-full overflow-hidden rounded-full bg-fg/15">
                      <div className="h-full w-3/5 rounded-full bg-accent" />
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="h-4 w-4 rounded bg-surface-2" />
                      <div className="h-2 w-16 rounded bg-fg/25" />
                    </div>
                  </div>
                ),
              },
              {
                id: "fill",
                label: t("settings.zapolnyayushchiy"),
                preview: (
                  <div className="relative flex h-12 w-full items-center overflow-hidden bg-bg/85 p-2">
                    <div className="absolute inset-y-0 left-0 w-3/5 bg-accent/25" />
                    <div className="relative flex items-center gap-2">
                      <div className="h-4 w-4 rounded bg-surface-2" />
                      <div className="h-2 w-16 rounded bg-fg/35" />
                    </div>
                  </div>
                ),
              },
            ]}
          />
        )}

        {(isMobile || playerBarStyle === "fill") && (
          <SettingsRow
            id="setting-player-fill-edge"
            highlighted={highlightedId === "setting-player-fill-edge"}
            title={t("settings.oblachnaya_dymka_u_kraya_progressa")}
            description={t("settings.protsedurnyy_tuman_u_pravogo_kraya")}
            control={
              <SettingsSwitch
                checked={playerFillEdgeEffect === "cloud"}
                label={t("settings.oblachnaya_dymka_u_kraya_progressa")}
                onChange={(checked) =>
                  setPlayerFillEdgeEffect(checked ? "cloud" : "off")
                }
              />
            }
          />
        )}

        {!isMobile && (
          <SettingsRow
            id="setting-player-inset"
            highlighted={highlightedId === "setting-player-inset"}
            title={t("settings.pleer_sprava_ot_bokovoy_paneli")}
            description={t("settings.perenosit_nizhnyuyu_panel_pleera_pravee_78773")}
            control={
              <SettingsSwitch
                checked={playerBarInset}
                label={t("settings.pleer_sprava_ot_bokovoy_paneli")}
                onChange={setPlayerBarInset}
              />
            }
          />
        )}

        {!isMobile && (
          <SettingsPickerRow
            id="setting-volume-display"
            highlighted={highlightedId === "setting-volume-display"}
            title={t("settings.indikator_gromkosti")}
            description={t("settings.kak_otobrazhat_ikonku_i_protsent")}
            desktopMode="select"
            value={volumeDisplayMode}
            onChange={setVolumeDisplayMode}
            options={[
              {
                id: "hover_beside_slider",
                label: t("settings.sprava_ot_poloski_pri_navedenii"),
              },
              { id: "icon_only", label: t("settings.tolko_ikonka") },
              {
                id: "hover_replace_icon",
                label: t("settings.vmesto_ikonki_pri_navedenii"),
              },
              {
                id: "always_replace_icon",
                label: t("settings.vsegda_vmesto_ikonki"),
              },
              {
                id: "always_beside_icon",
                label: t("settings.vsegda_sprava_ot_ikonki"),
              },
            ]}
          />
        )}

        <SettingsPickerRow
          id="setting-timeline-wave"
          highlighted={highlightedId === "setting-timeline-wave"}
          title={t("settings.volna_na_taymlayne")}
          columns={3}
          value={timelineWaveMode}
          onChange={setTimelineWaveMode}
          options={[
            { id: "everywhere", label: t("settings.vezde") },
            { id: "now_playing", label: t("settings.tolko_v_seychas_igraet") },
            { id: "off", label: t("settings.vyklyuchena") },
          ]}
        />

        <SettingsRow
          id="setting-timeline-accent"
          highlighted={highlightedId === "setting-timeline-accent"}
          title={t("settings.aktsentnyy_tsvet_progressa_treka")}
          description={t("settings.esli_vyklyucheno_zapolnennaya_chast_polosy")}
          control={
            <SettingsSwitch
              checked={timelineAccentColor}
              label={t("settings.aktsentnyy_tsvet_progressa_treka")}
              onChange={setTimelineAccentColor}
            />
          }
        />
      </SettingsGroup>

      <SettingsGroup title={t("settings.seychas_igraet")}>
        <SettingsRow
          id="setting-np-artist-avatars"
          highlighted={highlightedId === "setting-np-artist-avatars"}
          title={t("settings.avatarki_ispolniteley")}
          description={t("settings.pokazyvat_kruglye_foto_ispolniteley_sleva")}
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
            highlightedId === "setting-np-focus-gesture"
          }
          icon={<Stack size={18} weight="duotone" />}
          iconClassName="bg-amber-500/15 text-amber-400"
          title={t("settings.vid_fokusirovki")}
          description={t("settings.np_focus_short_desc", {
            defaultValue: "Задержка скрытия кнопок, режим и масштаб",
          })}
          value={focusSummary}
          onClick={() => onOpenSubpage("np-focus")}
        />

        <SettingsNavRow
          id="setting-np-cover-effect"
          highlighted={highlightedId === "setting-np-cover-effect"}
          icon={<Sparkle size={18} weight="duotone" />}
          iconClassName="bg-fuchsia-500/15 text-fuchsia-400"
          title={t("settings.effekt_oblozhki")}
          description={t("settings.np_cover_short_desc", {
            defaultValue: "Dissolve, пульс-аура и реакция на ритм",
          })}
          value={coverSummary}
          onClick={() => onOpenSubpage("np-cover")}
        />
      </SettingsGroup>

      {!isMobile && (
        <SettingsGroup title={t("settings.uvedomleniya")}>
          <SettingsRow
            id="setting-hud-layout"
            highlighted={highlightedId === "setting-hud-layout"}
            stacked
            title={t("settings.vneshniy_vid_uvedomleniy")}
            description={t("settings.kak_otobrazhayutsya_vsplyvayushchie_uvedom")}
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
            description={t("settings.na_kakom_ekrane_pokazyvat_globalnoe")}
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
              description={t("settings.s_kakoy_storony_ekrana_pokazyvat")}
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
