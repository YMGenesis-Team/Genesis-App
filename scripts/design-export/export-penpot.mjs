import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { buildDomToSvgExpression } from "./domToSvg.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../..");
const OUT_DIR = path.join(ROOT, "design", "penpot");
const PORT = 5199;
const BASE_URL = `http://127.0.0.1:${PORT}`;

const DESKTOP_SIZE = { width: 1440, height: 900 };
const MOBILE_SIZE = { width: 390, height: 844 };

const SAMPLE_PLAYLIST = {
  uid: 42081933,
  kind: 101,
  title: "Ночной код",
  description: "Электроника и фокус-биты для глубокой работы после полуночи.",
  trackCount: 48,
  likesCount: 124,
  coverUrl: null,
};

const DESKTOP_PAGES = [
  { file: "01-wave.svg", label: "Моя волна", route: { view: "wave" } },
  { file: "02-foryou.svg", label: "Для вас", route: { view: "foryou" } },
  { file: "03-foryou-section.svg", label: "Для вас — Новинки", route: { view: "foryouSection", section: "newReleases" } },
  { file: "04-in-style.svg", label: "В стиле артиста", route: { view: "inStyle", artistId: "1001", artistName: "КИНОПЛЁНКА" } },
  { file: "05-collection.svg", label: "Коллекция", route: { view: "collection" } },
  { file: "06-playlists.svg", label: "Плейлисты", route: { view: "playlists" } },
  { file: "07-collection-playlists.svg", label: "Плейлисты коллекции", route: { view: "collectionPlaylists" } },
  { file: "08-likes.svg", label: "Мне нравится", route: { view: "likes" } },
  { file: "09-favorites.svg", label: "Избранное", route: { view: "favorites" } },
  { file: "10-dislikes.svg", label: "Не нравится", route: { view: "dislikes" } },
  { file: "11-liked-albums.svg", label: "Любимые альбомы", route: { view: "likedAlbums" } },
  { file: "12-offline.svg", label: "Офлайн-треки", route: { view: "offline" } },
  { file: "13-local.svg", label: "Локальные файлы", route: { view: "local" } },
  { file: "14-playlist-detail.svg", label: "Плейлист (детали)", route: { view: "playlist", playlist: SAMPLE_PLAYLIST } },
  { file: "15-album-detail.svg", label: "Альбом (детали)", route: { view: "album", albumId: 2001 } },
  { file: "16-artist-detail.svg", label: "Артист (профиль)", route: { view: "artist", artistId: "1001" } },
  { file: "17-artist-tracks.svg", label: "Все треки артиста", route: { view: "artistTracks", artistId: "1001", artistName: "КИНОПЛЁНКА" } },
  { file: "18-artist-albums.svg", label: "Альбомы артиста", route: { view: "artistAlbums", artistId: "1001", artistName: "КИНОПЛЁНКА", kind: "albums" } },
  { file: "19-similar-artists.svg", label: "Похожие артисты", route: { view: "similarArtists", artistId: "1001", artistName: "КИНОПЛЁНКА" } },
  { file: "20-search.svg", label: "Поиск", route: { view: "search", query: "Ночной" } },
  { file: "21-stats.svg", label: "Статистика", route: { view: "stats" } },
  { file: "22-settings-playback.svg", label: "Настройки — Звук", route: { view: "settings", tab: "playback" } },
  { file: "23-settings-appearance.svg", label: "Настройки — Оформление", route: { view: "settings", tab: "appearance" } },
  { file: "24-settings-player.svg", label: "Настройки — Плеер", route: { view: "settings", tab: "player" } },
  { file: "25-settings-lyrics.svg", label: "Настройки — Тексты", route: { view: "settings", tab: "lyrics" } },
  { file: "26-settings-data.svg", label: "Настройки — Данные", route: { view: "settings", tab: "data" } },
  { file: "27-settings-addons.svg", label: "Настройки — Аддоны", route: { view: "settings", tab: "addons" } },
  { file: "28-settings-hotkeys.svg", label: "Настройки — Хоткеи", route: { view: "settings", tab: "hotkeys" } },
  { file: "29-settings-system.svg", label: "Настройки — Система", route: { view: "settings", tab: "system" } },
  { file: "30-settings-app.svg", label: "Настройки — Приложение", route: { view: "settings", tab: "app" } },
  { file: "31-addon-page.svg", label: "Страница аддона", route: { view: "addon", addonId: "genesis-visualizer-pro", pageId: "dashboard" } },
];

