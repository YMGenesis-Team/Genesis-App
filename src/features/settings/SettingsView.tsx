import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { useShallow } from "zustand/react/shallow";
import {
  ArrowClockwise,
  ArrowCounterClockwise,
  ArrowDown,
  ArrowUp,
  CaretDown,
  CaretRight,
  Desktop,
  Disc,
  DownloadSimple,
  Gauge,
  HeartBreak,
  Keyboard,
  MagnifyingGlass,
  MusicNotes,
  Palette,
  SignIn,
  SignOut,
  SpeakerHigh,
  SquaresFour,
  Trash,
  UploadSimple,
  User,
  UserCircle,
  X,
} from "@phosphor-icons/react";
import { isTauriRuntime, tauriApi, type MonitorInfo } from "../../api/tauriApi";
import i18n, { listAvailableLocales, resolveEffectiveLanguage } from "../../i18n";
import {
  useAppStore,
  type LyricsProviderId,
  type SettingsTabId,
  type TrackLyricsSyncMode,
} from "../../store/appStore";
import { useIsMobile } from "../../utils/isMobile";
import { DesktopSystemSettings } from "./DesktopSystemSettings";
import { GlobalHotkeysSection } from "./GlobalHotkeysSection";
import { GraphicEqualizer } from "./GraphicEqualizer";
import {
  SettingsGroup,
  SettingsRow,
  SettingsSectionHeader,
  SettingsSegmented,
  SettingsSelect,
  SettingsSliderRow,
  SettingsSwitch,
} from "./SettingsPrimitives";

function getAccentPresets(t: TFunction) {
  void t;
  return [
    { label: t("settings.fioletovyy"), rgb: "124, 92, 255" },
    { label: t("settings.malinovyy"), rgb: "244, 63, 94" },
    { label: t("settings.yantarnyy"), rgb: "245, 158, 11" },
    { label: t("settings.izumrudnyy"), rgb: "16, 185, 129" },
    { label: t("settings.nebesnyy"), rgb: "56, 189, 248" },
    { label: t("settings.korallovyy"), rgb: "251, 113, 133" },
    { label: t("settings.laym"), rgb: "163, 230, 53" },
    { label: t("settings.indigo"), rgb: "99, 102, 241" },
  ] as const;
}

