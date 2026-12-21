#!/usr/bin/env node
/**
 * Syncs local UI icons into `public/icons/` and maintains `public/icons/icons.json`.
 *
 * Modes:
 *   node scripts/sync-icons.mjs                    # Scan src/ and extract/download missing icons
 *   node scripts/sync-icons.mjs RocketLaunch:bold  # Download specific icon(s) into public/icons/
 *   node scripts/sync-icons.mjs --check            # Verify all paths in icons.json exist on disk
 *
 * Sources (in order):
 *   1. Local `node_modules/@phosphor-icons/react/dist/defs/{Name}.es.js` (if installed)
 *   2. GitHub raw `phosphor-icons/core` assets (for fetching new icons after removing the npm pkg)
 *
 * Existing user-customized entries in `public/icons/icons.json` (default, variants,
 * colorMode, scale, description) are preserved and never overwritten.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const SRC_DIR = path.join(ROOT, "src");
const PUBLIC_DIR = path.join(ROOT, "public");
const ICONS_DIR = path.join(PUBLIC_DIR, "icons");
const UI_DIR = path.join(ICONS_DIR, "ui");
const CUSTOM_DIR = path.join(ICONS_DIR, "custom");
const STATIONS_DIR = path.join(ICONS_DIR, "stations");
const MANIFEST_PATH = path.join(ICONS_DIR, "icons.json");
const PHOSPHOR_DEFS_DIR = path.join(
  ROOT,
  "node_modules",
  "@phosphor-icons",
  "react",
  "dist",
  "defs"
);

const ALL_WEIGHTS = ["regular", "bold", "fill", "duotone"];
const VALID_WEIGHTS = new Set(["thin", "light", "regular", "bold", "fill", "duotone"]);
const PHOSPHOR_RAW_BASE =
  "https://raw.githubusercontent.com/phosphor-icons/core/main/assets";

/**
 * Convert PascalCase icon name to Phosphor kebab-case file name.
 * e.g. ArrowCircleUp -> arrow-circle-up, QrCode -> qr-code
 */
function toKebabCase(name) {
  return name
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1-$2")
    .toLowerCase();
}

function walkTsFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkTsFiles(full, out);
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function toPosixRelative(filePath) {
  return path.relative(ROOT, filePath).split(path.sep).join("/");
}

/**
 * Check if an import specifier points to `@phosphor-icons/react` or `src/icons`.
 */
function isIconModuleImport(specifier, importerPath) {
  if (specifier === "@phosphor-icons/react") return true;
  if (!specifier.startsWith(".")) return false;
  const resolved = path.resolve(path.dirname(importerPath), specifier);
  const iconsBase = path.join(SRC_DIR, "icons");
  return (
    resolved === iconsBase ||
    resolved === path.join(iconsBase, "index") ||
    resolved === path.join(iconsBase, "index.tsx") ||
    resolved === path.join(iconsBase, "index.ts")
  );
}

const NON_ICON_EXPORTS = new Set([
  "AppIcon",
  "StationIcon",
  "ICON_MANIFEST",
  "resolveIconSpec",
  "resolveStationIconSpec",
  "normalizeIconUrl",
  "inferRenderMode",
  "createUiIcon",
]);

/**
 * Scan `src/` to collect used UI icon names, their source files, and used weights.
 */
