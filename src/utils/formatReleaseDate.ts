const RU_DATE_FORMAT = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "long",
  year: "numeric",
});

export function formatReleaseDate(
  releaseDate?: string | null,
  year?: number | null,
): string | null {
  const raw = releaseDate?.trim();
  if (raw) {
    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime())) {
      return RU_DATE_FORMAT.format(parsed).replace(/\s*г\.?$/i, "").trim();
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