const DESKTOP_OVERLAYS = [
  { file: "01-now-playing.svg", label: "Сейчас играет", overlay: "now-playing" },
  { file: "02-now-playing-lyrics.svg", label: "Сейчас играет — Текст", overlay: "now-playing-lyrics" },
  { file: "03-now-playing-queue.svg", label: "Сейчас играет — Очередь", overlay: "now-playing-queue" },
  { file: "04-drawer-queue.svg", label: "Панель — Очередь", overlay: "drawer-queue" },
  { file: "05-drawer-lyrics.svg", label: "Панель — Текст", overlay: "drawer-lyrics" },
  { file: "06-devices.svg", label: "Устройства (Ynison)", overlay: "devices" },
  { file: "07-equalizer.svg", label: "Эквалайзер", overlay: "equalizer" },
  { file: "08-wave-settings.svg", label: "Настройки Волны", overlay: "wave-settings" },
  { file: "09-auth-modal.svg", label: "Вход в аккаунт", overlay: "auth" },
  { file: "10-whats-new.svg", label: "Что нового", overlay: "whats-new" },
  { file: "11-track-context-menu.svg", label: "Контекстное меню трека", overlay: "track-context-menu" },
  { file: "12-stats-sync-dialog.svg", label: "Синхронизация статистики", overlay: "stats-sync" },
];

const MOBILE_PAGES = [
  { file: "01-wave.svg", label: "Моя волна", route: { view: "wave" } },
  { file: "02-foryou.svg", label: "Для вас", route: { view: "foryou" } },
  { file: "03-foryou-section.svg", label: "Для вас — Новинки", route: { view: "foryouSection", section: "newReleases" } },
  { file: "04-in-style.svg", label: "В стиле артиста", route: { view: "inStyle", artistId: "1001", artistName: "КИНОПЛЁНКА" } },
  { file: "05-playlists.svg", label: "Коллекция", route: { view: "playlists" } },
  { file: "06-collection-playlists.svg", label: "Плейлисты коллекции", route: { view: "collectionPlaylists" } },
  { file: "07-likes.svg", label: "Мне нравится", route: { view: "likes" } },
  { file: "08-favorites.svg", label: "Избранное", route: { view: "favorites" } },
  { file: "09-dislikes.svg", label: "Не нравится", route: { view: "dislikes" } },
  { file: "10-liked-albums.svg", label: "Любимые альбомы", route: { view: "likedAlbums" } },
  { file: "11-offline.svg", label: "Офлайн-треки", route: { view: "offline" } },
  { file: "12-local.svg", label: "Локальные файлы", route: { view: "local" } },
  { file: "13-playlist-detail.svg", label: "Плейлист (детали)", route: { view: "playlist", playlist: SAMPLE_PLAYLIST } },
  { file: "14-album-detail.svg", label: "Альбом (детали)", route: { view: "album", albumId: 2001 } },
  { file: "15-artist-detail.svg", label: "Артист (профиль)", route: { view: "artist", artistId: "1001" } },
  { file: "16-artist-tracks.svg", label: "Все треки артиста", route: { view: "artistTracks", artistId: "1001", artistName: "КИНОПЛЁНКА" } },
  { file: "17-artist-albums.svg", label: "Альбомы артиста", route: { view: "artistAlbums", artistId: "1001", artistName: "КИНОПЛЁНКА", kind: "albums" } },
  { file: "18-similar-artists.svg", label: "Похожие артисты", route: { view: "similarArtists", artistId: "1001", artistName: "КИНОПЛЁНКА" } },
  { file: "19-search.svg", label: "Поиск", route: { view: "search", query: "Ночной" } },
  { file: "20-stats.svg", label: "Статистика", route: { view: "stats" } },
  { file: "21-settings-playback.svg", label: "Настройки — Звук", route: { view: "settings", tab: "playback" } },
  { file: "22-settings-appearance.svg", label: "Настройки — Оформление", route: { view: "settings", tab: "appearance" } },
  { file: "23-settings-player.svg", label: "Настройки — Плеер", route: { view: "settings", tab: "player" } },
  { file: "24-settings-lyrics.svg", label: "Настройки — Тексты", route: { view: "settings", tab: "lyrics" } },
  { file: "25-settings-data.svg", label: "Настройки — Данные", route: { view: "settings", tab: "data" } },
  { file: "26-settings-addons.svg", label: "Настройки — Аддоны", route: { view: "settings", tab: "addons" } },
  { file: "27-settings-app.svg", label: "Настройки — Приложение", route: { view: "settings", tab: "app" } },
  { file: "28-addon-page.svg", label: "Страница аддона", route: { view: "addon", addonId: "genesis-visualizer-pro", pageId: "dashboard" } },
];