function scanSourceIcons() {
  const files = walkTsFiles(SRC_DIR);
  const usage = new Map(); // name -> { files: Set<string>, weights: Set<string>, hasDynamic: boolean }

  for (const file of files) {
    // Skip files inside src/icons/ itself
    if (file.startsWith(path.join(SRC_DIR, "icons") + path.sep)) continue;

    const rel = toPosixRelative(file);
    const content = fs.readFileSync(file, "utf8");

    const importRegex =
      /import\s+(?!type\s)\{([^}]+)\}\s+from\s+["']([^"']+)["']/g;
    const localToCanonical = new Map();

    let match;
    while ((match = importRegex.exec(content)) !== null) {
      const spec = match[2];
      if (!isIconModuleImport(spec, file)) continue;

      const items = match[1].split(",");
      for (const rawItem of items) {
        const cleaned = rawItem.trim();
        if (!cleaned || cleaned.startsWith("type ")) continue;
        const asMatch = cleaned.match(/^(\w+)\s+as\s+(\w+)$/);
        const canonical = asMatch ? asMatch[1] : cleaned;
        const local = asMatch ? asMatch[2] : cleaned;
        if (NON_ICON_EXPORTS.has(canonical)) continue;
        if (!/^[A-Z]/.test(canonical)) continue;

        localToCanonical.set(local, canonical);
        if (!usage.has(canonical)) {
          usage.set(canonical, {
            files: new Set(),
            weights: new Set(),
            hasDynamic: false,
          });
        }
        usage.get(canonical).files.add(rel);
      }
    }

    // Detect weight usages in JSX for imported icons
    for (const [local, canonical] of localToCanonical.entries()) {
      const info = usage.get(canonical);
      const jsxRegex = new RegExp(`<${local}\\b([^>]*)>`, "g");
      let jsxMatch;
      let sawJsx = false;
      while ((jsxMatch = jsxRegex.exec(content)) !== null) {
        sawJsx = true;
        const attrs = jsxMatch[1];
        const litMatch = attrs.match(
          /\bweight\s*=\s*(?:"([^"]+)"|'([^']+)'|\{\s*["']([^"']+)["']\s*\})/
        );
        if (litMatch) {
          const w = litMatch[1] ?? litMatch[2] ?? litMatch[3];
          if (VALID_WEIGHTS.has(w)) info.weights.add(w);
        } else if (/\bweight\s*=/.test(attrs)) {
          info.hasDynamic = true;
        } else {
          // Default Phosphor weight is "regular"
          info.weights.add("regular");
        }
      }
      // If icon is passed by reference (e.g. ICON_MAP or SECTION_ICON_MAP), include all 4 weights
      if (!sawJsx) {
        info.hasDynamic = true;
      }
    }
  }

  return usage;
}

/**
 * Custom Genesis icons extracted into `public/icons/custom/`.
 */
function ensureCustomIcons() {
  fs.mkdirSync(CUSTOM_DIR, { recursive: true });
  fs.mkdirSync(STATIONS_DIR, { recursive: true });

  const gitkeep = path.join(STATIONS_DIR, ".gitkeep");
  if (!fs.existsSync(gitkeep)) {
    fs.writeFileSync(
      gitkeep,
      "# Put custom Wave station icon overrides here (e.g. genre-rock.png) and map them in ../icons.json under \"stations\".\n",
      "utf8"
    );
  }

  // 1. Wave icon (copy from public/GenesisWaveWhite.svg)
  const waveSrc = path.join(PUBLIC_DIR, "GenesisWaveWhite.svg");
  const waveDst = path.join(CUSTOM_DIR, "wave.svg");
  if (fs.existsSync(waveSrc) && !fs.existsSync(waveDst)) {
    fs.copyFileSync(waveSrc, waveDst);
  }

  // 2. Lyrics icons (extracted from src/components/GenesisIcons.tsx)
  const lyricsDefs = [
    { file: "lyrics-regular.svg", strokeWidth: 1.85, lineOpacity: 0.72 },
    { file: "lyrics-bold.svg", strokeWidth: 2.15, lineOpacity: 0.72 },
    { file: "lyrics-fill.svg", strokeWidth: 2.15, lineOpacity: 0.95 },
  ];
  for (const def of lyricsDefs) {
    const dst = path.join(CUSTOM_DIR, def.file);
    if (fs.existsSync(dst)) continue;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="${def.strokeWidth}" stroke-linecap="round" stroke-linejoin="round">
  <path d="M3.5 6.5 H11.5" />
  <path d="M7.5 6.5 V18" />
  <path d="M14.5 7.5 H20.5" opacity="${def.lineOpacity}" />
  <path d="M13.5 12.25 H20.5" opacity="${def.lineOpacity}" />
  <path d="M12 17 H18.5" opacity="${def.lineOpacity}" />
</svg>
`;
    fs.writeFileSync(dst, svg, "utf8");
  }

  // 3. Dynamic speaker icons (extracted from src/components/SpeakerIcon.tsx)
  const speakerDefs = [
    {
      file: "speaker-mute.svg",
      extra: `  <line x1="22" y1="9" x2="16" y2="15" />
  <line x1="16" y1="9" x2="22" y2="15" />`,
    },
    {
      file: "speaker-low.svg",
      extra: `  <path d="M14.5 9.5a3.5 3.5 0 0 1 0 5" />`,
    },
    {
      file: "speaker-mid.svg",
      extra: `  <path d="M14.5 9.5a3.5 3.5 0 0 1 0 5" />
  <path d="M17.2 7.2a6.8 6.8 0 0 1 0 9.6" />`,
    },
    {
      file: "speaker-high.svg",
      extra: `  <path d="M14.5 9.5a3.5 3.5 0 0 1 0 5" />
  <path d="M17.2 7.2a6.8 6.8 0 0 1 0 9.6" />
  <path d="M19.8 4.8a10.2 10.2 0 0 1 0 14.4" />`,
    },
  ];
  for (const def of speakerDefs) {
    const dst = path.join(CUSTOM_DIR, def.file);
    if (fs.existsSync(dst)) continue;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">
  <path d="M11 5L6 9H3v6h3l5 4V5z" />
${def.extra}
</svg>
`;
    fs.writeFileSync(dst, svg, "utf8");
  }
}

