import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useShallow } from "zustand/react/shallow";
import {
  ArrowClockwise,
  Bluetooth,
  Car,
  FloppyDisk,
  Headphones,
  Play,
  Trash,
} from "../../../icons";
import { isTauriRuntime } from "../../../api/tauriApi";
import { useAppStore } from "../../../store/appStore";
import { useIsMobile } from "../../../utils/isMobile";
import { GraphicEqualizer } from "../GraphicEqualizer";
import {
  SettingsGroup,
  SettingsNavRow,
  SettingsPickerRow,
  SettingsRow,
  SettingsSectionHeader,
  SettingsSegmented,
  SettingsSubpageHeader,
  SettingsSwitch,
} from "../SettingsPrimitives";
import type { SettingsSubpageId } from "../settingsNavigation";

export function SmartPauseSubpage({
  onBack,
  highlightedId,
}: {
  onBack: () => void;
  highlightedId: string | null;
}) {
  const { t } = useTranslation();
  const {
    smartPauseEnabled,
    smartPauseOnZeroVolume,
    smartPauseResumeFromZeroVolume,
    smartPauseRestoreVolumeOnPlay,
    smartPauseRestoreVolumeMode,
    smartPauseResumeOnSeek,
    setSmartPauseEnabled,
    setSmartPauseOnZeroVolume,
    setSmartPauseResumeFromZeroVolume,
    setSmartPauseRestoreVolumeOnPlay,
    setSmartPauseRestoreVolumeMode,
    setSmartPauseResumeOnSeek,
  } = useAppStore(
    useShallow((s) => ({
      smartPauseEnabled: s.smartPauseEnabled,
      smartPauseOnZeroVolume: s.smartPauseOnZeroVolume,
      smartPauseResumeFromZeroVolume: s.smartPauseResumeFromZeroVolume,
      smartPauseRestoreVolumeOnPlay: s.smartPauseRestoreVolumeOnPlay,
      smartPauseRestoreVolumeMode: s.smartPauseRestoreVolumeMode,
      smartPauseResumeOnSeek: s.smartPauseResumeOnSeek,
      setSmartPauseEnabled: s.setSmartPauseEnabled,
      setSmartPauseOnZeroVolume: s.setSmartPauseOnZeroVolume,
      setSmartPauseResumeFromZeroVolume: s.setSmartPauseResumeFromZeroVolume,
      setSmartPauseRestoreVolumeOnPlay: s.setSmartPauseRestoreVolumeOnPlay,
      setSmartPauseRestoreVolumeMode: s.setSmartPauseRestoreVolumeMode,
      setSmartPauseResumeOnSeek: s.setSmartPauseResumeOnSeek,
    })),
  );

  return (
    <div className="space-y-6">
      <SettingsSubpageHeader
        backLabel={t("settings.nav_playback", { defaultValue: "Воспроизведение и звук" })}
        onBack={onBack}
        title={t("settings.umnaya_pauza")}
      />

      <SettingsGroup>
        <SettingsRow
          id="setting-smart-pause"
          highlighted={highlightedId === "setting-smart-pause"}
          title={t("settings.umnaya_pauza")}
          control={
            <SettingsSwitch
              checked={smartPauseEnabled}
              label={t("settings.umnaya_pauza")}
              onChange={setSmartPauseEnabled}
            />
          }
        />
      </SettingsGroup>

      {smartPauseEnabled && (
        <SettingsGroup
          title={t("settings.smart_pause_rules", { defaultValue: "Правила" })}
        >
          <SettingsRow
            title={t("settings.pauza_pri_nulevoy_gromkosti")}
            control={
              <SettingsSwitch
                checked={smartPauseOnZeroVolume}
                label={t("settings.pauza_pri_nulevoy_gromkosti")}
                onChange={setSmartPauseOnZeroVolume}
              />
            }
          />

          <SettingsRow
            title={t("settings.snimat_pauzu_pri_gromkosti_s_nulya")}
            control={
              <SettingsSwitch
                checked={smartPauseResumeFromZeroVolume}
                label={t("settings.snimat_pauzu_pri_gromkosti_s_nulya")}
                onChange={setSmartPauseResumeFromZeroVolume}
              />
            }
          />

          <SettingsRow
            title={t("settings.vosstanavlivat_gromkost_pri_zapuske")}
            control={
              <SettingsSwitch
                checked={smartPauseRestoreVolumeOnPlay}
                label={t("settings.vosstanavlivat_gromkost_pri_zapuske")}
                onChange={setSmartPauseRestoreVolumeOnPlay}
              />
            }
          />

          {smartPauseRestoreVolumeOnPlay && (
            <SettingsRow
              stacked
              title={t("settings.uroven_vosstanovleniya_gromkosti")}
              control={
                <SettingsSegmented
                  ariaLabel={t("settings.uroven_vosstanovleniya_gromkosti")}
                  columns={2}
                  value={smartPauseRestoreVolumeMode}
                  onChange={setSmartPauseRestoreVolumeMode}
                  options={[
                    { id: "one_percent", label: t("settings.do_1_protsenta") },
                    { id: "previous", label: t("settings.do_proshlogo_znacheniya") },
                  ]}
                />
              }
            />
          )}

          <SettingsRow
            title={t("settings.snimat_pauzu_pri_peremotke")}
            control={
              <SettingsSwitch
                checked={smartPauseResumeOnSeek}
                label={t("settings.snimat_pauzu_pri_peremotke")}
                onChange={setSmartPauseResumeOnSeek}
              />
            }
          />
        </SettingsGroup>
      )}
    </div>
  );
}

