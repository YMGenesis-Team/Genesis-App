import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import type { LocalizedSystemLabels } from "../api/tauriApi";
import ru from "./locales/ru.json";

const SETTINGS_KEY = "genesis_settings_v1";

export const OFFICIAL_LOCALES = ["ru", "en"] as const;

const LOCALE_NATIVE_NAMES: Record<string, string> = {
  ru: "Русский",
  en: "English",
  uk: "Українська",
  be: "Беларуская",
  kk: "Қазақша",
  de: "Deutsch",
  fr: "Français",
  es: "Español",
  it: "Italiano",
  pt: "Português",
  pl: "Polski",
  tr: "Türkçe",
  ja: "日本語",
  ko: "한국어",
  zh: "中文",
};

const localeModules = import.meta.glob("./locales/*.json");
const loadedLocales = new Set<string>(["ru"]);

function extractLocaleCode(modulePath: string): string | null {
  const match = modulePath.match(/\/([^/]+)\.json$/);
  return match ? match[1] : null;
}

const discoveredLocaleCodes: string[] = Array.from(
  new Set([
    "ru",
    ...Object.keys(localeModules)
      .map(extractLocaleCode)
      .filter((c): c is string => Boolean(c)),
  ]),
);

export interface LocaleOption {
  code: string;
  label: string;
  official: boolean;
}

function getNativeLocaleName(code: string): string {
  if (LOCALE_NATIVE_NAMES[code]) {
    return LOCALE_NATIVE_NAMES[code];
  }
  try {
    if (typeof Intl !== "undefined" && typeof Intl.DisplayNames === "function") {
      const dn = new Intl.DisplayNames([code], { type: "language" });
      const resolved = dn.of(code);
      if (resolved) {
        return resolved.charAt(0).toUpperCase() + resolved.slice(1);
      }
    }
  } catch {
    // ignore unsupported locale code in DisplayNames
  }
  return code.toUpperCase();
}

export function listAvailableLocales(): LocaleOption[] {
  const officialSet = new Set<string>(OFFICIAL_LOCALES);
  const official = OFFICIAL_LOCALES.filter((c) =>
    discoveredLocaleCodes.includes(c),
  ).map((code) => ({
    code,
    label: getNativeLocaleName(code),
    official: true,
  }));

  const community = discoveredLocaleCodes
    .filter((c) => !officialSet.has(c))
    .sort((a, b) => a.localeCompare(b))
    .map((code) => ({
      code,
      label: getNativeLocaleName(code),
      official: false,
    }));

  return [...official, ...community];
}

export function resolveEffectiveLanguage(pref?: string | null): string {
  const trimmed = (pref ?? "auto").trim();
  if (trimmed && trimmed !== "auto" && discoveredLocaleCodes.includes(trimmed)) {
    return trimmed;
  }

  const navRaw =
    typeof navigator !== "undefined"
      ? (navigator.languages?.[0] || navigator.language || "ru").toLowerCase()
      : "ru";
  const base = navRaw.split(/[-_]/)[0];

  if (base === "ru" || base === "be" || base === "uk" || base === "kk") {
    return "ru";
  }
  if (discoveredLocaleCodes.includes(navRaw)) {
    return navRaw;
  }
  if (discoveredLocaleCodes.includes(base)) {
    return base;
  }
  return discoveredLocaleCodes.includes("en") ? "en" : "ru";
}

function readSavedLanguagePref(): string {
  try {
    if (typeof localStorage === "undefined") return "auto";
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return "auto";
    const parsed = JSON.parse(raw) as { language?: unknown };
    return typeof parsed.language === "string" && parsed.language.trim()
      ? parsed.language.trim()
      : "auto";
  } catch {
    return "auto";
  }
}

async function loadLocaleBundle(code: string): Promise<void> {
  if (loadedLocales.has(code)) return;
  const loader = localeModules[`./locales/${code}.json`];
  if (!loader) return;
  try {
    const mod = (await loader()) as { default?: Record<string, unknown> };
    const bundle = mod.default ?? (mod as unknown as Record<string, unknown>);
    i18n.addResourceBundle(code, "translation", bundle, true, true);
    loadedLocales.add(code);
  } catch (err) {
    console.warn(`Failed to load locale bundle "${code}":`, err);
  }
}

const initialPref = readSavedLanguagePref();
const initialResolved = resolveEffectiveLanguage(initialPref);

void i18n.use(initReactI18next).init({
  resources: {
    ru: { translation: ru },
  },
  lng: "ru",
  fallbackLng: ["en", "ru"],
  defaultNS: "translation",
  returnEmptyString: false,
  interpolation: {
    escapeValue: false,
  },
});

if (typeof document !== "undefined") {
  document.documentElement.lang = initialResolved;
}

if (initialResolved !== "ru") {
  void changeAppLanguage(initialPref);
}

export async function changeAppLanguage(pref?: string | null): Promise<string> {
  const effective = resolveEffectiveLanguage(pref);
  if (effective !== "ru" && effective !== "en") {
    await loadLocaleBundle("en");
  }
  await loadLocaleBundle(effective);
  await i18n.changeLanguage(effective);
  if (typeof document !== "undefined") {
    document.documentElement.lang = effective;
  }
  return effective;
}

export function getActiveLanguage(): string {
  return i18n.resolvedLanguage || i18n.language || "ru";
}

export function getIntlLocale(): string {
  const lang = getActiveLanguage();
  if (lang === "ru") return "ru-RU";
  if (lang === "en") return "en-US";
  return lang;
}

export function buildSystemLabels(): LocalizedSystemLabels {
  return {
    trayPlayPause: i18n.t("backend.pauza_igrat", {
      defaultValue: "Пауза / Играть",
    }),
    trayNext: i18n.t("backend.sleduyushchiy_trek", {
      defaultValue: "Следующий трек",
    }),
    trayPrev: i18n.t("backend.predydushchiy_trek", {
      defaultValue: "Предыдущий трек",
    }),
    trayLike: i18n.t("backend.mne_nravitsya", {
      defaultValue: "Мне нравится",
    }),
    trayShow: i18n.t("backend.otkryt_genesis", {
      defaultValue: "Открыть Genesis",
    }),
    trayQuit: i18n.t("backend.vykhod", { defaultValue: "Выход" }),
    thumbDislike: i18n.t("backend.ne_nravitsya", {
      defaultValue: "Не нравится",
    }),
    thumbUndislike: i18n.t("backend.ubrat_dizlayk", {
      defaultValue: "Убрать дизлайк",
    }),
    thumbPrev: i18n.t("backend.predydushchiy_trek", {
      defaultValue: "Предыдущий трек",
    }),
    thumbPlay: i18n.t("backend.vosproizvesti", {
      defaultValue: "Воспроизвести",
    }),
    thumbPause: i18n.t("backend.pauza", { defaultValue: "Пауза" }),
    thumbNext: i18n.t("backend.sleduyushchiy_trek", {
      defaultValue: "Следующий трек",
    }),
    thumbLike: i18n.t("backend.mne_nravitsya", {
      defaultValue: "Мне нравится",
    }),
    thumbUnlike: i18n.t("backend.ubrat_iz_lyubimykh", {
      defaultValue: "Убрать из любимых",
    }),
  };
}

export default i18n;
