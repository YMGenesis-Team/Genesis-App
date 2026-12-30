import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useShallow } from "zustand/react/shallow";
import { ArrowClockwise, Info } from "../../../icons";
import { listAvailableLocales, resolveEffectiveLanguage } from "../../../i18n";
import { useAppStore } from "../../../store/appStore";
import { useIsMobile } from "../../../utils/isMobile";
import {
  SettingsGroup,
  SettingsNavRow,
  SettingsPickerRow,
  SettingsRow,
  SettingsSectionHeader,
  SettingsSubpageHeader,
  SettingsSwitch,
} from "../SettingsPrimitives";
import type { SettingsSubpageId } from "../settingsNavigation";

export function DiagnosticsSubpage({
  appVersion,
  onBack,
  highlightedId,
}: {
  appVersion: string;
  onBack: () => void;
  highlightedId: string | null;
}) {
  const { t } = useTranslation();
  const bootstrap = useAppStore((s) => s.bootstrap);

  return (
    <div className="space-y-6">
      <SettingsSubpageHeader
        backLabel={t("settings.prilozhenie")}
        onBack={onBack}
        title={t("settings.o_prilozhenii_i_diagnostika")}
      />

      <div
        id="setting-diagnostics"
        className={`scroll-mt-20 rounded-2xl bg-surface/55 p-4 ring-1 ring-border/45 sm:p-5 ${
          highlightedId === "setting-diagnostics" ? "ring-2 ring-accent bg-accent/[0.08]" : ""
        }`}
      >
        <div className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2">
          <div>
            <div className="text-fg/55">{t("settings.versiya")}</div>
            <div className="mt-1 font-mono text-fg">Genesis v{appVersion}</div>
          </div>
          <div>
            <div className="text-fg/55">{t("settings.striming_proksi")}</div>
            <div className="mt-1 font-mono text-fg">
              127.0.0.1:{bootstrap?.streamProxyPort ?? "—"}
            </div>
          </div>
          <div>
            <div className="text-fg/55">Client Header</div>
            <div className="mt-1 truncate font-mono text-fg">
              {bootstrap?.clientHeader ?? "YandexMusicAndroid/24023621"}
            </div>
          </div>
          <div>
            <div className="text-fg/55">Device ID</div>
            <div className="mt-1 truncate font-mono text-fg">
              {bootstrap?.deviceId ?? "—"}
            </div>
          </div>
          <div className="sm:col-span-2">
            <div className="text-fg/55">{t("settings.direktoriya_kesha")}</div>
            <div className="mt-1 break-all font-mono text-fg">
              {bootstrap?.cacheDir ?? "—"}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function AppPerformanceSection({
  appVersion,
  highlightedId,
  onOpenSubpage,
}: {
  appVersion: string;
  highlightedId: string | null;
  onOpenSubpage: (subpage: SettingsSubpageId) => void;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();

  const {
    language,
    animationFps,
    renderQuality,
    reducedMotion,
    powerSavingMode,
    powerSavingOnCellular,
    powerSavingBatteryThreshold,
    powerSavingDisableOnCharge,
    powerDeviceState,
    effectivePowerSaving,
    effectivePowerSavingReason,
    updateState,
    setLanguage,
    setAnimationFps,
    setRenderQuality,
    setReducedMotion,
    setPowerSavingMode,
    setPowerSavingOnCellular,
    setPowerSavingBatteryThreshold,
    setPowerSavingDisableOnCharge,
    checkForUpdates,
    installDownloadedUpdate,
    setAutoUpdateEnabled,
    setUpdateChannel,
    openWhatsNew,
    developerMode,
    setDeveloperMode,
  } = useAppStore(
    useShallow((s) => ({
      language: s.language,
      animationFps: s.animationFps,
      renderQuality: s.renderQuality,
      reducedMotion: s.reducedMotion,
      powerSavingMode: s.powerSavingMode,
      powerSavingOnCellular: s.powerSavingOnCellular,
      powerSavingBatteryThreshold: s.powerSavingBatteryThreshold,
      powerSavingDisableOnCharge: s.powerSavingDisableOnCharge,
      powerDeviceState: s.powerDeviceState,
      effectivePowerSaving: s.effectivePowerSaving,
      effectivePowerSavingReason: s.effectivePowerSavingReason,
      updateState: s.updateState,
      setLanguage: s.setLanguage,
      setAnimationFps: s.setAnimationFps,
      setRenderQuality: s.setRenderQuality,
      setReducedMotion: s.setReducedMotion,
      setPowerSavingMode: s.setPowerSavingMode,
      setPowerSavingOnCellular: s.setPowerSavingOnCellular,
      setPowerSavingBatteryThreshold: s.setPowerSavingBatteryThreshold,
      setPowerSavingDisableOnCharge: s.setPowerSavingDisableOnCharge,
      checkForUpdates: s.checkForUpdates,
      installDownloadedUpdate: s.installDownloadedUpdate,
      setAutoUpdateEnabled: s.setAutoUpdateEnabled,
      setUpdateChannel: s.setUpdateChannel,
      openWhatsNew: s.openWhatsNew,
      developerMode: s.developerMode,
      setDeveloperMode: s.setDeveloperMode,
    })),
  );

  const languageOptions = useMemo(() => {
    const effective = resolveEffectiveLanguage(language);
    const locales = listAvailableLocales();
    const effectiveLabel =
      locales.find((l) => l.code === effective)?.label ?? effective;
    return [
      {
        id: "auto",
        label: t("settings.avto_arg0", { arg0: effectiveLabel }),
      },
      ...locales.map((loc) => ({
        id: loc.code,
        label: loc.official ? loc.label : `${loc.label} (Community)`,
      })),
    ];
  }, [language, t]);

  const effectiveChannel =
    updateState?.channel ??
    (appVersion.toLowerCase().includes("-alpha") ? "alpha" : "stable");

  return (
    <div className="space-y-6">
      <SettingsSectionHeader
        title={t("settings.prilozhenie")}
      />

      <SettingsGroup title={t("settings.yazyk_i_lokalizatsiya")}>
        <SettingsPickerRow
          id="setting-language"
          highlighted={highlightedId === "setting-language"}
          title={t("settings.yazyk_interfeysa")}
          desktopMode="select"
          value={language}
          onChange={setLanguage}
          options={languageOptions}
        />
      </SettingsGroup>

      <SettingsGroup title={t("settings.energosberezhenie")}>
        <SettingsPickerRow
          id="setting-power-saving-mode"
          highlighted={highlightedId === "setting-power-saving-mode"}
          title={t("settings.rezhim_energosberezheniya")}
          description={t("settings.rezhim_energosberezheniya_desc")}
          columns={3}
          value={powerSavingMode}
          onChange={setPowerSavingMode}
          options={[
            { id: "off", label: t("settings.ps_mode_off") },
            { id: "auto", label: t("settings.ps_mode_auto") },
            { id: "on", label: t("settings.ps_mode_on") },
          ]}
        />

        <SettingsRow
          id="setting-power-saving-status"
          highlighted={false}
          title={
            effectivePowerSaving
              ? t("settings.ps_status_saving")
              : t("settings.ps_status_performance")
          }
          description={(() => {
            const batteryPart =
              powerDeviceState.batteryLevel !== null
                ? `${powerDeviceState.batteryLevel}%${powerDeviceState.isCharging ? " ⚡" : ""}`
                : null;
            const reasonKey =
              effectivePowerSavingReason === "manual_on"
                ? "settings.ps_reason_manual_on"
                : effectivePowerSavingReason === "manual_off"
                  ? "settings.ps_reason_manual_off"
                  : effectivePowerSavingReason === "charging"
                    ? "settings.ps_reason_charging"
                    : effectivePowerSavingReason === "cellular"
                      ? "settings.ps_reason_cellular"
                      : effectivePowerSavingReason === "battery"
                        ? "settings.ps_reason_battery"
                        : "settings.ps_reason_performance";
            const reasonText = t(reasonKey, { threshold: powerSavingBatteryThreshold });
            return batteryPart ? `${reasonText} · ${batteryPart}` : reasonText;
          })()}
          control={
            <span
              className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${
                effectivePowerSaving
                  ? "bg-emerald-500/15 text-emerald-400"
                  : "bg-accent/15 text-accent"
              }`}
            >
              {effectivePowerSaving
                ? t("settings.ps_badge_eco")
                : t("settings.ps_badge_perf")}
            </span>
          }
        />

        {powerSavingMode === "auto" && (
          <>
            <SettingsRow
              id="setting-power-saving-cellular"
              highlighted={highlightedId === "setting-power-saving-cellular"}
              title={t("settings.ps_on_cellular")}
              description={t("settings.ps_on_cellular_desc")}
              control={
                <SettingsSwitch
                  checked={powerSavingOnCellular}
                  label={t("settings.ps_on_cellular")}
                  onChange={setPowerSavingOnCellular}
                />
              }
            />

            <SettingsPickerRow
              id="setting-power-saving-threshold"
              highlighted={highlightedId === "setting-power-saving-threshold"}
              title={t("settings.ps_battery_threshold")}
              description={t("settings.ps_battery_threshold_desc")}
              columns={3}
              value={String(powerSavingBatteryThreshold)}
              onChange={(v) => setPowerSavingBatteryThreshold(Number(v))}
              options={[
                { id: "0", label: t("settings.ps_threshold_off") },
                { id: "15", label: "15%" },
                { id: "20", label: "20%" },
                { id: "30", label: "30%" },
                { id: "50", label: "50%" },
                { id: "80", label: "80%" },
              ]}
            />

            <SettingsRow
              id="setting-power-saving-charge"
              highlighted={highlightedId === "setting-power-saving-charge"}
              title={t("settings.ps_disable_on_charge")}
              description={t("settings.ps_disable_on_charge_desc")}
              control={
                <SettingsSwitch
                  checked={powerSavingDisableOnCharge}
                  label={t("settings.ps_disable_on_charge")}
                  onChange={setPowerSavingDisableOnCharge}
                />
              }
            />
          </>
        )}
      </SettingsGroup>

      <SettingsGroup title={t("settings.proizvoditelnost_i_animatsii")}>
        <SettingsPickerRow
          id="setting-opt-fps"
          highlighted={highlightedId === "setting-opt-fps"}
          title={t("settings.chastota_kadrov_animatsiy")}
          columns={2}
          value={animationFps}
          onChange={setAnimationFps}
          options={[
            { id: "max", label: t("settings.maks") },
            { id: "60", label: "60 fps" },
            { id: "30", label: "30 fps" },
            { id: "15", label: "15 fps" },
          ]}
        />

        <SettingsPickerRow
          id="setting-opt-quality"
          highlighted={highlightedId === "setting-opt-quality"}
          title={t("settings.kachestvo_rendera")}
          description={t("settings.masshtabiruet_razreshenie_webgl_fonov_voln")}
          columns={3}
          value={renderQuality}
          onChange={setRenderQuality}
          options={[
            { id: "high", label: t("settings.vysokoe") },
            { id: "medium", label: t("settings.srednee") },
            { id: "low", label: t("settings.ekonom") },
          ]}
        />

        <SettingsRow
          id="setting-opt-reduced-motion"
          highlighted={highlightedId === "setting-opt-reduced-motion"}
          title={t("settings.umenshenie_dvizheniya")}
          description={t("settings.uproshchaet_perekhody_interfeysa_otklyucha")}
          control={
            <SettingsSwitch
              checked={reducedMotion}
              label={t("settings.umenshenie_dvizheniya")}
              onChange={setReducedMotion}
            />
          }
        />
      </SettingsGroup>

      <SettingsGroup title={t("settings.obnovleniya_prilozheniya")}>
        <SettingsRow
          id="setting-auto-update"
          highlighted={highlightedId === "setting-auto-update"}
          title={t("settings.avtomaticheskoe_obnovlenie")}
          control={
            <SettingsSwitch
              checked={updateState?.autoUpdateEnabled ?? true}
              label={t("settings.avtomaticheskoe_obnovlenie")}
              onChange={(v) => void setAutoUpdateEnabled(v)}
            />
          }
        />

        <SettingsPickerRow
          id="setting-update-channel"
          highlighted={highlightedId === "setting-update-channel"}
          title={t("settings.kanal_obnovleniy")}
          description={t("settings.kanal_obnovleniy_desc")}
          columns={2}
          disabled={
            updateState?.status === "checking" ||
            updateState?.status === "downloading"
          }
          value={effectiveChannel}
          onChange={(next) => {
            if (
              next === effectiveChannel ||
              updateState?.status === "checking" ||
              updateState?.status === "downloading"
            ) {
              return;
            }
            void setUpdateChannel(next);
          }}
          options={[
            { id: "stable", label: t("settings.kanal_stable") },
            { id: "alpha", label: t("settings.kanal_alpha") },
          ]}
        />

        <SettingsRow
          stacked
          title={t("settings.obnovleniya_prilozheniya")}
          description={
            updateState?.status === "checking" ||
            updateState?.status === "downloading" ||
            updateState?.status === "ready" ||
            updateState?.status === "available" ||
            updateState?.status === "up_to_date" ||
            updateState?.status === "error" ? (
              <div className="space-y-1.5">
                <div>
                  {updateState.status === "checking"
                    ? t("settings.proveryaem_nalichie_novoy_versii")
                    : updateState.status === "downloading"
                      ? t("settings.zagruzka_obnovleniya_v_arg0_arg1", {
                          arg0: updateState.latestVersion ?? "",
                          arg1: updateState.downloadProgress,
                        })
                      : updateState.status === "ready"
                        ? t("settings.versiya_v_arg0_skachana_i", {
                            arg0: updateState.latestVersion ?? "",
                          })
                        : updateState.status === "available"
                          ? updateState.error ??
                            t("settings.dostupna_novaya_versiya_v_arg0", {
                              arg0: updateState.latestVersion ?? "",
                            })
                          : updateState.status === "up_to_date"
                            ? t("settings.ustanovlena_aktualnaya_versiya")
                            : updateState.error ??
                              t("settings.ne_udalos_proverit_obnovleniya")}
                </div>
                {isMobile &&
                  updateState.isDowngrade &&
                  (updateState.status === "ready" ||
                    updateState.status === "available") && (
                    <div className="rounded-lg border border-amber-400/35 bg-amber-500/10 px-2.5 py-1.5 text-[11px] leading-snug text-amber-200">
                      {t("settings.android_downgrade_warning")}
                    </div>
                  )}
              </div>
            ) : undefined
          }
          control={
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void openWhatsNew()}
                className="min-h-[38px] rounded-xl bg-bg/60 px-3.5 py-2 text-xs font-semibold text-fg/85 ring-1 ring-border/45 transition-colors hover:bg-hover hover:text-fg"
              >
                {t("settings.chto_novogo")}
              </button>
              {updateState?.status === "ready" ? (
                <button
                  type="button"
                  onClick={() => void installDownloadedUpdate(true)}
                  className="min-h-[38px] rounded-xl bg-accent px-4 py-2 text-xs font-bold text-accent-fg transition-transform hover:scale-[1.02] active:scale-[0.98]"
                >
                  {isMobile && updateState.isDowngrade
                    ? t("settings.skachat_v_brauzere")
                    : isMobile
                      ? t("settings.ustanovit")
                      : t("settings.perezapustit_i_obnovit")}
                </button>
              ) : updateState?.status === "available" ? (
                <button
                  type="button"
                  onClick={() => void checkForUpdates(true)}
                  className="min-h-[38px] rounded-xl bg-accent px-4 py-2 text-xs font-bold text-accent-fg transition-transform hover:scale-[1.02] active:scale-[0.98]"
                >
                  {t("settings.skachat")}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={
                    updateState?.status === "checking" ||
                    updateState?.status === "downloading"
                  }
                  onClick={() => void checkForUpdates(true)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-fg/[0.08] px-4 py-2 text-xs font-semibold text-fg transition-colors hover:bg-fg/[0.14] disabled:opacity-50"
                >
                  <ArrowClockwise
                    size={14}
                    weight="bold"
                    className={
                      updateState?.status === "checking" ||
                      updateState?.status === "downloading"
                        ? "animate-spin text-accent"
                        : ""
                    }
                  />
                  <span>
                    {updateState?.status === "downloading"
                      ? `${updateState.downloadProgress}%`
                      : t("settings.proverit")}
                  </span>
                </button>
              )}
            </div>
          }
        />

        <SettingsRow
          id="setting-developer-mode"
          highlighted={highlightedId === "setting-developer-mode"}
          title={t("settings.rezhim_razrabotchika", {
            defaultValue: "Режим разработчика",
          })}
          description={t("settings.rezhim_razrabotchika_desc", {
            defaultValue:
              "Открывает вкладку «Для разработчиков» и плавающее окно (F9 / Ctrl+Alt+D) со скрытыми переменными шейдеров и импортом/экспортом конфига",
          })}
          control={
            <SettingsSwitch
              checked={developerMode}
              label={t("settings.rezhim_razrabotchika", {
                defaultValue: "Режим разработчика",
              })}
              onChange={setDeveloperMode}
            />
          }
        />

        <SettingsNavRow
          id="setting-diagnostics"
          highlighted={highlightedId === "setting-diagnostics"}
          icon={<Info size={18} weight="duotone" />}
          title={t("settings.o_prilozhenii_i_diagnostika")}
          value={`v${appVersion}`}
          onClick={() => onOpenSubpage("diagnostics")}
        />
      </SettingsGroup>
    </div>
  );
}
