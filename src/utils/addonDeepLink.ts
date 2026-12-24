export interface ParsedAddonDeepLink {
  addonId: string;
  url: string;
  path: string;
  params: Record<string, string>;
}

const ADDON_DEEP_LINK_PREFIX = /^ymgenesis:\/\/addon\//i;

/**
 * Parses a `ymgenesis://addon/<addonId>/<path>?<query>` deep-link URL.
 * Returns `null` for non-addon URLs, empty/invalid URLs, or missing/malformed addon IDs.
 */
export function parseAddonDeepLink(url: string): ParsedAddonDeepLink | null {
  if (typeof url !== "string") return null;
  const trimmed = url.trim();
  if (!trimmed || !ADDON_DEEP_LINK_PREFIX.test(trimmed)) {
    return null;
  }

  try {
    const rest = trimmed.replace(ADDON_DEEP_LINK_PREFIX, "");
    const hashIdx = rest.indexOf("#");
    const withoutHash = hashIdx >= 0 ? rest.slice(0, hashIdx) : rest;
    const queryIdx = withoutHash.indexOf("?");
    const pathPart =
      queryIdx >= 0 ? withoutHash.slice(0, queryIdx) : withoutHash;
    const queryPart = queryIdx >= 0 ? withoutHash.slice(queryIdx + 1) : "";

    const rawSegments = pathPart.split("/");
    if (!rawSegments[0]) return null;

    const addonId = decodeURIComponent(rawSegments[0]).trim();
    if (!addonId || addonId === "." || addonId === "..") {
      return null;
    }

    const path = "/" + rawSegments.slice(1).filter(Boolean).join("/");
    const params: Record<string, string> = {};
    if (queryPart) {
      const sp = new URLSearchParams(queryPart);
      sp.forEach((value, key) => {
        params[key] = value;
      });
    }

    return {
      addonId,
      url: trimmed,
      path,
      params,
    };
  } catch {
    return null;
  }
}
