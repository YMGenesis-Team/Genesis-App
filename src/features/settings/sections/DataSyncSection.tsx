import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useShallow } from "zustand/react/shallow";
import {
  DownloadSimple,
  HeartBreak,
  UploadSimple,
} from "@phosphor-icons/react";
import { useAppStore } from "../../../store/appStore";
import { useIsMobile } from "../../../utils/isMobile";
import {
  SettingsGroup,
  SettingsNavRow,
  SettingsPickerRow,
  SettingsRow,
  SettingsSectionHeader,
  SettingsSwitch,
} from "../SettingsPrimitives";

export function DataSyncSection({
  highlightedId,
}: {
  highlightedId: string | null;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();

  const {
    ynisonStartupMode,
    syncPreferences,
    autoDownloadLiked,
    dislikedIds,
    setYnisonStartupMode,
    setSyncPreferences,
    setAutoDownloadLiked,
    exportSettingsJson,
    importSettingsJson,
    navigate,
  } = useAppStore(
    useShallow((s) => ({
      ynisonStartupMode: s.ynisonStartupMode,
      syncPreferences: s.syncPreferences,
      autoDownloadLiked: s.autoDownloadLiked,
      dislikedIds: s.dislikedIds,
      setYnisonStartupMode: s.setYnisonStartupMode,
      setSyncPreferences: s.setSyncPreferences,
      setAutoDownloadLiked: s.setAutoDownloadLiked,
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
        description={t("settings.data_section_desc", {
          defaultValue: "Ynison, обмен данными между устройствами, офлайн и резервные копии",
        })}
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
          description={t("settings.obmen_istoriey_proslushivaniy_s_drugimi")}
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
          description={t("settings.smeshchenie_rezhim_sinkhronizatsii_i_vybra")}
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
          description={t("settings.pleylisty_ispolniteli_albomy_i_nastroyki")}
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
          description={t("settings.avtomaticheski_skachivat_v_offlayn_kesh")}
          control={
            <SettingsSwitch
              checked={autoDownloadLiked}
              label={t("settings.avtosokhranenie_lyubimykh_trekov")}
              onChange={setAutoDownloadLiked}
            />
          }
        />

        <SettingsNavRow
          id="setting-dislikes"
          highlighted={highlightedId === "setting-dislikes"}
          icon={<HeartBreak size={18} weight="fill" />}
          iconClassName="bg-danger/15 text-danger"
          title={t("settings.ne_nravitsya")}
          description={t("settings.treki_s_dizlaykom_propuskayutsya_pri")}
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
          description={
            backupNotice ??
            (isMobile
              ? t("settings.avtosokhranenie_v_documents_genesis_genesi")
              : t("settings.eksport_i_vosstanovlenie_vsekh_nastroek"))
          }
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
