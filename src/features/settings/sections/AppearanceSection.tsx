import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { useShallow } from "zustand/react/shallow";
import { ArrowCounterClockwise, Palette } from "@phosphor-icons/react";
import { useAppStore } from "../../../store/appStore";
import { useIsMobile } from "../../../utils/isMobile";
import {
  SettingsGroup,
  SettingsPickerRow,
  SettingsRow,
  SettingsSectionHeader,
  SettingsSliderRow,
  SettingsSwitch,
  SettingsVisualGrid,
} from "../SettingsPrimitives";

function getAccentPresets(t: TFunction) {
  return [
    { label: t("settings.fioletovyy"), rgb: "124, 92, 255" },
    { label: t("settings.malinovyy"), rgb: "244, 63, 94" },
    { label: t("settings.yantarnyy"), rgb: "245, 158, 11" },
    { label: t("settings.izumrudnyy"), rgb: "16, 185, 129" },
    { label: t("settings.nebesnyy"), rgb: "56, 189, 248" },
    { label: t("settings.korallovyy"), rgb: "251, 113, 133" },
    { label: t("settings.laym"), rgb: "163, 230, 53" },
    { label: t("settings.indigo"), rgb: "99, 102, 241" },
  ] as const;
}

function rgbStringToHex(rgb: string): string {
  const parts = rgb
    .split(",")
    .map((n) => Math.max(0, Math.min(255, Number(n.trim()) || 0)));
  const safe = parts.length === 3 ? parts : [124, 92, 255];
  return `#${safe.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
}

function hexToRgbString(hex: string): string {
  const clean = hex.replace("#", "").trim();
  if (clean.length !== 6) return "124, 92, 255";
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some(Number.isNaN)) return "124, 92, 255";
  return `${r}, ${g}, ${b}`;
}

export function AppearanceSection({
  highlightedId,
}: {
  highlightedId: string | null;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const ACCENT_PRESETS = useMemo(() => getAccentPresets(t), [t]);

  const {
    accentMode,
    accentColorSource,
    customAccentRgb,
    customAccentSourceLabel,
    hasPlayedTrack,
    currentTrackRaw,
    backdropStyle,
    backdropScope,
    waveVisualStyle,
    waveTitleInvert,
    waveTitleInvertMode,
    waveTitleInvertStrength,
    wideLayout,
    hideTabLabels,
    showQuickAccessDock,
    highlightNewReleases,
    uiScale,
    setAccentMode,
    setAccentColorSource,
    setCustomAccentColor,
    setAccentFromTrack,
    setBackdropStyle,
    setBackdropScope,
    setWaveVisualStyle,
    setWaveTitleInvert,
    setWaveTitleInvertMode,
    setWaveTitleInvertStrength,
    setWideLayout,
    setHideTabLabels,
    setShowQuickAccessDock,
    setHighlightNewReleases,
    setUiScale,
    resetUiScale,
  } = useAppStore(
    useShallow((s) => ({
      accentMode: s.accentMode,
      accentColorSource: s.accentColorSource,
      customAccentRgb: s.customAccentRgb,
      customAccentSourceLabel: s.customAccentSourceLabel,
      hasPlayedTrack: s.hasPlayedTrack,
      currentTrackRaw: s.currentTrackRaw,
      backdropStyle: s.backdropStyle,
      backdropScope: s.backdropScope,
      waveVisualStyle: s.waveVisualStyle,
      waveTitleInvert: s.waveTitleInvert,
      waveTitleInvertMode: s.waveTitleInvertMode,
      waveTitleInvertStrength: s.waveTitleInvertStrength,
      wideLayout: s.wideLayout,
      hideTabLabels: s.hideTabLabels,
      showQuickAccessDock: s.showQuickAccessDock,
      highlightNewReleases: s.highlightNewReleases,
      uiScale: s.uiScale,
      setAccentMode: s.setAccentMode,
      setAccentColorSource: s.setAccentColorSource,
      setCustomAccentColor: s.setCustomAccentColor,
      setAccentFromTrack: s.setAccentFromTrack,
      setBackdropStyle: s.setBackdropStyle,
      setBackdropScope: s.setBackdropScope,
      setWaveVisualStyle: s.setWaveVisualStyle,
      setWaveTitleInvert: s.setWaveTitleInvert,
      setWaveTitleInvertMode: s.setWaveTitleInvertMode,
      setWaveTitleInvertStrength: s.setWaveTitleInvertStrength,
      setWideLayout: s.setWideLayout,
      setHideTabLabels: s.setHideTabLabels,
      setShowQuickAccessDock: s.setShowQuickAccessDock,
      setHighlightNewReleases: s.setHighlightNewReleases,
      setUiScale: s.setUiScale,
      resetUiScale: s.resetUiScale,
    })),
  );

  return (
    <div className="space-y-6">
      <SettingsSectionHeader
        title={t("settings.nav_appearance", { defaultValue: "Оформление" })}
        description={t("settings.tsvetovye_aktsenty_zhivoy_fon_vizualizatsi")}
      />

      <SettingsGroup title={t("settings.tsveta_i_aktsenty", { defaultValue: "Цвета и акценты" })}>
        <SettingsPickerRow
          id="setting-accent"
          highlighted={highlightedId === "setting-accent"}
          title={t("settings.tsvet_aktsentov")}
          description={t("settings.podstraivaet_knopki_i_polzunki_pod")}
          columns={3}
          value={accentMode}
          onChange={setAccentMode}
          options={[
            { id: "dynamic", label: t("settings.pod_tsvet_oblozhki") },
            { id: "tidal", label: t("settings.strogiy_belyy") },
            { id: "custom", label: t("settings.svoy_tsvet") },
          ]}
        />

        {accentMode === "custom" && (
          <div className="space-y-3 px-4 py-3.5 sm:px-5">
            <div className="flex flex-wrap items-center gap-2.5">
              <label className="flex min-h-[38px] cursor-pointer items-center gap-2.5 rounded-full bg-surface-2 px-3.5 py-1.5 text-xs font-semibold text-fg ring-1 ring-border/45 transition-colors hover:bg-hover">
                <input
                  type="color"
                  aria-label={t("settings.vybrat_svoy_aktsentnyy_tsvet")}
                  value={rgbStringToHex(customAccentRgb)}
                  onChange={(e) =>
                    setCustomAccentColor(hexToRgbString(e.target.value), null)
                  }
                  className="h-5 w-5 cursor-pointer rounded-full border-0 bg-transparent p-0"
                />
                <span>
                  {t("settings.palitra")}
                  {rgbStringToHex(customAccentRgb).toUpperCase()})
                </span>
              </label>

              {hasPlayedTrack && currentTrackRaw && (
                <button
                  type="button"
                  onClick={() => void setAccentFromTrack(currentTrackRaw)}
                  className="flex min-h-[38px] items-center gap-1.5 rounded-full bg-accent/15 px-3.5 py-1.5 text-xs font-semibold text-accent transition-colors hover:bg-accent/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  <Palette size={14} weight="duotone" />
                  {t("settings.vzyat_s_tekushchego_treka")}
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {ACCENT_PRESETS.map((preset) => {
                const selected = customAccentRgb === preset.rgb;
                return (
                  <button
                    key={preset.rgb}
                    type="button"
                    title={preset.label}
                    aria-label={preset.label}
                    aria-pressed={selected}
                    onClick={() => setCustomAccentColor(preset.rgb, null)}
                    style={{ backgroundColor: `rgb(${preset.rgb})` }}
                    className={`h-8 w-8 rounded-full transition-transform hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                      selected
                        ? "ring-2 ring-fg ring-offset-2 ring-offset-bg"
                        : ""
                    }`}
                  />
                );
              })}
            </div>

            {customAccentSourceLabel && (
              <div className="text-xs text-fg/65">
                {t("settings.istochnik_tsveta")}{" "}
                <span className="font-semibold text-fg">
                  {customAccentSourceLabel}
                </span>
              </div>
            )}
          </div>
        )}

        {accentMode === "dynamic" && (
          <SettingsPickerRow
            id="setting-accent-source"
            highlighted={highlightedId === "setting-accent-source"}
            title={t("settings.metod_vybora_aktsenta")}
            description={t("settings.metod_vybora_aktsenta_opisanie")}
            columns={2}
            value={accentColorSource}
            onChange={setAccentColorSource}
            options={[
              { id: "cover", label: t("settings.analiz_oblozhki") },
              { id: "yandex", label: t("settings.yandeks_muzyka") },
            ]}
          />
        )}
      </SettingsGroup>

      <SettingsGroup title={t("settings.zhivoy_fon")}>
        <SettingsVisualGrid
          id="setting-backdrop"
          highlighted={highlightedId === "setting-backdrop"}
          description={t("settings.tsveta_sheydera_berutsya_napryamuyu_iz")}
          columns={3}
          value={backdropStyle}
          onChange={setBackdropStyle}
          options={[
            {
              id: "gradient",
              label: t("settings.lyogkiy_gradient"),
              preview: (
                <div className="h-12 w-full bg-gradient-to-br from-indigo-500/45 via-purple-500/25 to-bg" />
              ),
            },
            {
              id: "shader",
              label: t("settings.sheyder_pod_oblozhku"),
              preview: (
                <div className="relative h-12 w-full overflow-hidden bg-bg">
                  <div className="absolute -left-2 -top-2 h-10 w-10 rounded-full bg-accent/60 blur-md" />
                  <div className="absolute -bottom-2 right-1 h-9 w-12 rounded-full bg-pink-500/45 blur-md" />
                </div>
              ),
            },
            {
              id: "cover_float",
              label: t("settings.plavayushchaya_oblozhka"),
              preview: (
                <div className="relative flex h-12 w-full items-center justify-center overflow-hidden bg-surface-2">
                  <div className="h-8 w-8 rotate-6 rounded-lg bg-gradient-to-tr from-sky-400/65 to-violet-500/65 blur-[1px]" />
                </div>
              ),
            },
            {
              id: "cover_static",
              label: t("settings.statichnaya_oblozhka"),
              preview: (
                <div className="relative flex h-12 w-full items-center justify-center overflow-hidden bg-surface-2">
                  <div className="h-7 w-7 rounded-md bg-gradient-to-tr from-amber-400/55 to-rose-500/55 opacity-80" />
                </div>
              ),
            },
            {
              id: "off",
              label: t("settings.vyklyuchen"),
              preview: (
                <div className="flex h-12 w-full items-center justify-center bg-bg/90 text-[10px] font-semibold uppercase tracking-wider text-fg/40">
                  Off
                </div>
              ),
            },
          ]}
        />

        {backdropStyle !== "off" && (
          <SettingsPickerRow
            id="setting-backdrop-scope"
            highlighted={highlightedId === "setting-backdrop-scope"}
            title={t("settings.gde_pokazyvat_zhivoy_fon")}
            columns={3}
            value={backdropScope}
            onChange={setBackdropScope}
            options={[
              { id: "everywhere", label: t("settings.vezde") },
              { id: "wave_and_np", label: t("settings.volna_i_seychas_igraet") },
              { id: "np_only", label: t("settings.tolko_seychas_igraet") },
            ]}
          />
        )}
      </SettingsGroup>

      <SettingsGroup title={t("settings.moya_volna_vizual", { defaultValue: "Моя волна" })}>
        <SettingsVisualGrid
          id="setting-wave-style"
          highlighted={highlightedId === "setting-wave-style"}
          title={t("settings.stil_moey_volny")}
          description={t("settings.vizualizatsiya_v_tsentre_ekrana_moya")}
          columns={4}
          value={waveVisualStyle}
          onChange={setWaveVisualStyle}
          options={[
            {
              id: "orb",
              label: t("settings.3d_sfera"),
              preview: (
                <div className="flex h-12 w-full items-center justify-center bg-bg/85">
                  <div className="h-7 w-7 rounded-full bg-gradient-to-tr from-accent via-sky-400/70 to-fuchsia-400/70 shadow-md" />
                </div>
              ),
            },
            {
              id: "original",
              label: t("settings.volny"),
              preview: (
                <div className="flex h-12 w-full items-end justify-center gap-1 bg-bg/85 px-2 pb-2">
                  <span className="h-3 w-1.5 rounded-full bg-accent/60" />
                  <span className="h-6 w-1.5 rounded-full bg-accent/80" />
                  <span className="h-4 w-1.5 rounded-full bg-accent/70" />
                  <span className="h-7 w-1.5 rounded-full bg-accent" />
                  <span className="h-4 w-1.5 rounded-full bg-accent/65" />
                </div>
              ),
            },
            {
              id: "rings",
              label: t("settings.audio_koltsa"),
              preview: (
                <div className="flex h-12 w-full items-center justify-center bg-bg/85">
                  <div className="flex h-8 w-8 items-center justify-center rounded-full ring-2 ring-accent/45">
                    <div className="h-4 w-4 rounded-full ring-2 ring-accent/85" />
                  </div>
                </div>
              ),
            },
            {
              id: "none",
              label: t("settings.bez_vizualizatsii"),
              preview: (
                <div className="flex h-12 w-full items-center justify-center bg-bg/85 text-[10px] font-semibold uppercase tracking-wider text-fg/40">
                  Off
                </div>
              ),
            },
          ]}
        />

        <SettingsRow
          id="setting-wave-title-invert"
          highlighted={highlightedId === "setting-wave-title-invert"}
          title={t("settings.inversiya_nadpisi_moya_volna")}
          description={t("settings.popikselno_invertiruet_tsvet_zagolovka_moy")}
          control={
            <SettingsSwitch
              checked={waveTitleInvert}
              label={t("settings.inversiya_nadpisi_moya_volna")}
              onChange={setWaveTitleInvert}
            />
          }
        />

        {waveTitleInvert && (
          <>
            <SettingsPickerRow
              title={t("settings.rezhim_inversii")}
              description={t("settings.kontrastnaya_dayot_chistoe_vychitanie_tsve")}
              columns={2}
              value={waveTitleInvertMode}
              onChange={setWaveTitleInvertMode}
              options={[
                { id: "difference", label: t("settings.kontrastnaya") },
                { id: "exclusion", label: t("settings.myagkaya") },
              ]}
            />

            <SettingsSliderRow
              title={t("settings.sila_inversii")}
              description={t("settings.yarkost_i_vyrazhennost_popikselnogo_kontra")}
              min={50}
              max={100}
              step={5}
              value={Math.round(waveTitleInvertStrength * 100)}
              valueLabel={`${Math.round(waveTitleInvertStrength * 100)}%`}
              onChange={(v) => setWaveTitleInvertStrength(v / 100)}
            />
          </>
        )}
      </SettingsGroup>

      <SettingsGroup title={t("settings.komponovka_interfeysa", { defaultValue: "Компоновка интерфейса" })}>
        {!isMobile && (
          <SettingsRow
            id="setting-wide-layout"
            highlighted={highlightedId === "setting-wide-layout"}
            title={t("settings.shirokiy_rezhim")}
            description={t("settings.rastyagivaet_tablitsy_trekov_i_kartochki")}
            control={
              <SettingsSwitch
                checked={wideLayout}
                label={t("settings.shirokiy_rezhim")}
                onChange={setWideLayout}
              />
            }
          />
        )}

        <SettingsRow
          id="setting-quick-access-dock"
          highlighted={highlightedId === "setting-quick-access-dock"}
          title={t("settings.panel_bystrogo_dostupa")}
          description={t("settings.pokazyvat_nizhnyuyu_lentu_bystryy_dostup")}
          control={
            <SettingsSwitch
              checked={showQuickAccessDock}
              label={t("settings.panel_bystrogo_dostupa")}
              onChange={setShowQuickAccessDock}
            />
          }
        />

        <SettingsRow
          id="setting-highlight-new-releases"
          highlighted={highlightedId === "setting-highlight-new-releases"}
          title={t("settings.vydelyat_novye_relizy_u_ispolniteley")}
          description={t("settings.pokazyvat_blok_novyy_reliz_vverkhu")}
          control={
            <SettingsSwitch
              checked={highlightNewReleases}
              label={t("settings.vydelyat_novye_relizy_u_ispolniteley")}
              onChange={setHighlightNewReleases}
            />
          }
        />

        {isMobile && (
          <SettingsRow
            id="setting-hide-tabs"
            highlighted={highlightedId === "setting-hide-tabs"}
            title={t("settings.skryvat_nazvaniya_vkladok")}
            description={t("settings.ostavlyaet_na_nizhney_paneli_tolko")}
            control={
              <SettingsSwitch
                checked={hideTabLabels}
                label={t("settings.skryvat_nazvaniya_vkladok")}
                onChange={setHideTabLabels}
              />
            }
          />
        )}
      </SettingsGroup>

      <SettingsGroup title={t("settings.masshtab_interfeysa")}>
        <SettingsSliderRow
          id="setting-ui-scale"
          highlighted={highlightedId === "setting-ui-scale"}
          title={t("settings.obshchiy_masshtab")}
          description={t("settings.obshchiy_razmer_elementov_i_tochnaya")}
          min={80}
          max={125}
          step={5}
          value={Math.round(uiScale.global * 100)}
          onChange={(v) => setUiScale({ global: v / 100 })}
          action={
            <div className="inline-flex items-center overflow-hidden rounded-full bg-bg/70 ring-1 ring-border-strong/75">
              <span className="px-3 py-1 font-mono text-xs font-bold tabular-nums text-accent">
                {Math.round(uiScale.global * 100)}%
              </span>
              <span className="h-4 w-px bg-border/60" aria-hidden="true" />
              <button
                type="button"
                onClick={resetUiScale}
                className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-fg/85 transition-colors hover:bg-accent/15 hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                <ArrowCounterClockwise size={13} weight="bold" aria-hidden="true" />
                {t("settings.sbrosit")}
              </button>
            </div>
          }
        />

        <div className="grid grid-cols-1 gap-4 px-4 py-4 sm:grid-cols-2 sm:px-5">
          {(
            [
              { key: "text", label: t("settings.tekst_i_zagolovki") },
              { key: "cards", label: t("settings.kartochki_i_oblozhki") },
              { key: "tracks", label: t("settings.spiski_trekov") },
              { key: "chrome", label: t("settings.pleer_i_navigatsiya") },
            ] as const
          ).map(({ key, label }) => {
            const customVal = uiScale[key];
            const effectivePct = Math.round(
              (customVal ?? uiScale.global) * 100,
            );
            const sliderId = `ui-scale-${key}`;
            return (
              <div key={key} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <label htmlFor={sliderId} className="font-medium text-fg">
                    {label}
                  </label>
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`font-mono tabular-nums ${
                        customVal === null
                          ? "text-fg/70"
                          : "font-semibold text-fg"
                      }`}
                    >
                      {customVal === null
                        ? t("settings.avto_arg0_ec53f", { arg0: effectivePct })
                        : `${effectivePct}%`}
                    </span>
                    {customVal !== null && (
                      <button
                        type="button"
                        onClick={() => setUiScale({ [key]: null })}
                        title={t("settings.sbrosit_v_avto")}
                        aria-label={t("settings.sbrosit_arg0_v_avto", { arg0: label })}
                        className="flex h-6 w-6 items-center justify-center rounded-md bg-surface-2 text-fg/75 ring-1 ring-border/50 transition-colors hover:bg-accent/15 hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                      >
                        <ArrowCounterClockwise
                          size={12}
                          weight="bold"
                          aria-hidden="true"
                        />
                      </button>
                    )}
                  </div>
                </div>
                <input
                  id={sliderId}
                  type="range"
                  min={80}
                  max={125}
                  step={5}
                  value={effectivePct}
                  onChange={(e) =>
                    setUiScale({ [key]: Number(e.target.value) / 100 })
                  }
                  className="genesis-slider w-full"
                />
              </div>
            );
          })}
        </div>
      </SettingsGroup>
    </div>
  );
}