export function PlaybackAudioSection({
  highlightedId,
  onOpenSubpage,
}: {
  highlightedId: string | null;
  onOpenSubpage: (subpage: SettingsSubpageId) => void;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const crossfadeSliderId = useId();
  const [fckRefreshing, setFckRefreshing] = useState(false);

  const {
    qualityMode,
    mobileQualityMode,
    startupMode,
    endlessStream,
    skipDislikedTracks,
    offlineFallbackEnabled,
    crossfadeSec,
    smartPauseEnabled,
    smartPauseOnZeroVolume,
    smartPauseResumeFromZeroVolume,
    smartPauseRestoreVolumeOnPlay,
    smartPauseResumeOnSeek,
    volumeCurve,
    volumeDisplayMode,
    fckCensorEnabled,
    fckCensorIds,
    deviceAutoProfilesEnabled,
    deviceAudioProfiles,
    activeAudioOutput,
    carModeAutoEnabled,
    carModeBluetoothDevices,
    setQualityMode,
    setMobileQualityMode,
    setStartupMode,
    setEndlessStream,
    setSkipDislikedTracks,
    setOfflineFallbackEnabled,
    setCrossfadeSec,
    setVolumeCurve,
    setVolumeDisplayMode,
    setFckCensorEnabled,
    refreshFckCensorIds,
    setDeviceAutoProfilesEnabled,
    saveCurrentDeviceAudioProfile,
    applyDeviceAudioProfile,
    deleteDeviceAudioProfile,
    setCarModeOpen,
    setCarModeAutoEnabled,
    toggleCarModeBluetoothDevice,
    removeCarModeBluetoothDevice,
  } = useAppStore(
    useShallow((s) => ({
      qualityMode: s.qualityMode,
      mobileQualityMode: s.mobileQualityMode,
      startupMode: s.startupMode,
      endlessStream: s.endlessStream,
      skipDislikedTracks: s.skipDislikedTracks,
      offlineFallbackEnabled: s.offlineFallbackEnabled,
      crossfadeSec: s.crossfadeSec,
      smartPauseEnabled: s.smartPauseEnabled,
      smartPauseOnZeroVolume: s.smartPauseOnZeroVolume,
      smartPauseResumeFromZeroVolume: s.smartPauseResumeFromZeroVolume,
      smartPauseRestoreVolumeOnPlay: s.smartPauseRestoreVolumeOnPlay,
      smartPauseResumeOnSeek: s.smartPauseResumeOnSeek,
      volumeCurve: s.volumeCurve,
      volumeDisplayMode: s.volumeDisplayMode,
      fckCensorEnabled: s.fckCensorEnabled,
      fckCensorIds: s.fckCensorIds,
      deviceAutoProfilesEnabled: s.deviceAutoProfilesEnabled,
      deviceAudioProfiles: s.deviceAudioProfiles,
      activeAudioOutput: s.activeAudioOutput,
      carModeAutoEnabled: s.carModeAutoEnabled,
      carModeBluetoothDevices: s.carModeBluetoothDevices,
      setQualityMode: s.setQualityMode,
      setMobileQualityMode: s.setMobileQualityMode,
      setStartupMode: s.setStartupMode,
      setEndlessStream: s.setEndlessStream,
      setSkipDislikedTracks: s.setSkipDislikedTracks,
      setOfflineFallbackEnabled: s.setOfflineFallbackEnabled,
      setCrossfadeSec: s.setCrossfadeSec,
      setVolumeCurve: s.setVolumeCurve,
      setVolumeDisplayMode: s.setVolumeDisplayMode,
      setFckCensorEnabled: s.setFckCensorEnabled,
      refreshFckCensorIds: s.refreshFckCensorIds,
      setDeviceAutoProfilesEnabled: s.setDeviceAutoProfilesEnabled,
      saveCurrentDeviceAudioProfile: s.saveCurrentDeviceAudioProfile,
      applyDeviceAudioProfile: s.applyDeviceAudioProfile,
      deleteDeviceAudioProfile: s.deleteDeviceAudioProfile,
      setCarModeOpen: s.setCarModeOpen,
      setCarModeAutoEnabled: s.setCarModeAutoEnabled,
      toggleCarModeBluetoothDevice: s.toggleCarModeBluetoothDevice,
      removeCarModeBluetoothDevice: s.removeCarModeBluetoothDevice,
    })),
  );

  const lastCrossfadeRef = useRef(crossfadeSec > 0 ? crossfadeSec : 4);
  useEffect(() => {
    if (crossfadeSec > 0) {
      lastCrossfadeRef.current = crossfadeSec;
    }
  }, [crossfadeSec]);

  const activeSmartRules = [
    smartPauseOnZeroVolume,
    smartPauseResumeFromZeroVolume,
    smartPauseRestoreVolumeOnPlay,
    smartPauseResumeOnSeek,
  ].filter(Boolean).length;

  const smartPauseSummary = smartPauseEnabled
    ? t("settings.smart_pause_summary_on", {
        count: activeSmartRules,
        defaultValue: `Вкл · ${activeSmartRules} прав.`,
      })
    : t("settings.vykl");

  return (
    <div className="space-y-6">
      <SettingsSectionHeader
        title={t("settings.nav_playback", { defaultValue: "Воспроизведение и звук" })}
      />

      <SettingsGroup title={t("settings.potok_i_kachestvo", { defaultValue: "Поток и старт" })}>
        <SettingsPickerRow
          id="setting-quality"
          highlighted={highlightedId === "setting-quality"}
          title={t("settings.kachestvo_audiopotoka_po_umolchaniyu", {
            defaultValue: "Качество аудио по умолчанию",
          })}
          columns={3}
          value={qualityMode}
          onChange={setQualityMode}
          options={[
            {
              id: "low",
              label: t("settings.ekonomnoe_kachestvo", {
                defaultValue: "Экономное",
              }),
            },
            {
              id: "high",
              label: t("settings.vysokoe_aac_mp3"),
            },
            {
              id: "lossless",
              label: "Lossless · FLAC",
            },
          ]}
        />

        {isMobile && (
          <SettingsPickerRow
            id="setting-mobile-quality"
            highlighted={highlightedId === "setting-mobile-quality"}
            title={t("settings.kachestvo_v_mobilnoy_seti", {
              defaultValue: "В мобильной сети",
            })}
            columns={3}
            value={mobileQualityMode}
            onChange={setMobileQualityMode}
            options={[
              {
                id: "low",
                label: t("settings.ekonomnoe_kachestvo", {
                  defaultValue: "Экономное",
                }),
              },
              {
                id: "high",
                label: t("settings.vysokoe_aac_mp3"),
              },
              {
                id: "lossless",
                label: "Lossless · FLAC",
              },
            ]}
          />
        )}

        <SettingsPickerRow
          id="setting-startup"
          highlighted={highlightedId === "setting-startup"}
          title={t("settings.pri_zapuske_prilozheniya")}
          columns={3}
          value={startupMode}
          onChange={setStartupMode}
          options={[
            { id: "paused", label: t("settings.vosstanovit_na_pauze") },
            { id: "autoplay", label: t("settings.srazu_igrat") },
            { id: "none", label: t("settings.nichego_ne_zagruzhat") },
          ]}
        />
      </SettingsGroup>

      <SettingsGroup title={t("settings.povedenie_pleera", { defaultValue: "Поведение плеера" })}>
        <SettingsRow
          id="setting-endless"
          highlighted={highlightedId === "setting-endless"}
          title={t("settings.beskonechnyy_potok")}
          description={t("settings.endless_short_desc", {
            defaultValue: "Запускать Мою волну после окончания плейлиста",
          })}
          control={
            <SettingsSwitch
              checked={endlessStream}
              label={t("settings.beskonechnyy_potok")}
              onChange={setEndlessStream}
            />
          }
        />

        <SettingsRow
          id="setting-skip-disliked"
          highlighted={highlightedId === "setting-skip-disliked"}
          title={t("settings.propuskat_treki_iz_ne_nravitsya")}
          control={
            <SettingsSwitch
              checked={skipDislikedTracks}
              label={t("settings.propuskat_treki_iz_ne_nravitsya")}
              onChange={setSkipDislikedTracks}
            />
          }
        />

        <SettingsRow
          id="setting-offline-fallback"
          highlighted={highlightedId === "setting-offline-fallback"}
          title={t("settings.oflayn_zamena_pri_obryve_svyazi")}
          description={t("settings.esli_trek_ne_zagruzhaetsya_5")}
          control={
            <SettingsSwitch
              checked={offlineFallbackEnabled}
              label={t("settings.oflayn_zamena_pri_obryve_svyazi")}
              onChange={setOfflineFallbackEnabled}
            />
          }
        />

        <SettingsNavRow
          id="setting-smart-pause"
          highlighted={highlightedId === "setting-smart-pause"}
          title={t("settings.umnaya_pauza")}
          description={t("settings.smart_pause_short_desc", {
            defaultValue: "Пауза и автовозврат при изменении громкости",
          })}
          value={smartPauseSummary}
          onClick={() => onOpenSubpage("smart-pause")}
        />
      </SettingsGroup>

      <SettingsGroup title={t("settings.zvuchanie_i_katalog", { defaultValue: "Звучание и каталог" })}>
        {!isMobile && (
          <div
            id="setting-crossfade"
            className={`scroll-mt-20 space-y-3 px-4 py-3 transition-colors first:rounded-t-2xl last:rounded-b-2xl sm:px-5 sm:py-3.5 ${
              highlightedId === "setting-crossfade" ? "bg-accent/[0.09]" : ""
            }`}
          >
            <div className="flex items-center justify-between gap-4 sm:gap-5">
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-fg">
                  {t("settings.krossfeyd_mezhdu_trekami")}
                </div>
              </div>
              <SettingsSwitch
                checked={crossfadeSec > 0}
                label={t("settings.krossfeyd_mezhdu_trekami")}
                onChange={(enabled) =>
                  setCrossfadeSec(enabled ? lastCrossfadeRef.current || 4 : 0)
                }
              />
            </div>

            {crossfadeSec > 0 && (
              <div className="space-y-2 rounded-xl bg-bg/55 px-3.5 py-3 ring-1 ring-border/45">
                <div className="flex items-center justify-between text-xs">
                  <label
                    htmlFor={crossfadeSliderId}
                    className="font-medium text-fg/85"
                  >
                    {t("settings.dlitelnost_perekhoda")}
                  </label>
                  <span className="font-mono font-semibold tabular-nums text-accent">
                    {crossfadeSec} {t("settings.s")}
                  </span>
                </div>
                <input
                  id={crossfadeSliderId}
                  type="range"
                  min={1}
                  max={12}
                  step={1}
                  value={crossfadeSec}
                  onChange={(e) => setCrossfadeSec(Number(e.target.value))}
                  className="genesis-slider w-full"
                />
                <div className="flex justify-between font-mono text-[11px] text-fg/55">
                  <span>{t("settings.1_s")}</span>
                  <span>{t("settings.12_s")}</span>
                </div>
              </div>
            )}
          </div>
        )}

        <SettingsPickerRow
          id="setting-volume-curve"
          highlighted={highlightedId === "setting-volume-curve"}
          title={t("settings.logika_gromkosti")}
          description={t("settings.volume_curve_short_desc", {
            defaultValue: "Плавность регулировки на низкой громкости",
          })}
          columns={2}
          value={volumeCurve}
          onChange={setVolumeCurve}
          options={[
            {
              id: "logarithmic",
              label: t("settings.psikhoakusticheskaya_novaya"),
            },
            { id: "linear", label: t("settings.lineynaya_staraya") },
          ]}
        />

        {!isMobile && (
          <SettingsPickerRow
            title={t("settings.indikator_gromkosti")}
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

        <div
          id="setting-fckcensor"
          className={`scroll-mt-20 space-y-3 px-4 py-3 transition-colors first:rounded-t-2xl last:rounded-b-2xl sm:px-5 sm:py-3.5 ${
            highlightedId === "setting-fckcensor" ? "bg-accent/[0.09]" : ""
          }`}
        >
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-fg">
                  {t("settings.obkhod_tsenzury")}
                </span>
                <code className="rounded-md bg-bg/70 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-accent ring-1 ring-border/50">
                  FckCensor
                </code>
                {fckCensorIds.size > 0 && (
                  <span className="rounded-full bg-bg/70 px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums text-fg/75 ring-1 ring-border/45">
                    {fckCensorIds.size} {t("settings.trekov")}
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-fg/68 [text-wrap:pretty]">
                {t("settings.podmenyaet_zatsenzurennye_i_nedostupnye_tr")}
              </p>
            </div>
            <SettingsSwitch
              checked={fckCensorEnabled}
              label={t("settings.obkhod_tsenzury_fckcensor")}
              onChange={setFckCensorEnabled}
            />
          </div>
          {fckCensorEnabled && isTauriRuntime() && (
            <button
              type="button"
              disabled={fckRefreshing}
              onClick={() => {
                setFckRefreshing(true);
                void refreshFckCensorIds().finally(() => setFckRefreshing(false));
              }}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full bg-bg/60 px-3.5 py-1 text-xs font-medium text-fg/80 ring-1 ring-border/45 transition-colors hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50"
            >
              <ArrowClockwise
                size={13}
                weight="bold"
                className={fckRefreshing ? "animate-spin" : ""}
              />
              {t("settings.obnovit_bazu")}
            </button>
          )}
        </div>
      </SettingsGroup>

      <div
        id="setting-equalizer"
        className={`scroll-mt-20 space-y-3 rounded-2xl transition-colors ${
          highlightedId === "setting-equalizer" ? "bg-accent/[0.06] p-3" : ""
        }`}
      >
        <div>
          <h3 className="px-1 text-[11px] font-semibold uppercase tracking-wider text-fg/60">
            {t("settings.ekvalayzer")}
          </h3>
          <p className="mt-1 px-1 text-xs text-fg/68">
            {isMobile
              ? t("settings.eq_android_hint", {
                  defaultValue: "Системный эквалайзер Android (автоподстройка полос под устройство)",
                })
              : t("settings.potyani_tochki_chastot_myshyu_dvoynoy")}
          </p>
        </div>
        <GraphicEqualizer />
      </div>

      <SettingsGroup
        title={t("settings.device_profiles_title", {
          defaultValue: "Авто-профили по устройствам вывода",
        })}
      >
        <SettingsRow
          id="setting-device-auto-profiles"
          highlighted={highlightedId === "setting-device-auto-profiles"}
          title={t("settings.device_profiles_auto", {
            defaultValue: "Автоматически применять профиль",
          })}
          description={t("settings.device_profiles_auto_desc", {
            defaultValue: "Подставляет EQ и громкость при смене наушников или колонки",
          })}
          control={
            <SettingsSwitch
              checked={deviceAutoProfilesEnabled}
              label={t("settings.device_profiles_auto", {
                defaultValue: "Автоматически применять профиль",
              })}
              onChange={setDeviceAutoProfilesEnabled}
            />
          }
        />

        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5 sm:py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent">
              <Headphones size={16} weight="duotone" />
            </div>
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold text-fg">
                {activeAudioOutput?.name ??
                  t("settings.device_profiles_unknown", {
                    defaultValue: "Активное устройство",
                  })}
              </div>
              <div className="text-[11px] uppercase tracking-wider text-fg/55">
                {activeAudioOutput?.kind ?? "default"}
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={!activeAudioOutput}
            onClick={saveCurrentDeviceAudioProfile}
            className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-full bg-accent px-3.5 py-1 text-xs font-bold text-accent-fg transition-opacity hover:opacity-90 disabled:opacity-45"
          >
            <FloppyDisk size={14} weight="bold" />
            <span>
              {t("settings.device_profiles_save", {
                defaultValue: "Сохранить профиль",
              })}
            </span>
          </button>
        </div>

        {Object.values(deviceAudioProfiles).length > 0 && (
          <div className="divide-y divide-border/35 border-t border-border/35">
            {Object.values(deviceAudioProfiles).map((profile) => {
              const isActive = activeAudioOutput?.id === profile.id;
              return (
                <div
                  key={profile.id}
                  className="flex items-center justify-between gap-3 px-4 py-2.5 sm:px-5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-xs font-semibold text-fg">
                        {profile.name}
                      </span>
                      {isActive && (
                        <span className="rounded-full bg-accent/20 px-2 py-0.5 text-[10px] font-bold text-accent">
                          {t("settings.device_profiles_active", {
                            defaultValue: "Активно",
                          })}
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-[11px] text-fg/58">
                      EQ: {profile.eqEnabled ? t("settings.vkl", { defaultValue: "Вкл" }) : t("settings.vykl", { defaultValue: "Выкл" })} ·{" "}
                      {Math.round(profile.volume * 100)}%
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => applyDeviceAudioProfile(profile.id)}
                      title={t("settings.device_profiles_apply", {
                        defaultValue: "Применить",
                      })}
                      className="flex h-8 w-8 items-center justify-center rounded-full bg-bg/65 text-fg/80 ring-1 ring-border/45 transition-colors hover:bg-hover hover:text-accent"
                    >
                      <Play size={13} weight="fill" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteDeviceAudioProfile(profile.id)}
                      title={t("settings.device_profiles_delete", {
                        defaultValue: "Удалить",
                      })}
                      className="flex h-8 w-8 items-center justify-center rounded-full bg-bg/65 text-fg/70 ring-1 ring-border/45 transition-colors hover:bg-danger/15 hover:text-danger"
                    >
                      <Trash size={13} weight="bold" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </SettingsGroup>

      <SettingsGroup
        title={t("settings.car_mode_title", {
          defaultValue: "Режим авто и Android Auto",
        })}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5 sm:py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent">
              <Car size={16} weight="fill" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-fg">
                {t("carMode.title", { defaultValue: "Режим авто" })}
              </div>
              <div className="text-xs text-fg/65">
                {t("settings.car_mode_desc", {
                  defaultValue: "Крупные кнопки, не гасить экран и быстрый доступ к волне",
                })}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setCarModeOpen(true)}
            className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-full bg-accent px-3.5 py-1 text-xs font-bold text-accent-fg transition-opacity hover:opacity-90"
          >
            <Car size={14} weight="fill" />
            <span>{t("settings.car_mode_open", { defaultValue: "Открыть" })}</span>
          </button>
        </div>

        <SettingsRow
          id="setting-car-mode-auto"
          highlighted={highlightedId === "setting-car-mode-auto"}
          title={t("settings.car_mode_auto", {
            defaultValue: "Автозапуск по Bluetooth авто",
          })}
          description={t("settings.car_mode_auto_desc", {
            defaultValue: "Открывает режим авто при подключении привязанной магнитолы",
          })}
          control={
            <SettingsSwitch
              checked={carModeAutoEnabled}
              label={t("settings.car_mode_auto", {
                defaultValue: "Автозапуск по Bluetooth авто",
              })}
              onChange={setCarModeAutoEnabled}
            />
          }
        />

        {activeAudioOutput?.kind === "bluetooth" && (
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
            <div className="flex min-w-0 items-center gap-2 text-xs text-fg/80">
              <Bluetooth size={15} weight="bold" className="shrink-0 text-accent" />
              <span className="truncate font-semibold">{activeAudioOutput.name}</span>
            </div>
            <button
              type="button"
              onClick={() =>
                toggleCarModeBluetoothDevice({
                  id: activeAudioOutput.id,
                  name: activeAudioOutput.name,
                })
              }
              className={`rounded-full px-3 py-1 text-xs font-bold transition-colors ${
                carModeBluetoothDevices.some((d) => d.id === activeAudioOutput.id)
                  ? "bg-danger/15 text-danger hover:bg-danger/25"
                  : "bg-bg/70 text-fg ring-1 ring-border/50 hover:bg-hover"
              }`}
            >
              {carModeBluetoothDevices.some((d) => d.id === activeAudioOutput.id)
                ? t("settings.car_mode_unbind_bt", { defaultValue: "Отвязать" })
                : t("settings.car_mode_bind_bt", { defaultValue: "Привязать как авто" })}
            </button>
          </div>
        )}

        {carModeBluetoothDevices.length > 0 && (
          <div className="divide-y divide-border/35 border-t border-border/35">
            {carModeBluetoothDevices.map((dev) => (
              <div
                key={dev.id}
                className="flex items-center justify-between gap-3 px-4 py-2.5 sm:px-5"
              >
                <div className="flex min-w-0 items-center gap-2 text-xs font-semibold text-fg">
                  <Bluetooth size={14} weight="bold" className="shrink-0 text-accent" />
                  <span className="truncate">{dev.name}</span>
                </div>
                <button
                  type="button"
                  onClick={() => removeCarModeBluetoothDevice(dev.id)}
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-bg/65 text-fg/70 ring-1 ring-border/45 hover:bg-danger/15 hover:text-danger"
                >
                  <Trash size={12} weight="bold" />
                </button>
              </div>
            ))}
          </div>
        )}

        {isMobile && (
          <div className="border-t border-border/35 px-4 py-3 text-[11px] leading-relaxed text-fg/60 sm:px-5">
            {t("settings.android_auto_hint", {
              defaultValue:
                "Android Auto поддерживается через MediaBrowserService. Для APK не из Google Play включи «Неизвестные источники» в настройках разработчика Android Auto.",
            })}
          </div>
        )}
      </SettingsGroup>
    </div>
  );
}
