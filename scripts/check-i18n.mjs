#!/usr/bin/env node
/**
 * Validates i18n locale bundles (`ru.json` & `en.json`) and scans `src/`
 * for any remaining unlocalized Cyrillic strings.
 *
 * Usage:
 *   node scripts/check-i18n.mjs           # validates bundles + warns on leftover Cyrillic
 *   node scripts/check-i18n.mjs --strict  # also exits non-zero if leftover Cyrillic exists
 */

import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const ROOT = process.cwd();
const LOCALES_DIR = path.join(ROOT, "src", "i18n", "locales");
const RU_PATH = path.join(LOCALES_DIR, "ru.json");
const EN_PATH = path.join(LOCALES_DIR, "en.json");
const CYRILLIC_RE = /[А-Яа-яЁё]/;
const STRICT = process.argv.includes("--strict");

function flatten(obj, prefix = "", out = new Map()) {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      flatten(v, key, out);
    } else if (typeof v === "string") {
      out.set(key, v);
    }
  }
  return out;
}

function extractPlaceholders(str) {
  const matches = [];
  const re = /\{\{([^}]+)\}\}/g;
  let m;
  while ((m = re.exec(str)) !== null) {
    matches.push(m[1].trim());
  }
  return matches.sort();
}

function walkTsFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (
        entry.name === "node_modules" ||
        full.startsWith(path.join(ROOT, "src", "i18n"))
      ) {
        continue;
      }
      walkTsFiles(full, out);
    } else if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) {
      out.push(full);
    }
  }
  return out;
}

function isConsoleCall(node) {
  let cur = node.parent;
  while (cur) {
    if (ts.isCallExpression(cur)) {
      const expr = cur.expression;
      if (
        ts.isPropertyAccessExpression(expr) &&
        ts.isIdentifier(expr.expression) &&
        expr.expression.text === "console"
      ) {
        return true;
      }
    }
    cur = cur.parent;
  }
  return false;
}

function scanLeftoverCyrillic() {
  const files = walkTsFiles(path.join(ROOT, "src"));
  const findings = [];

  for (const file of files) {
    const content = fs.readFileSync(file, "utf8");
    const kind = file.endsWith(".tsx")
      ? ts.ScriptKind.TSX
      : ts.ScriptKind.TS;
    const sf = ts.createSourceFile(file, content, ts.ScriptTarget.Latest, true, kind);

    function visit(node) {
      if (ts.isJsxText(node)) {
        const text = node.text.replace(/\s+/g, " ").trim();
        if (CYRILLIC_RE.test(text)) {
          const pos = sf.getLineAndCharacterOfPosition(node.getStart(sf));
          findings.push({
            file: path.relative(ROOT, file).replace(/\\/g, "/"),
            line: pos.line + 1,
            kind: "JsxText",
            text,
          });
        }
      } else if (
        (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) &&
        CYRILLIC_RE.test(node.text) &&
        !isConsoleCall(node)
      ) {
        const pos = sf.getLineAndCharacterOfPosition(node.getStart(sf));
        findings.push({
          file: path.relative(ROOT, file).replace(/\\/g, "/"),
          line: pos.line + 1,
          kind: "Literal",
          text: node.text.replace(/\s+/g, " ").trim(),
        });
      } else if (ts.isTemplateExpression(node)) {
        const hasCyrillic =
          CYRILLIC_RE.test(node.head.text) ||
          node.templateSpans.some((sp) => CYRILLIC_RE.test(sp.literal.text));
        if (hasCyrillic && !isConsoleCall(node)) {
          const pos = sf.getLineAndCharacterOfPosition(node.getStart(sf));
          findings.push({
            file: path.relative(ROOT, file).replace(/\\/g, "/"),
            line: pos.line + 1,
            kind: "Template",
            text: node.getText(sf).replace(/\s+/g, " ").slice(0, 90),
          });
        }
      }
      ts.forEachChild(node, visit);
    }

    visit(sf);
  }
  return findings;
}

function main() {
  const ru = JSON.parse(fs.readFileSync(RU_PATH, "utf8"));
  const en = JSON.parse(fs.readFileSync(EN_PATH, "utf8"));
  const ruMap = flatten(ru);
  const enMap = flatten(en);

  let missingOrEmpty = 0;
  let placeholderMismatches = 0;

  for (const [key, ruVal] of ruMap.entries()) {
    // English does not use CLDR _few / _many plural forms
    if (key.endsWith("_few") || key.endsWith("_many")) {
      continue;
    }
    const enVal = enMap.get(key);
    if (typeof enVal !== "string" || enVal.trim().length === 0) {
      console.error(`MISSING/EMPTY EN: ${key} (ru: "${ruVal}")`);
      missingOrEmpty += 1;
      continue;
    }
    const ruPh = extractPlaceholders(ruVal);
    const enPh = extractPlaceholders(enVal);
    if (JSON.stringify(ruPh) !== JSON.stringify(enPh)) {
      console.error(
        `PLACEHOLDER MISMATCH: ${key} | ru=${JSON.stringify(ruPh)} vs en=${JSON.stringify(enPh)}`,
      );
      placeholderMismatches += 1;
    }
  }

  for (const key of enMap.keys()) {
    if (!ruMap.has(key)) {
      console.warn(`EXTRA EN KEY (not in ru.json): ${key}`);
    }
  }

  const leftovers = scanLeftoverCyrillic();
  console.log(
    `Checked ${ruMap.size} RU keys vs ${enMap.size} EN keys: missing/empty=${missingOrEmpty}, placeholder_mismatches=${placeholderMismatches}, leftover_cyrillic_in_src=${leftovers.length}`,
  );
  if (leftovers.length > 0 && leftovers.length <= 40) {
    for (const f of leftovers) {
      console.log(`  [${f.kind}] ${f.file}:${f.line} -> ${f.text}`);
    }
  }

  if (missingOrEmpty > 0 || placeholderMismatches > 0) {
    process.exit(1);
  }
  if (STRICT && leftovers.length > 0) {
    process.exit(1);
  }
}

main();