const CUSTOM_MANIFEST_DEFAULTS = {
  Wave: {
    default: "custom/wave.svg",
    colorMode: "auto",
    description: "Иконка «Моей волны» (Wave icon)",
    usedIn: ["src/components/GenesisIcons.tsx", "src/features/foryou/ForYouView.tsx"],
  },
  Lyrics: {
    default: "custom/lyrics-regular.svg",
    variants: {
      regular: "custom/lyrics-regular.svg",
      bold: "custom/lyrics-bold.svg",
      fill: "custom/lyrics-fill.svg",
    },
    colorMode: "auto",
    description: "Иконка текста песни (Lyrics icon: Т + 3 строки)",
    usedIn: ["src/components/GenesisIcons.tsx", "src/addons/icons.tsx"],
  },
  SpeakerMute: {
    default: "custom/speaker-mute.svg",
    colorMode: "auto",
    description: "Динамик: звук выключен (0%)",
    usedIn: ["src/components/SpeakerIcon.tsx"],
  },
  SpeakerLow: {
    default: "custom/speaker-low.svg",
    colorMode: "auto",
    description: "Динамик: тихая громкость (1–33%)",
    usedIn: ["src/components/SpeakerIcon.tsx"],
  },
  SpeakerMid: {
    default: "custom/speaker-mid.svg",
    colorMode: "auto",
    description: "Динамик: средняя громкость (34–66%)",
    usedIn: ["src/components/SpeakerIcon.tsx"],
  },
  SpeakerHigh: {
    default: "custom/speaker-high.svg",
    colorMode: "auto",
    description: "Динамик: высокая громкость (67–100%)",
    usedIn: ["src/components/SpeakerIcon.tsx"],
  },
};

const KNOWN_DESCRIPTIONS_RU = {
  Heart: "Лайк / избранный трек",
  HeartBreak: "Дизлайк / не нравится",
  Play: "Воспроизвести",
  PlayCircle: "Кнопка воспроизведения в круге",
  Pause: "Пауза",
  Stop: "Остановить",
  SkipBack: "Предыдущий трек",
  SkipForward: "Следующий трек",
  Shuffle: "Перемешивание",
  Repeat: "Повтор",
  RepeatOnce: "Повтор одного трека",
  SpeakerHigh: "Громкость (включена)",
  SpeakerSlash: "Без звука",
  MagnifyingGlass: "Поиск",
  GearSix: "Настройки",
  Compass: "Обзор / Для вас",
  MusicNotes: "Коллекция / музыка",
  MusicNote: "Трек / нота",
  Playlist: "Плейлист",
  BookmarkSimple: "Закладка / лайкнутые плейлисты",
  VinylRecord: "Альбом / винил",
  Star: "Избранное",
  DownloadSimple: "Скачать / офлайн",
  FolderSimple: "Локальные файлы / папка",
  ChartBar: "Статистика",
  Queue: "Очередь воспроизведения",
  X: "Закрыть",
  Check: "Подтвердить / выбрано",
  Plus: "Добавить",
  Minus: "Уменьшить / убрать",
  Trash: "Удалить",
  PencilSimple: "Редактировать",
  Copy: "Копировать",
  ShareNetwork: "Поделиться",
  PuzzlePiece: "Аддон / расширение",
  User: "Аккаунт / пользователь",
  SignIn: "Войти",
  SignOut: "Выйти",
};

function defaultDescription(name) {
  const spaced = name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2");
  return KNOWN_DESCRIPTIONS_RU[name]
    ? `${KNOWN_DESCRIPTIONS_RU[name]} (${spaced})`
    : spaced;
}

/**
 * Extract SVG string from `@phosphor-icons/react/dist/defs/{Name}.es.js`
 * using `react-dom/server` `renderToStaticMarkup`.
 */