const MOBILE_OVERLAYS = [
  { file: "01-now-playing.svg", label: "Сейчас играет", overlay: "now-playing" },
  { file: "02-now-playing-lyrics.svg", label: "Сейчас играет — Текст", overlay: "now-playing-lyrics" },
  { file: "03-devices.svg", label: "Устройства (Ynison)", overlay: "devices" },
  { file: "04-wave-settings.svg", label: "Настройки Волны", overlay: "wave-settings" },
  { file: "05-auth-modal.svg", label: "Вход в аккаунт", overlay: "auth" },
  { file: "06-whats-new.svg", label: "Что нового", overlay: "whats-new" },
  { file: "07-track-context-menu.svg", label: "Контекстное меню трека", overlay: "track-context-menu" },
  { file: "08-stats-sync-dialog.svg", label: "Синхронизация статистики", overlay: "stats-sync" },
];

function findBrowser() {
  const candidates = [
    path.join(process.env.ProgramFiles || "C:\\Program Files", "Google", "Chrome", "Application", "chrome.exe"),
    path.join(process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)", "Google", "Chrome", "Application", "chrome.exe"),
    path.join(process.env.LocalAppData || "", "Google", "Chrome", "Application", "chrome.exe"),
    path.join(process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)", "Microsoft", "Edge", "Application", "msedge.exe"),
    path.join(process.env.ProgramFiles || "C:\\Program Files", "Microsoft", "Edge", "Application", "msedge.exe"),
  ];
  for (const p of candidates) {
    if (p && fs.existsSync(p)) return p;
  }
  throw new Error("Не найден Google Chrome или Microsoft Edge для рендеринга макетов.");
}

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForUrl(url, timeoutMs = 25000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await sleep(250);
  }
  throw new Error(`Таймаут ожидания ${url}`);
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener("open", () => resolve());
      this.ws.addEventListener("error", (e) => reject(e));
    });
    this.ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      }
    });
  }

  async send(method, params = {}) {
    await this.ready;
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression) {
    const res = await this.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      const text = res.exceptionDetails.exception?.description || res.exceptionDetails.text;
      throw new Error(`Ошибка в браузере: ${text}`);
    }
    return res.result?.value;
  }

  close() {
    try {
      this.ws.close();
    } catch {
      // ignore
    }
  }
}

function prefixSvgIds(svgText, prefix) {
  // Extract inner <defs> and body from standalone SVG
  const defsMatch = svgText.match(/<defs>([\s\S]*?)<\/defs>/);
  const rawDefs = defsMatch ? defsMatch[1] : "";
  const bodyMatch = svgText.match(/<\/defs>([\s\S]*?)<\/svg>/);
  const rawBody = bodyMatch ? bodyMatch[1] : "";

  const ids = new Set();
  for (const m of rawDefs.matchAll(/\bid="([^"]+)"/g)) {
    ids.add(m[1]);
  }
  let defs = rawDefs;
  let body = rawBody;
  for (const id of ids) {
    const safeId = `${prefix}_${id}`;
    defs = defs.replaceAll(`id="${id}"`, `id="${safeId}"`);
    body = body.replaceAll(`url(#${id})`, `url(#${safeId})`);
    body = body.replaceAll(`href="#${id}"`, `href="#${safeId}"`);
  }
  // Prefix layer group IDs to keep atlas IDs unique
  body = body.replace(/\bid="([^"]+)"/g, (_, id) => `id="${prefix}_${id}"`);
  return { defs, body };
}

