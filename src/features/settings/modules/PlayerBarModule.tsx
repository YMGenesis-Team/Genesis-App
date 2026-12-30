import { useTranslation } from "react-i18next";
import { useShallow } from "zustand/react/shallow";
import { useAppStore } from "../../../store/appStore";
import { useIsMobile } from "../../../utils/isMobile";
import {
  SettingsGroup,
  SettingsPickerRow,
  SettingsRow,
  SettingsSwitch,
} from "../SettingsPrimitives";

export function PlayerBarModule({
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
    playerBarStyle,
    playerFillEdgeEffect,
    playerBarInset,
    volumeDisplayMode,
    setPlayerBarStyle,
    setPlayerFillEdgeEffect,
    setPlayerBarInset,
    setVolumeDisplayMode,
  } = useAppStore(
    useShallow((s) => ({
      playerBarStyle: s.playerBarStyle,
      playerFillEdgeEffect: s.playerFillEdgeEffect,
      playerBarInset: s.playerBarInset,
      volumeDisplayMode: s.volumeDisplayMode,
      setPlayerBarStyle: s.setPlayerBarStyle,
      setPlayerFillEdgeEffect: s.setPlayerFillEdgeEffect,
      setPlayerBarInset: s.setPlayerBarInset,
      setVolumeDisplayMode: s.setVolumeDisplayMode,
    })),
  );

  return (
    <SettingsGroup title={t("settings.nizhniy_pleer", { defaultValue: "Нижний плеер" })}>
      {!isMobile && (
        <SettingsPickerRow
          id={domId("setting-player-style")}
          highlighted={!inModal && highlightedId === "setting-player-style"}
          title={t("settings.stil_nizhnego_pleera")}
          columns={2}
          value={playerBarStyle}
          onChange={setPlayerBarStyle}
          options={[
            { id: "classic", label: t("settings.klassicheskiy") },
            { id: "fill", label: t("settings.zapolnyayushchiy") },
          ]}
        />
      )}

      {(isMobile || playerBarStyle === "fill") && (
        <SettingsRow
          id={domId("setting-player-fill-edge")}
          highlighted={!inModal && highlightedId === "setting-player-fill-edge"}
          title={t("settings.oblachnaya_dymka_u_kraya_progressa")}
          control={
            <SettingsSwitch
              checked={playerFillEdgeEffect === "cloud"}
              label={t("settings.oblachnaya_dymka_u_kraya_progressa")}
              onChange={(checked) =>
                setPlayerFillEdgeEffect(checked ? "cloud" : "off")
              }
            />
          }
        />
      )}

      {!isMobile && (
        <SettingsRow
          id={domId("setting-player-inset")}
          highlighted={!inModal && highlightedId === "setting-player-inset"}
          title={t("settings.pleer_sprava_ot_bokovoy_paneli")}
          control={
            <SettingsSwitch
              checked={playerBarInset}
              label={t("settings.pleer_sprava_ot_bokovoy_paneli")}
              onChange={setPlayerBarInset}
            />
          }
        />
      )}

      {!isMobile && (
        <SettingsPickerRow
          id={domId("setting-volume-display")}
          highlighted={!inModal && highlightedId === "setting-volume-display"}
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
    </SettingsGroup>
  );
}

export function TimelineModule({
  highlightedId = null,
  inModal = false,
  skipIds = false,
}: {
  highlightedId?: string | null;
  inModal?: boolean;
  skipIds?: boolean;
}) {
  const { t } = useTranslation();
  const noId = inModal || skipIds;
  const domId = (id: string) => (noId ? undefined : id);

  const {
    playerBarTimelineStyle,
    nowPlayingTimelineStyle,
    timelineAccentColor,
    setPlayerBarTimelineStyle,
    setNowPlayingTimelineStyle,
    setTimelineAccentColor,
  } = useAppStore(
    useShallow((s) => ({
      playerBarTimelineStyle: s.playerBarTimelineStyle,
      nowPlayingTimelineStyle: s.nowPlayingTimelineStyle,
      timelineAccentColor: s.timelineAccentColor,
      setPlayerBarTimelineStyle: s.setPlayerBarTimelineStyle,
      setNowPlayingTimelineStyle: s.setNowPlayingTimelineStyle,
      setTimelineAccentColor: s.setTimelineAccentColor,
    })),
  );

  const timelineOptions = [
    { id: "line" as const, label: t("settings.timeline_style_line", { defaultValue: "Полоска" }) },
    { id: "wave" as const, label: t("settings.timeline_style_wave", { defaultValue: "Волна" }) },
    { id: "spectrum" as const, label: t("settings.timeline_style_spectrum", { defaultValue: "Спектр" }) },
  ];

  return (
    <SettingsGroup title={t("settings.taymlayn", { defaultValue: "Таймлайн" })}>
      <SettingsPickerRow
        id={domId("setting-timeline-wave")}
        highlighted={!noId && highlightedId === "setting-timeline-wave"}
        title={t("settings.timeline_style_bar", {
          defaultValue: "Прогрессбар в нижнем плеере",
        })}
        columns={3}
        value={playerBarTimelineStyle}
        onChange={setPlayerBarTimelineStyle}
        options={timelineOptions}
      />

      <SettingsPickerRow
        id={domId("setting-timeline-wave-np")}
        highlighted={!noId && highlightedId === "setting-timeline-wave-np"}
        title={t("settings.timeline_style_np", {
          defaultValue: "Прогрессбар в «Сейчас играет»",
        })}
        columns={3}
        value={nowPlayingTimelineStyle}
        onChange={setNowPlayingTimelineStyle}
        options={timelineOptions}
      />

      <SettingsRow
        id={domId("setting-timeline-accent")}
        highlighted={!noId && highlightedId === "setting-timeline-accent"}
        title={t("settings.aktsentnyy_tsvet_progressa_treka")}
        control={
          <SettingsSwitch
            checked={timelineAccentColor}
            label={t("settings.aktsentnyy_tsvet_progressa_treka")}
            onChange={setTimelineAccentColor}
          />
        }
      />
    </SettingsGroup>
  );
}