let _renderToStaticMarkup = null;
let _createElement = null;
const _defsCache = new Map();

async function extractFromLocalPhosphor(name, weight) {
  const defPath = path.join(PHOSPHOR_DEFS_DIR, `${name}.es.js`);
  if (!fs.existsSync(defPath)) return null;

  if (!_renderToStaticMarkup) {
    const rds = await import("react-dom/server");
    const react = await import("react");
    _renderToStaticMarkup = rds.renderToStaticMarkup;
    _createElement = react.createElement;
  }

  let map = _defsCache.get(name);
  if (!map) {
    const mod = await import(pathToFileURL(defPath).href);
    map = mod.default;
    _defsCache.set(name, map);
  }

  const node = map?.get(weight);
  if (!node) return null;

  const inner = _renderToStaticMarkup(_createElement("svg", null, node));
  const innerClean = inner.replace(/^<svg>/, "").replace(/<\/svg>$/, "");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="currentColor">${innerClean}</svg>\n`;
}

async function downloadFromPhosphorCore(name, weight) {
  const kebab = toKebabCase(name);
  const suffix = weight === "regular" ? "" : `-${weight}`;
  const url = `${PHOSPHOR_RAW_BASE}/${weight}/${kebab}${suffix}.svg`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} downloading ${url}`);
  }
  const text = await res.text();
  if (!/<svg[\s>]/i.test(text)) {
    throw new Error(`Invalid SVG content from ${url}`);
  }
  return text.endsWith("\n") ? text : text + "\n";
}

async function ensurePhosphorSvg(name, weight) {
  const kebab = toKebabCase(name);
  const relPath = `ui/${weight}/${kebab}.svg`;
  const fullPath = path.join(ICONS_DIR, relPath);
  if (fs.existsSync(fullPath)) {
    return { relPath, created: false };
  }

  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  let svg = null;

  if (fs.existsSync(PHOSPHOR_DEFS_DIR)) {
    svg = await extractFromLocalPhosphor(name, weight);
  }
  if (!svg) {
    svg = await downloadFromPhosphorCore(name, weight);
  }

  fs.writeFileSync(fullPath, svg, "utf8");
  return { relPath, created: true };
}

function loadExistingManifest() {
  if (!fs.existsSync(MANIFEST_PATH)) {
    return {
      $schema:
        "Genesis Icon Manifest: paths are relative to public/icons/. Each entry can be a string path (for all weights) or an object { default, variants, colorMode, scale, description, usedIn }. colorMode: \"auto\" (.svg -> tint currentColor, .png/.webp/.jpg -> original colors) | \"tint\" | \"original\".",
      version: 1,
      ui: {},
      custom: {},
      stations: {
        _comment:
          "Optional local overrides for Yandex Music Wave station icons keyed by station id, e.g. \"genre:rock\": \"stations/genre-rock.png\". Unlisted stations are cached locally by the Rust backend.",
      },
    };
  }
  return JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
}

function collectEntryPaths(entry) {
  const paths = [];
  if (typeof entry === "string") {
    paths.push(entry);
    return paths;
  }
  if (!entry || typeof entry !== "object") return paths;
  if (typeof entry.default === "string") paths.push(entry.default);
  if (entry.variants && typeof entry.variants === "object") {
    for (const p of Object.values(entry.variants)) {
      if (typeof p === "string") paths.push(p);
    }
  }
  for (const w of VALID_WEIGHTS) {
    if (typeof entry[w] === "string") paths.push(entry[w]);
  }
  return paths;
}

function isExternalOrAbsolute(p) {
  return (
    p.startsWith("/") ||
    p.startsWith("http://") ||
    p.startsWith("https://") ||
    p.startsWith("data:") ||
    p.startsWith("blob:")
  );
}