function buildAtlasSvg({ title, frameW, frameH, columns, sections }) {
  const padX = 96;
  const padY = 96;
  const gapX = 72;
  const gapY = 96;
  const labelH = 44;
  const sectionHeaderH = 72;

  let curY = padY + 90;
  const allDefs = [];
  const layers = [];
  let maxRowW = 0;

  for (const section of sections) {
    layers.push(
      `<text x="${padX}" y="${curY}" font-family="Manrope, system-ui, sans-serif" font-size="36" font-weight="800" fill="#eef0f8">${section.title}</text>`,
    );
    curY += sectionHeaderH;

    for (let i = 0; i < section.items.length; i++) {
      const item = section.items[i];
      const col = i % columns;
      const row = Math.floor(i / columns);
      const x = padX + col * (frameW + gapX);
      const y = curY + row * (frameH + labelH + gapY);
      maxRowW = Math.max(maxRowW, x + frameW + padX);

      const { defs, body } = prefixSvgIds(item.svg, item.prefix);
      if (defs.trim()) allDefs.push(defs);
      const clipId = `atlas_clip_${item.prefix}`;
      allDefs.push(`<clipPath id="${clipId}"><rect x="0" y="0" width="${frameW}" height="${frameH}" rx="16" ry="16"/></clipPath>`);

      layers.push(
        `<g id="${item.prefix}_frame" transform="translate(${x}, ${y})">` +
          `<text x="0" y="-14" font-family="Manrope, system-ui, sans-serif" font-size="20" font-weight="600" fill="#a8b0c4">${escapeXml(item.label)}</text>` +
          `<g clip-path="url(#${clipId})">${body}</g>` +
          `<rect x="0" y="0" width="${frameW}" height="${frameH}" rx="16" ry="16" fill="none" stroke="#ffffff" stroke-opacity="0.14" stroke-width="2"/>` +
          `</g>`,
      );
    }

    const totalRows = Math.ceil(section.items.length / columns);
    curY += totalRows * (frameH + labelH + gapY) + 40;
  }

  const totalW = Math.max(maxRowW, frameW + padX * 2);
  const totalH = curY + padY;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${totalW}" height="${totalH}" viewBox="0 0 ${totalW} ${totalH}">
  <title>${escapeXml(title)}</title>
  <defs>${allDefs.join("\n")}</defs>
  <rect x="0" y="0" width="${totalW}" height="${totalH}" fill="#050609"/>
  <text x="${padX}" y="${padY}" font-family="Unbounded, Manrope, system-ui, sans-serif" font-size="48" font-weight="700" fill="#ffffff">${escapeXml(title)}</text>
  ${layers.join("\n")}
</svg>`;
}

function escapeXml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function generateTokensJson(cdp) {
  const css = fs.readFileSync(path.join(ROOT, "src", "index.css"), "utf8");
  const obsidianBlock = css.match(/\[data-theme="obsidian"\]\s*\{([\s\S]*?)\}/);
  const rawVars = {};
  if (obsidianBlock) {
    for (const m of obsidianBlock[1].matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
      rawVars[m[1]] = m[2].trim();
    }
  }

  const resolvedColors = await cdp.eval(`(() => {
    const vars = ${JSON.stringify(rawVars)};
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const out = {};
    for (const [k, v] of Object.entries(vars)) {
      if (v.includes("oklch(") || v.startsWith("#") || v.startsWith("rgb")) {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = "rgba(0,0,0,0)";
        ctx.fillStyle = v;
        ctx.fillRect(0, 0, 1, 1);
        const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
        if (a === 255) {
          out[k] = "#" + r.toString(16).padStart(2, "0") + g.toString(16).padStart(2, "0") + b.toString(16).padStart(2, "0");
        } else {
          out[k] = "rgba(" + r + ", " + g + ", " + b + ", " + Number((a / 255).toFixed(3)) + ")";
        }
      }
    }
    return out;
  })()`);

  const tokens = {
    $themes: [
      {
        id: "obsidian",
        name: "Obsidian (Основная тема)",
        selectedTokenSets: { obsidian: "enabled" },
      },
    ],
    obsidian: {
      color: {
        bg: { $type: "color", $value: resolvedColors["--bg"] || "#0d0e13" },
        surface: { $type: "color", $value: resolvedColors["--surface"] || "rgba(21, 23, 30, 0.78)" },
        surface2: { $type: "color", $value: resolvedColors["--surface-2"] || "rgba(26, 28, 36, 0.92)" },
        hover: { $type: "color", $value: resolvedColors["--hover"] || "rgba(250, 250, 255, 0.065)" },
        active: { $type: "color", $value: resolvedColors["--active"] || "rgba(250, 250, 255, 0.115)" },
        border: { $type: "color", $value: resolvedColors["--border"] || "rgba(250, 250, 255, 0.11)" },
        borderStrong: { $type: "color", $value: resolvedColors["--border-strong"] || "rgba(250, 250, 255, 0.18)" },
        fg: { $type: "color", $value: resolvedColors["--fg"] || "#f2f3f7" },
        muted: { $type: "color", $value: resolvedColors["--muted"] || "#9ea3b0" },
        subtle: { $type: "color", $value: resolvedColors["--subtle"] || "#6d7280" },
        accent: { $type: "color", $value: resolvedColors["--accent"] || "#eef0f8" },
        accentFg: { $type: "color", $value: resolvedColors["--accent-fg"] || "#111218" },
        ambientPrimary: { $type: "color", $value: "#7086d6" },
        ambientSecondary: { $type: "color", $value: "#4c5ea8" },
        hifi: { $type: "color", $value: resolvedColors["--hifi"] || "#e6b84c" },
        danger: { $type: "color", $value: resolvedColors["--danger"] || "#e05a4f" },
      },
      fontFamily: {
        display: { $type: "fontFamilies", $value: "Unbounded" },
        body: { $type: "fontFamilies", $value: "Manrope" },
        mono: { $type: "fontFamilies", $value: "JetBrains Mono" },
      },
      fontSize: {
        xs: { $type: "dimension", $value: "12px" },
        sm: { $type: "dimension", $value: "14px" },
        base: { $type: "dimension", $value: "16px" },
        lg: { $type: "dimension", $value: "18px" },
        xl: { $type: "dimension", $value: "22px" },
        "2xl": { $type: "dimension", $value: "28px" },
        "3xl": { $type: "dimension", $value: "36px" },
      },
      borderRadius: {
        sm: { $type: "borderRadius", $value: "8px" },
        md: { $type: "borderRadius", $value: "12px" },
        lg: { $type: "borderRadius", $value: "16px" },
        xl: { $type: "borderRadius", $value: "20px" },
        pill: { $type: "borderRadius", $value: "999px" },
      },
      spacing: {
        xs: { $type: "spacing", $value: "4px" },
        sm: { $type: "spacing", $value: "8px" },
        md: { $type: "spacing", $value: "12px" },
        lg: { $type: "spacing", $value: "16px" },
        xl: { $type: "spacing", $value: "24px" },
        "2xl": { $type: "spacing", $value: "32px" },
      },
    },
  };

  fs.writeFileSync(path.join(OUT_DIR, "tokens.json"), JSON.stringify(tokens, null, 2), "utf8");
}

function writeReadme(counts) {
  const md = `# Yandex Music Genesis — Экспорт дизайна для Penpot

Все экраны сгенерированы напрямую из реальных React-компонентов приложения (тема **Obsidian**, русский интерфейс).

## Что внутри

- **\`desktop-all.svg\`** — общий атлас всех Desktop-экранов (\`1440×900\`, ${counts.desktopPages} страниц + ${counts.desktopOverlays} оверлеев/окон).
- **\`mobile-all.svg\`** — общий атлас всех Mobile-экранов (\`390×844\`, ${counts.mobilePages} страниц + ${counts.mobileOverlays} оверлеев).
- **\`desktop/pages/\` и \`desktop/overlays/\`** — отдельные редактируемые SVG-файлы каждого экрана для Desktop.
- **\`mobile/pages/\` и \`mobile/overlays/\`** — отдельные редактируемые SVG-файлы каждого экрана для Mobile.
- **\`tokens.json\`** — дизайн-токены темы Obsidian (цвета, шрифты, скругления, отступы) в формате W3C DTCG.

## Как импортировать в Penpot (100% бесплатно)

1. Откройте [design.penpot.app](https://design.penpot.app) и создайте новый проект/файл.
2. Перетащите **\`desktop-all.svg\`** на первую страницу («Desktop»), а **\`mobile-all.svg\`** — на вторую страницу («Mobile»).
   - Либо перетаскивайте отдельные SVG из папок \`desktop/\` и \`mobile/\`, если хотите редактировать конкретные экраны.
3. Каждый экран импортируется как **редактируемые векторные слои**, настоящий текст и SVG-иконки.
4. Для импорта дизайн-токенов откройте панель **Tokens** в Penpot → **Tools → Import** → выберите **\`tokens.json\`**.

## Как пересобрать макеты после изменений в коде

\`\`\`bash
npm run design:export
\`\`\`
`;
  fs.writeFileSync(path.join(OUT_DIR, "README.md"), md, "utf8");
}

