import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { useShallow } from "zustand/react/shallow";
import { ArrowDown, ArrowUp } from "../../../icons";
import { openUrl } from "@tauri-apps/plugin-opener";
import i18n from "../../../i18n";
import {
  useAppStore,
  type LyricsProviderId,
} from "../../../store/appStore";
import {
  SettingsGroup,
  SettingsPickerRow,
  SettingsRow,
  SettingsSelect,
  SettingsSliderRow,
  SettingsSwitch,
} from "../SettingsPrimitives";

const TRANSLATE_LANG_OPTIONS = [
  { id: "auto", label: "" },
  { id: "ru", label: "Русский" },
  { id: "en", label: "English" },
  { id: "uk", label: "Українська" },
  { id: "kk", label: "Қазақша" },
  { id: "de", label: "Deutsch" },
  { id: "fr", label: "Français" },
  { id: "es", label: "Español" },
  { id: "ja", label: "日本語" },
  { id: "ko", label: "한국어" },
] as const;

function getProviderMeta(
  t: TFunction,
): Record<LyricsProviderId, { name: string; desc: string }> {
  return {
    better_lyrics: {
      name: "Better Lyrics",
      desc: t("settings.ttml_poslovnaya_sinkhronizatsiya_kak_v"),
    },
    lrcmux: {
      name: "LrcMux",
      desc: t("settings.agregator_kugou_musixmatch_netease_poslovn"),
    },
    lrclib: {
      name: "LRCLIB",
      desc: t("settings.otkrytaya_baza_sinkhronnykh_lrc_tekstov"),
    },
    yandex: {
      name: t("settings.yandeks_muzyka"),
      desc: t("settings.ofitsialnye_teksty_yandeks_muzyki"),
    },
    genius: {
      name: "Genius",
      desc: t("genius.provider_desc", {
        defaultValue: "Несинхронные тексты, аннотации и информация о треках с Genius",
      }),
    },
  };
}

export function formatLyricsOffsetShort(sec: number): string {
  const rounded = Math.round(sec * 100) / 100;
  const v = Object.is(rounded, -0) ? 0 : rounded;
  return i18n.t("settings.arg0_arg1_s", {
    arg0: v > 0 ? "+" : "",
    arg1: v.toFixed(1),
  });
}

