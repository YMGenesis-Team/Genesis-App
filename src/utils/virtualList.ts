export interface VirtualRange {
  start: number;
  end: number;
}

export function computeVirtualRange(
  scrollTop: number,
  viewportHeight: number,
  itemCount: number,
  rowHeight: number,
  overscan = 8,
): VirtualRange {
  if (itemCount <= 0) {
    return { start: 0, end: 0 };
  }
  const safeRowH = Math.max(1, Number.isFinite(rowHeight) ? rowHeight : 1);
  const safeViewportH = Math.max(
    safeRowH,
    Number.isFinite(viewportHeight) && viewportHeight > 0 ? viewportHeight : 400,
  );
  const safeScrollTop = Math.max(0, Number.isFinite(scrollTop) ? scrollTop : 0);
  const safeOverscan = Math.max(0, Math.floor(Number.isFinite(overscan) ? overscan : 0));

  const rawStart = Math.floor(safeScrollTop / safeRowH) - safeOverscan;
  const start = Math.min(itemCount - 1, Math.max(0, rawStart));
  const visibleCount = Math.ceil(safeViewportH / safeRowH) + safeOverscan * 2;
  const end = Math.min(itemCount, start + visibleCount);

  return { start, end };
}
