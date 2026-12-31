import { DEFAULT_GENESIS_RELAY_URL } from "./jamClient.ts";

export interface LoginStatsReporterOptions {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
}

export interface LoginStatsMeta {
  displayName?: string | null;
  login?: string | null;
}

function normalizeMetaText(raw: string | null | undefined, maxLen = 120): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLen);
}

export function createLoginStatsReporter(opts?: LoginStatsReporterOptions) {
  const reportedUids = new Set<string>();
  const baseUrl = (opts?.baseUrl ?? DEFAULT_GENESIS_RELAY_URL).replace(/\/+$/, "");

  return function reportAccountLogin(
    rawUid: string | number | null | undefined,
    meta?: LoginStatsMeta,
  ): Promise<void> {
    if (rawUid === null || rawUid === undefined) {
      return Promise.resolve();
    }
    const uid = String(rawUid).trim();
    if (!uid || reportedUids.has(uid)) {
      return Promise.resolve();
    }

    const fetchFn = opts?.fetchImpl ?? (typeof fetch === "function" ? fetch : null);
    if (!fetchFn) {
      return Promise.resolve();
    }

    const payload: { uid: string; displayName?: string; login?: string } = { uid };
    const displayName = normalizeMetaText(meta?.displayName);
    const login = normalizeMetaText(meta?.login);
    if (displayName) payload.displayName = displayName;
    if (login) payload.login = login;

    reportedUids.add(uid);
    return fetchFn(`${baseUrl}/api/stats/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
      .then((res) => {
        if (!res.ok) {
          reportedUids.delete(uid);
        }
      })
      .catch(() => {
        reportedUids.delete(uid);
      });
  };
}

export const reportAccountLogin = createLoginStatsReporter();
