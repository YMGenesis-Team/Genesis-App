import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseAddonDeepLink } from "../src/utils/addonDeepLink.ts";

describe("parseAddonDeepLink", () => {
  it("parses OAuth callback deep links with path and query params", () => {
    const parsed = parseAddonDeepLink(
      "  ymgenesis://addon/genius/oauth?code=123&state=abc  ",
    );
    assert.deepEqual(parsed, {
      addonId: "genius",
      url: "ymgenesis://addon/genius/oauth?code=123&state=abc",
      path: "/oauth",
      params: { code: "123", state: "abc" },
    });
  });

  it("handles case-insensitive scheme and URL-encoded addon IDs", () => {
    const parsed = parseAddonDeepLink(
      "YMGENESIS://ADDON/my%20addon%2B1/auth/callback?token=a%2Bb%3Dc",
    );
    assert.deepEqual(parsed, {
      addonId: "my addon+1",
      url: "YMGENESIS://ADDON/my%20addon%2B1/auth/callback?token=a%2Bb%3Dc",
      path: "/auth/callback",
      params: { token: "a+b=c" },
    });
  });

  it("parses root addon paths with or without trailing slash", () => {
    assert.deepEqual(parseAddonDeepLink("ymgenesis://addon/genius"), {
      addonId: "genius",
      url: "ymgenesis://addon/genius",
      path: "/",
      params: {},
    });

    assert.deepEqual(parseAddonDeepLink("ymgenesis://addon/genius/"), {
      addonId: "genius",
      url: "ymgenesis://addon/genius/",
      path: "/",
      params: {},
    });
  });

  it("preserves question marks inside query parameter values", () => {
    const parsed = parseAddonDeepLink(
      "ymgenesis://addon/genius/cb?next=https://example.com/a?b=1&state=xyz",
    );
    assert.deepEqual(parsed, {
      addonId: "genius",
      url: "ymgenesis://addon/genius/cb?next=https://example.com/a?b=1&state=xyz",
      path: "/cb",
      params: {
        next: "https://example.com/a?b=1",
        state: "xyz",
      },
    });
  });

  it("strips #hash fragments from path and query", () => {
    assert.deepEqual(
      parseAddonDeepLink("ymgenesis://addon/genius/oauth#section"),
      {
        addonId: "genius",
        url: "ymgenesis://addon/genius/oauth#section",
        path: "/oauth",
        params: {},
      },
    );

    assert.deepEqual(
      parseAddonDeepLink(
        "ymgenesis://addon/genius/oauth?code=123#access_token=ignored",
      ),
      {
        addonId: "genius",
        url: "ymgenesis://addon/genius/oauth?code=123#access_token=ignored",
        path: "/oauth",
        params: { code: "123" },
      },
    );
  });

  it("rejects malformed percent-encoding, empty, dot, and dot-dot addon IDs", () => {
    const invalidAddonUrls = [
      "ymgenesis://addon/",
      "ymgenesis://addon//oauth",
      "ymgenesis://addon/%20/oauth",
      "ymgenesis://addon/.",
      "ymgenesis://addon/./oauth",
      "ymgenesis://addon/..",
      "ymgenesis://addon/../oauth",
      "ymgenesis://addon/%E0%A4%A/oauth",
      "ymgenesis://addon/genius%ZZ/oauth",
    ];
    for (const url of invalidAddonUrls) {
      assert.equal(parseAddonDeepLink(url), null, `expected null for ${url}`);
    }
  });

  it("returns null for non-addon ymgenesis URLs, https URLs, and invalid inputs", () => {
    const nonAddonInputs: unknown[] = [
      "",
      "   ",
      "ymgenesis://track/12345",
      "ymgenesis://album/9876",
      "ymgenesis://addon",
      "https://music.yandex.ru/album/1",
      "https://example.com/addon/genius/oauth?code=1",
      "addon/genius/oauth",
      null,
      undefined,
      42,
    ];
    for (const input of nonAddonInputs) {
      assert.equal(parseAddonDeepLink(input as string), null);
    }
  });

  it("handles query or hash immediately after addonId without trailing slash and normalizes extra slashes", () => {
    assert.deepEqual(
      parseAddonDeepLink("ymgenesis://addon/genius?code=123&state=abc"),
      {
        addonId: "genius",
        url: "ymgenesis://addon/genius?code=123&state=abc",
        path: "/",
        params: { code: "123", state: "abc" },
      },
    );

    assert.deepEqual(parseAddonDeepLink("ymgenesis://addon/genius#frag"), {
      addonId: "genius",
      url: "ymgenesis://addon/genius#frag",
      path: "/",
      params: {},
    });

    assert.deepEqual(
      parseAddonDeepLink("ymgenesis://addon/genius///oauth//cb/?x=1"),
      {
        addonId: "genius",
        url: "ymgenesis://addon/genius///oauth//cb/?x=1",
        path: "/oauth/cb",
        params: { x: "1" },
      },
    );
  });
});