function runCheck() {
  if (!fs.existsSync(MANIFEST_PATH)) {
    console.error(`Missing manifest: ${MANIFEST_PATH}`);
    process.exit(1);
  }
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
  const missing = [];
  let checked = 0;

  for (const sectionName of ["ui", "custom", "stations"]) {
    const section = manifest[sectionName];
    if (!section || typeof section !== "object") continue;
    for (const [key, entry] of Object.entries(section)) {
      if (key.startsWith("_")) continue;
      for (const rel of collectEntryPaths(entry)) {
        checked++;
        if (isExternalOrAbsolute(rel)) {
          if (rel.startsWith("/")) {
            const abs = path.join(PUBLIC_DIR, rel.slice(1));
            if (!fs.existsSync(abs)) {
              missing.push(`${sectionName}.${key} -> ${rel}`);
            }
          }
          continue;
        }
        const abs = path.join(ICONS_DIR, rel);
        if (!fs.existsSync(abs)) {
          missing.push(`${sectionName}.${key} -> ${rel}`);
        }
      }
    }
  }

  if (missing.length > 0) {
    console.error(`Found ${missing.length} missing icon file(s):`);
    for (const m of missing) console.error(`  - ${m}`);
    process.exit(1);
  }
  console.log(`icons:check OK — verified ${checked} icon path reference(s).`);
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--check")) {
    runCheck();
    return;
  }

  ensureCustomIcons();
  const manifest = loadExistingManifest();
  if (!manifest.ui) manifest.ui = {};
  if (!manifest.custom) manifest.custom = {};
  if (!manifest.stations) manifest.stations = {};

  // Merge custom defaults without overwriting user edits
  for (const [name, def] of Object.entries(CUSTOM_MANIFEST_DEFAULTS)) {
    if (!manifest.custom[name]) {
      manifest.custom[name] = def;
    }
  }

  const usage = scanSourceIcons();

  // Merge explicit CLI icon requests (e.g. `RocketLaunch:bold` or `RocketLaunch`)
  const cliArgs = args.filter((a) => !a.startsWith("-"));
  for (const arg of cliArgs) {
    const [rawName, rawWeight] = arg.split(":");
    const name = rawName?.trim();
    if (!name) continue;
    if (!usage.has(name)) {
      usage.set(name, { files: new Set(), weights: new Set(), hasDynamic: false });
    }
    const info = usage.get(name);
    if (rawWeight && VALID_WEIGHTS.has(rawWeight)) {
      info.weights.add(rawWeight);
    } else {
      info.hasDynamic = true;
    }
  }

  let createdCount = 0;
  let totalPairs = 0;

  const sortedNames = Array.from(usage.keys()).sort((a, b) => a.localeCompare(b));
  for (const name of sortedNames) {
    const info = usage.get(name);
    const neededWeights = new Set(info.weights);
    if (info.hasDynamic || neededWeights.size === 0) {
      for (const w of ALL_WEIGHTS) neededWeights.add(w);
    }

    const existing = manifest.ui[name];
    const isStringOverride = typeof existing === "string";

    const extractedVariants = {};
    for (const w of Array.from(neededWeights).sort()) {
      totalPairs++;
      const { relPath, created } = await ensurePhosphorSvg(name, w);
      if (created) createdCount++;
      extractedVariants[w] = relPath;
    }

    const usedInList = Array.from(info.files).sort();

    if (isStringOverride) {
      // Preserve user string override completely
      continue;
    }

    if (!existing) {
      const primary =
        extractedVariants.regular ??
        extractedVariants.bold ??
        extractedVariants.fill ??
        extractedVariants.duotone ??
        Object.values(extractedVariants)[0];
      manifest.ui[name] = {
        default: primary,
        variants: extractedVariants,
        colorMode: "auto",
        description: defaultDescription(name),
        usedIn: usedInList,
      };
    } else {
      // Preserve user-customized fields; only add newly discovered variant keys and refresh usedIn
      if (!existing.variants || typeof existing.variants !== "object") {
        existing.variants = {};
      }
      for (const [w, rel] of Object.entries(extractedVariants)) {
        if (!existing.variants[w] && typeof existing[w] !== "string") {
          existing.variants[w] = rel;
        }
      }
      if (!existing.default) {
        existing.default =
          existing.variants.regular ??
          existing.variants.bold ??
          Object.values(existing.variants)[0];
      }
      if (!existing.colorMode) existing.colorMode = "auto";
      if (!existing.description) existing.description = defaultDescription(name);
      if (usedInList.length > 0) existing.usedIn = usedInList;
    }
  }

  // Sort ui keys for clean git diffs
  const sortedUi = {};
  for (const key of Object.keys(manifest.ui).sort((a, b) => a.localeCompare(b))) {
    sortedUi[key] = manifest.ui[key];
  }
  manifest.ui = sortedUi;

  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + "\n", "utf8");
  console.log(
    `icons:sync OK — ${sortedNames.length} UI icons, ${totalPairs} weight files checked, ${createdCount} newly created. Manifest written to public/icons/icons.json`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
