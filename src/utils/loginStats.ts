import { DEFAULT_GENESIS_RELAY_URL } from "./jamClient.ts";

export interface LoginStatsReporterOptions {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
}

export function createLoginStatsReporter(opts?: LoginStatsReporterOptions) {
  const reportedUids = new Set<string>();
  const baseUrl = (opts?.baseUrl ?? DEFAULT_GENESIS_RELAY_URL).replace(/\/+$/, "");

  return function reportAccountLogin(
    rawUid: string | number | null | undefined,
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

    reportedUids.add(uid);
    return fetchFn(`${baseUrl}/api/stats/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ uid }),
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
