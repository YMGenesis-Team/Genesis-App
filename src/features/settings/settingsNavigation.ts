import type { ComponentType } from "react";
import type { TFunction } from "i18next";
import {
  CloudArrowUp,
  Desktop,
  GearSix,
  Keyboard,
  MusicNotes,
  Palette,
  PlayCircle,
  PuzzlePiece,
  SpeakerHigh,
  SquaresFour,
} from "../../icons";
import type { SettingsTabId } from "../../store/appStore";

export type SettingsSectionId =
  | "playback"
  | "appearance"
  | "player"
  | "lyrics"
  | "data"
  | "addons"
  | "widgets"
  | "hotkeys"
  | "system"
  | "app"
  | "developer";

export type SettingsSubpageId =
  | "smart-pause"
  | "np-focus"
  | "np-cover"
  | "np-buttons"
  | "lyrics-overrides"
  | "diagnostics";

export function normalizeLegacyTab(tab?: SettingsTabId): SettingsSectionId {
  switch (tab) {
    case "playback":
    case "audio":
      return "playback";
    case "appearance":
      return "appearance";
    case "player":
      return "player";
    case "lyrics":
      return "lyrics";
    case "data":
      return "data";
    case "hotkeys":
      return "hotkeys";
    case "system":
      return "system";
    case "app":
    case "optimization":
    case "general":
      return "app";
    case "addons":
      return "addons";
    case "developer":
      return "developer";
    case "all":
    default:
      return "playback";
  }
}

export interface SettingsNavItem {
  id: SettingsSectionId;
  label: string;
  group: "main" | "desktop" | "app";
  desktopOnly?: boolean;
  mobileOnly?: boolean;
  developerOnly?: boolean;
  disabled?: boolean;
  Icon: ComponentType<{
    size?: number;
    weight?: "regular" | "fill" | "duotone" | "bold";
    className?: string;
  }>;
}

export function getSettingsNavItems(t: TFunction): SettingsNavItem[] {
  return [
    {
      id: "playback",
      label: t("settings.nav_playback", { defaultValue: "Воспроизведение и звук" }),
      group: "main",
      Icon: SpeakerHigh,
    },
    {
      id: "appearance",
      label: t("settings.nav_appearance", { defaultValue: "Оформление" }),
      group: "main",
      Icon: Palette,
    },
    {
      id: "player",
      label: t("settings.nav_player", { defaultValue: "Плеер и «Сейчас играет»" }),
      group: "main",
      Icon: PlayCircle,
    },
    {
      id: "lyrics",
      label: t("settings.teksty_pesen"),
      group: "main",
      Icon: MusicNotes,
    },
    {
      id: "data",
      label: t("settings.nav_data", { defaultValue: "Синхронизация и данные" }),
      group: "main",
      Icon: CloudArrowUp,
    },
    {
      id: "addons",
      label: t("settings.nav_addons", { defaultValue: "Аддоны" }),
      group: "main",
      Icon: PuzzlePiece,
    },
    {
      id: "widgets",
      label: t("widgets.nav_title", { defaultValue: "Виджеты" }),
      group: "main",
      mobileOnly: true,
      Icon: SquaresFour,
    },
    {
      id: "hotkeys",
      label: t("settings.goryachie_klavishi"),
      group: "desktop",
      desktopOnly: true,
      Icon: Keyboard,
    },
    {
      id: "system",
      label: t("settings.sistema"),
      group: "desktop",
      desktopOnly: true,
      Icon: Desktop,
    },
    {
      id: "app",
      label: t("settings.prilozhenie"),
      group: "app",
      Icon: GearSix,
    },
    {
      id: "developer",
      label: t("settings.nav_developer", { defaultValue: "Для разработчиков" }),
      group: "app",
      developerOnly: true,
      Icon: GearSix,
    },
  ];
}

export interface SettingsSearchEntry {
  id: string;
  section: SettingsSectionId;
  subpage?: SettingsSubpageId;
  sectionLabel: string;
  title: string;
  description: string;
  keywords: string;
  desktopOnly?: boolean;
  mobileOnly?: boolean;
}