export function LyricsSettingsModule({
  highlightedId = null,
  inModal = false,
  includeDisplayPrefs = true,
}: {
  highlightedId?: string | null;
  inModal?: boolean;
  includeDisplayPrefs?: boolean;
}) {
  const { t } = useTranslation();
  const PROVIDER_META = useMemo(() => getProviderMeta(t), [t]);
  const domId = (id: string) => (inModal ? undefined : id);

  const {
    lyricsProviders,
    preferWordSync,
    simulateWordSync,
    lyricsOffsetSec,
    lyricsTranslateEnabled,
    lyricsTranslateProvider,
    lyricsTranslateTargetLang,
    geniusApiToken,
    npFocusLyricsScale,
    npStandardCleanLyrics,
    npModernLyricsAlign,
    npFocusMode,
    moveLyricsProvider,
    toggleLyricsProvider,
    setPreferWordSync,
    setSimulateWordSync,
    setLyricsOffsetSec,
    setLyricsTranslateEnabled,
    setLyricsTranslateProvider,
    setLyricsTranslateTargetLang,
    setGeniusApiToken,
    setNpFocusLyricsScale,
    setNpStandardCleanLyrics,
    setNpModernLyricsAlign,
  } = useAppStore(
    useShallow((s) => ({
      lyricsProviders: s.lyricsProviders,
      preferWordSync: s.preferWordSync,
      simulateWordSync: s.simulateWordSync,
      lyricsOffsetSec: s.lyricsOffsetSec,
      lyricsTranslateEnabled: s.lyricsTranslateEnabled,
      lyricsTranslateProvider: s.lyricsTranslateProvider,
      lyricsTranslateTargetLang: s.lyricsTranslateTargetLang,
      geniusApiToken: s.geniusApiToken,
      npFocusLyricsScale: s.npFocusLyricsScale,
      npStandardCleanLyrics: s.npStandardCleanLyrics,
      npModernLyricsAlign: s.npModernLyricsAlign,
      npFocusMode: s.npFocusMode,
      moveLyricsProvider: s.moveLyricsProvider,
      toggleLyricsProvider: s.toggleLyricsProvider,
      setPreferWordSync: s.setPreferWordSync,
      setSimulateWordSync: s.setSimulateWordSync,
      setLyricsOffsetSec: s.setLyricsOffsetSec,
      setLyricsTranslateEnabled: s.setLyricsTranslateEnabled,
      setLyricsTranslateProvider: s.setLyricsTranslateProvider,
      setLyricsTranslateTargetLang: s.setLyricsTranslateTargetLang,
      setGeniusApiToken: s.setGeniusApiToken,
      setNpFocusLyricsScale: s.setNpFocusLyricsScale,
      setNpStandardCleanLyrics: s.setNpStandardCleanLyrics,
      setNpModernLyricsAlign: s.setNpModernLyricsAlign,
    })),
  );

  const translateLangOptions = useMemo(
    () =>
      TRANSLATE_LANG_OPTIONS.map((opt) =>
        opt.id === "auto"
          ? {
              id: opt.id,
              label: t("settings.kak_v_interfeyse", {
                defaultValue: "Как в интерфейсе",
              }),
            }
          : opt,
      ),
    [t],
  );

  return (
    <div className="space-y-6">
      <SettingsGroup title={t("lyrics.perevod", { defaultValue: "Перевод" })}>
        <SettingsRow
          id={domId("setting-lyrics-translate")}
          highlighted={!inModal && highlightedId === "setting-lyrics-translate"}
          title={t("lyrics.perevod", { defaultValue: "Перевод" })}
          control={
            <SettingsSwitch
              checked={lyricsTranslateEnabled}
              label={t("lyrics.perevod", { defaultValue: "Перевод" })}
              onChange={setLyricsTranslateEnabled}
            />
          }
        />
        <SettingsPickerRow
          title={t("settings.provayder_perevoda", {
            defaultValue: "Провайдер перевода",
          })}
          description={t("settings.provayder_perevoda_desc", {
            defaultValue:
              "При ошибке или лимите автоматически используется другой провайдер",
          })}
          columns={3}
          value={lyricsTranslateProvider}
          onChange={setLyricsTranslateProvider}
          options={[
            { id: "yandex", label: t("lyrics.yandeks", { defaultValue: "Яндекс" }) },
            { id: "google", label: "Google" },
            { id: "bing", label: "Bing" },
          ]}
        />
        <SettingsRow
          title={t("settings.yazyk_perevoda", {
            defaultValue: "Язык перевода",
          })}
          control={
            <SettingsSelect
              ariaLabel={t("settings.yazyk_perevoda", {
                defaultValue: "Язык перевода",
              })}
              value={lyricsTranslateTargetLang}
              onChange={setLyricsTranslateTargetLang}
              options={translateLangOptions}
            />
          }
        />
      </SettingsGroup>

      {includeDisplayPrefs && (
        <SettingsGroup
          title={t("settings.otobrazhenie_v_seychas_igraet", {
            defaultValue: "Отображение в «Сейчас играет»",
          })}
        >
          <SettingsSliderRow
            title={t("settings.uvelichenie_teksta_v_fokuse")}
            min={100}
            max={160}
            step={5}
            value={Math.round(npFocusLyricsScale * 100)}
            valueLabel={`${Math.round(npFocusLyricsScale * 100)}%`}
            onChange={(v) => setNpFocusLyricsScale(v / 100)}
          />
          {npFocusMode === "standard" && (
            <SettingsRow
              title={t("settings.chistyy_tekst_v_fokuse", {
                defaultValue: "Чистый текст в фокусе",
              })}
              control={
                <SettingsSwitch
                  checked={npStandardCleanLyrics}
                  label={t("settings.chistyy_tekst_v_fokuse", {
                    defaultValue: "Чистый текст в фокусе",
                  })}
                  onChange={setNpStandardCleanLyrics}
                />
              }
            />
          )}
          {npFocusMode === "modern" && (
            <SettingsPickerRow
              title={t("settings.pozitsiya_teksta_v_fokuse")}
              columns={3}
              value={npModernLyricsAlign}
              onChange={setNpModernLyricsAlign}
              options={[
                { id: "left", label: t("settings.sleva") },
                { id: "center", label: t("settings.po_tsentru") },
                { id: "right", label: t("settings.sprava") },
              ]}
            />
          )}
        </SettingsGroup>
      )}

      <SettingsGroup title={t("settings.sinkhronizatsiya_i_offset")}>
        <SettingsRow
          id={domId("setting-word-sync")}
          highlighted={!inModal && highlightedId === "setting-word-sync"}
          title={t("settings.predpochitat_poslovnuyu_sinkhronizatsiyu")}
          description={t("settings.esli_pervyy_istochnik_vernul_tolko")}
          control={
            <SettingsSwitch
              checked={preferWordSync}
              label={t("settings.predpochitat_poslovnuyu_sinkhronizatsiyu")}
              onChange={setPreferWordSync}
            />
          }
        />

        <SettingsRow
          id={domId("setting-sim-sync")}
          highlighted={!inModal && highlightedId === "setting-sim-sync"}
          title={t("settings.imitatsiya_poslovnogo_karaoke")}
          description={t("settings.esli_tekst_prishyol_tolko_po")}
          control={
            <SettingsSwitch
              checked={simulateWordSync}
              label={t("settings.imitatsiya_poslovnogo_karaoke")}
              onChange={setSimulateWordSync}
            />
          }
        />

        <SettingsRow
          id={domId("setting-lyrics-offset")}
          highlighted={!inModal && highlightedId === "setting-lyrics-offset"}
          stacked
          title={t("settings.globalnyy_sdvig_subtitrov_offset")}
          description={t("settings.sdvigaet_vremya_teksta_dlya_vsekh")}
          control={
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setLyricsOffsetSec(lyricsOffsetSec - 0.5)}
                className="min-h-[36px] rounded-xl bg-bg/55 px-2.5 py-1.5 font-mono text-xs font-semibold text-fg/75 ring-1 ring-border/45 transition-colors hover:bg-fg/10 hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                {t("settings.0_5s")}
              </button>
              <button
                type="button"
                onClick={() => setLyricsOffsetSec(lyricsOffsetSec - 0.1)}
                className="min-h-[36px] rounded-xl bg-bg/55 px-2.5 py-1.5 font-mono text-xs font-semibold text-fg/75 ring-1 ring-border/45 transition-colors hover:bg-fg/10 hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                {t("settings.0_1s")}
              </button>
              <span
                className={`min-w-[66px] rounded-xl px-3 py-1.5 text-center font-mono text-xs font-bold tabular-nums ${
                  lyricsOffsetSec !== 0
                    ? "bg-accent/20 text-accent"
                    : "bg-bg/55 text-fg ring-1 ring-border/45"
                }`}
              >
                {formatLyricsOffsetShort(lyricsOffsetSec)}
              </span>
              <button
                type="button"
                onClick={() => setLyricsOffsetSec(lyricsOffsetSec + 0.1)}
                className="min-h-[36px] rounded-xl bg-bg/55 px-2.5 py-1.5 font-mono text-xs font-semibold text-fg/75 ring-1 ring-border/45 transition-colors hover:bg-fg/10 hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                {t("settings.0_1s_b149a")}
              </button>
              <button
                type="button"
                onClick={() => setLyricsOffsetSec(lyricsOffsetSec + 0.5)}
                className="min-h-[36px] rounded-xl bg-bg/55 px-2.5 py-1.5 font-mono text-xs font-semibold text-fg/75 ring-1 ring-border/45 transition-colors hover:bg-fg/10 hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                {t("settings.0_5s_c0506")}
              </button>
              {lyricsOffsetSec !== 0 && (
                <button
                  type="button"
                  onClick={() => setLyricsOffsetSec(0)}
                  className="min-h-[36px] rounded-xl bg-surface-2 px-3 py-1.5 text-xs font-semibold text-fg/75 transition-colors hover:bg-hover hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  {t("settings.sbros")}
                </button>
              )}
            </div>
          }
        />
      </SettingsGroup>

      <div id={domId("setting-lyrics-providers")} className="scroll-mt-20">
        <SettingsGroup title={t("settings.prioritet_istochnikov_sverkhu_vniz")}>
          {lyricsProviders.map((prov, idx) => {
            const meta = PROVIDER_META[prov.id];
            return (
              <div
                key={prov.id}
                className={`flex items-center justify-between gap-3 px-4 py-3 transition-colors first:rounded-t-2xl last:rounded-b-2xl sm:px-5 ${
                  !inModal && highlightedId === "setting-lyrics-providers"
                    ? "bg-accent/[0.09]"
                    : ""
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="w-4 shrink-0 text-center font-mono text-xs font-bold tabular-nums text-subtle">
                    {idx + 1}
                  </span>
                  <div className="flex flex-col gap-1">
                    <button
                      type="button"
                      aria-label={t("settings.podnyat_arg0", { arg0: meta.name })}
                      disabled={idx === 0}
                      onClick={() => moveLyricsProvider(prov.id, -1)}
                      className="flex h-7 w-7 items-center justify-center rounded text-fg/70 transition-colors hover:bg-hover hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-25 sm:h-6 sm:w-6"
                    >
                      <ArrowUp size={13} weight="bold" />
                    </button>
                    <button
                      type="button"
                      aria-label={t("settings.opustit_arg0", { arg0: meta.name })}
                      disabled={idx === lyricsProviders.length - 1}
                      onClick={() => moveLyricsProvider(prov.id, 1)}
                      className="flex h-7 w-7 items-center justify-center rounded text-fg/70 transition-colors hover:bg-hover hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-25 sm:h-6 sm:w-6"
                    >
                      <ArrowDown size={13} weight="bold" />
                    </button>
                  </div>
                  <div className="min-w-0">
                    <div
                      className={`text-sm font-semibold ${
                        prov.enabled ? "text-fg" : "text-subtle"
                      }`}
                    >
                      {meta.name}
                    </div>
                    <div className="text-xs text-fg/65 [text-wrap:pretty]">
                      {meta.desc}
                    </div>
                  </div>
                </div>

                <SettingsSwitch
                  checked={prov.enabled}
                  label={t("settings.vklyuchit_arg0", { arg0: meta.name })}
                  onChange={() => toggleLyricsProvider(prov.id)}
                />
              </div>
            );
          })}
        </SettingsGroup>
      </div>

      <SettingsGroup title="Genius">
        <div className="space-y-3 px-4 py-3.5 sm:px-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-semibold text-fg">
                {t("genius.api_token_label", {
                  defaultValue: "Genius API Token (необязательно)",
                })}
              </div>
              <div className="mt-0.5 text-xs text-fg/65 [text-wrap:pretty]">
                {t("genius.api_token_desc", {
                  defaultValue:
                    "По умолчанию Genius работает без токена. Токен повышает стабильность загрузки метаданных и аннотаций.",
                })}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void openUrl("https://genius.com/api-clients")}
              className="shrink-0 text-xs font-medium text-[#F5E663] hover:underline cursor-pointer"
            >
              {t("genius.get_token", { defaultValue: "Получить" })} ↗
            </button>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="password"
              value={geniusApiToken}
              onChange={(e) => setGeniusApiToken(e.target.value)}
              placeholder={t("genius.token_placeholder", {
                defaultValue: "Client Access Token",
              })}
              className="flex-1 rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm text-fg placeholder:text-subtle outline-none focus:border-[#F5E663]/60"
            />
            {geniusApiToken && (
              <button
                type="button"
                onClick={() => setGeniusApiToken("")}
                className="rounded-xl border border-line bg-surface px-3 py-2 text-xs font-medium text-muted hover:text-fg transition-colors cursor-pointer"
              >
                {t("common.ochistit", { defaultValue: "Очистить" })}
              </button>
            )}
          </div>
        </div>
      </SettingsGroup>
    </div>
  );
}
