import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useShallow } from "zustand/react/shallow";
import {
  DownloadSimple,
  HeartBreak,
  UploadSimple,
} from "../../../icons";
import { useAppStore } from "../../../store/appStore";
import {
  SettingsGroup,
  SettingsNavRow,
  SettingsPickerRow,
  SettingsRow,
  SettingsSectionHeader,
  SettingsSelect,
  SettingsSwitch,
} from "../SettingsPrimitives";

export function DataSyncSection({
  highlightedId,
}: {
  highlightedId: string | null;
}) {
  const { t } = useTranslation();

  const {
    ynisonStartupMode,
    syncPreferences,
    autoDownloadLiked,
    autoDownloadMaxSizeMb,
    autoDownloadMaxTracks,
    autoDownloadMaxDurationMin,
    autoDownloadStaleDays,
    autoDownloadQuality,
    dislikedIds,
    setYnisonStartupMode,
    setSyncPreferences,
    setAutoDownloadLiked,
    setAutoDownloadMaxSizeMb,
    setAutoDownloadMaxTracks,
    setAutoDownloadMaxDurationMin,
    setAutoDownloadStaleDays,
    setAutoDownloadQuality,
    exportSettingsJson,
    importSettingsJson,
    navigate,
  } = useAppStore(
    useShallow((s) => ({
      ynisonStartupMode: s.ynisonStartupMode,
      syncPreferences: s.syncPreferences,
      autoDownloadLiked: s.autoDownloadLiked,
      autoDownloadMaxSizeMb: s.autoDownloadMaxSizeMb,
      autoDownloadMaxTracks: s.autoDownloadMaxTracks,
      autoDownloadMaxDurationMin: s.autoDownloadMaxDurationMin,
      autoDownloadStaleDays: s.autoDownloadStaleDays,
      autoDownloadQuality: s.autoDownloadQuality,
      dislikedIds: s.dislikedIds,
      setYnisonStartupMode: s.setYnisonStartupMode,
      setSyncPreferences: s.setSyncPreferences,
      setAutoDownloadLiked: s.setAutoDownloadLiked,
      setAutoDownloadMaxSizeMb: s.setAutoDownloadMaxSizeMb,
      setAutoDownloadMaxTracks: s.setAutoDownloadMaxTracks,
      setAutoDownloadMaxDurationMin: s.setAutoDownloadMaxDurationMin,
      setAutoDownloadStaleDays: s.setAutoDownloadStaleDays,
      setAutoDownloadQuality: s.setAutoDownloadQuality,
      exportSettingsJson: s.exportSettingsJson,
      importSettingsJson: s.importSettingsJson,
      navigate: s.navigate,
    })),
  );

  const [backupNotice, setBackupNotice] = useState<string | null>(null);
  const backupFileInputRef = useRef<HTMLInputElement>(null);
  const backupNoticeTimerRef = useRef<number | null>(null);

  function showBackupNotice(msg: string) {
    setBackupNotice(msg);
    if (backupNoticeTimerRef.current !== null) {
      window.clearTimeout(backupNoticeTimerRef.current);
    }
    backupNoticeTimerRef.current = window.setTimeout(() => {
      backupNoticeTimerRef.current = null;
      setBackupNotice(null);
    }, 3500);
  }

  useEffect(() => {
    const onRestored = (e: Event) => {
      const ok = Boolean((e as CustomEvent<{ ok?: boolean }>).detail?.ok);
      showBackupNotice(
        ok
          ? t("settings.nastroyki_vosstanovleny")
          : t("settings.nevernyy_fayl_nastroek"),
      );
    };
    window.addEventListener("genesis-settings-restored", onRestored);
    return () => {
      window.removeEventListener("genesis-settings-restored", onRestored);
      if (backupNoticeTimerRef.current !== null) {
        window.clearTimeout(backupNoticeTimerRef.current);
      }
    };
  }, [t]);

  function handleSaveBackup() {
    const json = exportSettingsJson();
    if (window.AndroidSettingsBackup?.saveBackup) {
      const ok = window.AndroidSettingsBackup.saveBackup(json);
      showBackupNotice(
        ok
          ? t("settings.sokhraneno_v_documents_genesis")
          : t("settings.ne_udalos_sokhranit_kopiyu"),
      );
      return;
    }
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "genesis-settings.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showBackupNotice(t("settings.kopiya_nastroek_skachana"));
  }

  function handleOpenRestore() {
    if (window.AndroidSettingsBackup?.openRestorePicker) {
      window.AndroidSettingsBackup.openRestorePicker();
      return;
    }
    backupFileInputRef.current?.click();
  }

  return (
    <div className="space-y-6">
      <SettingsSectionHeader
        title={t("settings.nav_data", { defaultValue: "Синхронизация и данные" })}
      />

      <SettingsGroup title={t("settings.podklyuchenie_ustroystv")}>
        <SettingsPickerRow
          id="setting-ynison-startup"
          highlighted={highlightedId === "setting-ynison-startup"}
          title={t("settings.sinkhronizatsiya_pri_zapuske")}
          description={t("settings.povedenie_ynison_pri_otkrytii_prilozheniya")}
          desktopMode="select"
          value={ynisonStartupMode}
          onChange={setYnisonStartupMode}
          options={[
            {
              id: "off",
              label: t("settings.ne_podklyuchatsya_avtomaticheski"),
            },
            {
              id: "follow_remote",
              label: t("settings.podklyuchatsya_k_aktivnomu_ustroystvu"),
            },
            {
              id: "takeover_local",
              label: t("settings.perevodit_muzyku_na_eto_ustroystvo"),
            },
          ]}
        />
      </SettingsGroup>

      <SettingsGroup
        title={t("settings.sinkhronizatsiya_mezhdu_ustroystvami")}
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span>{t("settings.kategoriya_peredayotsya_tolko_esli_ona")}</span>
            <button
              type="button"
              onClick={() => navigate({ view: "stats" })}
              className="rounded-lg bg-fg/[0.08] px-2.5 py-1 text-xs font-semibold text-fg transition-colors hover:bg-fg/[0.14]"
            >
              {t("settings.ustroystva_i_obmen")}
            </button>
          </div>
        }
      >
        <SettingsRow
          id="setting-sync-categories"
          highlighted={highlightedId === "setting-sync-categories"}
          title={t("settings.statistika_proslushivaniy")}
          control={
            <SettingsSwitch
              checked={syncPreferences.syncStats}
              label={t("settings.sinkhronizirovat_statistiku")}
              onChange={(v) => void setSyncPreferences({ syncStats: v })}
            />
          }
        />
        <SettingsRow
          title={t("settings.individualnye_nastroyki_subtitrov")}
          control={
            <SettingsSwitch
              checked={syncPreferences.syncLyrics}
              label={t("settings.sinkhronizirovat_nastroyki_subtitrov")}
              onChange={(v) => void setSyncPreferences({ syncLyrics: v })}
            />
          }
        />
        <SettingsRow
          title={t("settings.zakreplyonnye_elementy")}
          control={
            <SettingsSwitch
              checked={syncPreferences.syncPins}
              label={t("settings.sinkhronizirovat_zakreplyonnye_elementy")}
              onChange={(v) => void setSyncPreferences({ syncPins: v })}
            />
          }
        />
      </SettingsGroup>

      <SettingsGroup title={t("settings.mediateka")}>
        <SettingsRow
          id="setting-auto-download"
          highlighted={highlightedId === "setting-auto-download"}
          title={t("settings.avtosokhranenie_lyubimykh_trekov")}
          control={
            <SettingsSwitch
              checked={autoDownloadLiked}
              label={t("settings.avtosokhranenie_lyubimykh_trekov")}
              onChange={setAutoDownloadLiked}
            />
          }
        />

        {autoDownloadLiked && (
          <>
            <SettingsRow
              title={t("settings.avto_skachivanie_limit_pamyati", {
                defaultValue: "Лимит по памяти",
              })}
              control={
                <SettingsSelect
                  ariaLabel={t("settings.avto_skachivanie_limit_pamyati", {
                    defaultValue: "Лимит по памяти",
                  })}
                  value={String(autoDownloadMaxSizeMb)}
                  onChange={(v) => setAutoDownloadMaxSizeMb(Number(v))}
                  options={[
                    { id: "0", label: t("settings.bez_ogranicheniy", { defaultValue: "Без ограничений" }) },
                    { id: "512", label: "500 МБ" },
                    { id: "1024", label: "1 ГБ" },
                    { id: "2048", label: "2 ГБ" },
                    { id: "5120", label: "5 ГБ" },
                    { id: "10240", label: "10 ГБ" },
                  ]}
                />
              }
            />
            <SettingsRow
              title={t("settings.avto_skachivanie_limit_trekov", {
                defaultValue: "Лимит по количеству треков",
              })}
              control={
                <SettingsSelect
                  ariaLabel={t("settings.avto_skachivanie_limit_trekov", {
                    defaultValue: "Лимит по количеству треков",
                  })}
                  value={String(autoDownloadMaxTracks)}
                  onChange={(v) => setAutoDownloadMaxTracks(Number(v))}
                  options={[
                    { id: "0", label: t("settings.bez_ogranicheniy", { defaultValue: "Без ограничений" }) },
                    { id: "50", label: "50" },
                    { id: "100", label: "100" },
                    { id: "250", label: "250" },
                    { id: "500", label: "500" },
                    { id: "1000", label: "1000" },
                  ]}
                />
              }
            />
            <SettingsRow
              title={t("settings.avto_skachivanie_maks_dlitelnost", {
                defaultValue: "Макс. длительность трека",
              })}
              control={
                <SettingsSelect
                  ariaLabel={t("settings.avto_skachivanie_maks_dlitelnost", {
                    defaultValue: "Макс. длительность трека",
                  })}
                  value={String(autoDownloadMaxDurationMin)}
                  onChange={(v) => setAutoDownloadMaxDurationMin(Number(v))}
                  options={[
                    { id: "0", label: t("settings.bez_ogranicheniy", { defaultValue: "Без ограничений" }) },
                    { id: "5", label: t("settings.do_arg0_min", { arg0: 5, defaultValue: "До 5 мин" }) },
                    { id: "10", label: t("settings.do_arg0_min", { arg0: 10, defaultValue: "До 10 мин" }) },
                    { id: "15", label: t("settings.do_arg0_min", { arg0: 15, defaultValue: "До 15 мин" }) },
                    { id: "30", label: t("settings.do_arg0_min", { arg0: 30, defaultValue: "До 30 мин" }) },
                  ]}
                />
              }
            />
            <SettingsRow
              title={t("settings.avto_skachivanie_starye_dni", {
                defaultValue: "Удалять давно не включавшиеся",
              })}
              description={t("settings.avto_skachivanie_starye_desc", {
                defaultValue: "Только авто-скачанные треки; ручные загрузки сохраняются",
              })}
              control={
                <SettingsSelect
                  ariaLabel={t("settings.avto_skachivanie_starye_dni", {
                    defaultValue: "Удалять давно не включавшиеся",
                  })}
                  value={String(autoDownloadStaleDays)}
                  onChange={(v) => setAutoDownloadStaleDays(Number(v))}
                  options={[
                    { id: "0", label: t("settings.vykl", { defaultValue: "Выкл" }) },
                    { id: "7", label: t("settings.cherez_arg0_dn", { arg0: 7, defaultValue: "Через 7 дн." }) },
                    { id: "14", label: t("settings.cherez_arg0_dn", { arg0: 14, defaultValue: "Через 14 дн." }) },
                    { id: "30", label: t("settings.cherez_arg0_dn", { arg0: 30, defaultValue: "Через 30 дн." }) },
                    { id: "60", label: t("settings.cherez_arg0_dn", { arg0: 60, defaultValue: "Через 60 дн." }) },
                    { id: "90", label: t("settings.cherez_arg0_dn", { arg0: 90, defaultValue: "Через 90 дн." }) },
                  ]}
                />
              }
            />
            <SettingsRow
              title={t("settings.avto_skachivanie_kachestvo", {
                defaultValue: "Качество для скачивания",
              })}
              control={
                <SettingsSelect
                  ariaLabel={t("settings.avto_skachivanie_kachestvo", {
                    defaultValue: "Качество для скачивания",
                  })}
                  value={autoDownloadQuality}
                  onChange={(v) =>
                    setAutoDownloadQuality(
                      v as "same" | "low" | "high" | "lossless",
                    )
                  }
                  options={[
                    { id: "same", label: t("settings.kak_v_pleere", { defaultValue: "Как в плеере" }) },
                    { id: "low", label: t("settings.ekonomnoe_kachestvo", { defaultValue: "Экономное" }) },
                    { id: "high", label: t("settings.vysokoe_aac_mp3") },
                    { id: "lossless", label: "Lossless · FLAC" },
                  ]}
                />
              }
            />
          </>
        )}

        <SettingsNavRow
          id="setting-dislikes"
          highlighted={highlightedId === "setting-dislikes"}
          icon={<HeartBreak size={18} weight="fill" />}
          title={t("settings.ne_nravitsya")}
          value={dislikedIds.size > 0 ? String(dislikedIds.size) : undefined}
          onClick={() => navigate({ view: "dislikes" })}
        />
      </SettingsGroup>

      <SettingsGroup title={t("settings.rezervnaya_kopiya_nastroek")}>
        <SettingsRow
          id="setting-backup"
          highlighted={highlightedId === "setting-backup"}
          stacked
          title={t("settings.rezervnaya_kopiya_nastroek")}
          description={backupNotice ?? undefined}
          control={
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={backupFileInputRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file) return;
                  void file.text().then((txt) => {
                    const ok = importSettingsJson(txt);
                    showBackupNotice(
                      ok
                        ? t("settings.nastroyki_vosstanovleny")
                        : t("settings.nevernyy_fayl_nastroek"),
                    );
                  });
                }}
              />
              <button
                type="button"
                onClick={handleSaveBackup}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-fg/[0.08] px-3.5 py-2 text-xs font-semibold text-fg transition-colors hover:bg-fg/[0.14]"
              >
                <DownloadSimple size={14} weight="bold" />
                <span>{t("settings.sokhranit")}</span>
              </button>
              <button
                type="button"
                onClick={handleOpenRestore}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-accent/18 px-3.5 py-2 text-xs font-semibold text-accent transition-colors hover:bg-accent/28"
              >
                <UploadSimple size={14} weight="bold" />
                <span>{t("settings.vosstanovit")}</span>
              </button>
            </div>
          }
        />
      </SettingsGroup>
    </div>
  );
}
