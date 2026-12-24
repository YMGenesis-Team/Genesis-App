import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useShallow } from "zustand/react/shallow";
import { ArrowCounterClockwise } from "../../../icons";
import { useAppStore } from "../../../store/appStore";
import { useIsMobile } from "../../../utils/isMobile";
import {
  SettingsGroup,
  SettingsRow,
  SettingsSectionHeader,
  SettingsSliderRow,
  SettingsSwitch,
} from "../SettingsPrimitives";
import { AccentAndBackdropModule } from "../modules/AccentAndBackdropModule";
import { TimelineModule } from "../modules/PlayerBarModule";
import { WaveVisualModule } from "../modules/WaveVisualModule";

export function AppearanceSection({
  highlightedId,
}: {
  highlightedId: string | null;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();

  const {
    wideLayout,
    hideTabLabels,
    showQuickAccessDock,
    highlightNewReleases,
    uiScale,
    setWideLayout,
    setHideTabLabels,
    setShowQuickAccessDock,
    setHighlightNewReleases,
    setUiScale,
    resetUiScale,
  } = useAppStore(
    useShallow((s) => ({
      wideLayout: s.wideLayout,
      hideTabLabels: s.hideTabLabels,
      showQuickAccessDock: s.showQuickAccessDock,
      highlightNewReleases: s.highlightNewReleases,
      uiScale: s.uiScale,
      setWideLayout: s.setWideLayout,
      setHideTabLabels: s.setHideTabLabels,
      setShowQuickAccessDock: s.setShowQuickAccessDock,
      setHighlightNewReleases: s.setHighlightNewReleases,
      setUiScale: s.setUiScale,
      resetUiScale: s.resetUiScale,
    })),
  );

  const scaleItems = useMemo(
    () =>
      [
        { key: "text", label: t("settings.tekst_i_zagolovki") },
        { key: "cards", label: t("settings.kartochki_i_oblozhki") },
        { key: "tracks", label: t("settings.spiski_trekov") },
        { key: "chrome", label: t("settings.pleer_i_navigatsiya") },
      ] as const,
    [t],
  );

  return (
    <div className="space-y-6">
      <SettingsSectionHeader
        title={t("settings.nav_appearance", { defaultValue: "Оформление" })}
      />

      <AccentAndBackdropModule highlightedId={highlightedId} />

      <WaveVisualModule highlightedId={highlightedId} />

      {/* Duplicated from Player section for easier discovery */}
      <TimelineModule skipIds />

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
          {scaleItems.map(({ key, label }) => {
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
