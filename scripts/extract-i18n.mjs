#!/usr/bin/env node
/**
 * Extracts Russian (Cyrillic) UI & backend strings from `src/` and `src-tauri/src/`
 * into i18next-compatible nested JSON locale files:
 *   - src/i18n/locales/ru.json (source locale)
 *   - src/i18n/locales/en.json (official EN template, preserving existing translations)
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const ROOT = process.cwd();
const LOCALES_DIR = path.join(ROOT, "src", "i18n", "locales");
const RU_PATH = path.join(LOCALES_DIR, "ru.json");
const EN_PATH = path.join(LOCALES_DIR, "en.json");
const CYRILLIC_RE = /[А-Яа-яЁё]/;

const TRANSLIT_MAP = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "yo", ж: "zh",
  з: "z", и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o",
  п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "kh", ц: "ts",
  ч: "ch", ш: "sh", щ: "shch", ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya",
};

function walkFiles(dir, exts, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (
        entry.name === "node_modules" ||
        entry.name === "target" ||
        entry.name === "gen" ||
        full.startsWith(path.join(ROOT, "src", "i18n"))
      ) {
        continue;
      }
      walkFiles(full, exts, out);
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      out.push(full);
    }
  }
  return out;
}

function getNamespace(filePath) {
  const rel = path.relative(ROOT, filePath).replace(/\\/g, "/");
  if (rel.startsWith("src-tauri/src/")) return "backend";
  if (rel.startsWith("crates/")) return "backend";
  if (rel.startsWith("src/features/")) {
    const parts = rel.split("/");
    return parts[2] || "features";
  }
  if (rel.startsWith("src/")) {
    const parts = rel.split("/");
    if (parts.length >= 3) return parts[1];
    return "common";
  }
  return "common";
}

function slugifyKey(text) {
  const lowered = text.toLowerCase();
  let latin = "";
  for (const ch of lowered) {
    if (TRANSLIT_MAP[ch] !== undefined) {
      latin += TRANSLIT_MAP[ch];
    } else if (/[a-z0-9]/.test(ch)) {
      latin += ch;
    } else {
      latin += " ";
    }
  }
  const words = latin.trim().split(/\s+/).filter(Boolean).slice(0, 5);
  const slug = words.join("_").slice(0, 42).replace(/^_+|_+$/g, "");
  return slug || "text";
}

function shortHash(text) {
  return crypto.createHash("sha1").update(text).digest("hex").slice(0, 5);
}

function isIgnoredCallContext(src, startIdx) {
  const lineStart = src.lastIndexOf("\n", startIdx - 1) + 1;
  const prefix = src.slice(lineStart, startIdx);
  return /(?:console\.\w+|tracing::\w+|println!|eprintln!|debug_assert!)\s*\(/.test(
    prefix,
  );
}

function unescapeString(raw) {
  return raw
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, "\r")
    .replace(/\\t/g, "\t")
    .replace(/\\"/g, '"')
    .replace(/\\'/g, "'")
    .replace(/\\\\/g, "\\");
}

function normalizeText(text) {
  return text.replace(/\s+/g, " ").trim();
}

function extractFromTsLike(src) {
  const results = [];
  const len = src.length;
  let i = 0;

  while (i < len) {
    const ch = src[i];
    const next = src[i + 1];

    // Line comment
    if (ch === "/" && next === "/") {
      const nl = src.indexOf("\n", i + 2);
      i = nl === -1 ? len : nl + 1;
      continue;
    }

    // Block comment
    if (ch === "/" && next === "*") {
      const end = src.indexOf("*/", i + 2);
      i = end === -1 ? len : end + 2;
      continue;
    }

    // JSX comment {/* ... */}
    if (ch === "{" && next === "/" && src[i + 2] === "*") {
      const end = src.indexOf("*/}", i + 3);
      i = end === -1 ? len : end + 3;
      continue;
    }

    // Quoted string literal ('...' or "...")
    if (ch === '"' || ch === "'") {
      const quote = ch;
      const start = i;
      i += 1;
      let raw = "";
      while (i < len) {
        if (src[i] === "\\") {
          raw += src.slice(i, i + 2);
          i += 2;
          continue;
        }
        if (src[i] === quote) {
          i += 1;
          break;
        }
        if (src[i] === "\n") {
          break;
        }
        raw += src[i];
        i += 1;
      }
      const val = normalizeText(unescapeString(raw));
      if (CYRILLIC_RE.test(val) && !isIgnoredCallContext(src, start)) {
        results.push(val);
      }
      continue;
    }

    // Template literal `...`
    if (ch === "`") {
      const start = i;
      i += 1;
      let combined = "";
      let exprCount = 0;
      while (i < len) {
        if (src[i] === "\\") {
          combined += src.slice(i, i + 2);
          i += 2;
          continue;
        }
        if (src[i] === "$" && src[i + 1] === "{") {
          i += 2;
          let depth = 1;
          while (i < len && depth > 0) {
            if (src[i] === "{") depth += 1;
            else if (src[i] === "}") depth -= 1;
            i += 1;
          }
          combined += `{{arg${exprCount}}}`;
          exprCount += 1;
          continue;
        }
        if (src[i] === "`") {
          i += 1;
          break;
        }
        combined += src[i];
        i += 1;
      }
      const val = normalizeText(unescapeString(combined));
      if (CYRILLIC_RE.test(val) && !isIgnoredCallContext(src, start)) {
        results.push(val);
      }
      continue;
    }

    // JSX text between '>' and '<'
    if (ch === ">" && src[i - 1] !== "=" && src[i - 1] !== "-") {
      let j = i + 1;
      let chunk = "";
      let valid = true;
      while (j < len) {
        const c = src[j];
        if (c === "<") break;
        if (c === "{" || c === "}") {
          valid = false;
          break;
        }
        chunk += c;
        j += 1;
      }
      if (valid && src[j] === "<") {
        const val = normalizeText(chunk);
        if (CYRILLIC_RE.test(val)) {
          results.push(val);
        }
        i = j;
        continue;
      }
    }

    i += 1;
  }

  return results;
}

