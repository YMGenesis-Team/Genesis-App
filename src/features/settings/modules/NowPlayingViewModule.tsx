import { useTranslation } from "react-i18next";
import { useShallow } from "zustand/react/shallow";
import { SquaresFour } from "../../../icons";
import { useAppStore } from "../../../store/appStore";
import { useIsMobile } from "../../../utils/isMobile";
import { buildBuiltinNpTemplate } from "../../player/npCustomLayout";
import { BUILTIN_TEMPLATE_META } from "../../player/npCustomLayoutLabels";
import {
  SettingsGroup,
  SettingsPickerRow,
  SettingsRow,
  SettingsSliderRow,
  SettingsSwitch,
} from "../SettingsPrimitives";

export function NowPlayingViewModule({
  highlightedId = null,
  inModal = false,
  includeAvatars = false,
}: {
  highlightedId?: string | null;
  inModal?: boolean;
  includeAvatars?: boolean;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const domId = (id: string) => (inModal ? undefined : id);

  const {
    npFocusDelaySec,
    npFocusExitByGesture,
    npFocusExitByButtonOnly,
    npFocusMode,
    npStandardCleanLyrics,
    npStandardControlsOnCover,
    npFocusCoverScale,
    npFocusLyricsScale,
    npModernProgressPos,
    npModernLyricsAlign,
    npModernNoLyricsPosition,
    npShowArtistAvatars,
    npCustomPresets,
    npActivePresetId,
    setNpFocusDelaySec,
    setNpFocusExitByGesture,
    setNpFocusExitByButtonOnly,
    setNpFocusMode,
    setNpStandardCleanLyrics,
    setNpStandardControlsOnCover,
    setNpFocusCoverScale,
    setNpFocusLyricsScale,
    setNpModernProgressPos,
    setNpModernLyricsAlign,
    setNpModernNoLyricsPosition,
    setNpShowArtistAvatars,
    setNpCustomLayout,
    applyNpCustomPreset,
    openNpLayoutEditor,
  } = useAppStore(
    useShallow((s) => ({
      npFocusDelaySec: s.npFocusDelaySec,
      npFocusExitByGesture: s.npFocusExitByGesture,
      npFocusExitByButtonOnly: s.npFocusExitByButtonOnly,
      npFocusMode: s.npFocusMode,
      npStandardCleanLyrics: s.npStandardCleanLyrics,
      npStandardControlsOnCover: s.npStandardControlsOnCover,
      npFocusCoverScale: s.npFocusCoverScale,
      npFocusLyricsScale: s.npFocusLyricsScale,
      npModernProgressPos: s.npModernProgressPos,
      npModernLyricsAlign: s.npModernLyricsAlign,
      npModernNoLyricsPosition: s.npModernNoLyricsPosition,
      npShowArtistAvatars: s.npShowArtistAvatars,
      npCustomPresets: s.npCustomPresets,
      npActivePresetId: s.npActivePresetId,
      setNpFocusDelaySec: s.setNpFocusDelaySec,
      setNpFocusExitByGesture: s.setNpFocusExitByGesture,
      setNpFocusExitByButtonOnly: s.setNpFocusExitByButtonOnly,
      setNpFocusMode: s.setNpFocusMode,
      setNpStandardCleanLyrics: s.setNpStandardCleanLyrics,
      setNpStandardControlsOnCover: s.setNpStandardControlsOnCover,
      setNpFocusCoverScale: s.setNpFocusCoverScale,
      setNpFocusLyricsScale: s.setNpFocusLyricsScale,
      setNpModernProgressPos: s.setNpModernProgressPos,
      setNpModernLyricsAlign: s.setNpModernLyricsAlign,
      setNpModernNoLyricsPosition: s.setNpModernNoLyricsPosition,
      setNpShowArtistAvatars: s.setNpShowArtistAvatars,
      setNpCustomLayout: s.setNpCustomLayout,
      applyNpCustomPreset: s.applyNpCustomPreset,
      openNpLayoutEditor: s.openNpLayoutEditor,
    })),
  );

  const effectiveMode = isMobile && npFocusMode === "custom" ? "standard" : npFocusMode;

  return (
    <div className="space-y-6">
      <SettingsGroup title={t("settings.np_view_layout", { defaultValue: "Вид «Сейчас играет»" })}>
        <SettingsPickerRow
          id={domId("setting-np-focus-mode")}
          highlighted={!inModal && highlightedId === "setting-np-focus-mode"}
          title={t("settings.vid_seychas_igraet", { defaultValue: "Вид «Сейчас играет»" })}
          columns={isMobile ? 2 : 3}
          value={effectiveMode}
          onChange={setNpFocusMode}
          options={
            isMobile
              ? [
                  { id: "standard", label: t("settings.standartnyy") },
                  { id: "modern", label: t("settings.modern") },
                ]
              : [
                  { id: "standard", label: t("settings.standartnyy") },
                  { id: "modern", label: t("settings.modern") },
                  {
                    id: "custom",
                    label: t("settings.svoy_konstruktor", {
                      defaultValue: "Свой (Конструктор)",
                    }),
                  },
                ]
          }
        />

        {!isMobile && effectiveMode === "custom" && (
          <div className="space-y-3 border-t border-border/35 px-4 py-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-fg">
                  {t("settings.konstruktor_maketa", {
                    defaultValue: "Конструктор макета «Сейчас играет»",
                  })}
                </div>
                <div className="mt-0.5 text-xs text-muted">
                  {t("settings.konstruktor_maketa_desc", {
                    defaultValue:
                      "Свободно расставляйте обложку, текст, таймлайн и кнопки с привязками и направляющими",
                  })}
                </div>
              </div>
              <button
                type="button"
                onClick={openNpLayoutEditor}
                className="inline-flex shrink-0 items-center gap-2 rounded-full bg-accent px-4 py-2 text-xs font-bold text-accent-fg shadow-sm transition-opacity hover:opacity-90"
              >
                <SquaresFour size={15} weight="bold" />
                <span>
                  {t("settings.redaktirovat_maket", {
                    defaultValue: "Редактировать макет",
                  })}
                </span>
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-muted">
                Быстрые шаблоны
              </div>
              <div className="flex flex-wrap gap-1.5">
                {BUILTIN_TEMPLATE_META.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => setNpCustomLayout(buildBuiltinNpTemplate(tpl.id))}
                    className="rounded-full bg-surface-2/75 px-3 py-1 text-xs font-medium text-fg/85 ring-1 ring-border/40 transition-colors hover:bg-hover hover:text-fg"
                  >
                    {tpl.name}
                  </button>
                ))}
              </div>
            </div>

            {npCustomPresets.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-muted">
                  Мои пресеты
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {npCustomPresets.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => applyNpCustomPreset(preset.id)}
                      className={`rounded-full px-3 py-1 text-xs font-medium ring-1 transition-colors ${
                        preset.id === npActivePresetId
                          ? "bg-accent/20 text-accent ring-accent/50"
                          : "bg-surface-2/75 text-fg/85 ring-border/40 hover:bg-hover hover:text-fg"
                      }`}
                    >
                      {preset.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {effectiveMode === "standard" && (
          <>
            <SettingsRow
              id={domId("setting-np-controls-on-cover")}
              highlighted={!inModal && highlightedId === "setting-np-controls-on-cover"}
              title={t("settings.knopki_na_oblozhke", { defaultValue: "Кнопки управления на обложке" })}
              description={t("settings.knopki_na_oblozhke_desc", {
                defaultValue: "Переносить основной ряд (дизлайк / пред / пауза / след / лайк) на нижнюю часть обложки",
              })}
              control={
                <SettingsSwitch
                  checked={npStandardControlsOnCover}
                  label={t("settings.knopki_na_oblozhke", { defaultValue: "Кнопки управления на обложке" })}
                  onChange={setNpStandardControlsOnCover}
                />
              }
            />
            <SettingsRow
              id={domId("setting-np-standard-clean-lyrics")}
              highlighted={!inModal && highlightedId === "setting-np-standard-clean-lyrics"}
              title={t("settings.chistyy_tekst_v_fokuse", { defaultValue: "Чистый текст в фокусе" })}
              description={t("settings.chistyy_tekst_v_fokuse_desc", {
                defaultValue: "Скрывать обложку в режиме фокуса, оставляя текст по центру",
              })}
              control={
                <SettingsSwitch
                  checked={npStandardCleanLyrics}
                  label={t("settings.chistyy_tekst_v_fokuse", { defaultValue: "Чистый текст в фокусе" })}
                  onChange={setNpStandardCleanLyrics}
                />
              }
            />
            <SettingsSliderRow
              title={t("settings.uvelichenie_oblozhki_v_fokuse")}
              min={100}
              max={135}
              step={5}
              value={Math.round(npFocusCoverScale * 100)}
              valueLabel={`${Math.round(npFocusCoverScale * 100)}%`}
              onChange={(v) => setNpFocusCoverScale(v / 100)}
            />
          </>
        )}

        {effectiveMode === "modern" && (
          <>
            <SettingsPickerRow
              id={domId("setting-np-modern-no-lyrics-pos")}
              highlighted={!inModal && highlightedId === "setting-np-modern-no-lyrics-pos"}
              title={t("settings.pozitsiya_bez_teksta", { defaultValue: "Позиция без текста" })}
              columns={2}
              value={npModernNoLyricsPosition}
              onChange={setNpModernNoLyricsPosition}
              options={[
                { id: "center", label: t("settings.po_tsentru") },
                { id: "bottom_left", label: t("settings.sleva_snizu", { defaultValue: "Слева-снизу" }) },
              ]}
            />
            <SettingsPickerRow
              title={t("settings.progress_v_rezhime_modern")}
              columns={3}
              value={npModernProgressPos}
              onChange={setNpModernProgressPos}
              options={[
                { id: "title_fill", label: t("settings.na_nazvanii") },
                { id: "bottom", label: t("settings.snizu") },
                { id: "top", label: t("settings.sverkhu") },
              ]}
            />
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
          </>
        )}

        <SettingsSliderRow
          title={t("settings.uvelichenie_teksta_v_fokuse")}
          min={100}
          max={160}
          step={5}
          value={Math.round(npFocusLyricsScale * 100)}
          valueLabel={`${Math.round(npFocusLyricsScale * 100)}%`}
          onChange={(v) => setNpFocusLyricsScale(v / 100)}
        />

        {includeAvatars && (
          <SettingsRow
            title={t("settings.avatarki_ispolniteley")}
            control={
              <SettingsSwitch
                checked={npShowArtistAvatars}
                label={t("settings.pokazyvat_avatarki_ispolniteley_v_seychas")}
                onChange={setNpShowArtistAvatars}
              />
            }
          />
        )}
      </SettingsGroup>

      <SettingsGroup title={t("settings.np_focus_timing", { defaultValue: "Режим фокуса" })}>
        <SettingsSliderRow
          id={domId("setting-np-focus-delay")}
          highlighted={!inModal && highlightedId === "setting-np-focus-delay"}
          title={t("settings.vremya_do_fokusirovki")}
          description={t("settings.cherez_skolko_sekund_bezdeystviya_skryvat")}
          min={0}
          max={30}
          step={1}
          value={Math.min(30, Math.max(0, npFocusDelaySec))}
          valueLabel={
            npFocusDelaySec <= 0
              ? t("settings.vykl")
              : t("settings.arg0_sek", { arg0: npFocusDelaySec })
          }
          onChange={setNpFocusDelaySec}
        />

        <SettingsRow
          id={domId("setting-np-focus-button-only")}
          highlighted={!inModal && highlightedId === "setting-np-focus-button-only"}
          title={t("settings.vykhod_iz_fokusa_tolko_knopkoy", {
            defaultValue: "Выходить из фокуса только по кнопке",
          })}
          description={t("settings.vykhod_iz_fokusa_tolko_knopkoy_desc", {
            defaultValue: "Отключает автоматический выход по клику, клавишам и жесту мыши",
          })}
          control={
            <SettingsSwitch
              checked={npFocusExitByButtonOnly}
              label={t("settings.vykhod_iz_fokusa_tolko_knopkoy", {
                defaultValue: "Выходить из фокуса только по кнопке",
              })}
              onChange={setNpFocusExitByButtonOnly}
            />
          }
        />

        {!isMobile && (
          <SettingsRow
            id={domId("setting-np-focus-gesture")}
            highlighted={!inModal && highlightedId === "setting-np-focus-gesture"}
            title={t("settings.vykhodit_iz_fokusa_zhestom")}
            description={t("settings.vykhod_zhestom_conflict_desc", {
              defaultValue: "Выводит кнопки при быстром движении мышью (отключает выход только по кнопке)",
            })}
            control={
              <SettingsSwitch
                checked={npFocusExitByGesture}
                label={t("settings.vykhodit_iz_fokusa_zhestom")}
                onChange={setNpFocusExitByGesture}
              />
            }
          />
        )}
      </SettingsGroup>
    </div>
  );
}
