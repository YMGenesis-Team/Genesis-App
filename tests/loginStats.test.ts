import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createLoginStatsReporter } from "../src/utils/loginStats.ts";

describe("loginStats reporter", () => {
  it("sends POST /api/stats/login with { uid } when metadata is omitted", async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const report = createLoginStatsReporter({
      baseUrl: "https://example.workers.dev/",
      fetchImpl: (async (url: string | URL | Request, init?: RequestInit) => {
        calls.push({ url: String(url), init });
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }) as typeof fetch,
    });

    await report(123456789);

    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "https://example.workers.dev/api/stats/login");
    assert.equal(calls[0].init?.method, "POST");
    assert.deepEqual(calls[0].init?.headers, {
      "Content-Type": "application/json",
    });
    assert.equal(calls[0].init?.body, '{"uid":"123456789"}');
  });

  it("includes trimmed displayName and login and omits empty metadata fields", async () => {
    const bodies: string[] = [];
    const report = createLoginStatsReporter({
      baseUrl: "https://example.workers.dev",
      fetchImpl: (async (_url: string | URL | Request, init?: RequestInit) => {
        bodies.push(String(init?.body ?? ""));
        return new Response("{}", { status: 200 });
      }) as typeof fetch,
    });

    await report("101", { displayName: "  Алексей  ", login: "  alexey  " });
    await report("102", { displayName: "   ", login: null });

    assert.deepEqual(bodies, [
      '{"uid":"101","displayName":"Алексей","login":"alexey"}',
      '{"uid":"102"}',
    ]);
  });

  it("deduplicates repeated reports for the same UID within a session", async () => {
    let count = 0;
    const report = createLoginStatsReporter({
      baseUrl: "https://example.workers.dev",
      fetchImpl: (async () => {
        count += 1;
        return new Response("{}", { status: 200 });
      }) as typeof fetch,
    });

    await report("42");
    await report("42");
    await report("  42  ");
    await report("99");

    assert.equal(count, 2);
  });

  it("retries after network or HTTP failure and ignores empty values", async () => {
    let attempt = 0;
    const report = createLoginStatsReporter({
      baseUrl: "https://example.workers.dev",
      fetchImpl: (async () => {
        attempt += 1;
        if (attempt === 1) {
          throw new Error("offline");
        }
        if (attempt === 2) {
          return new Response("{}", { status: 500 });
        }
        return new Response("{}", { status: 200 });
      }) as typeof fetch,
    });

    await report(null);
    await report(undefined);
    await report("   ");
    assert.equal(attempt, 0);

    await report("777");
    await report("777");
    await report("777");
    await report("777");
    assert.equal(attempt, 3);
  });
});