function extractFromRust(src) {
  const results = [];
  const len = src.length;
  let i = 0;

  while (i < len) {
    const ch = src[i];
    const next = src[i + 1];

    // Line comment
    if (ch === "/" && next === "/") {
      const nl = src.indexOf("\n", i + 2);
      i = nl === -1 ? len : nl + 1;
      continue;
    }

    // Block comment
    if (ch === "/" && next === "*") {
      let depth = 1;
      i += 2;
      while (i < len && depth > 0) {
        if (src[i] === "/" && src[i + 1] === "*") {
          depth += 1;
          i += 2;
        } else if (src[i] === "*" && src[i + 1] === "/") {
          depth -= 1;
          i += 2;
        } else {
          i += 1;
        }
      }
      continue;
    }

    // Raw string r#"..."# or r"..."
    if (ch === "r" && (next === '"' || next === "#")) {
      let hashes = 0;
      let k = i + 1;
      while (src[k] === "#") {
        hashes += 1;
        k += 1;
      }
      if (src[k] === '"') {
        const start = i;
        i = k + 1;
        const closing = '"' + "#".repeat(hashes);
        const end = src.indexOf(closing, i);
        const raw = end === -1 ? src.slice(i) : src.slice(i, end);
        i = end === -1 ? len : end + closing.length;
        const val = normalizeText(raw);
        if (CYRILLIC_RE.test(val) && !isIgnoredCallContext(src, start)) {
          results.push(val);
        }
        continue;
      }
    }

    // Standard string "..."
    if (ch === '"' && src[i - 1] !== "'" && src[i - 1] !== "b") {
      const start = i;
      i += 1;
      let raw = "";
      while (i < len) {
        if (src[i] === "\\") {
          raw += src.slice(i, i + 2);
          i += 2;
          continue;
        }
        if (src[i] === '"') {
          i += 1;
          break;
        }
        raw += src[i];
        i += 1;
      }
      const val = normalizeText(unescapeString(raw));
      if (CYRILLIC_RE.test(val) && !isIgnoredCallContext(src, start)) {
        results.push(val);
      }
      continue;
    }

    i += 1;
  }

  return results;
}

function main() {
  const tsFiles = walkFiles(path.join(ROOT, "src"), [".ts", ".tsx"]);
  const rsFiles = walkFiles(path.join(ROOT, "src-tauri", "src"), [".rs"]);

  const nsStrings = new Map();
  let rawMatches = 0;

  for (const file of [...tsFiles, ...rsFiles]) {
    const content = fs.readFileSync(file, "utf8");
    const ns = getNamespace(file);
    const extracted = file.endsWith(".rs")
      ? extractFromRust(content)
      : extractFromTsLike(content);
    if (!nsStrings.has(ns)) nsStrings.set(ns, new Set());
    const set = nsStrings.get(ns);
    for (const s of extracted) {
      rawMatches += 1;
      set.add(s);
    }
  }

  let existingEn = {};
  if (fs.existsSync(EN_PATH)) {
    try {
      existingEn = JSON.parse(fs.readFileSync(EN_PATH, "utf8"));
    } catch {
      existingEn = {};
    }
  }

  const ruOut = {};
  const enOut = {};
  let uniqueCount = 0;

  for (const ns of Array.from(nsStrings.keys()).sort()) {
    const strings = Array.from(nsStrings.get(ns)).sort((a, b) =>
      a.localeCompare(b, "ru"),
    );
    if (strings.length === 0) continue;

    const usedKeys = new Set();
    const pairs = [];
    for (const text of strings) {
      let key = slugifyKey(text);
      if (usedKeys.has(key)) {
        key = `${key}_${shortHash(text)}`;
      }
      usedKeys.add(key);
      pairs.push([key, text]);
    }
    pairs.sort((a, b) => a[0].localeCompare(b[0]));

    ruOut[ns] = {};
    enOut[ns] = {};
    const prevNsEn =
      existingEn[ns] && typeof existingEn[ns] === "object" ? existingEn[ns] : {};

    for (const [key, text] of pairs) {
      ruOut[ns][key] = text;
      enOut[ns][key] = typeof prevNsEn[key] === "string" ? prevNsEn[key] : "";
      uniqueCount += 1;
    }
  }

  fs.mkdirSync(LOCALES_DIR, { recursive: true });
  fs.writeFileSync(RU_PATH, `${JSON.stringify(ruOut, null, 2)}\n`, "utf8");
  fs.writeFileSync(EN_PATH, `${JSON.stringify(enOut, null, 2)}\n`, "utf8");

  console.log(
    `Extracted ${uniqueCount} unique strings (${rawMatches} occurrences) across ${Object.keys(ruOut).length} namespaces.`,
  );
  console.log(`Written: ${path.relative(ROOT, RU_PATH)}`);
  console.log(`Written: ${path.relative(ROOT, EN_PATH)}`);
}

main();
