import { domainMatchesPattern } from "./permissions";
import type { AddonPermission } from "./types";

const ALLOWED_IMAGE_HOSTS = [
  "avatars.yandex.net",
  "avatars.mds.yandex.net",
  "music-avatars.music.yandex.net",
  "*.music.yandex.net",
  "avatars.yandex.ru",
];

function isAllowedCssUrl(
  rawUrl: string,
  allowAnyNet: boolean,
  approvedDomains: string[],
): boolean {
  const trimmed = rawUrl.trim().replace(/^['"]|['"]$/g, "");
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  if (lower.startsWith("data:") || lower.startsWith("blob:")) {
    return !lower.startsWith("data:text/html");
  }
  if (lower.startsWith("javascript:") || lower.startsWith("vbscript:")) {
    return false;
  }
  if (!lower.startsWith("https://") && !lower.startsWith("http://")) {
    return false;
  }
  if (allowAnyNet) return true;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    if (ALLOWED_IMAGE_HOSTS.some((pat) => domainMatchesPattern(host, pat))) return true;
    return approvedDomains.some((pat) => domainMatchesPattern(host, pat));
  } catch {
    return false;
  }
}

export function sanitizeAddonCss(
  css: string,
  approvedPermissions: AddonPermission[],
  approvedDomains: string[],
): string {
  const allowAny = approvedPermissions.includes("network.any");

  let out = css;
  // Remove @import rules (including multi-line or url())
  out = out.replace(/@import\s+[^;]+;/gi, "/* blocked @import */");
  // Remove legacy IE script-execution CSS hacks
  out = out.replace(/expression\s*\([^)]*\)/gi, "none");
  out = out.replace(/-moz-binding\s*:[^;]+;?/gi, "");
  out = out.replace(/behavior\s*:[^;]+;?/gi, "");

  // Filter url(...) values
  out = out.replace(/url\(\s*([^)]+)\s*\)/gi, (_full, inner: string) => {
    if (isAllowedCssUrl(inner, allowAny, approvedDomains)) {
      return `url(${inner.trim()})`;
    }
    return "url()";
  });

  return out;
}
