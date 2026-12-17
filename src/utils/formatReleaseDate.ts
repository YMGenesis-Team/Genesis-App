import { getIntlLocale } from "../i18n";

const dateFormatCache = new Map<string, Intl.DateTimeFormat>();

function getReleaseDateFormatter(locale: string): Intl.DateTimeFormat {
  let fmt = dateFormatCache.get(locale);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(locale, {
      day: "numeric",
      month: "long",
      year: "numeric",
    });
    dateFormatCache.set(locale, fmt);
  }
  return fmt;
}

export function formatReleaseDate(
  releaseDate?: string | null,
  year?: number | null,
): string | null {
  const raw = releaseDate?.trim();
  if (raw) {
    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime())) {
      const locale = getIntlLocale();
      const formatted = getReleaseDateFormatter(locale).format(parsed);
      return locale.startsWith("ru")
        ? formatted.replace(/\s*г\.?$/i, "").trim()
        : formatted.trim();
    }
  }
  return year ? String(year) : null;
}

export function releaseDateSortValue(
  releaseDate?: string | null,
  year?: number | null,
): number {
  const raw = releaseDate?.trim();
  if (raw) {
    const ms = Date.parse(raw);
    if (Number.isFinite(ms)) return ms;
  }
  if (year && Number.isFinite(year)) {
    return Date.UTC(year, 0, 1);
  }
  return 0;
}
