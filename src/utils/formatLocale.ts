import { getIntlLocale } from "../i18n";

const numberFormatCache = new Map<string, Intl.NumberFormat>();
const compactFormatCache = new Map<string, Intl.NumberFormat>();

export function formatNumber(value: number): string {
  const locale = getIntlLocale();
  let fmt = numberFormatCache.get(locale);
  if (!fmt) {
    fmt = new Intl.NumberFormat(locale);
    numberFormatCache.set(locale, fmt);
  }
  return fmt.format(value);
}

export function formatCompactNumber(value: number): string {
  const locale = getIntlLocale();
  let fmt = compactFormatCache.get(locale);
  if (!fmt) {
    fmt = new Intl.NumberFormat(locale, {
      notation: "compact",
      maximumFractionDigits: 1,
    });
    compactFormatCache.set(locale, fmt);
  }
  return fmt.format(value);
}

export function formatLocaleDate(
  date: Date | number,
  options: Intl.DateTimeFormatOptions,
): string {
  return new Intl.DateTimeFormat(getIntlLocale(), options).format(date);
}

export function formatLocaleTime(
  date: Date | number,
  options: Intl.DateTimeFormatOptions,
): string {
  return new Intl.DateTimeFormat(getIntlLocale(), options).format(date);
}