async function captureCurrent(cdp, size, title) {
  await cdp.eval(`window.__GENESIS_DESIGN__?.waitFrames(4)`);
  const expr = buildDomToSvgExpression({
    width: size.width,
    height: size.height,
    title,
  });
  return cdp.eval(expr);
}

async function waitForHarness(cdp, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const ok = await cdp.eval(`Boolean(window.__GENESIS_DESIGN__ && window.__GENESIS_DESIGN__.ready)`).catch(() => false);
    if (ok) return;
    await sleep(200);
  }
  throw new Error("window.__GENESIS_DESIGN__ не инициализировался за отведённое время.");
}

async function main() {
  const browserPath = findBrowser();
  console.log(`→ Браузер: ${browserPath}`);

  // Clean and recreate output dirs
  const dirs = [
    path.join(OUT_DIR, "desktop", "pages"),
    path.join(OUT_DIR, "desktop", "overlays"),
    path.join(OUT_DIR, "mobile", "pages"),
    path.join(OUT_DIR, "mobile", "overlays"),
  ];
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  for (const d of dirs) fs.mkdirSync(d, { recursive: true });

  const viteBin = path.join(ROOT, "node_modules", "vite", "bin", "vite.js");
  const viteProc = spawn(
    process.execPath,
    [viteBin, "--host", "127.0.0.1", "--port", String(PORT), "--strictPort"],
    {
      cwd: ROOT,
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  viteProc.stderr.on("data", (d) => process.stderr.write(d));

  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), "genesis-penpot-"));
  let chromeProc = null;
  let cdp = null;

  try {
    console.log(`→ Запуск Vite dev-сервера на ${BASE_URL}...`);
    await waitForUrl(BASE_URL);

    console.log("→ Запуск headless Chrome...");
    chromeProc = spawn(
      browserPath,
      [
        "--headless=new",
        "--disable-gpu-sandbox",
        "--no-first-run",
        "--no-default-browser-check",
        "--use-gl=angle",
        "--use-angle=swiftshader",
        "--enable-unsafe-swiftshader",
        "--remote-debugging-port=0",
        `--user-data-dir=${profileDir}`,
        "about:blank",
      ],
      { stdio: ["ignore", "pipe", "pipe"] },
    );

    const debugUrl = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Таймаут запуска CDP.")), 15000);
      const onData = (chunk) => {
        const text = String(chunk);
        const m = text.match(/DevTools listening on (ws:\/\/[^\s]+)/);
        if (m) {
          clearTimeout(timer);
          resolve(m[1]);
        }
      };
      chromeProc.stderr.on("data", onData);
      chromeProc.stdout.on("data", onData);
      chromeProc.on("exit", (code) => {
        clearTimeout(timer);
        reject(new Error(`Chrome завершился с кодом ${code}`));
      });
    });

    const portMatch = debugUrl.match(/:(\d+)\//);
    const cdpPort = portMatch ? portMatch[1] : null;
    if (!cdpPort) throw new Error("Не удалось определить порт CDP.");

    const targetsRes = await fetch(`http://127.0.0.1:${cdpPort}/json/new?about:blank`, { method: "PUT" });
    const target = await targetsRes.json();
    cdp = new CdpClient(target.webSocketDebuggerUrl);

    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: DESKTOP_SIZE.width,
      height: DESKTOP_SIZE.height,
      deviceScaleFactor: 1,
      mobile: false,
    });

    // Navigate to Desktop design export mode
    console.log("→ Загрузка приложения (Desktop 1440×900)...");
    await cdp.send("Page.navigate", { url: `${BASE_URL}/?designExport=1&platform=windows` });
    await waitForHarness(cdp);
    await cdp.eval(`document.fonts ? document.fonts.ready : Promise.resolve()`);
    await sleep(400);

    // Export design tokens using live CSS resolver in Chrome
    await generateTokensJson(cdp);
    console.log("✓ Сгенерирован design/penpot/tokens.json");

    // Capture Desktop pages
    const desktopPageItems = [];
    for (const item of DESKTOP_PAGES) {
      await cdp.eval(`window.__GENESIS_DESIGN__.setRoute(${JSON.stringify(item.route)})`);
      await sleep(180);
      const svg = await captureCurrent(cdp, DESKTOP_SIZE, `Desktop — ${item.label}`);
      fs.writeFileSync(path.join(OUT_DIR, "desktop", "pages", item.file), svg, "utf8");
      desktopPageItems.push({
        prefix: `dp_${item.file.replace(/[^a-z0-9]/gi, "_")}`,
        label: item.label,
        svg,
      });
      console.log(`  [desktop/page] ${item.file} (${Math.round(svg.length / 1024)} KB)`);
    }

    // Capture Desktop overlays
    const desktopOverlayItems = [];
    for (const item of DESKTOP_OVERLAYS) {
      await cdp.eval(`window.__GENESIS_DESIGN__.openOverlay(${JSON.stringify(item.overlay)})`);
      await sleep(220);
      const svg = await captureCurrent(cdp, DESKTOP_SIZE, `Desktop Overlay — ${item.label}`);
      fs.writeFileSync(path.join(OUT_DIR, "desktop", "overlays", item.file), svg, "utf8");
      desktopOverlayItems.push({
        prefix: `do_${item.file.replace(/[^a-z0-9]/gi, "_")}`,
        label: item.label,
        svg,
      });
      console.log(`  [desktop/overlay] ${item.file} (${Math.round(svg.length / 1024)} KB)`);
    }

    // Capture auxiliary Desktop HUD windows
    const hudWindows = [
      { file: "13-hotkey-hud.svg", label: "Hotkey HUD", param: "hotkey-hud", w: 460, h: 120 },
      { file: "14-addon-hud.svg", label: "Addon HUD", param: "addon-hud", w: 360, h: 112 },
    ];
    for (const hw of hudWindows) {
      await cdp.send("Emulation.setDeviceMetricsOverride", {
        width: hw.w,
        height: hw.h,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await cdp.send("Page.navigate", { url: `${BASE_URL}/?designExport=1&platform=windows&window=${hw.param}` });
      await waitForHarness(cdp);
      await sleep(450);
      const svg = await captureCurrent(cdp, { width: hw.w, height: hw.h }, `Desktop HUD — ${hw.label}`);
      fs.writeFileSync(path.join(OUT_DIR, "desktop", "overlays", hw.file), svg, "utf8");
      console.log(`  [desktop/overlay] ${hw.file} (${Math.round(svg.length / 1024)} KB)`);
    }

    // Switch to Mobile 390×844
    console.log("→ Переключение на Mobile (390×844)...");
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: MOBILE_SIZE.width,
      height: MOBILE_SIZE.height,
      deviceScaleFactor: 1,
      mobile: true,
    });
    await cdp.send("Page.navigate", { url: `${BASE_URL}/?designExport=1&platform=android` });
    await waitForHarness(cdp);
    await cdp.eval(`document.fonts ? document.fonts.ready : Promise.resolve()`);
    await sleep(400);

    const mobilePageItems = [];
    for (const item of MOBILE_PAGES) {
      await cdp.eval(`window.__GENESIS_DESIGN__.setRoute(${JSON.stringify(item.route)})`);
      await sleep(180);
      const svg = await captureCurrent(cdp, MOBILE_SIZE, `Mobile — ${item.label}`);
      fs.writeFileSync(path.join(OUT_DIR, "mobile", "pages", item.file), svg, "utf8");
      mobilePageItems.push({
        prefix: `mp_${item.file.replace(/[^a-z0-9]/gi, "_")}`,
        label: item.label,
        svg,
      });
      console.log(`  [mobile/page] ${item.file} (${Math.round(svg.length / 1024)} KB)`);
    }

    const mobileOverlayItems = [];
    for (const item of MOBILE_OVERLAYS) {
      await cdp.eval(`window.__GENESIS_DESIGN__.openOverlay(${JSON.stringify(item.overlay)})`);
      await sleep(220);
      const svg = await captureCurrent(cdp, MOBILE_SIZE, `Mobile Overlay — ${item.label}`);
      fs.writeFileSync(path.join(OUT_DIR, "mobile", "overlays", item.file), svg, "utf8");
      mobileOverlayItems.push({
        prefix: `mo_${item.file.replace(/[^a-z0-9]/gi, "_")}`,
        label: item.label,
        svg,
      });
      console.log(`  [mobile/overlay] ${item.file} (${Math.round(svg.length / 1024)} KB)`);
    }

    // Build Atlas SVGs
    console.log("→ Сборка сводных атласов...");
    const desktopAtlas = buildAtlasSvg({
      title: "Yandex Music Genesis — Desktop (1440×900 · Obsidian)",
      frameW: DESKTOP_SIZE.width,
      frameH: DESKTOP_SIZE.height,
      columns: 4,
      sections: [
        { title: `Страницы (${desktopPageItems.length})`, items: desktopPageItems },
        { title: `Оверлеи и модальные окна (${desktopOverlayItems.length})`, items: desktopOverlayItems },
      ],
    });
    fs.writeFileSync(path.join(OUT_DIR, "desktop-all.svg"), desktopAtlas, "utf8");

    const mobileAtlas = buildAtlasSvg({
      title: "Yandex Music Genesis — Mobile (390×844 · Obsidian)",
      frameW: MOBILE_SIZE.width,
      frameH: MOBILE_SIZE.height,
      columns: 7,
      sections: [
        { title: `Страницы (${mobilePageItems.length})`, items: mobilePageItems },
        { title: `Оверлеи и модальные окна (${mobileOverlayItems.length})`, items: mobileOverlayItems },
      ],
    });
    fs.writeFileSync(path.join(OUT_DIR, "mobile-all.svg"), mobileAtlas, "utf8");

    writeReadme({
      desktopPages: desktopPageItems.length,
      desktopOverlays: desktopOverlayItems.length + hudWindows.length,
      mobilePages: mobilePageItems.length,
      mobileOverlays: mobileOverlayItems.length,
    });

    console.log("✓ Экспорт для Penpot успешно завершён!");
    console.log(`  desktop-all.svg: ${Math.round(desktopAtlas.length / 1024)} KB`);
    console.log(`  mobile-all.svg:  ${Math.round(mobileAtlas.length / 1024)} KB`);
    console.log(`  Папка: ${OUT_DIR}`);
  } finally {
    if (cdp) cdp.close();
    if (chromeProc) {
      try {
        chromeProc.kill("SIGTERM");
      } catch {
        // ignore
      }
    }
    if (viteProc) {
      try {
        if (process.platform === "win32") {
          spawn("taskkill", ["/pid", String(viteProc.pid), "/T", "/F"], { stdio: "ignore" });
        } else {
          viteProc.kill("SIGTERM");
        }
      } catch {
        // ignore
      }
    }
    try {
      fs.rmSync(profileDir, { recursive: true, force: true });
    } catch {
      // ignore temp cleanup errors
    }
  }
}

main().catch((err) => {
  console.error("✗ Ошибка экспорта Penpot:", err);
  process.exit(1);
});
