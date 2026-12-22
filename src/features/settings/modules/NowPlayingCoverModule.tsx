import { useTranslation } from "react-i18next";
import { useShallow } from "zustand/react/shallow";
import { useAppStore } from "../../../store/appStore";
import { useIsMobile } from "../../../utils/isMobile";
import {
  SettingsGroup,
  SettingsPickerRow,
  SettingsRow,
  SettingsSliderRow,
  SettingsSwitch,
} from "../SettingsPrimitives";

export function NowPlayingCoverModule({
  highlightedId = null,
  inModal = false,
}: {
  highlightedId?: string | null;
  inModal?: boolean;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const domId = (id: string) => (inModal ? undefined : id);

  const {
    npCoverEffect,
    npCoverDissolveStrength,
    npCoverDissolveSpeed,
    npCoverDissolveAudioReactive,
    npCoverPulseStrength,
    npCoverTiltEnabled,
    npCoverTiltMaxDeg,
    npCoverTiltSensitivity,
    npCoverTiltSmoothing,
    npCoverTiltGlare,
    npCoverTiltAutoRecenter,
    npCoverTiltInvert,
    setNpCoverEffect,
    setNpCoverDissolveStrength,
    setNpCoverDissolveSpeed,
    setNpCoverDissolveAudioReactive,
    setNpCoverPulseStrength,
    setNpCoverTiltEnabled,
    setNpCoverTiltMaxDeg,
    setNpCoverTiltSensitivity,
    setNpCoverTiltSmoothing,
    setNpCoverTiltGlare,
    setNpCoverTiltAutoRecenter,
    setNpCoverTiltInvert,
  } = useAppStore(
    useShallow((s) => ({
      npCoverEffect: s.npCoverEffect,
      npCoverDissolveStrength: s.npCoverDissolveStrength,
      npCoverDissolveSpeed: s.npCoverDissolveSpeed,
      npCoverDissolveAudioReactive: s.npCoverDissolveAudioReactive,
      npCoverPulseStrength: s.npCoverPulseStrength,
      npCoverTiltEnabled: s.npCoverTiltEnabled,
      npCoverTiltMaxDeg: s.npCoverTiltMaxDeg,
      npCoverTiltSensitivity: s.npCoverTiltSensitivity,
      npCoverTiltSmoothing: s.npCoverTiltSmoothing,
      npCoverTiltGlare: s.npCoverTiltGlare,
      npCoverTiltAutoRecenter: s.npCoverTiltAutoRecenter,
      npCoverTiltInvert: s.npCoverTiltInvert,
      setNpCoverEffect: s.setNpCoverEffect,
      setNpCoverDissolveStrength: s.setNpCoverDissolveStrength,
      setNpCoverDissolveSpeed: s.setNpCoverDissolveSpeed,
      setNpCoverDissolveAudioReactive: s.setNpCoverDissolveAudioReactive,
      setNpCoverPulseStrength: s.setNpCoverPulseStrength,
      setNpCoverTiltEnabled: s.setNpCoverTiltEnabled,
      setNpCoverTiltMaxDeg: s.setNpCoverTiltMaxDeg,
      setNpCoverTiltSensitivity: s.setNpCoverTiltSensitivity,
      setNpCoverTiltSmoothing: s.setNpCoverTiltSmoothing,
      setNpCoverTiltGlare: s.setNpCoverTiltGlare,
      setNpCoverTiltAutoRecenter: s.setNpCoverTiltAutoRecenter,
      setNpCoverTiltInvert: s.setNpCoverTiltInvert,
    })),
  );

  // Map smoothing (0.05 = 100% very smooth, 0.35 = 0% snappy)
  const smoothnessPct = Math.round(((0.35 - npCoverTiltSmoothing) / 0.3) * 100);

  return (
    <div className="space-y-6">
      <SettingsGroup>
        <SettingsPickerRow
          id={domId("setting-np-cover-effect")}
          highlighted={!inModal && highlightedId === "setting-np-cover-effect"}
          title={t("settings.effekt_oblozhki")}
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
              min={20}
              max={100}
              step={5}
              value={Math.round(npCoverDissolveStrength * 100)}
              valueLabel={`${Math.round(npCoverDissolveStrength * 100)}%`}
              onChange={(v) => setNpCoverDissolveStrength(v / 100)}
            />
            <SettingsSliderRow
              title={t("settings.skorost_animatsii_dissolve")}
              min={20}
              max={300}
              step={10}
              value={Math.round(npCoverDissolveSpeed * 100)}
              valueLabel={`${npCoverDissolveSpeed.toFixed(1)}×`}
              onChange={(v) => setNpCoverDissolveSpeed(v / 100)}
            />
            <SettingsRow
              title={t("settings.podstraivat_pod_ritm")}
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
            min={30}
            max={100}
            step={5}
            value={Math.round(npCoverPulseStrength * 100)}
            valueLabel={`${Math.round(npCoverPulseStrength * 100)}%`}
            onChange={(v) => setNpCoverPulseStrength(v / 100)}
          />
        )}
      </SettingsGroup>

      {isMobile && (
        <SettingsGroup title={t("settings.naklon_oblozhki")}>
          <SettingsRow
            id={domId("setting-np-cover-tilt")}
            highlighted={!inModal && highlightedId === "setting-np-cover-tilt"}
            title={t("settings.naklon_ot_giroskopa")}
            control={
              <SettingsSwitch
                checked={npCoverTiltEnabled}
                label={t("settings.naklon_ot_giroskopa")}
                onChange={setNpCoverTiltEnabled}
              />
            }
          />

          {npCoverTiltEnabled && (
            <>
              <SettingsSliderRow
                title={t("settings.maksimalnyy_ugol")}
                min={5}
                max={30}
                step={1}
                value={npCoverTiltMaxDeg}
                valueLabel={`${npCoverTiltMaxDeg}°`}
                onChange={setNpCoverTiltMaxDeg}
              />
              <SettingsSliderRow
                title={t("settings.chuvstvitelnost")}
                min={40}
                max={200}
                step={10}
                value={Math.round(npCoverTiltSensitivity * 100)}
                valueLabel={`${Math.round(npCoverTiltSensitivity * 100)}%`}
                onChange={(v) => setNpCoverTiltSensitivity(v / 100)}
              />
              <SettingsSliderRow
                title={t("settings.plavnost_naklona")}
                min={0}
                max={100}
                step={5}
                value={Math.max(0, Math.min(100, smoothnessPct))}
                valueLabel={`${Math.max(0, Math.min(100, smoothnessPct))}%`}
                onChange={(v) => setNpCoverTiltSmoothing(0.35 - (v / 100) * 0.3)}
              />
              <SettingsRow
                title={t("settings.svetovoy_blik")}
                control={
                  <SettingsSwitch
                    checked={npCoverTiltGlare}
                    label={t("settings.svetovoy_blik")}
                    onChange={setNpCoverTiltGlare}
                  />
                }
              />
              <SettingsRow
                title={t("settings.avtoperekalibrovka_nulya")}
                description={t("settings.avtoperekalibrovka_nulya_opisanie")}
                control={
                  <SettingsSwitch
                    checked={npCoverTiltAutoRecenter}
                    label={t("settings.avtoperekalibrovka_nulya")}
                    onChange={setNpCoverTiltAutoRecenter}
                  />
                }
              />
              <SettingsRow
                title={t("settings.inversiya_osey")}
                control={
                  <SettingsSwitch
                    checked={npCoverTiltInvert}
                    label={t("settings.inversiya_osey")}
                    onChange={setNpCoverTiltInvert}
                  />
                }
              />
            </>
          )}
        </SettingsGroup>
      )}
    </div>
  );
}
