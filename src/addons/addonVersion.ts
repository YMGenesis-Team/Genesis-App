interface ParsedAddonVersion {
  core: [number, number, number, number];
  prerelease: string[] | null;
}

function parseAddonVersion(raw: string): ParsedAddonVersion | null {
  const trimmed = raw.trim();
  const stripped = trimmed.replace(/^[vV]/, "");
  const noBuild = stripped.split("+")[0]?.trim() ?? "";
  if (!noBuild) return null;

  const dashIdx = noBuild.indexOf("-");
  const coreStr = (dashIdx === -1 ? noBuild : noBuild.slice(0, dashIdx)).trim();
  const preStr = dashIdx === -1 ? "" : noBuild.slice(dashIdx + 1).trim();
  if (!coreStr) return null;

  const parts = coreStr.split(".");
  if (parts.length < 2 || parts.length > 4) return null;

  const nums: [number, number, number, number] = [0, 0, 0, 0];
  for (let i = 0; i < parts.length; i++) {
    const seg = parts[i];
    if (!/^\d+$/.test(seg)) return null;
    const n = Number(seg);
    if (!Number.isSafeInteger(n) || n < 0) return null;
    nums[i] = n;
  }

  return {
    core: nums,
    prerelease: preStr ? preStr.split(".") : null,
  };
}

export function compareAddonVersions(a: string, b: string): number | null {
  const pa = parseAddonVersion(a);
  const pb = parseAddonVersion(b);
  if (!pa || !pb) return null;

  for (let i = 0; i < 4; i++) {
    if (pa.core[i] !== pb.core[i]) {
      return pa.core[i] < pb.core[i] ? -1 : 1;
    }
  }

  if (pa.prerelease === null && pb.prerelease === null) return 0;
  if (pa.prerelease === null) return 1;
  if (pb.prerelease === null) return -1;

  const len = Math.min(pa.prerelease.length, pb.prerelease.length);
  for (let i = 0; i < len; i++) {
    const ia = pa.prerelease[i];
    const ib = pb.prerelease[i];
    if (ia === ib) continue;

    const aIsNum = /^\d+$/.test(ia);
    const bIsNum = /^\d+$/.test(ib);
    if (aIsNum && bIsNum) {
      const na = Number(ia);
      const nb = Number(ib);
      if (na !== nb) return na < nb ? -1 : 1;
      continue;
    }
    if (aIsNum) return -1;
    if (bIsNum) return 1;
    return ia < ib ? -1 : 1;
  }

  if (pa.prerelease.length === pb.prerelease.length) return 0;
  return pa.prerelease.length < pb.prerelease.length ? -1 : 1;
}

export function isNewerAddonVersion(
  current: string,
  candidate: string,
): boolean {
  const cmp = compareAddonVersions(candidate, current);
  return cmp !== null && cmp > 0;
}
