import { useTranslation } from "react-i18next";
import { useShallow } from "zustand/react/shallow";
import { useAppStore } from "../../../store/appStore";
import {
  SettingsGroup,
  SettingsPickerRow,
  SettingsRow,
  SettingsSliderRow,
  SettingsSwitch,
} from "../SettingsPrimitives";

export function WaveVisualModule({
  highlightedId = null,
  inModal = false,
}: {
  highlightedId?: string | null;
  inModal?: boolean;
}) {
  const { t } = useTranslation();
  const domId = (id: string) => (inModal ? undefined : id);

  const {
    waveVisualStyle,
    waveTitleInvert,
    waveTitleInvertMode,
    waveTitleInvertStrength,
    setWaveVisualStyle,
    setWaveTitleInvert,
    setWaveTitleInvertMode,
    setWaveTitleInvertStrength,
  } = useAppStore(
    useShallow((s) => ({
      waveVisualStyle: s.waveVisualStyle,
      waveTitleInvert: s.waveTitleInvert,
      waveTitleInvertMode: s.waveTitleInvertMode,
      waveTitleInvertStrength: s.waveTitleInvertStrength,
      setWaveVisualStyle: s.setWaveVisualStyle,
      setWaveTitleInvert: s.setWaveTitleInvert,
      setWaveTitleInvertMode: s.setWaveTitleInvertMode,
      setWaveTitleInvertStrength: s.setWaveTitleInvertStrength,
    })),
  );

  return (
    <SettingsGroup title={t("settings.moya_volna_vizual", { defaultValue: "Моя волна" })}>
      <SettingsPickerRow
        id={domId("setting-wave-style")}
        highlighted={!inModal && highlightedId === "setting-wave-style"}
        title={t("settings.stil_moey_volny")}
        desktopMode="select"
        value={waveVisualStyle}
        onChange={setWaveVisualStyle}
        options={[
          { id: "orb", label: t("settings.3d_sfera") },
          { id: "original", label: t("settings.volny") },
          { id: "rings", label: t("settings.audio_koltsa") },
          { id: "none", label: t("settings.bez_vizualizatsii") },
        ]}
      />

      <SettingsRow
        id={domId("setting-wave-title-invert")}
        highlighted={!inModal && highlightedId === "setting-wave-title-invert"}
        title={t("settings.inversiya_nadpisi_moya_volna")}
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
  );
}