export function getSettingsSearchIndex(t: TFunction): SettingsSearchEntry[] {
  const secPlayback = t("settings.nav_playback", { defaultValue: "Воспроизведение и звук" });
  const secAppearance = t("settings.nav_appearance", { defaultValue: "Оформление" });
  const secPlayer = t("settings.nav_player", { defaultValue: "Плеер и «Сейчас играет»" });
  const secLyrics = t("settings.teksty_pesen");
  const secData = t("settings.nav_data", { defaultValue: "Синхронизация и данные" });
  const secAddons = t("settings.nav_addons", { defaultValue: "Аддоны" });
  const secHotkeys = t("settings.goryachie_klavishi");
  const secSystem = t("settings.sistema");
  const secApp = t("settings.prilozhenie");

  return [
    // Account (on hub / sidebar)
    {
      id: "setting-account",
      section: "playback",
      sectionLabel: t("settings.akkaunt"),
      title: t("settings.akkaunt_yandeks_id"),
      description: t("settings.vkhod_profil_status_plyus_i"),
      keywords: t("settings.akkaunt_vkhod_vykhod_yandeks_id"),
    },
    // Playback & Audio
    {
      id: "setting-quality",
      section: "playback",
      sectionLabel: secPlayback,
      title: t("settings.kachestvo_audiopotoka"),
      description: t("settings.avto_lossless_flac_ili_vysokoe"),
      keywords: t("settings.kachestvo_flac_lossless_mp3_aac"),
    },
    {
      id: "setting-startup",
      section: "playback",
      sectionLabel: secPlayback,
      title: t("settings.pri_zapuske_prilozheniya"),
      description: t("settings.vosstanovit_posledniy_trek_na_pauze"),
      keywords: t("settings.zapusk_start_avtovosproizvedenie_pauza_ses"),
    },
    {
      id: "setting-endless",
      section: "playback",
      sectionLabel: secPlayback,
      title: t("settings.beskonechnyy_potok"),
      description: t("settings.avtomaticheski_zapuskat_volnu_posle_zavers"),
      keywords: t("settings.beskonechnyy_potok_volna_pleylist_avtoprod"),
    },
    {
      id: "setting-skip-disliked",
      section: "playback",
      sectionLabel: secPlayback,
      title: t("settings.propuskat_treki_iz_ne_nravitsya"),
      description: t("settings.avtomaticheski_propuskat_dizlayknutye_trek"),
      keywords: t("settings.dizlayk_ne_nravitsya_propusk_trek"),
    },
    {
      id: "setting-offline-fallback",
      section: "playback",
      sectionLabel: secPlayback,
      title: t("settings.oflayn_zamena_pri_obryve_svyazi"),
      description: t("settings.esli_trek_ne_zagruzhaetsya_5_d3315"),
      keywords: t("settings.oflayn_internet_set_zaderzhka_taymaut"),
    },
    {
      id: "setting-smart-pause",
      section: "playback",
      subpage: "smart-pause",
      sectionLabel: secPlayback,
      title: t("settings.umnaya_pauza"),
      description: t("settings.umnaya_pauza_opisanie"),
      keywords: t("settings.umnaya_pauza_klyuchevye_slova"),
    },
    {
      id: "setting-crossfade",
      section: "playback",
      sectionLabel: secPlayback,
      title: t("settings.krossfeyd_mezhdu_trekami"),
      description: t("settings.plavnoe_zatukhanie_i_narastanie_gromkosti"),
      keywords: t("settings.krossfeyd_plavnyy_perekhod_zatukhanie"),
      desktopOnly: true,
    },
    {
      id: "setting-fckcensor",
      section: "playback",
      sectionLabel: secPlayback,
      title: t("settings.fckcensor_obkhod_tsenzury"),
      description: t("settings.podmena_zatsenzurennykh_i_nedostupnykh_tre"),
      keywords: t("settings.tsenzura_fckcensor_obkhod_originaly_baza"),
    },
    {
      id: "setting-volume-curve",
      section: "playback",
      sectionLabel: secPlayback,
      title: t("settings.logika_gromkosti"),
      description: t("settings.psikhoakusticheskaya_logarifmicheskaya_ili"),
      keywords: t("settings.gromkost_krivaya_logarifmicheskaya_lineyna"),
    },
    {
      id: "setting-equalizer",
      section: "playback",
      sectionLabel: secPlayback,
      title: t("settings.graficheskiy_ekvalayzer"),
      description: t("settings.10_polosnyy_ekvalayzer_i_zvukovye"),
      keywords: t("settings.ekvalayzer_eq_bas_chastoty_presety"),
      desktopOnly: true,
    },
    // Appearance
    {
      id: "setting-accent",
      section: "appearance",
      sectionLabel: secAppearance,
      title: t("settings.tsvet_aktsentov"),
      description: t("settings.dinamicheski_pod_tsvet_oblozhki_strogiy"),
      keywords: t("settings.tsvet_aktsent_tema_palitra_oblozhka"),
    },
    {
      id: "setting-accent-source",
      section: "appearance",
      sectionLabel: secAppearance,
      title: t("settings.metod_vybora_aktsenta"),
      description: t("settings.metod_vybora_aktsenta_opisanie"),
      keywords: t("settings.metod_vybora_aktsenta_klyuchevye_slova"),
    },
    {
      id: "setting-backdrop",
      section: "appearance",
      sectionLabel: secAppearance,
      title: t("settings.zhivoy_fon"),
      description: t("settings.sheyder_pod_oblozhku_gradient_plavayushcha"),
      keywords: t("settings.fon_sheyder_gradient_oblozhka_animatsiya"),
    },
    {
      id: "setting-backdrop-scope",
      section: "appearance",
      sectionLabel: secAppearance,
      title: t("settings.gde_pokazyvat_zhivoy_fon"),
      description: t("settings.sheyder_pod_oblozhku_gradient_plavayushcha"),
      keywords: t("settings.fon_oblast_volna_seychas_igraet"),
    },
    {
      id: "setting-backdrop-dim-on-pause",
      section: "appearance",
      sectionLabel: secAppearance,
      title: t("settings.zatemnyat_fon_pri_pauze", {
        defaultValue: "Затемнять фон при паузе",
      }),
      description: t("settings.zatemnyat_fon_pri_pauze_desc", {
        defaultValue:
          "Приглушать живой фон, когда музыка на паузе (отключите, чтобы фон всегда оставался ярким)",
      }),
      keywords: "фон затемнение пауза яркость dim pause backdrop",
    },
    {
      id: "setting-wave-style",
      section: "appearance",
      sectionLabel: secAppearance,
      title: t("settings.stil_moey_volny"),
      description: t("settings.3d_sfera_volny_audio_koltsa"),
      keywords: t("settings.volna_sfera_3d_koltsa_vizualizatsiya"),
    },
    {
      id: "setting-wave-title-invert",
      section: "appearance",
      sectionLabel: secAppearance,
      title: t("settings.inversiya_nadpisi_moya_volna"),
      description: t("settings.popikselnaya_inversiya_zagolovka_v_zavisim"),
      keywords: t("settings.inversiya_nadpis_moya_volna_zagolovok"),
    },
    {
      id: "setting-wide-layout",
      section: "appearance",
      sectionLabel: secAppearance,
      title: t("settings.shirokiy_rezhim"),
      description: t("settings.rastyagivaet_tablitsy_trekov_i_kartochki_c8773"),
      keywords: t("settings.shirokiy_ekran_shirina_tablitsy_kartochki"),
      desktopOnly: true,
    },
    {
      id: "setting-quick-access-dock",
      section: "appearance",
      sectionLabel: secAppearance,
      title: t("settings.panel_bystrogo_dostupa"),
      description: t("settings.pokazyvat_nizhnyuyu_lentu_bystryy_dostup"),
      keywords: t("settings.bystryy_dostup_lenta_glavnaya_panel"),
    },
    {
      id: "setting-highlight-new-releases",
      section: "appearance",
      sectionLabel: secAppearance,
      title: t("settings.vydelyat_novye_relizy_u_ispolniteley"),
      description: t("settings.pokazyvat_blok_novyy_reliz_vverkhu"),
      keywords: t("settings.novyy_reliz_artist_ispolnitel_vydelenie"),
    },
    {
      id: "setting-hide-tabs",
      section: "appearance",
      sectionLabel: secAppearance,
      title: t("settings.skryvat_nazvaniya_vkladok"),
      description: t("settings.kompaktnye_ikonki_bez_podpisey_na"),
      keywords: t("settings.vkladki_podpisi_ikonki_panel_navigatsiya"),
      mobileOnly: true,
    },
    {
      id: "setting-ui-scale",
      section: "appearance",
      sectionLabel: secAppearance,
      title: t("settings.masshtab_interfeysa"),
      description: t("settings.obshchiy_razmer_elementov_i_nastroyka"),
      keywords: t("settings.masshtab_razmer_shrift_interfeys_zum"),
    },
    // Player & Now Playing
    {
      id: "setting-player-style",
      section: "player",
      sectionLabel: secPlayer,
      title: t("settings.stil_nizhnego_pleera"),
      description: t("settings.klassicheskiy_s_polosoy_volnoy_ili"),
      keywords: t("settings.pleer_panel_nizhniy_stil_progress"),
      desktopOnly: true,
    },
    {
      id: "setting-player-fill-edge",
      section: "player",
      sectionLabel: secPlayer,
      title: t("settings.oblachnaya_dymka_u_kraya_progressa"),
      description: t("settings.protsedurnyy_tuman_u_pravogo_kraya"),
      keywords: t("settings.effekt_kray_polosa_progress_oblachnaya"),
    },
    {
      id: "setting-player-inset",
      section: "player",
      sectionLabel: secPlayer,
      title: t("settings.pleer_sprava_ot_bokovoy_paneli"),
      description: t("settings.perenosit_nizhnyuyu_panel_pleera_pravee"),
      keywords: t("settings.pleer_saydbar_bokovaya_panel_smestit"),
      desktopOnly: true,
    },
    {
      id: "setting-volume-display",
      section: "player",
      sectionLabel: secPlayer,
      title: t("settings.indikator_gromkosti"),
      description: t("settings.kak_pokazyvat_ikonku_i_protsent"),
      keywords: t("settings.gromkost_protsent_ikonka_polzunok_indikato"),
      desktopOnly: true,
    },
    {
      id: "setting-timeline-wave",
      section: "player",
      sectionLabel: secPlayer,
      title: t("settings.volna_na_taymlayne"),
      description: t("settings.vizualnaya_volna_na_polose_progressa"),
      keywords: t("settings.taymlayn_volna_progress_polosa"),
    },
    {
      id: "setting-timeline-accent",
      section: "player",
      sectionLabel: secPlayer,
      title: t("settings.aktsentnyy_tsvet_progressa_treka"),
      description: t("settings.okrashivaet_zapolnennuyu_chast_polosy_prog"),
      keywords: t("settings.progress_taymlayn_aktsent_tsvet_polosa"),
    },
    {
      id: "setting-np-artist-avatars",
      section: "player",
      sectionLabel: secPlayer,
      title: t("settings.seychas_igraet_avatarki_ispolniteley"),
      description: t("settings.pokazyvat_kruglye_foto_ispolniteley_sleva_c529a"),
      keywords: t("settings.seychas_igraet_avatarki_foto_ispolniteli"),
    },
    {
      id: "setting-np-focus-delay",
      section: "player",
      subpage: "np-focus",
      sectionLabel: secPlayer,
      title: t("settings.seychas_igraet_vremya_do_fokusirovki"),
      description: t("settings.cherez_skolko_sekund_bezdeystviya_skryvat_b9996"),
      keywords: t("settings.seychas_igraet_fokus_vremya_zaderzhka"),
    },
    {
      id: "setting-np-focus-button-only",
      section: "player",
      subpage: "np-focus",
      sectionLabel: secPlayer,
      title: t("settings.vykhod_iz_fokusa_tolko_knopkoy", {
        defaultValue: "Выходить из фокуса только по кнопке",
      }),
      description: t("settings.vykhod_iz_fokusa_tolko_knopkoy_desc", {
        defaultValue: "Отключает автоматический выход по клику, клавишам и жесту мыши",
      }),
      keywords: "фокус выход кнопка focus exit button",
    },
    {
      id: "setting-np-focus-gesture",
      section: "player",
      subpage: "np-focus",
      sectionLabel: secPlayer,
      title: t("settings.seychas_igraet_vykhod_iz_fokusa"),
      description: t("settings.vykhodit_li_iz_fokusirovki_pri"),
      keywords: t("settings.seychas_igraet_fokus_zhest_mysh"),
      desktopOnly: true,
    },
    {
      id: "setting-np-focus-mode",
      section: "player",
      subpage: "np-focus",
      sectionLabel: secPlayer,
      title: t("settings.vid_seychas_igraet_i_fokus", { defaultValue: "Вид и фокус" }),
      description: t("settings.standartnyy_ili_modern_desc", {
        defaultValue: "Стандартный или Модерн, чистый текст в фокусе",
      }),
      keywords: t("settings.seychas_igraet_fokus_standartnyy_chistyy"),
    },
    {
      id: "setting-np-controls-on-cover",
      section: "player",
      subpage: "np-focus",
      sectionLabel: secPlayer,
      title: t("settings.knopki_na_oblozhke", { defaultValue: "Кнопки управления на обложке" }),
      description: t("settings.knopki_na_oblozhke_desc", {
        defaultValue: "Переносить основной ряд (дизлайк / пред / пауза / след / лайк) на нижнюю часть обложки",
      }),
      keywords: "кнопки обложка управление стандартный controls cover",
    },
    {
      id: "setting-np-button-layout",
      section: "player",
      subpage: "np-buttons",
      sectionLabel: secPlayer,
      title: t("settings.raspolozhenie_knopok_np", { defaultValue: "Расположение кнопок" }),
      description: t("settings.raspolozhenie_knopok_np_desc", {
        defaultValue: "Конструктор кнопок «Сейчас играет»: верхняя панель, основной ряд, капсула и скрытые",
      }),
      keywords: "кнопки конструктор расположение порядок скрыть buttons layout",
    },
    {
      id: "setting-np-cover-effect",
      section: "player",
      subpage: "np-cover",
      sectionLabel: secPlayer,
      title: t("settings.seychas_igraet_effekt_oblozhki"),
      description: t("settings.standartnyy_dissolve_po_krayam_ili"),
      keywords: t("settings.seychas_igraet_oblozhka_effekt_dissolve"),
    },
    {
      id: "setting-np-cover-tilt",
      section: "player",
      subpage: "np-cover",
      sectionLabel: secPlayer,
      title: t("settings.naklon_ot_giroskopa"),
      description: t("settings.naklon_oblozhki_desc"),
      keywords: t("settings.naklon_oblozhki_keywords"),
      mobileOnly: true,
    },
    {
      id: "setting-hud-layout",
      section: "player",
      sectionLabel: secPlayer,
      title: t("settings.vneshniy_vid_uvedomleniy"),
      description: t("settings.po_tsentru_gorizontalno_ili_s"),
      keywords: t("settings.uvedomleniya_hud_otklik_vertikalno_gorizon"),
      desktopOnly: true,
    },
    {
      id: "setting-hud-monitor",
      section: "player",
      sectionLabel: secPlayer,
      title: t("settings.monitor_dlya_uvedomleniy"),
      description: t("settings.vybor_ekrana_na_kotorom_poyavlyayutsya"),
      keywords: t("settings.monitor_ekran_displey_uvedomleniya_hud"),
      desktopOnly: true,
    },
    // Lyrics
    {
      id: "setting-word-sync",
      section: "lyrics",
      sectionLabel: secLyrics,
      title: t("settings.predpochitat_poslovnuyu_sinkhronizatsiyu"),
      description: t("settings.iskat_karaoke_tekst_s_sinkhronizatsiey"),
      keywords: t("settings.tekst_karaoke_poslovnaya_sinkhronizatsiya"),
    },
    {
      id: "setting-sim-sync",
      section: "lyrics",
      sectionLabel: secLyrics,
      title: t("settings.imitatsiya_poslovnogo_karaoke"),
      description: t("settings.priblizitelnyy_raschyot_vremeni_slov_po"),
      keywords: t("settings.imitatsiya_karaoke_tekst_stroki_slova"),
    },
    {
      id: "setting-lyrics-offset",
      section: "lyrics",
      sectionLabel: secLyrics,
      title: t("settings.globalnyy_sdvig_subtitrov"),
      description: t("settings.offset_vremeni_teksta_dlya_vsekh"),
      keywords: t("settings.sdvig_offset_zaderzhka_subtitry_bluetooth"),
    },
    {
      id: "setting-lyrics-providers",
      section: "lyrics",
      sectionLabel: secLyrics,
      title: t("settings.prioritet_istochnikov_tekstov"),
      description: t("settings.poryadok_proverki_better_lyrics_lrcmux"),
      keywords: t("settings.istochniki_teksty_prioritet_better_lyrics"),
    },
    {
      id: "setting-lyrics-overrides",
      section: "lyrics",
      subpage: "lyrics-overrides",
      sectionLabel: secLyrics,
      title: t("settings.individualnye_nastroyki_subtitrov"),
      description: t("settings.treki_so_svoim_sdvigom_ili"),
      keywords: t("settings.individualnye_subtitry_treki_sbros_offset"),
    },
    // Data & Sync
    {
      id: "setting-ynison-startup",
      section: "data",
      sectionLabel: secData,
      title: t("settings.sinkhronizatsiya_pri_zapuske"),
      description: t("settings.avtomaticheskoe_podklyuchenie_k_aktivnomu"),
      keywords: t("settings.ynison_sinkhronizatsiya_zapusk_ustroystva"),
    },
    {
      id: "setting-sync-categories",
      section: "data",
      sectionLabel: secData,
      title: t("settings.sinkhronizatsiya_mezhdu_ustroystvami"),
      description: t("settings.vybor_kategoriy_dlya_obmena_po"),
      keywords: t("settings.sinkhronizatsiya_statistika_subtitry_tekst"),
    },
    {
      id: "setting-auto-download",
      section: "data",
      sectionLabel: secData,
      title: t("settings.avtosokhranenie_lyubimykh_trekov"),
      description: t("settings.avtomaticheski_skachivat_layknutye_treki_v"),
      keywords: t("settings.offlayn_kesh_layki_skachivat_avtosokhranen"),
    },
    {
      id: "setting-dislikes",
      section: "data",
      sectionLabel: secData,
      title: t("settings.ne_nravitsya"),
      description: t("settings.spisok_skrytykh_trekov_s_dizlaykom"),
      keywords: t("settings.dizlayki_ne_nravitsya_skrytye_treki"),
    },
    {
      id: "setting-backup",
      section: "data",
      sectionLabel: secData,
      title: t("settings.rezervnaya_kopiya_nastroek"),
      description: t("settings.avtosokhranenie_v_documents_genesis_i"),
      keywords: t("settings.rezervnaya_kopiya_bekap_eksport_import"),
    },
    // Addons
    {
      id: "setting-addons",
      section: "addons",
      sectionLabel: secAddons,
      title: t("addons.title", { defaultValue: "Аддоны" }),
      description: t("addons.subtitle", {
        defaultValue:
          "Установка, права доступа, логи и управление расширениями Genesis",
      }),
      keywords: "addons plugins extensions аддоны плагины расширения zip gaddon",
    },
    // Hotkeys (Desktop only)
    {
      id: "setting-hotkeys",
      section: "hotkeys",
      sectionLabel: secHotkeys,
      title: t("settings.globalnye_bindy"),
      description: t("settings.sochetaniya_klavish_dlya_gromkosti_trekov"),
      keywords: t("settings.bindy_goryachie_klavishi_khotkei_gromkost"),
      desktopOnly: true,
    },
    // System (Desktop only)
    {
      id: "setting-titlebar-mode",
      section: "system",
      sectionLabel: secSystem,
      title: t("settings.zagolovok_okna_taytlbar"),
      description: t("settings.pereklyuchenie_mezhdu_modifitsirovannym_za"),
      keywords: t("settings.taytlbar_zagolovok_okno_ramka_windows"),
      desktopOnly: true,
    },
    {
      id: "setting-titlebar-playback-info",
      section: "system",
      sectionLabel: secSystem,
      title: t("settings.istochnik_v_taytlbare", {
        defaultValue: "Источник воспроизведения в тайтлбаре",
      }),
      description: t("settings.istochnik_v_taytlbare_desc", {
        defaultValue: "Показывать источник воспроизведения слева в тайтлбаре",
      }),
      keywords: "тайтлбар источник волна плейлист titlebar source badge",
      desktopOnly: true,
    },
    {
      id: "setting-titlebar-version",
      section: "system",
      sectionLabel: secSystem,
      title: t("settings.versiya_v_taytlbare", {
        defaultValue: "Версия приложения в тайтлбаре",
      }),
      description: t("settings.versiya_v_taytlbare_desc", {
        defaultValue: "Показывать текущую версию приложения справа в тайтлбаре",
      }),
      keywords: "тайтлбар версия titlebar version",
      desktopOnly: true,
    },
    {
      id: "setting-remember-window-state",
      section: "system",
      sectionLabel: secSystem,
      title: t("settings.sohranyat_pozitsiyu_i_razmer_okna"),
      description: t("settings.sohranyat_pozitsiyu_i_razmer_okna_opisanie"),
      keywords: t("settings.sohranyat_pozitsiyu_i_razmer_okna_klyuchevye_slova"),
      desktopOnly: true,
    },
    {
      id: "setting-tray",
      section: "system",
      sectionLabel: secSystem,
      title: t("settings.svorachivat_v_trey_pri_zakrytii"),
      description: t("settings.zakrytie_okna_pryachet_ego_v"),
      keywords: t("settings.trey_zakrytie_okno_svernut"),
      desktopOnly: true,
    },
    {
      id: "setting-high-priority-bg",
      section: "system",
      sectionLabel: secSystem,
      title: t("settings.vysokiy_prioritet_v_fone"),
      description: t("settings.povyshennyy_prioritet_windows_i_otklyuchen"),
      keywords: t("settings.prioritet_fon_vtoroy_monitor_lagi"),
      desktopOnly: true,
    },
    {
      id: "setting-autostart",
      section: "system",
      sectionLabel: secSystem,
      title: t("settings.zapuskat_vmeste_s_windows"),
      description: t("settings.avtozapusk_i_start_svyornutym_v"),
      keywords: t("settings.avtozapusk_windows_start_trey"),
      desktopOnly: true,
    },
    {
      id: "setting-discord",
      section: "system",
      sectionLabel: secSystem,
      title: "Discord Rich Presence",
      description: t("settings.status_slushaet_v_discord_knopka"),
      keywords: t("settings.discord_rich_presence_status_profil"),
      desktopOnly: true,
    },
    // App & Performance
    {
      id: "setting-language",
      section: "app",
      sectionLabel: secApp,
      title: t("settings.yazyk_interfeysa"),
      description: t("settings.russkiy_angliyskiy_i_perevody_soobshchestv"),
      keywords: t("settings.yazyk_lokalizatsiya_perevod_english_russia"),
    },
    {
      id: "setting-opt-fps",
      section: "app",
      sectionLabel: secApp,
      title: t("settings.chastota_kadrov_animatsiy"),
      description: t("settings.upravlyaet_plavnostyu_polosy_progressa_3d"),
      keywords: t("settings.optimizatsiya_fps_chastota_kadrov_animatsi"),
    },
    {
      id: "setting-opt-quality",
      section: "app",
      sectionLabel: secApp,
      title: t("settings.kachestvo_rendera"),
      description: t("settings.masshtabiruet_razreshenie_webgl_fonov_voln"),
      keywords: t("settings.optimizatsiya_kachestvo_render_dpr_razresh"),
    },
    {
      id: "setting-opt-reduced-motion",
      section: "app",
      sectionLabel: secApp,
      title: t("settings.umenshenie_dvizheniya"),
      description: t("settings.uproshchaet_perekhody_interfeysa_otklyucha"),
      keywords: t("settings.optimizatsiya_dvizhenie_animatsiya_reduced"),
    },
    {
      id: "setting-auto-update",
      section: "app",
      sectionLabel: secApp,
      title: t("settings.avtomaticheskoe_obnovlenie"),
      description: t("settings.fonovaya_proverka_pri_zapuske_i"),
      keywords: t("settings.obnovlenie_avtoobnovlenie_versiya_github_s"),
    },
    {
      id: "setting-update-channel",
      section: "app",
      sectionLabel: secApp,
      title: t("settings.kanal_obnovleniy"),
      description: t("settings.kanal_obnovleniy_desc"),
      keywords: t("settings.kanal_obnovleniy_keywords"),
    },
    {
      id: "setting-diagnostics",
      section: "app",
      subpage: "diagnostics",
      sectionLabel: secApp,
      title: t("settings.o_prilozhenii_i_diagnostika"),
      description: t("settings.versiya_genesis_port_proksi_device"),
      keywords: t("settings.versiya_diagnostika_kesh_port_device"),
    },
  ];
}
