export type BentoColumnId = "sidebar" | "main" | "drawer";
export type BentoPlayerPosition = "bottom" | "top";
export type BentoSidebarGroupId = "main" | "sections" | "pins" | "footer";

export interface BentoLayoutState {
  columnOrder: BentoColumnId[];
  playerPosition: BentoPlayerPosition;
  sidebarWidth: number;
  sidebarGroupOrder: BentoSidebarGroupId[];
}

export const BENTO_STORAGE_KEY = "genesis_bento_layout_v1";

export const DEFAULT_BENTO_COLUMNS: readonly BentoColumnId[] = [
  "sidebar",
  "main",
  "drawer",
];

export const DEFAULT_BENTO_SIDEBAR_GROUPS: readonly BentoSidebarGroupId[] = [
  "main",
  "sections",
  "pins",
  "footer",
];

export const MIN_BENTO_SIDEBAR_WIDTH = 180;
export const MAX_BENTO_SIDEBAR_WIDTH = 380;
export const DEFAULT_BENTO_SIDEBAR_WIDTH = 240;

export const DEFAULT_BENTO_LAYOUT: BentoLayoutState = {
  columnOrder: [...DEFAULT_BENTO_COLUMNS],
  playerPosition: "bottom",
  sidebarWidth: DEFAULT_BENTO_SIDEBAR_WIDTH,
  sidebarGroupOrder: [...DEFAULT_BENTO_SIDEBAR_GROUPS],
};

export function clampBentoSidebarWidth(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return DEFAULT_BENTO_SIDEBAR_WIDTH;
  return Math.round(
    Math.min(MAX_BENTO_SIDEBAR_WIDTH, Math.max(MIN_BENTO_SIDEBAR_WIDTH, n)),
  );
}

function normalizeOrder<T extends string>(
  raw: unknown,
  allowed: readonly T[],
): T[] {
  const validSet = new Set<string>(allowed);
  const out: T[] = [];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === "string" && validSet.has(item) && !out.includes(item as T)) {
        out.push(item as T);
      }
    }
  }
  for (const item of allowed) {
    if (!out.includes(item)) out.push(item);
  }
  return out;
}

export function normalizeBentoLayout(raw: unknown): BentoLayoutState {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {
      columnOrder: [...DEFAULT_BENTO_COLUMNS],
      playerPosition: "bottom",
      sidebarWidth: DEFAULT_BENTO_SIDEBAR_WIDTH,
      sidebarGroupOrder: [...DEFAULT_BENTO_SIDEBAR_GROUPS],
    };
  }
  const obj = raw as Record<string, unknown>;
  const playerPosition: BentoPlayerPosition =
    obj.playerPosition === "top" ? "top" : "bottom";
  return {
    columnOrder: normalizeOrder(obj.columnOrder, DEFAULT_BENTO_COLUMNS),
    playerPosition,
    sidebarWidth: clampBentoSidebarWidth(obj.sidebarWidth),
    sidebarGroupOrder: normalizeOrder(
      obj.sidebarGroupOrder,
      DEFAULT_BENTO_SIDEBAR_GROUPS,
    ),
  };
}

export function reorderBentoList<T extends string>(
  list: readonly T[],
  fromId: T,
  toId: T,
): T[] {
  if (fromId === toId) return [...list];
  const fromIdx = list.indexOf(fromId);
  const toIdx = list.indexOf(toId);
  if (fromIdx < 0 || toIdx < 0) return [...list];
  const next = [...list];
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  return next;
}

export function loadBentoLayout(): BentoLayoutState {
  if (typeof localStorage === "undefined") {
    return normalizeBentoLayout(null);
  }
  try {
    const raw = localStorage.getItem(BENTO_STORAGE_KEY);
    if (!raw) return normalizeBentoLayout(null);
    return normalizeBentoLayout(JSON.parse(raw));
  } catch {
    return normalizeBentoLayout(null);
  }
}

export function saveBentoLayout(state: BentoLayoutState): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(BENTO_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}