function rgbStringToHex(rgb: string): string {
  const parts = rgb
    .split(",")
    .map((n) => Math.max(0, Math.min(255, Number(n.trim()) || 0)));
  const safe = parts.length === 3 ? parts : [124, 92, 255];
  return `#${safe.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
}

function hexToRgbString(hex: string): string {
  const clean = hex.replace("#", "").trim();
  if (clean.length !== 6) return "124, 92, 255";
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some(Number.isNaN)) return "124, 92, 255";
  return `${r}, ${g}, ${b}`;
}

function getProviderMeta(
  t: TFunction,
): Record<LyricsProviderId, { name: string; desc: string }> {
  void t;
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
  };
}

function getTrackSyncModeLabels(
  t: TFunction,
): { id: TrackLyricsSyncMode; label: string }[] {
  void t;
  return [
    { id: "default", label: t("settings.po_umolch") },
    { id: "word", label: t("settings.poslovno") },
    { id: "line", label: t("settings.postrochno") },
  ];
}

function getTrackProviderOptions(
  t: TFunction,
): { id: LyricsProviderId | null; label: string }[] {
  void t;
  return [
    { id: null, label: t("settings.avto") },
    { id: "better_lyrics", label: "Better Lyrics" },
    { id: "lrcmux", label: "LrcMux" },
    { id: "lrclib", label: "LRCLIB" },
    { id: "yandex", label: t("settings.yandeks") },
  ];
}

function formatLyricsOffset(sec: number): string {
  const rounded = Math.round(sec * 100) / 100;
  const v = Object.is(rounded, -0) ? 0 : rounded;
  return i18n.t("settings.arg0_arg1_s", { arg0: v > 0 ? "+" : "", arg1: v.toFixed(1) });
}

interface SettingsNavItem {
  id: SettingsTabId;
  label: string;
  desktopOnly?: boolean;
  Icon: typeof UserCircle;
}

function getNavItems(t: TFunction): SettingsNavItem[] {
  void t;
  return [
    {
      id: "all",
      label: t("settings.vse"),
      Icon: SquaresFour,
    },
    {
      id: "general",
      label: t("settings.osnovnye"),
      Icon: UserCircle,
    },
    {
      id: "audio",
      label: t("settings.zvuk"),
      Icon: SpeakerHigh,
    },
    {
      id: "appearance",
      label: t("settings.vneshniy_vid"),
      Icon: Palette,
    },
    {
      id: "optimization",
      label: t("settings.optimizatsiya"),
      Icon: Gauge,
    },
    {
      id: "lyrics",
      label: t("settings.teksty_pesen"),
      Icon: MusicNotes,
    },
    {
      id: "hotkeys",
      label: t("settings.goryachie_klavishi"),
      desktopOnly: true,
      Icon: Keyboard,
    },
    {
      id: "system",
      label: t("settings.sistema"),
      desktopOnly: true,
      Icon: Desktop,
    },
  ];
}

interface SearchEntry {
  id: string;
  tab: SettingsTabId;
  tabLabel: string;
  title: string;
  description: string;
  keywords: string;
  desktopOnly?: boolean;
  mobileOnly?: boolean;
}

function getSettingsSearchIndex(t: TFunction): SearchEntry[] {
  void t;
  return [
    {
      id: "setting-account",
      tab: "general",
      tabLabel: t("settings.osnovnye"),
      title: t("settings.akkaunt_yandeks_id"),
      description: t("settings.vkhod_profil_status_plyus_i"),
      keywords: t("settings.akkaunt_vkhod_vykhod_yandeks_id"),
    },
    {
      id: "setting-language",
      tab: "general",
      tabLabel: t("settings.osnovnye"),
      title: t("settings.yazyk_interfeysa"),
      description: t("settings.russkiy_angliyskiy_i_perevody_soobshchestv"),
      keywords: t("settings.yazyk_lokalizatsiya_perevod_english_russia"),
    },
  {
    id: "setting-auto-download",
    tab: "general",
    tabLabel: t("settings.osnovnye"),
    title: t("settings.avtosokhranenie_lyubimykh_trekov"),
    description: t("settings.avtomaticheski_skachivat_layknutye_treki_v"),
    keywords: t("settings.offlayn_kesh_layki_skachivat_avtosokhranen"),
  },
  {
    id: "setting-ynison-startup",
    tab: "general",
    tabLabel: t("settings.osnovnye"),
    title: t("settings.sinkhronizatsiya_pri_zapuske"),
    description:
      t("settings.avtomaticheskoe_podklyuchenie_k_aktivnomu"),
    keywords:
      t("settings.ynison_sinkhronizatsiya_zapusk_ustroystva"),
  },
  {
    id: "setting-sync-categories",
    tab: "general",
    tabLabel: t("settings.osnovnye"),
    title: t("settings.sinkhronizatsiya_mezhdu_ustroystvami"),
    description:
      t("settings.vybor_kategoriy_dlya_obmena_po"),
    keywords:
      t("settings.sinkhronizatsiya_statistika_subtitry_tekst"),
  },
  {
    id: "setting-dislikes",
    tab: "general",
    tabLabel: t("settings.osnovnye"),
    title: t("settings.ne_nravitsya"),
    description: t("settings.spisok_skrytykh_trekov_s_dizlaykom"),
    keywords: t("settings.dizlayki_ne_nravitsya_skrytye_treki"),
  },
  {
    id: "setting-diagnostics",
    tab: "general",
    tabLabel: t("settings.osnovnye"),
    title: t("settings.o_prilozhenii_i_diagnostika"),
    description: t("settings.versiya_genesis_port_proksi_device"),
    keywords: t("settings.versiya_diagnostika_kesh_port_device"),
  },
  {
    id: "setting-backup",
    tab: "general",
    tabLabel: t("settings.osnovnye"),
    title: t("settings.rezervnaya_kopiya_nastroek"),
    description:
      t("settings.avtosokhranenie_v_documents_genesis_i"),
    keywords:
      t("settings.rezervnaya_kopiya_bekap_eksport_import"),
  },
  {
    id: "setting-auto-update",
    tab: "general",
    tabLabel: t("settings.osnovnye"),
    title: t("settings.avtomaticheskoe_obnovlenie"),
    description: t("settings.fonovaya_proverka_pri_zapuske_i"),
    keywords: t("settings.obnovlenie_avtoobnovlenie_versiya_github_s"),
  },
  {
    id: "setting-update-channel",
    tab: "general",
    tabLabel: t("settings.osnovnye"),
    title: t("settings.kanal_obnovleniy"),
    description: t("settings.kanal_obnovleniy_desc"),
    keywords: t("settings.kanal_obnovleniy_keywords"),
  },
  {
    id: "setting-quality",
    tab: "audio",
    tabLabel: t("settings.zvuk"),
    title: t("settings.kachestvo_audiopotoka"),
    description: t("settings.avto_lossless_flac_ili_vysokoe"),
    keywords: t("settings.kachestvo_flac_lossless_mp3_aac"),
  },
  {
    id: "setting-startup",
    tab: "audio",
    tabLabel: t("settings.zvuk"),
    title: t("settings.pri_zapuske_prilozheniya"),
    description: t("settings.vosstanovit_posledniy_trek_na_pauze"),
    keywords: t("settings.zapusk_start_avtovosproizvedenie_pauza_ses"),
  },
  {
    id: "setting-endless",
    tab: "audio",
    tabLabel: t("settings.zvuk"),
    title: t("settings.beskonechnyy_potok"),
    description: t("settings.avtomaticheski_zapuskat_volnu_posle_zavers"),
    keywords: t("settings.beskonechnyy_potok_volna_pleylist_avtoprod"),
  },
  {
    id: "setting-skip-disliked",
    tab: "audio",
    tabLabel: t("settings.zvuk"),
    title: t("settings.propuskat_treki_iz_ne_nravitsya"),
    description: t("settings.avtomaticheski_propuskat_dizlayknutye_trek"),
    keywords: t("settings.dizlayk_ne_nravitsya_propusk_trek"),
  },
  {
    id: "setting-offline-fallback",
    tab: "audio",
    tabLabel: t("settings.zvuk"),
    title: t("settings.oflayn_zamena_pri_obryve_svyazi"),
    description: t("settings.esli_trek_ne_zagruzhaetsya_5_d3315"),
    keywords: t("settings.oflayn_internet_set_zaderzhka_taymaut"),
  },
  {
    id: "setting-smart-pause",
    tab: "audio",
    tabLabel: t("settings.zvuk"),
    title: t("settings.umnaya_pauza"),
    description: t("settings.umnaya_pauza_opisanie"),
    keywords: t("settings.umnaya_pauza_klyuchevye_slova"),
  },
  {
    id: "setting-crossfade",
    tab: "audio",
    tabLabel: t("settings.zvuk"),
    title: t("settings.krossfeyd_mezhdu_trekami"),
    description: t("settings.plavnoe_zatukhanie_i_narastanie_gromkosti"),
    keywords: t("settings.krossfeyd_plavnyy_perekhod_zatukhanie"),
    desktopOnly: true,
  },
  {
    id: "setting-fckcensor",
    tab: "audio",
    tabLabel: t("settings.zvuk"),
    title: t("settings.fckcensor_obkhod_tsenzury"),
    description: t("settings.podmena_zatsenzurennykh_i_nedostupnykh_tre"),
    keywords: t("settings.tsenzura_fckcensor_obkhod_originaly_baza"),
  },
  {
    id: "setting-volume-curve",
    tab: "audio",
    tabLabel: t("settings.zvuk"),
    title: t("settings.logika_gromkosti"),
    description: t("settings.psikhoakusticheskaya_logarifmicheskaya_ili"),
    keywords: t("settings.gromkost_krivaya_logarifmicheskaya_lineyna"),
  },
  {
    id: "setting-equalizer",
    tab: "audio",
    tabLabel: t("settings.zvuk"),
    title: t("settings.graficheskiy_ekvalayzer"),
    description: t("settings.10_polosnyy_ekvalayzer_i_zvukovye"),
    keywords: t("settings.ekvalayzer_eq_bas_chastoty_presety"),
    desktopOnly: true,
  },
  {
    id: "setting-accent",
    tab: "appearance",
    tabLabel: t("settings.vneshniy_vid"),
    title: t("settings.tsvet_aktsentov"),
    description: t("settings.dinamicheski_pod_tsvet_oblozhki_strogiy"),
    keywords: t("settings.tsvet_aktsent_tema_palitra_oblozhka"),
  },
  {
    id: "setting-accent-source",
    tab: "appearance",
    tabLabel: t("settings.vneshniy_vid"),
    title: t("settings.metod_vybora_aktsenta"),
    description: t("settings.metod_vybora_aktsenta_opisanie"),
    keywords: t("settings.metod_vybora_aktsenta_klyuchevye_slova"),
  },
  {
    id: "setting-backdrop",
    tab: "appearance",
    tabLabel: t("settings.vneshniy_vid"),
    title: t("settings.zhivoy_fon"),
    description: t("settings.sheyder_pod_oblozhku_gradient_plavayushcha"),
    keywords: t("settings.fon_sheyder_gradient_oblozhka_animatsiya"),
  },
  {
    id: "setting-wave-style",
    tab: "appearance",
    tabLabel: t("settings.vneshniy_vid"),
    title: t("settings.stil_moey_volny"),
    description: t("settings.3d_sfera_volny_audio_koltsa"),
    keywords: t("settings.volna_sfera_3d_koltsa_vizualizatsiya"),
  },
  {
    id: "setting-wave-title-invert",
    tab: "appearance",
    tabLabel: t("settings.vneshniy_vid"),
    title: t("settings.inversiya_nadpisi_moya_volna"),
    description: t("settings.popikselnaya_inversiya_zagolovka_v_zavisim"),
    keywords: t("settings.inversiya_nadpis_moya_volna_zagolovok"),
  },
  {
    id: "setting-np-focus-delay",
    tab: "appearance",
    tabLabel: t("settings.vneshniy_vid"),
    title: t("settings.seychas_igraet_vremya_do_fokusirovki"),
    description: t("settings.cherez_skolko_sekund_bezdeystviya_skryvat_b9996"),
    keywords: t("settings.seychas_igraet_fokus_vremya_zaderzhka"),
  },
  {
    id: "setting-np-focus-gesture",
    tab: "appearance",
    tabLabel: t("settings.vneshniy_vid"),
    title: t("settings.seychas_igraet_vykhod_iz_fokusa"),
    description: t("settings.vykhodit_li_iz_fokusirovki_pri"),
    keywords: t("settings.seychas_igraet_fokus_zhest_mysh"),
  },
  {
    id: "setting-np-focus-mode",
    tab: "appearance",
    tabLabel: t("settings.vneshniy_vid"),
    title: t("settings.seychas_igraet_vid_fokusirovki"),
    description: t("settings.standartnyy_chistyy_tekst_ili_modern"),
    keywords: t("settings.seychas_igraet_fokus_standartnyy_chistyy"),
  },
  {
    id: "setting-np-cover-effect",
    tab: "appearance",
    tabLabel: t("settings.vneshniy_vid"),
    title: t("settings.seychas_igraet_effekt_oblozhki"),
    description: t("settings.standartnyy_dissolve_po_krayam_ili"),
    keywords: t("settings.seychas_igraet_oblozhka_effekt_dissolve"),
  },
  {
    id: "setting-np-artist-avatars",
    tab: "appearance",
    tabLabel: t("settings.vneshniy_vid"),
    title: t("settings.seychas_igraet_avatarki_ispolniteley"),
    description: t("settings.pokazyvat_kruglye_foto_ispolniteley_sleva_c529a"),
    keywords: t("settings.seychas_igraet_avatarki_foto_ispolniteli"),
  },
  {
    id: "setting-timeline-wave",
    tab: "appearance",
    tabLabel: t("settings.vneshniy_vid"),
    title: t("settings.volna_na_taymlayne"),
    description: t("settings.vizualnaya_volna_na_polose_progressa"),
    keywords: t("settings.taymlayn_volna_progress_polosa"),
  },
  {
    id: "setting-timeline-accent",
    tab: "appearance",
    tabLabel: t("settings.vneshniy_vid"),
    title: t("settings.aktsentnyy_tsvet_progressa_treka"),
    description: t("settings.okrashivaet_zapolnennuyu_chast_polosy_prog"),
    keywords: t("settings.progress_taymlayn_aktsent_tsvet_polosa"),
  },
  {
    id: "setting-hud-layout",
    tab: "appearance",
    tabLabel: t("settings.vneshniy_vid"),
    title: t("settings.vneshniy_vid_uvedomleniy"),
    description: t("settings.po_tsentru_gorizontalno_ili_s"),
    keywords: t("settings.uvedomleniya_hud_otklik_vertikalno_gorizon"),
    desktopOnly: true,
  },
  {
    id: "setting-hud-monitor",
    tab: "appearance",
    tabLabel: t("settings.vneshniy_vid"),
    title: t("settings.monitor_dlya_uvedomleniy"),
    description: t("settings.vybor_ekrana_na_kotorom_poyavlyayutsya"),
    keywords: t("settings.monitor_ekran_displey_uvedomleniya_hud"),
    desktopOnly: true,
  },
  {
    id: "setting-player-style",
    tab: "appearance",
    tabLabel: t("settings.vneshniy_vid"),
    title: t("settings.stil_nizhnego_pleera"),
    description: t("settings.klassicheskiy_s_polosoy_volnoy_ili"),
    keywords: t("settings.pleer_panel_nizhniy_stil_progress"),
    desktopOnly: true,
  },
  {
    id: "setting-player-fill-edge",
    tab: "appearance",
    tabLabel: t("settings.vneshniy_vid"),
    title: t("settings.oblachnaya_dymka_u_kraya_progressa"),
    description: t("settings.protsedurnyy_tuman_u_pravogo_kraya"),
    keywords: t("settings.effekt_kray_polosa_progress_oblachnaya"),
  },
  {
    id: "setting-player-inset",
    tab: "appearance",
    tabLabel: t("settings.vneshniy_vid"),
    title: t("settings.pleer_sprava_ot_bokovoy_paneli"),
    description: t("settings.perenosit_nizhnyuyu_panel_pleera_pravee"),
    keywords: t("settings.pleer_saydbar_bokovaya_panel_smestit"),
    desktopOnly: true,
  },
  {
    id: "setting-volume-display",
    tab: "appearance",
    tabLabel: t("settings.vneshniy_vid"),
    title: t("settings.indikator_gromkosti"),
    description: t("settings.kak_pokazyvat_ikonku_i_protsent"),
    keywords: t("settings.gromkost_protsent_ikonka_polzunok_indikato"),
    desktopOnly: true,
  },
  {
    id: "setting-wide-layout",
    tab: "appearance",
    tabLabel: t("settings.vneshniy_vid"),
    title: t("settings.shirokiy_rezhim"),
    description: t("settings.rastyagivaet_tablitsy_trekov_i_kartochki_c8773"),
    keywords: t("settings.shirokiy_ekran_shirina_tablitsy_kartochki"),
    desktopOnly: true,
  },
  {
    id: "setting-quick-access-dock",
    tab: "appearance",
    tabLabel: t("settings.vneshniy_vid"),
    title: t("settings.panel_bystrogo_dostupa"),
    description: t("settings.pokazyvat_nizhnyuyu_lentu_bystryy_dostup"),
    keywords: t("settings.bystryy_dostup_lenta_glavnaya_panel"),
  },
  {
    id: "setting-highlight-new-releases",
    tab: "appearance",
    tabLabel: t("settings.vneshniy_vid"),
    title: t("settings.vydelyat_novye_relizy_u_ispolniteley"),
    description: t("settings.pokazyvat_blok_novyy_reliz_vverkhu"),
    keywords: t("settings.novyy_reliz_artist_ispolnitel_vydelenie"),
  },
  {
    id: "setting-hide-tabs",
    tab: "appearance",
    tabLabel: t("settings.vneshniy_vid"),
    title: t("settings.skryvat_nazvaniya_vkladok"),
    description: t("settings.kompaktnye_ikonki_bez_podpisey_na"),
    keywords: t("settings.vkladki_podpisi_ikonki_panel_navigatsiya"),
    mobileOnly: true,
  },
  {
    id: "setting-ui-scale",
    tab: "appearance",
    tabLabel: t("settings.vneshniy_vid"),
    title: t("settings.masshtab_interfeysa"),
    description: t("settings.obshchiy_razmer_elementov_i_nastroyka"),
    keywords: t("settings.masshtab_razmer_shrift_interfeys_zum"),
  },
  {
    id: "setting-opt-fps",
    tab: "optimization",
    tabLabel: t("settings.optimizatsiya"),
    title: t("settings.chastota_kadrov_animatsiy"),
    description: t("settings.upravlyaet_plavnostyu_polosy_progressa_3d"),
    keywords: t("settings.optimizatsiya_fps_chastota_kadrov_animatsi"),
  },
  {
    id: "setting-opt-quality",
    tab: "optimization",
    tabLabel: t("settings.optimizatsiya"),
    title: t("settings.kachestvo_rendera"),
    description: t("settings.masshtabiruet_razreshenie_webgl_fonov_voln"),
    keywords: t("settings.optimizatsiya_kachestvo_render_dpr_razresh"),
  },
  {
    id: "setting-opt-reduced-motion",
    tab: "optimization",
    tabLabel: t("settings.optimizatsiya"),
    title: t("settings.umenshenie_dvizheniya"),
    description: t("settings.uproshchaet_perekhody_interfeysa_otklyucha"),
    keywords: t("settings.optimizatsiya_dvizhenie_animatsiya_reduced"),
  },
  {
    id: "setting-word-sync",
    tab: "lyrics",
    tabLabel: t("settings.teksty_pesen"),
    title: t("settings.predpochitat_poslovnuyu_sinkhronizatsiyu"),
    description: t("settings.iskat_karaoke_tekst_s_sinkhronizatsiey"),
    keywords: t("settings.tekst_karaoke_poslovnaya_sinkhronizatsiya"),
  },
  {
    id: "setting-sim-sync",
    tab: "lyrics",
    tabLabel: t("settings.teksty_pesen"),
    title: t("settings.imitatsiya_poslovnogo_karaoke"),
    description: t("settings.priblizitelnyy_raschyot_vremeni_slov_po"),
    keywords: t("settings.imitatsiya_karaoke_tekst_stroki_slova"),
  },
  {
    id: "setting-lyrics-offset",
    tab: "lyrics",
    tabLabel: t("settings.teksty_pesen"),
    title: t("settings.globalnyy_sdvig_subtitrov"),
    description: t("settings.offset_vremeni_teksta_dlya_vsekh"),
    keywords: t("settings.sdvig_offset_zaderzhka_subtitry_bluetooth"),
  },
  {
    id: "setting-lyrics-providers",
    tab: "lyrics",
    tabLabel: t("settings.teksty_pesen"),
    title: t("settings.prioritet_istochnikov_tekstov"),
    description: t("settings.poryadok_proverki_better_lyrics_lrcmux"),
    keywords: t("settings.istochniki_teksty_prioritet_better_lyrics"),
  },
  {
    id: "setting-lyrics-overrides",
    tab: "lyrics",
    tabLabel: t("settings.teksty_pesen"),
    title: t("settings.individualnye_nastroyki_subtitrov"),
    description: t("settings.treki_so_svoim_sdvigom_ili"),
    keywords: t("settings.individualnye_subtitry_treki_sbros_offset"),
  },
  {
    id: "setting-hotkeys",
    tab: "hotkeys",
    tabLabel: t("settings.goryachie_klavishi"),
    title: t("settings.globalnye_bindy"),
    description: t("settings.sochetaniya_klavish_dlya_gromkosti_trekov"),
    keywords: t("settings.bindy_goryachie_klavishi_khotkei_gromkost"),
    desktopOnly: true,
  },
  {
    id: "setting-titlebar-mode",
    tab: "system",
    tabLabel: t("settings.sistema"),
    title: t("settings.zagolovok_okna_taytlbar"),
    description: t("settings.pereklyuchenie_mezhdu_modifitsirovannym_za"),
    keywords: t("settings.taytlbar_zagolovok_okno_ramka_windows"),
    desktopOnly: true,
  },
  {
    id: "setting-remember-window-state",
    tab: "system",
    tabLabel: t("settings.sistema"),
    title: t("settings.sohranyat_pozitsiyu_i_razmer_okna"),
    description: t("settings.sohranyat_pozitsiyu_i_razmer_okna_opisanie"),
    keywords: t("settings.sohranyat_pozitsiyu_i_razmer_okna_klyuchevye_slova"),
    desktopOnly: true,
  },
  {
    id: "setting-tray",
    tab: "system",
    tabLabel: t("settings.sistema"),
    title: t("settings.svorachivat_v_trey_pri_zakrytii"),
    description: t("settings.zakrytie_okna_pryachet_ego_v"),
    keywords: t("settings.trey_zakrytie_okno_svernut"),
    desktopOnly: true,
  },
  {
    id: "setting-high-priority-bg",
    tab: "system",
    tabLabel: t("settings.sistema"),
    title: t("settings.vysokiy_prioritet_v_fone"),
    description: t("settings.povyshennyy_prioritet_windows_i_otklyuchen"),
    keywords: t("settings.prioritet_fon_vtoroy_monitor_lagi"),
    desktopOnly: true,
  },
  {
    id: "setting-autostart",
    tab: "system",
    tabLabel: t("settings.sistema"),
    title: t("settings.zapuskat_vmeste_s_windows"),
    description: t("settings.avtozapusk_i_start_svyornutym_v"),
    keywords: t("settings.avtozapusk_windows_start_trey"),
    desktopOnly: true,
  },
  {
    id: "setting-discord",
    tab: "system",
    tabLabel: t("settings.sistema"),
    title: "Discord Rich Presence",
    description: t("settings.status_slushaet_v_discord_knopka"),
    keywords: t("settings.discord_rich_presence_status_profil"),
    desktopOnly: true,
  },
  ];
}

export function SettingsView() {
  const { t } = useTranslation();
  const ACCENT_PRESETS = useMemo(() => getAccentPresets(t), [t]);
  const PROVIDER_META = useMemo(() => getProviderMeta(t), [t]);
  const TRACK_SYNC_MODE_LABELS = useMemo(() => getTrackSyncModeLabels(t), [t]);
  const TRACK_PROVIDER_OPTIONS = useMemo(() => getTrackProviderOptions(t), [t]);
  const NAV_ITEMS = useMemo(() => getNavItems(t), [t]);
  const SETTINGS_SEARCH_INDEX = useMemo(() => getSettingsSearchIndex(t), [t]);

  const {
    route,
    language,
    startupMode,
    ynisonStartupMode,
    qualityMode,
    accentMode,
    accentColorSource,
    customAccentRgb,
    customAccentSourceLabel,
    fckCensorEnabled,
    fckCensorIds,
    hasPlayedTrack,
    currentTrackRaw,
    timelineWaveMode,
    timelineAccentColor,
    playerBarStyle,
    playerFillEdgeEffect,
    playerBarInset,
    animationFps,
    renderQuality,
    reducedMotion,
    volumeDisplayMode,
    volumeCurve,
    npFocusDelaySec,
    npFocusExitByGesture,
    npFocusMode,
    npFocusCoverScale,
    npFocusLyricsScale,
    npModernProgressPos,
    npModernLyricsAlign,
    npCoverEffect,
    npCoverDissolveStrength,
    npCoverDissolveSpeed,
    npCoverDissolveAudioReactive,
    npCoverPulseStrength,
    npShowArtistAvatars,
    hotkeyHudLayout,
    hotkeyHudEdge,
    hotkeyHudMonitor,
    volume,
    backdropStyle,
    backdropScope,
    waveVisualStyle,
    waveTitleInvert,
    waveTitleInvertMode,
    waveTitleInvertStrength,
    wideLayout,
    hideTabLabels,
    endlessStream,
    skipDislikedTracks,
    offlineFallbackEnabled,
    smartPauseEnabled,
    smartPauseOnZeroVolume,
    smartPauseResumeFromZeroVolume,
    smartPauseRestoreVolumeOnPlay,
    smartPauseRestoreVolumeMode,
    smartPauseResumeOnSeek,
    showQuickAccessDock,
    highlightNewReleases,
    crossfadeSec,
    uiScale,
    autoDownloadLiked,
    lyricsProviders,
    preferWordSync,
    simulateWordSync,
    lyricsOffsetSec,
    trackLyricsOverrides,
    bootstrap,
    account,
    dislikedIds,
    syncPreferences,
    updateState,
    setStartupMode,
    setYnisonStartupMode,
    setSyncPreferences,
    setLanguage,
    checkForUpdates,
    installDownloadedUpdate,
    setAutoUpdateEnabled,
    setUpdateChannel,
    openWhatsNew,
    setQualityMode,
    setAccentMode,
    setAccentColorSource,
    setCustomAccentColor,
    setAccentFromTrack,
    setFckCensorEnabled,
    refreshFckCensorIds,
    setTimelineWaveMode,
    setTimelineAccentColor,
    setPlayerBarStyle,
    setPlayerFillEdgeEffect,
    setPlayerBarInset,
    setAnimationFps,
    setRenderQuality,
    setReducedMotion,
    setVolumeDisplayMode,
    setVolumeCurve,
    setNpFocusDelaySec,
    setNpFocusExitByGesture,
    setNpFocusMode,
    setNpFocusCoverScale,
    setNpFocusLyricsScale,
    setNpModernProgressPos,
    setNpModernLyricsAlign,
    setNpCoverEffect,
    setNpCoverDissolveStrength,
    setNpCoverDissolveSpeed,
    setNpCoverDissolveAudioReactive,
    setNpCoverPulseStrength,
    setNpShowArtistAvatars,
    setHotkeyHudLayout,
    setHotkeyHudEdge,
    setHotkeyHudMonitor,
    triggerHotkeyHud,
    setBackdropStyle,
    setBackdropScope,
    setWaveVisualStyle,
    setWaveTitleInvert,
    setWaveTitleInvertMode,
    setWaveTitleInvertStrength,
    setWideLayout,
    setHideTabLabels,
    setEndlessStream,
    setSkipDislikedTracks,
    setOfflineFallbackEnabled,
    setSmartPauseEnabled,
    setSmartPauseOnZeroVolume,
    setSmartPauseResumeFromZeroVolume,
    setSmartPauseRestoreVolumeOnPlay,
    setSmartPauseRestoreVolumeMode,
    setSmartPauseResumeOnSeek,
    setShowQuickAccessDock,
    setHighlightNewReleases,
    setCrossfadeSec,
    setUiScale,
    resetUiScale,
    setAutoDownloadLiked,
    moveLyricsProvider,
    toggleLyricsProvider,
    setPreferWordSync,
    setSimulateWordSync,
    setLyricsOffsetSec,
    setTrackLyricsOverride,
    resetTrackLyricsOverride,
    resetAllTrackLyricsOverrides,
    setAuthModalOpen,
    setAccount,
    setLikedTracks,
    setPlaylists,
    setLikedPlaylists,
    setLibraryIds,
    exportSettingsJson,
    importSettingsJson,
    navigate,
  } = useAppStore(
    useShallow((s) => ({
      route: s.route,
      language: s.language,
      startupMode: s.startupMode,
      ynisonStartupMode: s.ynisonStartupMode,
      qualityMode: s.qualityMode,
      accentMode: s.accentMode,
      accentColorSource: s.accentColorSource,
      customAccentRgb: s.customAccentRgb,
      customAccentSourceLabel: s.customAccentSourceLabel,
      fckCensorEnabled: s.fckCensorEnabled,
      fckCensorIds: s.fckCensorIds,
      hasPlayedTrack: s.hasPlayedTrack,
      currentTrackRaw: s.currentTrackRaw,
      timelineWaveMode: s.timelineWaveMode,
      timelineAccentColor: s.timelineAccentColor,
      playerBarStyle: s.playerBarStyle,
      playerFillEdgeEffect: s.playerFillEdgeEffect,
      playerBarInset: s.playerBarInset,
      animationFps: s.animationFps,
      renderQuality: s.renderQuality,
      reducedMotion: s.reducedMotion,
      volumeDisplayMode: s.volumeDisplayMode,
      volumeCurve: s.volumeCurve,
      npFocusDelaySec: s.npFocusDelaySec,
      npFocusExitByGesture: s.npFocusExitByGesture,
      npFocusMode: s.npFocusMode,
      npFocusCoverScale: s.npFocusCoverScale,
      npFocusLyricsScale: s.npFocusLyricsScale,
      npModernProgressPos: s.npModernProgressPos,
      npModernLyricsAlign: s.npModernLyricsAlign,
      npCoverEffect: s.npCoverEffect,
      npCoverDissolveStrength: s.npCoverDissolveStrength,
      npCoverDissolveSpeed: s.npCoverDissolveSpeed,
      npCoverDissolveAudioReactive: s.npCoverDissolveAudioReactive,
      npCoverPulseStrength: s.npCoverPulseStrength,
      npShowArtistAvatars: s.npShowArtistAvatars,
      hotkeyHudLayout: s.hotkeyHudLayout,
      hotkeyHudEdge: s.hotkeyHudEdge,
      hotkeyHudMonitor: s.hotkeyHudMonitor,
      volume: s.volume,
      backdropStyle: s.backdropStyle,
      backdropScope: s.backdropScope,
      waveVisualStyle: s.waveVisualStyle,
      waveTitleInvert: s.waveTitleInvert,
      waveTitleInvertMode: s.waveTitleInvertMode,
      waveTitleInvertStrength: s.waveTitleInvertStrength,
      wideLayout: s.wideLayout,
      hideTabLabels: s.hideTabLabels,
      endlessStream: s.endlessStream,
      skipDislikedTracks: s.skipDislikedTracks,
      offlineFallbackEnabled: s.offlineFallbackEnabled,
      smartPauseEnabled: s.smartPauseEnabled,
      smartPauseOnZeroVolume: s.smartPauseOnZeroVolume,
      smartPauseResumeFromZeroVolume: s.smartPauseResumeFromZeroVolume,
      smartPauseRestoreVolumeOnPlay: s.smartPauseRestoreVolumeOnPlay,
      smartPauseRestoreVolumeMode: s.smartPauseRestoreVolumeMode,
      smartPauseResumeOnSeek: s.smartPauseResumeOnSeek,
      showQuickAccessDock: s.showQuickAccessDock,
      highlightNewReleases: s.highlightNewReleases,
      crossfadeSec: s.crossfadeSec,
      uiScale: s.uiScale,
      autoDownloadLiked: s.autoDownloadLiked,
      lyricsProviders: s.lyricsProviders,
      preferWordSync: s.preferWordSync,
      simulateWordSync: s.simulateWordSync,
      lyricsOffsetSec: s.lyricsOffsetSec,
      trackLyricsOverrides: s.trackLyricsOverrides,
      bootstrap: s.bootstrap,
      account: s.account,
      dislikedIds: s.dislikedIds,
      syncPreferences: s.syncPreferences,
      updateState: s.updateState,
      setStartupMode: s.setStartupMode,
      setYnisonStartupMode: s.setYnisonStartupMode,
      setSyncPreferences: s.setSyncPreferences,
      setLanguage: s.setLanguage,
      checkForUpdates: s.checkForUpdates,
      installDownloadedUpdate: s.installDownloadedUpdate,
      setAutoUpdateEnabled: s.setAutoUpdateEnabled,
      setUpdateChannel: s.setUpdateChannel,
      openWhatsNew: s.openWhatsNew,
      setQualityMode: s.setQualityMode,
      setAccentMode: s.setAccentMode,
      setAccentColorSource: s.setAccentColorSource,
      setCustomAccentColor: s.setCustomAccentColor,
      setAccentFromTrack: s.setAccentFromTrack,
      setFckCensorEnabled: s.setFckCensorEnabled,
      refreshFckCensorIds: s.refreshFckCensorIds,
      setTimelineWaveMode: s.setTimelineWaveMode,
      setTimelineAccentColor: s.setTimelineAccentColor,
      setPlayerBarStyle: s.setPlayerBarStyle,
      setPlayerFillEdgeEffect: s.setPlayerFillEdgeEffect,
      setPlayerBarInset: s.setPlayerBarInset,
      setAnimationFps: s.setAnimationFps,
      setRenderQuality: s.setRenderQuality,
      setReducedMotion: s.setReducedMotion,
      setVolumeDisplayMode: s.setVolumeDisplayMode,
      setVolumeCurve: s.setVolumeCurve,
      setNpFocusDelaySec: s.setNpFocusDelaySec,
      setNpFocusExitByGesture: s.setNpFocusExitByGesture,
      setNpFocusMode: s.setNpFocusMode,
      setNpFocusCoverScale: s.setNpFocusCoverScale,
      setNpFocusLyricsScale: s.setNpFocusLyricsScale,
      setNpModernProgressPos: s.setNpModernProgressPos,
      setNpModernLyricsAlign: s.setNpModernLyricsAlign,
      setNpCoverEffect: s.setNpCoverEffect,
      setNpCoverDissolveStrength: s.setNpCoverDissolveStrength,
      setNpCoverDissolveSpeed: s.setNpCoverDissolveSpeed,
      setNpCoverDissolveAudioReactive: s.setNpCoverDissolveAudioReactive,
      setNpCoverPulseStrength: s.setNpCoverPulseStrength,
      setNpShowArtistAvatars: s.setNpShowArtistAvatars,
      setHotkeyHudLayout: s.setHotkeyHudLayout,
      setHotkeyHudEdge: s.setHotkeyHudEdge,
      setHotkeyHudMonitor: s.setHotkeyHudMonitor,
      triggerHotkeyHud: s.triggerHotkeyHud,
      setBackdropStyle: s.setBackdropStyle,
      setBackdropScope: s.setBackdropScope,
      setWaveVisualStyle: s.setWaveVisualStyle,
      setWaveTitleInvert: s.setWaveTitleInvert,
      setWaveTitleInvertMode: s.setWaveTitleInvertMode,
      setWaveTitleInvertStrength: s.setWaveTitleInvertStrength,
      setWideLayout: s.setWideLayout,
      setHideTabLabels: s.setHideTabLabels,
      setEndlessStream: s.setEndlessStream,
      setSkipDislikedTracks: s.setSkipDislikedTracks,
      setOfflineFallbackEnabled: s.setOfflineFallbackEnabled,
      setSmartPauseEnabled: s.setSmartPauseEnabled,
      setSmartPauseOnZeroVolume: s.setSmartPauseOnZeroVolume,
      setSmartPauseResumeFromZeroVolume: s.setSmartPauseResumeFromZeroVolume,
      setSmartPauseRestoreVolumeOnPlay: s.setSmartPauseRestoreVolumeOnPlay,
      setSmartPauseRestoreVolumeMode: s.setSmartPauseRestoreVolumeMode,
      setSmartPauseResumeOnSeek: s.setSmartPauseResumeOnSeek,
      setShowQuickAccessDock: s.setShowQuickAccessDock,
      setHighlightNewReleases: s.setHighlightNewReleases,
      setCrossfadeSec: s.setCrossfadeSec,
      setUiScale: s.setUiScale,
      resetUiScale: s.resetUiScale,
      setAutoDownloadLiked: s.setAutoDownloadLiked,
      moveLyricsProvider: s.moveLyricsProvider,
      toggleLyricsProvider: s.toggleLyricsProvider,
      setPreferWordSync: s.setPreferWordSync,
      setSimulateWordSync: s.setSimulateWordSync,
      setLyricsOffsetSec: s.setLyricsOffsetSec,
      setTrackLyricsOverride: s.setTrackLyricsOverride,
      resetTrackLyricsOverride: s.resetTrackLyricsOverride,
      resetAllTrackLyricsOverrides: s.resetAllTrackLyricsOverrides,
      setAuthModalOpen: s.setAuthModalOpen,
      setAccount: s.setAccount,
      setLikedTracks: s.setLikedTracks,
      setPlaylists: s.setPlaylists,
      setLikedPlaylists: s.setLikedPlaylists,
      setLibraryIds: s.setLibraryIds,
      exportSettingsJson: s.exportSettingsJson,
      importSettingsJson: s.importSettingsJson,
      navigate: s.navigate,
    })),
  );

  const isMobile = useIsMobile();
  const [avatarLoadError, setAvatarLoadError] = useState(false);
  const [activeTab, setActiveTab] = useState<SettingsTabId>(() =>
    route.view === "settings" && route.tab ? route.tab : "all",
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const highlightTimerRef = useRef<number | null>(null);
  const searchInputId = useId();
  const lyricsSearchId = useId();
  const crossfadeSliderId = useId();
  const lastCrossfadeRef = useRef(crossfadeSec > 0 ? crossfadeSec : 4);

  useEffect(() => {
    if (crossfadeSec > 0) {
      lastCrossfadeRef.current = crossfadeSec;
    }
  }, [crossfadeSec]);

  const [diagOpen, setDiagOpen] = useState(false);
  const [trackLyricsOpen, setTrackLyricsOpen] = useState(false);
  const [trackLyricsFilter, setTrackLyricsFilter] = useState("");
  const [confirmResetAllLyrics, setConfirmResetAllLyrics] = useState(false);
  const [fckRefreshing, setFckRefreshing] = useState(false);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);
  const [monitors, setMonitors] = useState<MonitorInfo[]>([]);
  const backupFileInputRef = useRef<HTMLInputElement>(null);
  const backupNoticeTimerRef = useRef<number | null>(null);

  function refreshMonitors() {
    if (isMobile || !isTauriRuntime()) return;
    void tauriApi
      .listMonitors()
      .then((list) => setMonitors(list))
      .catch(() => {});
  }

  useEffect(() => {
    refreshMonitors();
  }, [isMobile]);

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
        ok ? t("settings.nastroyki_vosstanovleny") : t("settings.nevernyy_fayl_nastroek"),
      );
    };
    window.addEventListener("genesis-settings-restored", onRestored);
    return () => {
      window.removeEventListener("genesis-settings-restored", onRestored);
      if (backupNoticeTimerRef.current !== null) {
        window.clearTimeout(backupNoticeTimerRef.current);
      }
    };
  }, []);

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

  const visibleNavItems = useMemo(
    () => NAV_ITEMS.filter((item) => !isMobile || !item.desktopOnly),
    [isMobile, NAV_ITEMS],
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

  useEffect(() => {
    if (route.view === "settings" && route.tab) {
      const allowed = !isMobile || !NAV_ITEMS.find((n) => n.id === route.tab)?.desktopOnly;
      setActiveTab(allowed ? route.tab : "all");
    }
  }, [route, isMobile]);

  useEffect(() => {
    if (isMobile && (activeTab === "hotkeys" || activeTab === "system")) {
      setActiveTab("all");
    }
  }, [isMobile, activeTab]);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return SETTINGS_SEARCH_INDEX.filter((item) => {
      if (isMobile && item.desktopOnly) return false;
      if (!isMobile && item.mobileOnly) return false;
      return (
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.keywords.toLowerCase().includes(q) ||
        item.tabLabel.toLowerCase().includes(q)
      );
    });
  }, [searchQuery, isMobile, SETTINGS_SEARCH_INDEX]);

  function jumpToSetting(entry: SearchEntry) {
    setSearchQuery("");
    setActiveTab(entry.tab);
    setHighlightedId(entry.id);
    if (entry.id === "setting-diagnostics") setDiagOpen(true);
    if (entry.id === "setting-lyrics-overrides") setTrackLyricsOpen(true);

    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
    }
    window.requestAnimationFrame(() => {
      window.setTimeout(() => {
        document.getElementById(entry.id)?.scrollIntoView({
          behavior: "smooth",
          block: "center",
        });
      }, 40);
    });
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightedId(null);
    }, 1800);
  }

  const overriddenTracks = Object.values(trackLyricsOverrides).sort(
    (a, b) => b.updatedAt - a.updatedAt,
  );
  const normalizedLyricsFilter = trackLyricsFilter.trim().toLowerCase();
  const filteredOverriddenTracks = normalizedLyricsFilter
    ? overriddenTracks.filter((item) => {
        const hay = `${item.title} ${item.artist}`.toLowerCase();
        return hay.includes(normalizedLyricsFilter);
      })
    : overriddenTracks;

  async function handleLogout() {
    if (!isTauriRuntime()) return;
    await tauriApi.authLogout();
    window.AndroidAuth?.clearCookies?.();
    setAccount(null);
    setLikedTracks([]);
    setPlaylists([]);
    setLikedPlaylists([]);
    setLibraryIds({
      dislikedTrackIds: [],
      likedArtistIds: [],
      dislikedArtistIds: [],
    });
  }

  const isSearching = searchQuery.trim().length > 0;

  return (
    <div className="mx-auto w-full min-w-0 max-w-6xl px-4 py-6 pb-20 sm:px-8 sm:py-8 lg:px-10">
      {/* Top Header + Quick Search */}
      <div className="flex flex-col gap-4 border-b border-border/60 pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-fg [text-wrap:balance] sm:text-3xl">
            {t("settings.nastroyki")}
          </h1>
          <p className="mt-1 text-xs text-fg/75 [text-wrap:pretty] sm:text-sm">
            {t("settings.zvuk_vneshniy_vid_teksty_pesen")}
          </p>
        </div>

        <search className="w-full sm:w-80">
          <label htmlFor={searchInputId} className="sr-only">
            {t("settings.poisk_po_nastroykam")}
          </label>
          <div className="flex min-h-[40px] items-center gap-2 rounded-xl bg-surface/85 px-3.5 py-1.5 ring-1 ring-border-strong/80 transition-colors hover:ring-fg/35 focus-within:bg-bg/80 focus-within:ring-2 focus-within:ring-accent">
            <MagnifyingGlass
              size={16}
              className="shrink-0 text-fg/60"
              aria-hidden="true"
            />
            <input
              id={searchInputId}
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t("settings.nayti_nastroyku")}
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="search"
              className="w-full bg-transparent text-xs text-fg placeholder:text-fg/50 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label={t("settings.ochistit_poisk")}
                onClick={() => setSearchQuery("")}
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-fg/65 transition-colors hover:bg-hover hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                <X size={13} weight="bold" />
              </button>
            )}
          </div>
        </search>
      </div>

      {/* Mobile Horizontal Pill Navigation */}
      <nav
        aria-label={t("settings.razdely_nastroek")}
        className="mt-4 flex max-w-full gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:hidden"
      >
        {visibleNavItems.map((item) => {
          const active = !isSearching && activeTab === item.id;
          const Icon = item.Icon;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={active ? "page" : undefined}
              onClick={() => {
                setSearchQuery("");
                setActiveTab(item.id);
              }}
              className={`flex min-h-[40px] shrink-0 items-center gap-2 rounded-full px-3.5 py-2 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                active
                  ? "bg-accent text-accent-fg shadow-xs"
                  : "bg-surface/75 text-fg/75 ring-1 ring-border/50 hover:bg-surface-2 hover:text-fg"
              }`}
            >
              <span aria-hidden="true">
                <Icon size={17} weight={active ? "fill" : "duotone"} />
              </span>
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Main 2-Column Body */}
      <div className="mt-6 md:grid md:grid-cols-[224px_minmax(0,1fr)] md:items-start md:gap-8">
        {/* Desktop Sticky Left Rail */}
        <nav
          aria-label={t("settings.razdely_nastroek")}
          className="hidden md:sticky md:top-6 md:block md:space-y-1"
        >
          {visibleNavItems.map((item) => {
            const active = !isSearching && activeTab === item.id;
            const Icon = item.Icon;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => {
                  setSearchQuery("");
                  setActiveTab(item.id);
                }}
                className={`relative flex min-h-[42px] w-full items-center gap-3 overflow-hidden rounded-xl px-3.5 py-2 text-left text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                  active
                    ? "bg-accent/12 text-fg ring-1 ring-accent/30 shadow-xs"
                    : "text-fg/70 hover:bg-surface/55 hover:text-fg"
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-accent"
                  />
                )}
                <span
                  aria-hidden="true"
                  className={active ? "text-fg" : "text-fg/55"}
                >
                  <Icon size={19} weight={active ? "fill" : "duotone"} />
                </span>
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Active Settings Content / Search Results */}
        <div className="min-w-0 space-y-6">
          {isSearching ? (
            <div className="space-y-4">
              <SettingsSectionHeader
                title={t("settings.rezultaty_poiska")}
                description={t("settings.po_zaprosu_arg0_naydeno_arg1", { arg0: searchQuery.trim(), arg1: searchResults.length })}
              />
              {searchResults.length === 0 ? (
                <div className="rounded-2xl bg-surface/55 px-5 py-8 text-center text-xs text-fg/75 ring-1 ring-border/45">
                  {t("settings.nichego_ne_naydeno_poprobuy_drugoe")}
                </div>
              ) : (
                <SettingsGroup>
                  {searchResults.map((entry) => (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => jumpToSetting(entry)}
                      className="group flex w-full items-center justify-between gap-4 px-5 py-3.5 text-left transition-colors first:rounded-t-2xl last:rounded-b-2xl hover:bg-fg/[0.04] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-fg group-hover:text-accent">
                            {entry.title}
                          </span>
                          <span className="rounded-md bg-bg/70 px-2 py-0.5 text-[11px] font-medium text-fg/70 ring-1 ring-border/45">
                            {entry.tabLabel}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-fg/75 [text-wrap:pretty]">
                          {entry.description}
                        </p>
                      </div>
                      <CaretRight
                        size={15}
                        weight="bold"
                        className="shrink-0 text-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-fg"
                      />
                    </button>
                  ))}
                </SettingsGroup>
              )}
            </div>
          ) : (
            <div className={activeTab === "all" ? "space-y-12" : ""}>
              {/* 1. GENERAL */}
              {(activeTab === "all" || activeTab === "general") && (
                <div className="space-y-6">
                  <SettingsSectionHeader
                    title={t("settings.osnovnye")}
                    description={t("settings.profil_yandeks_id_upravlenie_mediatekoy")}
                  />

                  <SettingsGroup title={t("settings.akkaunt")}>
                    <div
                      id="setting-account"
                      className={`scroll-mt-6 px-5 py-4 transition-colors first:rounded-t-2xl last:rounded-b-2xl ${
                        highlightedId === "setting-account"
                          ? "bg-accent/[0.08]"
                          : ""
                      }`}
                    >
                      {account ? (
                        <div className="flex flex-wrap items-center justify-between gap-4">
                          <div className="flex min-w-0 items-center gap-3.5">
                            {account.account.avatarUrl && !avatarLoadError ? (
                              <img
                                src={account.account.avatarUrl}
                                alt={
                                  account.account.displayName ||
                                  account.account.login
                                }
                                onError={() => setAvatarLoadError(true)}
                                className="h-11 w-11 shrink-0 rounded-full object-cover ring-1 ring-border/60"
                              />
                            ) : (
                              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent/15 text-accent">
                                <User size={22} weight="duotone" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="truncate text-sm font-bold text-fg">
                                  {account.account.displayName ||
                                    account.account.login}
                                </span>
                                {account.plus.hasPlus && (
                                  <span className="rounded bg-accent/20 px-1.5 py-0.5 font-mono text-xs font-bold text-accent">
                                    PLUS
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-muted">
                                @{account.account.login}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleLogout()}
                            className="flex min-h-[36px] items-center gap-2 rounded-full bg-surface-2 px-4 py-1.5 text-xs font-semibold text-muted transition-colors hover:bg-danger/20 hover:text-danger focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                          >
                            <SignOut size={15} weight="bold" />
                            {t("settings.vyyti")}
                          </button>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-4">
                          <div className="text-xs leading-relaxed text-fg/75 [text-wrap:pretty]">
                            {t("settings.voydi_v_yandeks_id_chtoby")}
                          </div>
                          <button
                            type="button"
                            onClick={() => setAuthModalOpen(true)}
                            className="flex min-h-[36px] items-center gap-2 rounded-full bg-accent px-5 py-1.5 text-xs font-bold text-accent-fg transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                          >
                            <SignIn size={15} weight="bold" />
                            {t("settings.voyti_v_yandeks_id")}
                          </button>
                        </div>
                      )}
                    </div>
                  </SettingsGroup>

                  <SettingsGroup title={t("settings.yazyk_i_lokalizatsiya")}>
                    <SettingsRow
                      id="setting-language"
                      highlighted={highlightedId === "setting-language"}
                      title={t("settings.yazyk_interfeysa")}
                      description={t("settings.ofitsialno_podderzhivayutsya_russkiy_i_ang")}
                      control={
                        <SettingsSelect
                          ariaLabel={t("settings.yazyk_interfeysa")}
                          value={language}
                          onChange={setLanguage}
                          options={languageOptions}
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

                    <button
                      id="setting-dislikes"
                      type="button"
                      onClick={() => navigate({ view: "dislikes" })}
                      className={`group flex w-full scroll-mt-6 items-center justify-between gap-4 px-5 py-3.5 text-left transition-colors last:rounded-b-2xl hover:bg-fg/[0.04] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                        highlightedId === "setting-dislikes"
                          ? "bg-accent/[0.08]"
                          : ""
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-3.5">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-danger/15 text-danger">
                          <HeartBreak size={18} weight="fill" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-fg group-hover:text-accent">
                            {t("settings.ne_nravitsya")}
                          </div>
                          <div className="text-xs text-fg/75 [text-wrap:pretty]">
                            {t("settings.treki_s_dizlaykom_propuskayutsya_pri")}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 text-xs text-subtle">
                        {dislikedIds.size > 0 && (
                          <span className="font-mono tabular-nums text-muted">
                            {dislikedIds.size}
                          </span>
                        )}
                        <CaretRight
                          size={15}
                          weight="bold"
                          className="transition-transform group-hover:translate-x-0.5 group-hover:text-fg"
                        />
                      </div>
                    </button>
                  </SettingsGroup>

                  <SettingsGroup title={t("settings.podklyuchenie_ustroystv")}>
                    <SettingsRow
                      id="setting-ynison-startup"
                      highlighted={highlightedId === "setting-ynison-startup"}
                      title={t("settings.sinkhronizatsiya_pri_zapuske")}
                      description={t("settings.povedenie_ynison_pri_otkrytii_prilozheniya")}
                      control={
                        <SettingsSelect
                          ariaLabel={t("settings.sinkhronizatsiya_pri_zapuske")}
                          value={ynisonStartupMode}
                          onChange={setYnisonStartupMode}
                          className="w-full sm:w-auto"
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
                      }
                    />
                  </SettingsGroup>

                  <SettingsGroup title={t("settings.sinkhronizatsiya_mezhdu_ustroystvami")}>
                    <SettingsRow
                      id="setting-sync-categories"
                      highlighted={highlightedId === "setting-sync-categories"}
                      title={t("settings.statistika_proslushivaniy")}
                      description={t("settings.obmen_istoriey_proslushivaniy_s_drugimi")}
                      control={
                        <SettingsSwitch
                          checked={syncPreferences.syncStats}
                          label={t("settings.sinkhronizirovat_statistiku")}
                          onChange={(v) =>
                            void setSyncPreferences({ syncStats: v })
                          }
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
                          onChange={(v) =>
                            void setSyncPreferences({ syncLyrics: v })
                          }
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
                          onChange={(v) =>
                            void setSyncPreferences({ syncPins: v })
                          }
                        />
                      }
                    />
                    <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs text-muted">
                      <span>
                        {t("settings.kategoriya_peredayotsya_tolko_esli_ona")}
                      </span>
                      <button
                        type="button"
                        onClick={() => navigate({ view: "stats" })}
                        className="rounded-lg bg-fg/[0.06] px-3 py-1.5 font-semibold text-fg transition-colors hover:bg-fg/[0.12]"
                      >
                        {t("settings.ustroystva_i_obmen")}
                      </button>
                    </div>
                  </SettingsGroup>

                  <SettingsGroup title={t("settings.prilozhenie")}>
                    <SettingsRow
                      id="setting-auto-update"
                      highlighted={highlightedId === "setting-auto-update"}
                      title={t("settings.avtomaticheskoe_obnovlenie")}
                      description={t("settings.tikhaya_proverka_pri_zapuske_i")}
                      control={
                        <SettingsSwitch
                          checked={updateState?.autoUpdateEnabled ?? true}
                          label={t("settings.avtomaticheskoe_obnovlenie")}
                          onChange={(v) => void setAutoUpdateEnabled(v)}
                        />
                      }
                    />
                    <SettingsRow
                      id="setting-update-channel"
                      highlighted={highlightedId === "setting-update-channel"}
                      stacked
                      title={t("settings.kanal_obnovleniy")}
                      description={t("settings.kanal_obnovleniy_desc")}
                      control={
                        <SettingsSegmented
                          ariaLabel={t("settings.kanal_obnovleniy")}
                          columns={2}
                          disabled={
                            updateState?.status === "checking" ||
                            updateState?.status === "downloading"
                          }
                          value={
                            updateState?.channel ??
                            (bootstrap?.version?.toLowerCase().includes("-alpha")
                              ? "alpha"
                              : "stable")
                          }
                          onChange={(next) => {
                            const currentChannel =
                              updateState?.channel ??
                              (bootstrap?.version?.toLowerCase().includes("-alpha")
                                ? "alpha"
                                : "stable");
                            if (
                              next === currentChannel ||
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
                      }
                    />
                    <SettingsRow
                      title={t("settings.obnovleniya_prilozheniya")}
                      description={
                        <div className="space-y-1.5">
                          <div>
                            {updateState?.status === "checking"
                              ? t("settings.proveryaem_nalichie_novoy_versii")
                              : updateState?.status === "downloading"
                                ? t("settings.zagruzka_obnovleniya_v_arg0_arg1", { arg0: updateState.latestVersion ?? "", arg1: updateState.downloadProgress })
                                : updateState?.status === "ready"
                                  ? t("settings.versiya_v_arg0_skachana_i", { arg0: updateState.latestVersion ?? "" })
                                  : updateState?.status === "available"
                                    ? updateState.error ??
                                      t("settings.dostupna_novaya_versiya_v_arg0", { arg0: updateState.latestVersion ?? "" })
                                    : updateState?.status === "up_to_date"
                                      ? t("settings.ustanovlena_aktualnaya_versiya")
                                      : updateState?.status === "error"
                                        ? updateState.error ?? t("settings.ne_udalos_proverit_obnovleniya")
                                        : t("settings.proverka_relizov_github_vruchnuyu_ili")}
                          </div>
                          {isMobile &&
                            updateState?.isDowngrade &&
                            (updateState?.status === "ready" ||
                              updateState?.status === "available") && (
                              <div className="rounded-lg border border-amber-400/35 bg-amber-500/10 px-2.5 py-1.5 text-[11px] leading-snug text-amber-200">
                                {t("settings.android_downgrade_warning")}
                              </div>
                            )}
                        </div>
                      }
                      control={
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => void openWhatsNew()}
                            className="rounded-xl bg-bg/60 px-3 py-2 text-xs font-semibold text-fg/85 ring-1 ring-border/45 transition-colors hover:bg-hover hover:text-fg"
                          >
                            {t("settings.chto_novogo")}
                          </button>
                          {updateState?.status === "ready" ? (
                            <button
                              type="button"
                              onClick={() => void installDownloadedUpdate(true)}
                              className="rounded-xl bg-accent px-3.5 py-2 text-xs font-bold text-accent-fg transition-transform hover:scale-[1.02] active:scale-[0.98]"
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
                              className="rounded-xl bg-accent px-3.5 py-2 text-xs font-bold text-accent-fg transition-transform hover:scale-[1.02] active:scale-[0.98]"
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
                              className="inline-flex items-center gap-1.5 rounded-xl bg-fg/[0.08] px-3.5 py-2 text-xs font-semibold text-fg transition-colors hover:bg-fg/[0.14] disabled:opacity-50"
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
                      id="setting-backup"
                      highlighted={highlightedId === "setting-backup"}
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
                            className="inline-flex items-center gap-1.5 rounded-xl bg-fg/[0.08] px-3 py-2 text-xs font-semibold text-fg transition-colors hover:bg-fg/[0.14]"
                          >
                            <DownloadSimple size={14} weight="bold" />
                            <span>{t("settings.sokhranit")}</span>
                          </button>
                          <button
                            type="button"
                            onClick={handleOpenRestore}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-accent/18 px-3 py-2 text-xs font-semibold text-accent transition-colors hover:bg-accent/28"
                          >
                            <UploadSimple size={14} weight="bold" />
                            <span>{t("settings.vosstanovit")}</span>
                          </button>
                        </div>
                      }
                    />
                    <div
                      id="setting-diagnostics"
                      className={`scroll-mt-6 px-5 py-3.5 transition-colors first:rounded-t-2xl last:rounded-b-2xl ${
                        highlightedId === "setting-diagnostics"
                          ? "bg-accent/[0.08]"
                          : ""
                      }`}
                    >
                      <button
                        type="button"
                        aria-expanded={diagOpen}
                        onClick={() => setDiagOpen((v) => !v)}
                        className="flex w-full items-center justify-between gap-3 text-left text-sm font-semibold text-fg transition-colors hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                      >
                        <span>{t("settings.o_prilozhenii_i_diagnostika")}</span>
                        <span className="flex items-center gap-2 font-mono text-xs font-normal text-muted">
                          <span>v{bootstrap?.version ?? "1.14.4-alpha.1"}</span>
                          {diagOpen ? (
                            <CaretDown size={14} weight="bold" />
                          ) : (
                            <CaretRight size={14} weight="bold" />
                          )}
                        </span>
                      </button>

                      {diagOpen && (
                        <div className="mt-4 grid grid-cols-1 gap-4 border-t border-border/45 pt-4 text-xs sm:grid-cols-2">
                          <div>
                            <div className="text-subtle">{t("settings.versiya")}</div>
                            <div className="mt-1 font-mono text-fg">
                              Genesis v{bootstrap?.version ?? "1.14.4-alpha.1"}
                            </div>
                          </div>
                          <div>
                            <div className="text-subtle">{t("settings.striming_proksi")}</div>
                            <div className="mt-1 font-mono text-fg">
                              127.0.0.1:{bootstrap?.streamProxyPort ?? "—"}
                            </div>
                          </div>
                          <div>
                            <div className="text-subtle">Client Header</div>
                            <div className="mt-1 truncate font-mono text-fg">
                              {bootstrap?.clientHeader ??
                                "YandexMusicAndroid/24023621"}
                            </div>
                          </div>
                          <div>
                            <div className="text-subtle">Device ID</div>
                            <div className="mt-1 truncate font-mono text-fg">
                              {bootstrap?.deviceId ?? "—"}
                            </div>
                          </div>
                          <div className="sm:col-span-2">
                            <div className="text-subtle">{t("settings.direktoriya_kesha")}</div>
                            <div className="mt-1 break-all font-mono text-fg">
                              {bootstrap?.cacheDir ?? "—"}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </SettingsGroup>
                </div>
              )}

              {/* 2. AUDIO */}
              {(activeTab === "all" || activeTab === "audio") && (
                <div
                  className={`space-y-6 ${
                    activeTab === "all" ? "border-t border-border/45 pt-10" : ""
                  }`}
                >
                  <SettingsSectionHeader
                    title={t("settings.zvuk_i_vosproizvedenie")}
                    description={t("settings.kachestvo_potoka_povedenie_na_starte")}
                  />

                  <SettingsGroup title={t("settings.potok_i_vosproizvedenie")}>
                    <SettingsRow
                      id="setting-quality"
                      highlighted={highlightedId === "setting-quality"}
                      stacked
                      title={t("settings.kachestvo_audiopotoka")}
                      description={t("settings.v_rezhime_avto_po_wi")}
                      control={
                        <SettingsSegmented
                          ariaLabel={t("settings.kachestvo_audiopotoka")}
                          columns={3}
                          value={qualityMode}
                          onChange={setQualityMode}
                          options={[
                            { id: "auto", label: t("settings.avto_flac_aac") },
                            { id: "lossless", label: "Lossless · FLAC" },
                            { id: "high", label: t("settings.vysokoe_aac_mp3") },
                          ]}
                        />
                      }
                    />

                    <SettingsRow
                      id="setting-startup"
                      highlighted={highlightedId === "setting-startup"}
                      stacked
                      title={t("settings.pri_zapuske_prilozheniya")}
                      description={t("settings.zapominaet_posledniy_igravshiy_trek_sekund")}
                      control={
                        <SettingsSegmented
                          ariaLabel={t("settings.pri_zapuske_prilozheniya")}
                          value={startupMode}
                          onChange={setStartupMode}
                          options={[
                            { id: "paused", label: t("settings.vosstanovit_na_pauze") },
                            { id: "autoplay", label: t("settings.srazu_igrat") },
                            { id: "none", label: t("settings.nichego_ne_zagruzhat") },
                          ]}
                        />
                      }
                    />

                    <SettingsRow
                      id="setting-endless"
                      highlighted={highlightedId === "setting-endless"}
                      title={t("settings.beskonechnyy_potok")}
                      description={t("settings.kogda_pleylist_albom_ili_podborka")}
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
                      description={t("settings.avtomaticheski_propuskat_dizlayknutye_trek")}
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

                    {!isMobile && (
                      <div
                        id="setting-crossfade"
                        className={`scroll-mt-6 space-y-3 px-5 py-3.5 transition-colors last:rounded-b-2xl ${
                          highlightedId === "setting-crossfade"
                            ? "bg-accent/[0.08]"
                            : ""
                        }`}
                      >
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-5">
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-semibold text-fg">
                              {t("settings.krossfeyd_mezhdu_trekami")}
                            </div>
                            <p className="mt-0.5 text-xs leading-relaxed text-fg/75 [text-wrap:pretty]">
                              {t("settings.plavnoe_svedenie_okonchaniya_tekushchego_t")}
                            </p>
                          </div>
                          <SettingsSwitch
                            checked={crossfadeSec > 0}
                            label={t("settings.krossfeyd_mezhdu_trekami")}
                            onChange={(enabled) =>
                              setCrossfadeSec(
                                enabled ? lastCrossfadeRef.current || 4 : 0,
                              )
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
                              onChange={(e) =>
                                setCrossfadeSec(Number(e.target.value))
                              }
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

                    <div
                      id="setting-smart-pause"
                      className={`scroll-mt-6 space-y-3 px-5 py-3.5 transition-colors ${
                        highlightedId === "setting-smart-pause"
                          ? "bg-accent/[0.08]"
                          : ""
                      }`}
                    >
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-5">
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-semibold text-fg">
                            {t("settings.umnaya_pauza")}
                          </div>
                          <p className="mt-0.5 text-xs leading-relaxed text-fg/75 [text-wrap:pretty]">
                            {t("settings.umnaya_pauza_opisanie")}
                          </p>
                        </div>
                        <SettingsSwitch
                          checked={smartPauseEnabled}
                          label={t("settings.umnaya_pauza")}
                          onChange={setSmartPauseEnabled}
                        />
                      </div>

                      {smartPauseEnabled && (
                        <div className="divide-y divide-border/35 rounded-xl bg-bg/55 ring-1 ring-border/45">
                          <div className="flex flex-col gap-3 px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-5">
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-semibold text-fg">
                                {t("settings.pauza_pri_nulevoy_gromkosti")}
                              </div>
                              <p className="mt-0.5 text-xs leading-relaxed text-fg/75 [text-wrap:pretty]">
                                {t("settings.pauza_pri_nulevoy_gromkosti_opisanie")}
                              </p>
                            </div>
                            <SettingsSwitch
                              checked={smartPauseOnZeroVolume}
                              label={t("settings.pauza_pri_nulevoy_gromkosti")}
                              onChange={setSmartPauseOnZeroVolume}
                            />
                          </div>

                          <div className="flex flex-col gap-3 px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-5">
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-semibold text-fg">
                                {t("settings.snimat_pauzu_pri_gromkosti_s_nulya")}
                              </div>
                              <p className="mt-0.5 text-xs leading-relaxed text-fg/75 [text-wrap:pretty]">
                                {t("settings.snimat_pauzu_pri_gromkosti_s_nulya_opisanie")}
                              </p>
                            </div>
                            <SettingsSwitch
                              checked={smartPauseResumeFromZeroVolume}
                              label={t("settings.snimat_pauzu_pri_gromkosti_s_nulya")}
                              onChange={setSmartPauseResumeFromZeroVolume}
                            />
                          </div>

                          <div className="space-y-3 px-3.5 py-3">
                            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-5">
                              <div className="min-w-0 flex-1">
                                <div className="text-xs font-semibold text-fg">
                                  {t("settings.vosstanavlivat_gromkost_pri_zapuske")}
                                </div>
                                <p className="mt-0.5 text-xs leading-relaxed text-fg/75 [text-wrap:pretty]">
                                  {t("settings.vosstanavlivat_gromkost_pri_zapuske_opisanie")}
                                </p>
                              </div>
                              <SettingsSwitch
                                checked={smartPauseRestoreVolumeOnPlay}
                                label={t("settings.vosstanavlivat_gromkost_pri_zapuske")}
                                onChange={setSmartPauseRestoreVolumeOnPlay}
                              />
                            </div>

                            {smartPauseRestoreVolumeOnPlay && (
                              <div className="space-y-1.5">
                                <div className="text-[11px] font-medium text-fg/75">
                                  {t("settings.uroven_vosstanovleniya_gromkosti")}
                                </div>
                                <SettingsSegmented
                                  ariaLabel={t("settings.uroven_vosstanovleniya_gromkosti")}
                                  columns={2}
                                  value={smartPauseRestoreVolumeMode}
                                  onChange={setSmartPauseRestoreVolumeMode}
                                  options={[
                                    {
                                      id: "one_percent",
                                      label: t("settings.do_1_protsenta"),
                                    },
                                    {
                                      id: "previous",
                                      label: t("settings.do_proshlogo_znacheniya"),
                                    },
                                  ]}
                                />
                              </div>
                            )}
                          </div>

                          <div className="flex flex-col gap-3 px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-5">
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-semibold text-fg">
                                {t("settings.snimat_pauzu_pri_peremotke")}
                              </div>
                              <p className="mt-0.5 text-xs leading-relaxed text-fg/75 [text-wrap:pretty]">
                                {t("settings.snimat_pauzu_pri_peremotke_opisanie")}
                              </p>
                            </div>
                            <SettingsSwitch
                              checked={smartPauseResumeOnSeek}
                              label={t("settings.snimat_pauzu_pri_peremotke")}
                              onChange={setSmartPauseResumeOnSeek}
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    <SettingsRow
                      id="setting-volume-curve"
                      highlighted={highlightedId === "setting-volume-curve"}
                      stacked
                      title={t("settings.logika_gromkosti")}
                      description={t("settings.psikhoakusticheskaya_krivaya_50_db_delaet")}
                      control={
                        <SettingsSegmented
                          ariaLabel={t("settings.logika_gromkosti")}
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
                      }
                    />
                  </SettingsGroup>

                  <SettingsGroup title={t("settings.filtr_kataloga")}>
                    <div
                      id="setting-fckcensor"
                      className={`scroll-mt-6 space-y-3 px-5 py-3.5 transition-colors first:rounded-t-2xl last:rounded-b-2xl ${
                        highlightedId === "setting-fckcensor"
                          ? "bg-accent/[0.08]"
                          : ""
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
                          <p className="mt-1 text-xs leading-relaxed text-fg/75 [text-wrap:pretty]">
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
                            void refreshFckCensorIds().finally(() =>
                              setFckRefreshing(false),
                            );
                          }}
                          className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full bg-bg/60 px-3.5 py-1 text-xs font-medium text-fg/80 ring-1 ring-border/45 transition-colors hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50"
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

                  {!isMobile && (
                    <div
                      id="setting-equalizer"
                      className={`scroll-mt-6 space-y-3 rounded-2xl transition-colors ${
                        highlightedId === "setting-equalizer"
                          ? "bg-accent/[0.06] p-3"
                          : ""
                      }`}
                    >
                      <div>
                        <h3 className="px-1 text-[11px] font-semibold uppercase tracking-wider text-fg/65">
                          {t("settings.ekvalayzer")}
                        </h3>
                        <p className="mt-1 px-1 text-xs text-fg/75">
                          {t("settings.potyani_tochki_chastot_myshyu_dvoynoy")}
                        </p>
                      </div>
                      <GraphicEqualizer />
                    </div>
                  )}
                </div>
              )}

              {/* 3. APPEARANCE */}
              {(activeTab === "all" || activeTab === "appearance") && (
                <div
                  className={`space-y-6 ${
                    activeTab === "all" ? "border-t border-border/45 pt-10" : ""
                  }`}
                >
                  <SettingsSectionHeader
                    title={t("settings.vneshniy_vid")}
                    description={t("settings.tsvetovye_aktsenty_zhivoy_fon_vizualizatsi")}
                  />

                  <SettingsGroup title={t("settings.tsveta_i_fon")}>
                    <SettingsRow
                      id="setting-accent"
                      highlighted={highlightedId === "setting-accent"}
                      stacked
                      title={t("settings.tsvet_aktsentov")}
                      description={t("settings.podstraivaet_knopki_i_polzunki_pod")}
                      control={
                        <div className="space-y-3">
                          <SettingsSegmented
                            ariaLabel={t("settings.tsvet_aktsentov")}
                            value={accentMode}
                            onChange={setAccentMode}
                            options={[
                              { id: "dynamic", label: t("settings.pod_tsvet_oblozhki") },
                              { id: "tidal", label: t("settings.strogiy_belyy") },
                              { id: "custom", label: t("settings.svoy_tsvet") },
                            ]}
                          />

                          {accentMode === "custom" && (
                            <div className="space-y-3 rounded-xl bg-bg/55 p-4 ring-1 ring-border/45">
                              <div className="flex flex-wrap items-center gap-3">
                                <label className="flex min-h-[36px] cursor-pointer items-center gap-2.5 rounded-full bg-surface-2 px-3.5 py-1.5 text-xs font-semibold text-fg transition-colors hover:bg-hover">
                                  <input
                                    type="color"
                                    aria-label={t("settings.vybrat_svoy_aktsentnyy_tsvet")}
                                    value={rgbStringToHex(customAccentRgb)}
                                    onChange={(e) =>
                                      setCustomAccentColor(
                                        hexToRgbString(e.target.value),
                                        null,
                                      )
                                    }
                                    className="h-5 w-5 cursor-pointer rounded-full border-0 bg-transparent p-0"
                                  />
                                  {t("settings.palitra")}
                                  {rgbStringToHex(customAccentRgb).toUpperCase()}
                                  )
                                </label>

                                {hasPlayedTrack && currentTrackRaw && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void setAccentFromTrack(currentTrackRaw)
                                    }
                                    className="flex min-h-[36px] items-center gap-1.5 rounded-full bg-accent/15 px-3.5 py-1.5 text-xs font-semibold text-accent transition-colors hover:bg-accent/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                                  >
                                    <Palette size={14} weight="duotone" />
                                    {t("settings.vzyat_s_tekushchego_treka")}
                                  </button>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                {ACCENT_PRESETS.map((preset) => {
                                  const selected =
                                    customAccentRgb === preset.rgb;
                                  return (
                                    <button
                                      key={preset.rgb}
                                      type="button"
                                      title={preset.label}
                                      aria-label={preset.label}
                                      aria-pressed={selected}
                                      onClick={() =>
                                        setCustomAccentColor(preset.rgb, null)
                                      }
                                      style={{
                                        backgroundColor: `rgb(${preset.rgb})`,
                                      }}
                                      className={`h-7 w-7 rounded-full transition-transform hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                                        selected
                                          ? "ring-2 ring-fg ring-offset-2 ring-offset-bg"
                                          : ""
                                      }`}
                                    />
                                  );
                                })}
                              </div>

                              {customAccentSourceLabel && (
                                <div className="text-xs text-muted">
                                  {t("settings.istochnik_tsveta")}{" "}
                                  <span className="font-semibold text-fg">
                                    {customAccentSourceLabel}
                                  </span>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      }
                    />

                    {accentMode === "dynamic" && (
                      <SettingsRow
                        id="setting-accent-source"
                        highlighted={highlightedId === "setting-accent-source"}
                        stacked
                        title={t("settings.metod_vybora_aktsenta")}
                        description={t("settings.metod_vybora_aktsenta_opisanie")}
                        control={
                          <SettingsSegmented
                            ariaLabel={t("settings.metod_vybora_aktsenta")}
                            value={accentColorSource}
                            onChange={setAccentColorSource}
                            options={[
                              { id: "cover", label: t("settings.analiz_oblozhki") },
                              { id: "yandex", label: t("settings.yandeks_muzyka") },
                            ]}
                          />
                        }
                      />
                    )}

                    <SettingsRow
                      id="setting-backdrop"
                      highlighted={highlightedId === "setting-backdrop"}
                      title={t("settings.zhivoy_fon")}
                      description={t("settings.tsveta_sheydera_berutsya_napryamuyu_iz")}
                      control={
                        <SettingsSelect
                          ariaLabel={t("settings.zhivoy_fon")}
                          value={backdropStyle}
                          onChange={setBackdropStyle}
                          className="w-full sm:w-[255px]"
                          options={[
                            { id: "gradient", label: t("settings.lyogkiy_gradient") },
                            { id: "shader", label: t("settings.sheyder_pod_oblozhku") },
                            { id: "cover_float", label: t("settings.plavayushchaya_oblozhka") },
                            { id: "cover_static", label: t("settings.statichnaya_oblozhka") },
                            { id: "off", label: t("settings.vyklyuchen") },
                          ]}
                        />
                      }
                    />

                    {backdropStyle !== "off" && (
                      <SettingsRow
                        id="setting-backdrop-scope"
                        highlighted={highlightedId === "setting-backdrop-scope"}
                        title={t("settings.gde_pokazyvat_zhivoy_fon")}
                        control={
                          <SettingsSelect
                            ariaLabel={t("settings.gde_pokazyvat_zhivoy_fon")}
                            value={backdropScope}
                            onChange={setBackdropScope}
                            className="w-full sm:w-[255px]"
                            options={[
                              { id: "everywhere", label: t("settings.vezde") },
                              {
                                id: "wave_and_np",
                                label: t("settings.volna_i_seychas_igraet"),
                              },
                              { id: "np_only", label: t("settings.tolko_seychas_igraet") },
                            ]}
                          />
                        }
                      />
                    )}

                    <SettingsRow
                      id="setting-wave-style"
                      highlighted={highlightedId === "setting-wave-style"}
                      title={t("settings.stil_moey_volny")}
                      description={t("settings.vizualizatsiya_v_tsentre_ekrana_moya")}
                      control={
                        <SettingsSelect
                          ariaLabel={t("settings.stil_moey_volny_782aa")}
                          value={waveVisualStyle}
                          onChange={setWaveVisualStyle}
                          className="w-full sm:w-[255px]"
                          options={[
                            { id: "orb", label: t("settings.3d_sfera") },
                            { id: "original", label: t("settings.volny") },
                            { id: "rings", label: t("settings.audio_koltsa") },
                            { id: "none", label: t("settings.bez_vizualizatsii") },
                          ]}
                        />
                      }
                    />

                    <SettingsRow
                      id="setting-wave-title-invert"
                      highlighted={highlightedId === "setting-wave-title-invert"}
                      title={t("settings.inversiya_nadpisi_moya_volna")}
                      description={t("settings.popikselno_invertiruet_tsvet_zagolovka_moy")}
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
                        <SettingsRow
                          title={t("settings.rezhim_inversii")}
                          description={t("settings.kontrastnaya_dayot_chistoe_vychitanie_tsve")}
                          control={
                            <SettingsSegmented
                              ariaLabel={t("settings.rezhim_inversii")}
                              columns={2}
                              value={waveTitleInvertMode}
                              onChange={setWaveTitleInvertMode}
                              options={[
                                { id: "difference", label: t("settings.kontrastnaya") },
                                { id: "exclusion", label: t("settings.myagkaya") },
                              ]}
                            />
                          }
                        />

                        <SettingsSliderRow
                          title={t("settings.sila_inversii")}
                          description={t("settings.yarkost_i_vyrazhennost_popikselnogo_kontra")}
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

                  <SettingsGroup title={t("settings.pleer_i_komponovka")}>
                    <SettingsRow
                      id="setting-timeline-wave"
                      highlighted={highlightedId === "setting-timeline-wave"}
                      title={t("settings.volna_na_taymlayne")}
                      control={
                        <SettingsSelect
                          ariaLabel={t("settings.volna_na_taymlayne")}
                          value={timelineWaveMode}
                          onChange={setTimelineWaveMode}
                          className="w-full sm:w-[255px]"
                          options={[
                            { id: "everywhere", label: t("settings.vezde") },
                            {
                              id: "now_playing",
                              label: t("settings.tolko_v_seychas_igraet"),
                            },
                            { id: "off", label: t("settings.vyklyuchena") },
                          ]}
                        />
                      }
                    />

                    <SettingsRow
                      id="setting-timeline-accent"
                      highlighted={highlightedId === "setting-timeline-accent"}
                      title={t("settings.aktsentnyy_tsvet_progressa_treka")}
                      description={t("settings.esli_vyklyucheno_zapolnennaya_chast_polosy")}
                      control={
                        <SettingsSwitch
                          checked={timelineAccentColor}
                          label={t("settings.aktsentnyy_tsvet_progressa_treka")}
                          onChange={setTimelineAccentColor}
                        />
                      }
                    />

                    {!isMobile && (
                      <SettingsRow
                        id="setting-player-style"
                        highlighted={highlightedId === "setting-player-style"}
                        stacked
                        title={t("settings.stil_nizhnego_pleera")}
                        description={t("settings.klassicheskaya_polosa_progressa_ili_zapoln")}
                        control={
                          <SettingsSegmented
                            ariaLabel={t("settings.stil_nizhnego_pleera")}
                            columns={2}
                            value={playerBarStyle}
                            onChange={setPlayerBarStyle}
                            options={[
                              { id: "classic", label: t("settings.klassicheskiy") },
                              { id: "fill", label: t("settings.zapolnyayushchiy") },
                            ]}
                          />
                        }
                      />
                    )}

                    {(isMobile || playerBarStyle === "fill") && (
                      <SettingsRow
                        id="setting-player-fill-edge"
                        highlighted={
                          highlightedId === "setting-player-fill-edge"
                        }
                        title={t("settings.oblachnaya_dymka_u_kraya_progressa")}
                        description={t("settings.protsedurnyy_tuman_u_pravogo_kraya")}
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
                        id="setting-player-inset"
                        highlighted={highlightedId === "setting-player-inset"}
                        title={t("settings.pleer_sprava_ot_bokovoy_paneli")}
                        description={t("settings.perenosit_nizhnyuyu_panel_pleera_pravee_78773")}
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
                      <SettingsRow
                        id="setting-volume-display"
                        highlighted={highlightedId === "setting-volume-display"}
                        title={t("settings.indikator_gromkosti")}
                        description={t("settings.kak_otobrazhat_ikonku_i_protsent")}
                        control={
                          <SettingsSelect
                            ariaLabel={t("settings.indikator_gromkosti")}
                            value={volumeDisplayMode}
                            onChange={setVolumeDisplayMode}
                            className="w-full sm:w-[255px]"
                            options={[
                              {
                                id: "hover_beside_slider",
                                label: t("settings.sprava_ot_poloski_pri_navedenii"),
                              },
                              {
                                id: "icon_only",
                                label: t("settings.tolko_ikonka"),
                              },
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
                        }
                      />
                    )}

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
                      description={t("settings.pokazyvat_blok_novyy_reliz_vverkhu")}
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
                        description={t("settings.ostavlyaet_na_nizhney_paneli_tolko")}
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

                  <SettingsGroup title={t("settings.seychas_igraet")}>
                    <SettingsSliderRow
                      id="setting-np-focus-delay"
                      highlighted={highlightedId === "setting-np-focus-delay"}
                      title={t("settings.vremya_do_fokusirovki")}
                      description={t("settings.cherez_skolko_sekund_bezdeystviya_skryvat")}
                      min={0}
                      max={30}
                      step={1}
                      value={Math.min(30, Math.max(0, npFocusDelaySec))}
                      valueLabel={
                        npFocusDelaySec <= 0 ? t("settings.vykl") : t("settings.arg0_sek", { arg0: npFocusDelaySec })
                      }
                      onChange={setNpFocusDelaySec}
                    />

                    {!isMobile && (
                      <SettingsRow
                        id="setting-np-focus-gesture"
                        highlighted={highlightedId === "setting-np-focus-gesture"}
                        title={t("settings.vykhodit_iz_fokusa_zhestom")}
                        description={t("settings.vyvodit_knopki_pri_bystrom_dvizhenii")}
                        control={
                          <SettingsSwitch
                            checked={npFocusExitByGesture}
                            label={t("settings.vykhodit_iz_fokusa_zhestom")}
                            onChange={setNpFocusExitByGesture}
                          />
                        }
                      />
                    )}

                    <SettingsRow
                      id="setting-np-focus-mode"
                      highlighted={highlightedId === "setting-np-focus-mode"}
                      stacked
                      title={t("settings.vid_fokusirovki")}
                      description={t("settings.kak_vyglyadit_ekran_seychas_igraet")}
                      control={
                        <SettingsSegmented
                          ariaLabel={t("settings.vid_fokusirovki")}
                          columns={3}
                          value={npFocusMode}
                          onChange={setNpFocusMode}
                          options={[
                            { id: "standard", label: t("settings.standartnyy") },
                            { id: "clean_lyrics", label: t("settings.chistyy_tekst") },
                            { id: "modern", label: t("settings.modern") },
                          ]}
                        />
                      }
                    />

                    {npFocusMode === "standard" && (
                      <SettingsSliderRow
                        title={t("settings.uvelichenie_oblozhki_v_fokuse")}
                        description={t("settings.naskolko_uvelichivaetsya_oblozhka_pri_vkho")}
                        min={100}
                        max={135}
                        step={5}
                        value={Math.round(npFocusCoverScale * 100)}
                        valueLabel={`${Math.round(npFocusCoverScale * 100)}%`}
                        onChange={(v) => setNpFocusCoverScale(v / 100)}
                      />
                    )}

                    {npFocusMode === "modern" && (
                      <>
                        <SettingsRow
                          title={t("settings.progress_v_rezhime_modern")}
                          description={t("settings.kak_otobrazhaetsya_polosa_progressa_v")}
                          control={
                            <SettingsSegmented
                              ariaLabel={t("settings.progress_v_rezhime_modern_5da5f")}
                              columns={3}
                              value={npModernProgressPos}
                              onChange={setNpModernProgressPos}
                              options={[
                                { id: "title_fill", label: t("settings.na_nazvanii") },
                                { id: "bottom", label: t("settings.snizu") },
                                { id: "top", label: t("settings.sverkhu") },
                              ]}
                            />
                          }
                        />
                        <SettingsRow
                          title={t("settings.pozitsiya_teksta_v_fokuse")}
                          description={t("settings.gorizontalnoe_vyravnivanie_teksta_pesni_v")}
                          control={
                            <SettingsSegmented
                              ariaLabel={t("settings.pozitsiya_teksta_v_fokuse")}
                              columns={3}
                              value={npModernLyricsAlign}
                              onChange={setNpModernLyricsAlign}
                              options={[
                                { id: "left", label: t("settings.sleva") },
                                { id: "center", label: t("settings.po_tsentru") },
                                { id: "right", label: t("settings.sprava") },
                              ]}
                            />
                          }
                        />
                      </>
                    )}

                    <SettingsSliderRow
                      title={t("settings.uvelichenie_teksta_v_fokuse")}
                      description={t("settings.masshtab_teksta_pesen_vo_vremya")}
                      min={100}
                      max={160}
                      step={5}
                      value={Math.round(npFocusLyricsScale * 100)}
                      valueLabel={`${Math.round(npFocusLyricsScale * 100)}%`}
                      onChange={(v) => setNpFocusLyricsScale(v / 100)}
                    />

                    <SettingsRow
                      id="setting-np-cover-effect"
                      highlighted={highlightedId === "setting-np-cover-effect"}
                      stacked
                      title={t("settings.effekt_oblozhki")}
                      description={t("settings.vizualnoe_oformlenie_oblozhki_na_ekrane")}
                      control={
                        <SettingsSegmented
                          ariaLabel={t("settings.effekt_oblozhki")}
                          columns={3}
                          value={npCoverEffect}
                          onChange={setNpCoverEffect}
                          options={[
                            { id: "standard", label: t("settings.standartnyy") },
                            { id: "dissolve", label: "Dissolve" },
                            { id: "pulse", label: t("settings.puls_aura") },
                          ]}
                        />
                      }
                    />

                    {npCoverEffect === "dissolve" && (
                      <>
                        <SettingsSliderRow
                          title={t("settings.sila_dissolve")}
                          description={t("settings.shirina_i_glubina_rastvoreniya_krayov")}
                          min={20}
                          max={100}
                          step={5}
                          value={Math.round(npCoverDissolveStrength * 100)}
                          valueLabel={`${Math.round(npCoverDissolveStrength * 100)}%`}
                          onChange={(v) => setNpCoverDissolveStrength(v / 100)}
                        />
                        <SettingsSliderRow
                          title={t("settings.skorost_animatsii_dissolve")}
                          description={t("settings.bazovaya_skorost_protsedurnogo_dvizheniya")}
                          min={20}
                          max={300}
                          step={10}
                          value={Math.round(npCoverDissolveSpeed * 100)}
                          valueLabel={`${npCoverDissolveSpeed.toFixed(1)}×`}
                          onChange={(v) => setNpCoverDissolveSpeed(v / 100)}
                        />
                        <SettingsRow
                          title={t("settings.podstraivat_pod_ritm")}
                          description={t("settings.uskoryaet_protsedurnuyu_animatsiyu_krayov")}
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
                        description={t("settings.yarkost_svecheniya_oreola_i_glubina")}
                        min={30}
                        max={100}
                        step={5}
                        value={Math.round(npCoverPulseStrength * 100)}
                        valueLabel={`${Math.round(npCoverPulseStrength * 100)}%`}
                        onChange={(v) => setNpCoverPulseStrength(v / 100)}
                      />
                    )}

                    <SettingsRow
                      id="setting-np-artist-avatars"
                      highlighted={highlightedId === "setting-np-artist-avatars"}
                      title={t("settings.avatarki_ispolniteley")}
                      description={t("settings.pokazyvat_kruglye_foto_ispolniteley_sleva")}
                      control={
                        <SettingsSwitch
                          checked={npShowArtistAvatars}
                          label={t("settings.pokazyvat_avatarki_ispolniteley_v_seychas")}
                          onChange={setNpShowArtistAvatars}
                        />
                      }
                    />
                  </SettingsGroup>

                  {!isMobile && (
                    <SettingsGroup title={t("settings.uvedomleniya")}>
                      <SettingsRow
                        id="setting-hud-layout"
                        highlighted={highlightedId === "setting-hud-layout"}
                        stacked
                        title={t("settings.vneshniy_vid_uvedomleniy")}
                        description={t("settings.kak_otobrazhayutsya_vsplyvayushchie_uvedom")}
                        control={
                          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                            <div className="min-w-0 flex-1">
                              <SettingsSegmented
                                ariaLabel={t("settings.vneshniy_vid_uvedomleniy")}
                                columns={2}
                                value={hotkeyHudLayout}
                                onChange={setHotkeyHudLayout}
                                options={[
                                  {
                                    id: "center_horizontal",
                                    label: t("settings.po_tsentru_gorizontalno"),
                                  },
                                  {
                                    id: "edge_vertical",
                                    label: t("settings.s_krayu_vertikalno"),
                                  },
                                ]}
                              />
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                triggerHotkeyHud(
                                  {
                                    kind: "volume",
                                    title: t("settings.gromkost"),
                                    progress: Math.round(volume * 100),
                                    forceShow: true,
                                  },
                                  isTauriRuntime() ? "global" : "app",
                                )
                              }
                              className="inline-flex min-h-[38px] shrink-0 items-center justify-center rounded-xl bg-bg/60 px-3.5 py-1.5 text-xs font-semibold text-fg/85 ring-1 ring-border/45 transition-colors hover:bg-hover hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                            >
                              {t("settings.proverit")}
                            </button>
                          </div>
                        }
                      />

                      <SettingsRow
                        id="setting-hud-monitor"
                        highlighted={highlightedId === "setting-hud-monitor"}
                        title={t("settings.monitor_dlya_uvedomleniy")}
                        description={t("settings.na_kakom_ekrane_pokazyvat_globalnoe")}
                        control={
                          <div className="flex items-center gap-2">
                            <select
                              aria-label={t("settings.monitor_dlya_uvedomleniy")}
                              value={hotkeyHudMonitor}
                              onChange={(e) => setHotkeyHudMonitor(e.target.value)}
                              className="genesis-select max-w-[260px]"
                            >
                              <option value="active">
                                {t("settings.aktivnyy_gde_fokus_kursor")}
                              </option>
                              <option value="primary">{t("settings.osnovnoy_monitor")}</option>
                              {monitors.map((mon) => (
                                <option key={mon.id} value={mon.id}>
                                  {mon.name}
                                </option>
                              ))}
                              {hotkeyHudMonitor !== "active" &&
                                hotkeyHudMonitor !== "primary" &&
                                !monitors.some((m) => m.id === hotkeyHudMonitor) && (
                                  <option value={hotkeyHudMonitor}>
                                    {t("settings.otklyuchyonnyy_monitor_ispolzuetsya_osnovn")}
                                  </option>
                                )}
                            </select>
                            <button
                              type="button"
                              onClick={refreshMonitors}
                              title={t("settings.obnovit_spisok_monitorov")}
                              aria-label={t("settings.obnovit_spisok_monitorov")}
                              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-bg/60 text-fg/75 ring-1 ring-border/45 transition-colors hover:bg-hover hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                            >
                              <ArrowClockwise size={15} weight="bold" />
                            </button>
                          </div>
                        }
                      />

                      {hotkeyHudLayout === "edge_vertical" && (
                        <SettingsRow
                          id="setting-hud-edge"
                          highlighted={highlightedId === "setting-hud-edge"}
                          title={t("settings.kray_ekrana")}
                          description={t("settings.s_kakoy_storony_ekrana_pokazyvat")}
                          control={
                            <SettingsSegmented
                              ariaLabel={t("settings.kray_ekrana")}
                              columns={2}
                              value={hotkeyHudEdge}
                              onChange={setHotkeyHudEdge}
                              options={[
                                { id: "left", label: t("settings.levyy_kray") },
                                { id: "right", label: t("settings.pravyy_kray") },
                              ]}
                            />
                          }
                        />
                      )}
                    </SettingsGroup>
                  )}

                  <SettingsGroup title={t("settings.masshtab_interfeysa")}>
                    <SettingsSliderRow
                      id="setting-ui-scale"
                      highlighted={highlightedId === "setting-ui-scale"}
                      title={t("settings.obshchiy_masshtab")}
                      description={t("settings.obshchiy_razmer_elementov_i_tochnaya")}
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
                          <span
                            className="h-4 w-px bg-border/60"
                            aria-hidden="true"
                          />
                          <button
                            type="button"
                            onClick={resetUiScale}
                            className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-fg/85 transition-colors hover:bg-accent/15 hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                          >
                            <ArrowCounterClockwise
                              size={13}
                              weight="bold"
                              aria-hidden="true"
                            />
                            {t("settings.sbrosit")}
                          </button>
                        </div>
                      }
                    />

                    <div className="grid grid-cols-1 gap-4 px-5 py-4 sm:grid-cols-2">
                      {(
                        [
                          { key: "text", label: t("settings.tekst_i_zagolovki") },
                          { key: "cards", label: t("settings.kartochki_i_oblozhki") },
                          { key: "tracks", label: t("settings.spiski_trekov") },
                          { key: "chrome", label: t("settings.pleer_i_navigatsiya") },
                        ] as const
                      ).map(({ key, label }) => {
                        const customVal = uiScale[key];
                        const effectivePct = Math.round(
                          (customVal ?? uiScale.global) * 100,
                        );
                        const sliderId = `ui-scale-${key}`;
                        return (
                          <div key={key} className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <label
                                htmlFor={sliderId}
                                className="font-medium text-fg"
                              >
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
                                setUiScale({
                                  [key]: Number(e.target.value) / 100,
                                })
                              }
                              className="genesis-slider w-full"
                            />
                          </div>
                        );
                      })}
                    </div>
                  </SettingsGroup>
                </div>
              )}

              {/* 3.5. OPTIMIZATION */}
              {(activeTab === "all" || activeTab === "optimization") && (
                <div
                  className={`space-y-6 ${
                    activeTab === "all" ? "border-t border-border/45 pt-10" : ""
                  }`}
                >
                  <SettingsSectionHeader
                    title={t("settings.optimizatsiya")}
                    description={t("settings.chastota_kadrov_kachestvo_rendera_vizualny")}
                  />

                  <SettingsGroup title={t("settings.proizvoditelnost_i_animatsii")}>
                    <SettingsRow
                      id="setting-opt-fps"
                      highlighted={highlightedId === "setting-opt-fps"}
                      stacked
                      title={t("settings.chastota_kadrov_animatsiy")}
                      description={t("settings.upravlyaet_plavnostyu_polosy_progressa_3d")}
                      control={
                        <SettingsSegmented
                          ariaLabel={t("settings.chastota_kadrov_animatsiy")}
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
                      }
                    />

                    <SettingsRow
                      id="setting-opt-quality"
                      highlighted={highlightedId === "setting-opt-quality"}
                      stacked
                      title={t("settings.kachestvo_rendera")}
                      description={t("settings.masshtabiruet_razreshenie_webgl_fonov_voln")}
                      control={
                        <SettingsSegmented
                          ariaLabel={t("settings.kachestvo_rendera")}
                          columns={3}
                          value={renderQuality}
                          onChange={setRenderQuality}
                          options={[
                            { id: "high", label: t("settings.vysokoe") },
                            { id: "medium", label: t("settings.srednee") },
                            { id: "low", label: t("settings.ekonom") },
                          ]}
                        />
                      }
                    />

                    <SettingsRow
                      id="setting-opt-reduced-motion"
                      highlighted={
                        highlightedId === "setting-opt-reduced-motion"
                      }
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
                </div>
              )}

              {/* 4. LYRICS */}
              {(activeTab === "all" || activeTab === "lyrics") && (
                <div
                  className={`space-y-6 ${
                    activeTab === "all" ? "border-t border-border/45 pt-10" : ""
                  }`}
                >
                  <SettingsSectionHeader
                    title={t("settings.teksty_pesen")}
                    description={t("settings.rezhim_sinkhronizatsii_globalnyy_offset_po")}
                  />

                  <SettingsGroup title={t("settings.sinkhronizatsiya_i_offset")}>
                    <SettingsRow
                      id="setting-word-sync"
                      highlighted={highlightedId === "setting-word-sync"}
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
                      id="setting-sim-sync"
                      highlighted={highlightedId === "setting-sim-sync"}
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
                      id="setting-lyrics-offset"
                      highlighted={highlightedId === "setting-lyrics-offset"}
                      stacked
                      title={t("settings.globalnyy_sdvig_subtitrov_offset")}
                      description={t("settings.sdvigaet_vremya_teksta_dlya_vsekh")}
                      control={
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setLyricsOffsetSec(lyricsOffsetSec - 0.5)
                            }
                            className="min-h-[34px] rounded-xl bg-bg/55 px-2.5 py-1.5 font-mono text-xs font-semibold text-muted ring-1 ring-border/45 transition-colors hover:bg-fg/10 hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                          >
                            {t("settings.0_5s")}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setLyricsOffsetSec(lyricsOffsetSec - 0.1)
                            }
                            className="min-h-[34px] rounded-xl bg-bg/55 px-2.5 py-1.5 font-mono text-xs font-semibold text-muted ring-1 ring-border/45 transition-colors hover:bg-fg/10 hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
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
                            {formatLyricsOffset(lyricsOffsetSec)}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setLyricsOffsetSec(lyricsOffsetSec + 0.1)
                            }
                            className="min-h-[34px] rounded-xl bg-bg/55 px-2.5 py-1.5 font-mono text-xs font-semibold text-muted ring-1 ring-border/45 transition-colors hover:bg-fg/10 hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                          >
                            {t("settings.0_1s_b149a")}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setLyricsOffsetSec(lyricsOffsetSec + 0.5)
                            }
                            className="min-h-[34px] rounded-xl bg-bg/55 px-2.5 py-1.5 font-mono text-xs font-semibold text-muted ring-1 ring-border/45 transition-colors hover:bg-fg/10 hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                          >
                            {t("settings.0_5s_c0506")}
                          </button>
                          {lyricsOffsetSec !== 0 && (
                            <button
                              type="button"
                              onClick={() => setLyricsOffsetSec(0)}
                              className="min-h-[34px] rounded-xl bg-surface-2 px-3 py-1.5 text-xs font-semibold text-muted transition-colors hover:bg-hover hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                            >
                              {t("settings.sbros")}
                            </button>
                          )}
                        </div>
                      }
                    />
                  </SettingsGroup>

                  <div id="setting-lyrics-providers" className="scroll-mt-6">
                    <SettingsGroup title={t("settings.prioritet_istochnikov_sverkhu_vniz")}>
                      {lyricsProviders.map((prov, idx) => {
                        const meta = PROVIDER_META[prov.id];
                        return (
                          <div
                            key={prov.id}
                            className={`flex items-center justify-between gap-3 px-4 py-3 transition-colors first:rounded-t-2xl last:rounded-b-2xl ${
                              highlightedId === "setting-lyrics-providers"
                                ? "bg-accent/[0.08]"
                                : ""
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-3">
                              <span className="w-5 shrink-0 text-center font-mono text-xs font-bold tabular-nums text-subtle">
                                {idx + 1}
                              </span>
                              <div className="flex flex-col gap-1">
                                <button
                                  type="button"
                                  aria-label={t("settings.podnyat_arg0", { arg0: meta.name })}
                                  disabled={idx === 0}
                                  onClick={() =>
                                    moveLyricsProvider(prov.id, -1)
                                  }
                                  className="flex h-7 w-7 items-center justify-center rounded text-muted transition-colors hover:bg-hover hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-25 sm:h-6 sm:w-6"
                                >
                                  <ArrowUp size={13} weight="bold" />
                                </button>
                                <button
                                  type="button"
                                  aria-label={t("settings.opustit_arg0", { arg0: meta.name })}
                                  disabled={idx === lyricsProviders.length - 1}
                                  onClick={() =>
                                    moveLyricsProvider(prov.id, 1)
                                  }
                                  className="flex h-7 w-7 items-center justify-center rounded text-muted transition-colors hover:bg-hover hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-25 sm:h-6 sm:w-6"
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
                                <div className="text-xs text-fg/75 [text-wrap:pretty]">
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

                  <SettingsGroup title={t("settings.isklyucheniya_po_trekam")}>
                    <div
                      id="setting-lyrics-overrides"
                      className={`scroll-mt-6 px-5 py-3.5 transition-colors first:rounded-t-2xl last:rounded-b-2xl ${
                        highlightedId === "setting-lyrics-overrides"
                          ? "bg-accent/[0.08]"
                          : ""
                      }`}
                    >
                      <button
                        type="button"
                        aria-expanded={trackLyricsOpen}
                        onClick={() => {
                          setTrackLyricsOpen((v) => !v);
                          setConfirmResetAllLyrics(false);
                        }}
                        className="flex w-full items-center justify-between gap-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                      >
                        <div className="flex items-center gap-2 text-sm font-semibold text-fg">
                          {trackLyricsOpen ? (
                            <CaretDown
                              size={15}
                              weight="bold"
                              className="text-muted"
                            />
                          ) : (
                            <CaretRight
                              size={15}
                              weight="bold"
                              className="text-muted"
                            />
                          )}
                          <span>{t("settings.individualnye_nastroyki_subtitrov")}</span>
                        </div>
                        <span className="rounded-full bg-bg/65 px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums text-muted ring-1 ring-border/45">
                          {overriddenTracks.length}
                        </span>
                      </button>

                      {trackLyricsOpen && (
                        <div className="mt-4 space-y-3 border-t border-border/45 pt-4">
                          {overriddenTracks.length === 0 ? (
                            <p className="text-xs text-fg/75 [text-wrap:pretty]">
                              {t("settings.poka_net_trekov_s_izmenyonnymi")}
                            </p>
                          ) : (
                            <>
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                {overriddenTracks.length > 1 ? (
                                  <div className="flex min-w-[200px] flex-1 items-center gap-2 rounded-xl bg-bg/55 px-3 py-1.5 ring-1 ring-border/45 focus-within:ring-accent/60">
                                    <label
                                      htmlFor={lyricsSearchId}
                                      className="sr-only"
                                    >
                                      {t("settings.poisk_po_treku_ili_ispolnitelyu")}
                                    </label>
                                    <MagnifyingGlass
                                      size={14}
                                      className="shrink-0 text-subtle"
                                      aria-hidden="true"
                                    />
                                    <input
                                      id={lyricsSearchId}
                                      type="search"
                                      autoCorrect="off"
                                      spellCheck={false}
                                      value={trackLyricsFilter}
                                      onChange={(e) =>
                                        setTrackLyricsFilter(e.target.value)
                                      }
                                      placeholder={t("settings.poisk_po_treku_ili_ispolnitelyu_44ce6")}
                                      className="w-full bg-transparent text-xs text-fg placeholder:text-subtle focus:outline-none"
                                    />
                                  </div>
                                ) : (
                                  <div className="text-xs text-muted">
                                    {t("settings.nastroeno_trekov")}{" "}{overriddenTracks.length}
                                  </div>
                                )}

                                <button
                                  type="button"
                                  onClick={() => {
                                    if (!confirmResetAllLyrics) {
                                      setConfirmResetAllLyrics(true);
                                      return;
                                    }
                                    resetAllTrackLyricsOverrides();
                                    setConfirmResetAllLyrics(false);
                                    setTrackLyricsFilter("");
                                  }}
                                  className={`flex min-h-[34px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                                    confirmResetAllLyrics
                                      ? "bg-danger/20 text-danger"
                                      : "bg-bg/55 text-muted ring-1 ring-border/45 hover:bg-danger/15 hover:text-danger"
                                  }`}
                                >
                                  <Trash size={14} weight="bold" />
                                  {confirmResetAllLyrics
                                    ? t("settings.podtverdit_sbros_vsekh")
                                    : t("settings.sbrosit_vse")}
                                </button>
                              </div>

                              {filteredOverriddenTracks.length === 0 ? (
                                <div className="py-3 text-center text-xs text-muted">
                                  {t("settings.nichego_ne_naydeno_po_zaprosu")}
                                  {trackLyricsFilter}»
                                </div>
                              ) : (
                                <div className="space-y-2.5">
                                  {filteredOverriddenTracks.map((item) => {
                                    const trackMeta = {
                                      id: item.trackId,
                                      title: item.title,
                                      artist: item.artist,
                                      coverUrl: item.coverUrl ?? null,
                                    };
                                    return (
                                      <div
                                        key={item.trackId}
                                        className="space-y-3 rounded-xl bg-bg/50 p-3.5 ring-1 ring-border/45"
                                      >
                                        <div className="flex items-center justify-between gap-3">
                                          <div className="flex min-w-0 items-center gap-3">
                                            <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-surface-2">
                                              {item.coverUrl ? (
                                                <img
                                                  src={item.coverUrl}
                                                  alt={item.title}
                                                  className="h-full w-full object-cover"
                                                  loading="lazy"
                                                />
                                              ) : (
                                                <div className="flex h-full w-full items-center justify-center text-subtle">
                                                  <Disc
                                                    size={18}
                                                    weight="duotone"
                                                  />
                                                </div>
                                              )}
                                            </div>
                                            <div className="min-w-0">
                                              <div className="truncate text-sm font-semibold text-fg">
                                                {item.title}
                                              </div>
                                              <div className="truncate text-xs text-muted">
                                                {item.artist ||
                                                  t("settings.neizvestnyy_ispolnitel")}
                                              </div>
                                            </div>
                                          </div>

                                          <button
                                            type="button"
                                            title={t("settings.sbrosit_nastroyki_dlya_treka")}
                                            onClick={() =>
                                              resetTrackLyricsOverride(
                                                item.trackId,
                                              )
                                            }
                                            className="flex min-h-[32px] shrink-0 items-center gap-1 rounded-lg bg-surface-2 px-2.5 py-1 text-xs font-semibold text-muted transition-colors hover:bg-danger/15 hover:text-danger focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                                          >
                                            <ArrowCounterClockwise
                                              size={13}
                                              weight="bold"
                                            />
                                            {t("settings.sbrosit")}
                                          </button>
                                        </div>

                                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/40 pt-2.5">
                                          <div className="flex flex-wrap items-center gap-1">
                                            <span className="mr-1 text-xs text-muted">
                                              {t("settings.sdvig")}
                                            </span>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setTrackLyricsOverride(
                                                  trackMeta,
                                                  {
                                                    offsetSec:
                                                      item.offsetSec - 0.5,
                                                  },
                                                )
                                              }
                                              className="rounded-lg bg-surface-2 px-2 py-1 font-mono text-xs font-semibold text-muted transition-colors hover:bg-hover hover:text-fg"
                                            >
                                              -0.5
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setTrackLyricsOverride(
                                                  trackMeta,
                                                  {
                                                    offsetSec:
                                                      item.offsetSec - 0.1,
                                                  },
                                                )
                                              }
                                              className="rounded-lg bg-surface-2 px-2 py-1 font-mono text-xs font-semibold text-muted transition-colors hover:bg-hover hover:text-fg"
                                            >
                                              -0.1
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setTrackLyricsOverride(
                                                  trackMeta,
                                                  { offsetSec: 0 },
                                                )
                                              }
                                              title={t("settings.sbrosit_sdvig_treka_v_0")}
                                              className={`min-w-[54px] rounded-lg px-2 py-1 font-mono text-xs font-bold tabular-nums transition-colors ${
                                                item.offsetSec !== 0
                                                  ? "bg-accent/20 text-accent"
                                                  : "bg-surface-2/60 text-fg/80 hover:bg-hover"
                                              }`}
                                            >
                                              {formatLyricsOffset(
                                                item.offsetSec,
                                              )}
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setTrackLyricsOverride(
                                                  trackMeta,
                                                  {
                                                    offsetSec:
                                                      item.offsetSec + 0.1,
                                                  },
                                                )
                                              }
                                              className="rounded-lg bg-surface-2 px-2 py-1 font-mono text-xs font-semibold text-muted transition-colors hover:bg-hover hover:text-fg"
                                            >
                                              +0.1
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setTrackLyricsOverride(
                                                  trackMeta,
                                                  {
                                                    offsetSec:
                                                      item.offsetSec + 0.5,
                                                  },
                                                )
                                              }
                                              className="rounded-lg bg-surface-2 px-2 py-1 font-mono text-xs font-semibold text-muted transition-colors hover:bg-hover hover:text-fg"
                                            >
                                              +0.5
                                            </button>
                                          </div>

                                          <div className="flex flex-wrap items-center gap-1">
                                            {TRACK_SYNC_MODE_LABELS.map(
                                              (opt) => (
                                                <button
                                                  key={opt.id}
                                                  type="button"
                                                  onClick={() =>
                                                    setTrackLyricsOverride(
                                                      trackMeta,
                                                      { syncMode: opt.id },
                                                    )
                                                  }
                                                  className={`rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                                                    item.syncMode === opt.id
                                                      ? "bg-accent/20 text-accent"
                                                      : "bg-surface-2 text-muted hover:bg-hover hover:text-fg"
                                                  }`}
                                                >
                                                  {opt.label}
                                                </button>
                                              ),
                                            )}
                                          </div>
                                        </div>

                                        <div className="flex flex-wrap items-center gap-1.5">
                                          <span className="text-xs text-muted">
                                            {t("settings.istochnik")}
                                          </span>
                                          {TRACK_PROVIDER_OPTIONS.map((opt) => (
                                            <button
                                              key={opt.id ?? "auto"}
                                              type="button"
                                              onClick={() =>
                                                setTrackLyricsOverride(
                                                  trackMeta,
                                                  { providerId: opt.id },
                                                )
                                              }
                                              className={`rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors ${
                                                item.providerId === opt.id
                                                  ? "bg-accent/20 text-accent"
                                                  : "bg-surface-2 text-muted hover:bg-hover hover:text-fg"
                                              }`}
                                            >
                                              {opt.label}
                                            </button>
                                          ))}
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  </SettingsGroup>
                </div>
              )}

              {/* 5. HOTKEYS (Desktop only) */}
              {(activeTab === "all" || activeTab === "hotkeys") &&
                !isMobile && (
                  <div
                    className={
                      activeTab === "all"
                        ? "border-t border-border/45 pt-10"
                        : ""
                    }
                  >
                    <GlobalHotkeysSection />
                  </div>
                )}

              {/* 6. SYSTEM (Desktop only) */}
              {(activeTab === "all" || activeTab === "system") &&
                !isMobile && (
                  <div
                    className={
                      activeTab === "all"
                        ? "border-t border-border/45 pt-10"
                        : ""
                    }
                  >
                    <DesktopSystemSettings highlightedId={highlightedId} />
                  </div>
                )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
