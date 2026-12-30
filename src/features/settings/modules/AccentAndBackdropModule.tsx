import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { useShallow } from "zustand/react/shallow";
import { Palette } from "../../../icons";
import { useAppStore } from "../../../store/appStore";
import {
  SettingsGroup,
  SettingsPickerRow,
  SettingsRow,
  SettingsSliderRow,
  SettingsSwitch,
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

export function AccentAndBackdropModule({
  highlightedId = null,
  inModal = false,
}: {
  highlightedId?: string | null;
  inModal?: boolean;
}) {
  const { t } = useTranslation();
  const ACCENT_PRESETS = useMemo(() => getAccentPresets(t), [t]);
  const domId = (id: string) => (inModal ? undefined : id);

  const {
    accentMode,
    accentColorSource,
    customAccentRgb,
    customAccentSourceLabel,
    hasPlayedTrack,
    currentTrackRaw,
    backdropStyle,
    backdropScope,
    backdropDimOnPause,
    backdropNoise,
    backdropChromeFill,
    backdropChromeSize,
    backdropChromeEdgeGlow,
    setAccentMode,
    setAccentColorSource,
    setCustomAccentColor,
    setAccentFromTrack,
    setBackdropStyle,
    setBackdropScope,
    setBackdropDimOnPause,
    setBackdropNoise,
    setBackdropChromeFill,
    setBackdropChromeSize,
    setBackdropChromeEdgeGlow,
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
      backdropDimOnPause: s.backdropDimOnPause,
      backdropNoise: s.backdropNoise,
      backdropChromeFill: s.backdropChromeFill,
      backdropChromeSize: s.backdropChromeSize,
      backdropChromeEdgeGlow: s.backdropChromeEdgeGlow,
      setAccentMode: s.setAccentMode,
      setAccentColorSource: s.setAccentColorSource,
      setCustomAccentColor: s.setCustomAccentColor,
      setAccentFromTrack: s.setAccentFromTrack,
      setBackdropStyle: s.setBackdropStyle,
      setBackdropScope: s.setBackdropScope,
      setBackdropDimOnPause: s.setBackdropDimOnPause,
      setBackdropNoise: s.setBackdropNoise,
      setBackdropChromeFill: s.setBackdropChromeFill,
      setBackdropChromeSize: s.setBackdropChromeSize,
      setBackdropChromeEdgeGlow: s.setBackdropChromeEdgeGlow,
    })),
  );

  return (
    <div className="space-y-6">
      <SettingsGroup title={t("settings.tsveta_i_aktsenty", { defaultValue: "Цвета и акценты" })}>
        <SettingsPickerRow
          id={domId("setting-accent")}
          highlighted={!inModal && highlightedId === "setting-accent"}
          title={t("settings.tsvet_aktsentov")}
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
            id={domId("setting-accent-source")}
            highlighted={!inModal && highlightedId === "setting-accent-source"}
            title={t("settings.metod_vybora_aktsenta")}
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
        <SettingsPickerRow
          id={domId("setting-backdrop")}
          highlighted={!inModal && highlightedId === "setting-backdrop"}
          title={t("settings.zhivoy_fon")}
          desktopMode="select"
          value={backdropStyle}
          onChange={setBackdropStyle}
          options={[
            { id: "gradient", label: t("settings.lyogkiy_gradient") },
            { id: "shader", label: t("settings.sheyder_pod_oblozhku") },
            {
              id: "liquid_chrome",
              label: t("settings.zhidkiy_khrom", { defaultValue: "Жидкий хром" }),
            },
            { id: "cover_float", label: t("settings.plavayushchaya_oblozhka") },
            { id: "cover_static", label: t("settings.statichnaya_oblozhka") },
            { id: "off", label: t("settings.vyklyuchen") },
          ]}
        />

        {backdropStyle !== "off" && (
          <>
            <SettingsPickerRow
              id={domId("setting-backdrop-scope")}
              highlighted={!inModal && highlightedId === "setting-backdrop-scope"}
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
            {backdropStyle === "liquid_chrome" && (
              <>
                <SettingsSliderRow
                  id={domId("setting-backdrop-chrome-size")}
                  highlighted={!inModal && highlightedId === "setting-backdrop-chrome-size"}
                  title={t("settings.backdrop_chrome_size", {
                    defaultValue: "Размер пятен",
                  })}
                  description={t("settings.backdrop_chrome_size_desc", {
                    defaultValue:
                      "Регулирует размер контуров и пятен жидкого хрома",
                  })}
                  valueLabel={`${Math.round(backdropChromeSize * 100)}%`}
                  min={0}
                  max={1}
                  step={0.05}
                  value={backdropChromeSize}
                  onChange={setBackdropChromeSize}
                />
                <SettingsSliderRow
                  id={domId("setting-backdrop-chrome-fill")}
                  highlighted={!inModal && highlightedId === "setting-backdrop-chrome-fill"}
                  title={t("settings.backdrop_chrome_fill", {
                    defaultValue: "Заполнение внутри",
                  })}
                  description={t("settings.backdrop_chrome_fill_desc", {
                    defaultValue:
                      "Заполняет внутреннюю область контуров жидкого хрома акцентным цветом",
                  })}
                  valueLabel={`${Math.round(backdropChromeFill * 100)}%`}
                  min={0}
                  max={1}
                  step={0.05}
                  value={backdropChromeFill}
                  onChange={setBackdropChromeFill}
                />
                <SettingsSliderRow
                  id={domId("setting-backdrop-chrome-edge-glow")}
                  highlighted={!inModal && highlightedId === "setting-backdrop-chrome-edge-glow"}
                  title={t("settings.backdrop_chrome_edge_glow", {
                    defaultValue: "Свечение по краям",
                  })}
                  description={t("settings.backdrop_chrome_edge_glow_desc", {
                    defaultValue:
                      "Регулирует яркость светящейся контурной линии по краям пятен",
                  })}
                  valueLabel={`${Math.round(backdropChromeEdgeGlow * 100)}%`}
                  min={0}
                  max={1}
                  step={0.05}
                  value={backdropChromeEdgeGlow}
                  onChange={setBackdropChromeEdgeGlow}
                />
              </>
            )}
            {(backdropStyle === "shader" || backdropStyle === "liquid_chrome") && (
              <SettingsRow
                id={domId("setting-backdrop-noise")}
                highlighted={!inModal && highlightedId === "setting-backdrop-noise"}
                title={t("settings.backdrop_noise", {
                  defaultValue: "Шум (Noise)",
                })}
                description={t("settings.backdrop_noise_desc", {
                  defaultValue:
                    "Добавляет плёночную зернистость поверх живого фона",
                })}
                control={
                  <SettingsSwitch
                    checked={backdropNoise}
                    label={t("settings.backdrop_noise", {
                      defaultValue: "Шум (Noise)",
                    })}
                    onChange={setBackdropNoise}
                  />
                }
              />
            )}
            <SettingsRow
              id={domId("setting-backdrop-dim-on-pause")}
              highlighted={!inModal && highlightedId === "setting-backdrop-dim-on-pause"}
              title={t("settings.zatemnyat_fon_pri_pauze", {
                defaultValue: "Затемнять фон при паузе",
              })}
              description={t("settings.zatemnyat_fon_pri_pauze_desc", {
                defaultValue:
                  "Приглушать живой фон, когда музыка на паузе (отключите, чтобы фон всегда оставался ярким)",
              })}
              control={
                <SettingsSwitch
                  checked={backdropDimOnPause}
                  label={t("settings.zatemnyat_fon_pri_pauze", {
                    defaultValue: "Затемнять фон при паузе",
                  })}
                  onChange={setBackdropDimOnPause}
                />
              }
            />
          </>
        )}
      </SettingsGroup>
    </div>
  );
}
