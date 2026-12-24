import { buildSandboxCsp } from "./permissions";
import type { AddonPermission } from "./types";

export interface SandboxDocOptions {
  addonId: string;
  addonName: string;
  addonVersion: string;
  sessionToken: string;
  approvedPermissions: AddonPermission[];
  approvedNetworkDomains: string[];
  mode: "background" | "view" | "hud";
  viewId?: string;
  viewData?: unknown;
  initialThemeVars: Record<string, string>;
  bodyHtml?: string;
  scriptCode?: string;
}

function escapeScriptContent(code: string): string {
  return code.replace(/<\/script/gi, "<\\/script");
}

function serializeSafeJson(val: unknown): string {
  return JSON.stringify(val ?? null).replace(/</g, "\\u003c");
}

function buildSdkBootstrapScript(opts: SandboxDocOptions): string {
  const metaJson = serializeSafeJson({
    id: opts.addonId,
    name: opts.addonName,
    version: opts.addonVersion,
    mode: opts.mode,
    viewId: opts.viewId ?? null,
    data: opts.viewData ?? null,
  });
  const tokenJson = serializeSafeJson(opts.sessionToken);
  const themeJson = serializeSafeJson(opts.initialThemeVars);

  return `
(function() {
  "use strict";
  var TOKEN = ${tokenJson};
  var META = ${metaJson};
  var THEME = ${themeJson};
  var nextRpcId = 1;
  var pending = new Map();
  var listeners = new Map();
  var visualizerSubscribed = false;

  function applyThemeVars(vars) {
    if (!vars || typeof vars !== "object") return;
    THEME = vars;
    var root = document.documentElement;
    if (!root) return;
    Object.keys(vars).forEach(function(k) {
      if (k.indexOf("--") === 0) {
        root.style.setProperty(k, String(vars[k]));
      }
    });
    if (vars["color-scheme"] && META.mode !== "hud") {
      root.style.colorScheme = String(vars["color-scheme"]);
    }
  }
  applyThemeVars(THEME);

  function formatLogArg(a) {
    if (typeof a === "string") return a;
    if (a instanceof Error) return a.stack || a.message || String(a);
    try { return JSON.stringify(a); } catch (_) { return String(a); }
  }

  function sendLog(level, args) {
    try {
      var msg = Array.prototype.slice.call(args).map(formatLogArg).join(" ");
      window.parent.postMessage({
        __genesis: true,
        token: TOKEN,
        type: "log",
        level: level,
        source: META.viewId ? ("view:" + META.viewId) : "background",
        message: msg
      }, "*");
    } catch (_) {}
  }

  ["log", "info", "warn", "error"].forEach(function(lvl) {
    var orig = console[lvl] ? console[lvl].bind(console) : null;
    console[lvl] = function() {
      sendLog(lvl, arguments);
      if (orig) orig.apply(console, arguments);
    };
  });

  window.addEventListener("error", function(ev) {
    sendLog("error", [ev.message + (ev.lineno ? " (line " + ev.lineno + ")" : "")]);
  });

  window.addEventListener("unhandledrejection", function(ev) {
    sendLog("error", ["Unhandled rejection:", ev.reason]);
  });

  function emitLocal(event, payload) {
    var set = listeners.get(event);
    if (!set) return;
    set.forEach(function(fn) {
      try {
        fn(payload);
      } catch (err) {
        sendLog("error", ["Listener error for " + event + ":", err]);
      }
    });
  }

  window.addEventListener("message", function(ev) {
    var msg = ev.data;
    if (!msg || msg.__genesis !== true || msg.token !== TOKEN) return;
    if (msg.type === "rpc-res") {
      var entry = pending.get(msg.id);
      if (!entry) return;
      pending.delete(msg.id);
      if (msg.ok) entry.resolve(msg.result);
      else entry.reject(new Error(msg.error || "Addon RPC failed"));
    } else if (msg.type === "event") {
      if (msg.event === "theme:change") {
        applyThemeVars(msg.payload);
      }
      emitLocal(msg.event, msg.payload);
    }
  });

  function rpc(method, params) {
    return new Promise(function(resolve, reject) {
      var id = nextRpcId++;
      pending.set(id, { resolve: resolve, reject: reject });
      window.parent.postMessage({
        __genesis: true,
        token: TOKEN,
        type: "rpc",
        id: id,
        method: method,
        params: params === undefined ? null : params
      }, "*");
    });
  }

  function syncVisualizerSubscription() {
    var set = listeners.get("audio:frame");
    var has = !!(set && set.size > 0);
    if (has !== visualizerSubscribed) {
      visualizerSubscribed = has;
      rpc("audio.setVisualizerSubscribed", { subscribed: has }).catch(function() {});
    }
  }

  function on(event, fn) {
    if (typeof fn !== "function") return function() {};
    var set = listeners.get(event);
    if (!set) {
      set = new Set();
      listeners.set(event, set);
    }
    set.add(fn);
    if (event === "audio:frame") syncVisualizerSubscription();
    return function() { off(event, fn); };
  }

  function off(event, fn) {
    var set = listeners.get(event);
    if (!set) return;
    set.delete(fn);
    if (set.size === 0) listeners.delete(event);
    if (event === "audio:frame") syncVisualizerSubscription();
  }

  function once(event, fn) {
    if (typeof fn !== "function") return function() {};
    var wrap = function(payload) {
      off(event, wrap);
      fn(payload);
    };
    return on(event, wrap);
  }

  window.genesis = Object.freeze({
    meta: Object.freeze(META),
    on: on,
    off: off,
    once: once,
    player: Object.freeze({
      getState: function() { return rpc("player.getState"); },
      play: function() { return rpc("player.play"); },
      pause: function() { return rpc("player.pause"); },
      togglePlay: function() { return rpc("player.togglePlay"); },
      next: function() { return rpc("player.next"); },
      prev: function() { return rpc("player.prev"); },
      seek: function(sec) { return rpc("player.seek", { sec: sec }); },
      setVolume: function(volume) { return rpc("player.setVolume", { volume: volume }); },
      setRepeat: function(mode) { return rpc("player.setRepeat", { mode: mode }); },
      setShuffle: function(enabled) { return rpc("player.setShuffle", { enabled: enabled }); }
    }),
    queue: Object.freeze({
      get: function() { return rpc("queue.get"); },
      playTrack: function(track, queue) { return rpc("queue.playTrack", { track: track, queue: queue }); },
      playNext: function(track) { return rpc("queue.playNext", { track: track }); },
      addToEnd: function(track) { return rpc("queue.addToEnd", { track: track }); }
    }),
    wave: Object.freeze({
      getSettings: function() { return rpc("wave.getSettings"); },
      start: function(stationId, label) { return rpc("wave.start", { stationId: stationId, label: label }); },
      updateSettings: function(settings) { return rpc("wave.updateSettings", { settings: settings }); }
    }),
    library: Object.freeze({
      getLikedIds: function() { return rpc("library.getLikedIds"); },
      getDislikedIds: function() { return rpc("library.getDislikedIds"); },
      getLikedTracks: function() { return rpc("library.getLikedTracks"); },
      getPlaylists: function() { return rpc("library.getPlaylists"); },
      getPlaylistTracks: function(ownerUid, kind) { return rpc("library.getPlaylistTracks", { ownerUid: ownerUid, kind: kind }); },
      toggleLike: function(trackId, liked) { return rpc("library.toggleLike", { trackId: trackId, liked: liked }); },
      setDislike: function(trackId, disliked) { return rpc("library.setDislike", { trackId: trackId, disliked: disliked }); },
      createPlaylist: function(title, visibility) { return rpc("library.createPlaylist", { title: title, visibility: visibility }); },
      renamePlaylist: function(kind, title) { return rpc("library.renamePlaylist", { kind: kind, title: title }); },
      deletePlaylist: function(kind) { return rpc("library.deletePlaylist", { kind: kind }); },
      addTrackToPlaylist: function(kind, trackId, albumId) { return rpc("library.addTrackToPlaylist", { kind: kind, trackId: trackId, albumId: albumId }); },
      removeTrackFromPlaylist: function(kind, trackId, positionHint) { return rpc("library.removeTrackFromPlaylist", { kind: kind, trackId: trackId, positionHint: positionHint }); }
    }),
    catalog: Object.freeze({
      search: function(query) { return rpc("catalog.search", { query: query }); },
      getTrack: function(trackId) { return rpc("catalog.getTrack", { trackId: trackId }); },
      getAlbum: function(albumId) { return rpc("catalog.getAlbum", { albumId: albumId }); },
      getArtist: function(artistId) { return rpc("catalog.getArtist", { artistId: artistId }); },
      getForYou: function() { return rpc("catalog.getForYou"); }
    }),
    lyrics: Object.freeze({
      get: function(params) { return rpc("lyrics.get", typeof params === "string" ? { trackId: params } : params); },
      getOverrides: function() { return rpc("lyrics.getOverrides"); },
      saveOverrides: function(track, patch) { return rpc("lyrics.saveOverrides", { track: track, patch: patch }); },
      registerProvider: function(opts) { return rpc("lyrics.registerProvider", opts || {}); },
      unregisterProvider: function(id) { return rpc("lyrics.unregisterProvider", { id: id }); },
      respondProvider: function(requestId, result) { return rpc("lyrics.respondProvider", { requestId: requestId, result: result }); }
    }),
    stats: Object.freeze({
      get: function(period) { return rpc("stats.get", { period: period || "month" }); },
      getTopTracks: function(period, limit) { return rpc("stats.getTopTracks", { period: period || "all", limit: limit || 50 }); },
      clear: function() { return rpc("stats.clear"); }
    }),
    account: Object.freeze({
      get: function() { return rpc("account.get"); }
    }),
    devices: Object.freeze({
      getState: function() { return rpc("devices.getState"); },
      setActive: function(deviceId) { return rpc("devices.setActive", { deviceId: deviceId }); },
      remoteControl: function(command) { return rpc("devices.remoteControl", { command: command }); }
    }),
    eq: Object.freeze({
      get: function() { return rpc("eq.get"); },
      setEnabled: function(enabled) { return rpc("eq.setEnabled", { enabled: enabled }); },
      setBand: function(index, gainDb) { return rpc("eq.setBand", { index: index, gainDb: gainDb }); },
      setPreset: function(gainsOrName) { return rpc("eq.setPreset", { preset: gainsOrName }); }
    }),
    offline: Object.freeze({
      getTracks: function() { return rpc("offline.getTracks"); },
      download: function(track) { return rpc("offline.download", { track: track }); },
      remove: function(trackId) { return rpc("offline.remove", { trackId: trackId }); }
    }),
    storage: Object.freeze({
      get: function(key, defaultValue) { return rpc("storage.get", { key: key, defaultValue: defaultValue }); },
      set: function(key, value) { return rpc("storage.set", { key: key, value: value }); },
      remove: function(key) { return rpc("storage.remove", { key: key }); },
      getAll: function() { return rpc("storage.getAll"); },
      clear: function() { return rpc("storage.clear"); }
    }),
    settings: Object.freeze({
      getAll: function() { return rpc("settings.getAll"); },
      get: function(key, defaultValue) { return rpc("settings.get", { key: key, defaultValue: defaultValue }); },
      set: function(key, value) { return rpc("settings.set", { key: key, value: value }); }
    }),
    ui: Object.freeze({
      toast: function(message, kind) { return rpc("ui.toast", { message: message, kind: kind || "info" }); },
      alert: function(title, message) { return rpc("ui.alert", { title: title, message: message }); },
      confirm: function(title, message) { return rpc("ui.confirm", { title: title, message: message }); },
      openModal: function(opts) { return rpc("ui.openModal", opts); },
      closeModal: function() { return rpc("ui.closeModal"); },
      registerPage: function(opts) { return rpc("ui.registerPage", opts); },
      unregisterPage: function(id) { return rpc("ui.unregisterPage", { id: id }); },
      registerPlayerBarButton: function(opts) { return rpc("ui.registerPlayerBarButton", opts); },
      updatePlayerBarButton: function(id, patch) { return rpc("ui.updatePlayerBarButton", { id: id, patch: patch }); },
      unregisterPlayerBarButton: function(id) { return rpc("ui.unregisterPlayerBarButton", { id: id }); },
      registerContextMenuItem: function(opts) { return rpc("ui.registerContextMenuItem", opts); },
      unregisterContextMenuItem: function(id) { return rpc("ui.unregisterContextMenuItem", { id: id }); },
      registerNowPlayingWidget: function(opts) { return rpc("ui.registerNowPlayingWidget", opts); },
      unregisterNowPlayingWidget: function(id) { return rpc("ui.unregisterNowPlayingWidget", { id: id }); },
      registerAlbumContextMenuItem: function(opts) { return rpc("ui.registerEntityMenuItem", Object.assign({}, opts, { entity: "album" })); },
      unregisterAlbumContextMenuItem: function(id) { return rpc("ui.unregisterEntityMenuItem", { entity: "album", id: id }); },
      registerArtistContextMenuItem: function(opts) { return rpc("ui.registerEntityMenuItem", Object.assign({}, opts, { entity: "artist" })); },
      unregisterArtistContextMenuItem: function(id) { return rpc("ui.unregisterEntityMenuItem", { entity: "artist", id: id }); },
      registerPlaylistContextMenuItem: function(opts) { return rpc("ui.registerEntityMenuItem", Object.assign({}, opts, { entity: "playlist" })); },
      unregisterPlaylistContextMenuItem: function(id) { return rpc("ui.unregisterEntityMenuItem", { entity: "playlist", id: id }); },
      registerStatusBadge: function(opts) { return rpc("ui.registerStatusBadge", opts || {}); },
      updateStatusBadge: function(id, patch) { return rpc("ui.updateStatusBadge", { id: id, patch: patch || {} }); },
      unregisterStatusBadge: function(id) { return rpc("ui.unregisterStatusBadge", { id: id }); },
      setTrackBadge: function(opts) { return rpc("ui.setTrackBadge", opts || {}); },
      clearTrackBadge: function(trackId) { return rpc("ui.clearTrackBadge", { trackId: trackId }); },
      registerLyricsTab: function(opts) { return rpc("ui.registerLyricsTab", opts || {}); },
      unregisterLyricsTab: function(id) { return rpc("ui.unregisterLyricsTab", { id: id }); },
      registerSettingsTab: function(opts) { return rpc("ui.registerSettingsTab", opts || {}); },
      unregisterSettingsTab: function(id) { return rpc("ui.unregisterSettingsTab", { id: id }); },
      setShellConfig: function(cfg) { return rpc("ui.setShellConfig", { config: cfg }); },
      setCss: function(css) { return rpc("ui.setCss", { css: css }); },
      registerHomeSection: function(opts) { return rpc("ui.registerHomeSection", opts || {}); },
      unregisterHomeSection: function(id) { return rpc("ui.unregisterHomeSection", { id: id }); },
      registerHotkey: function(opts) { return rpc("ui.registerHotkey", opts || {}); },
      unregisterHotkey: function(id) { return rpc("ui.unregisterHotkey", { id: id }); },
      navigate: function(route) { return rpc("ui.navigate", { route: route }); },
      getTheme: function() { return Promise.resolve(Object.assign({}, THEME)); }
    }),
    net: Object.freeze({
      fetch: function(url, init) {
        init = init || {};
        return rpc("net.fetch", {
          url: url,
          method: init.method || "GET",
          headers: init.headers || {},
          body: init.body !== undefined ? String(init.body) : undefined,
          responseType: init.responseType || "text"
        }).then(function(res) {
          if (init.responseType === "json") {
            try { res.data = JSON.parse(res.body); } catch (_) { res.data = null; }
          }
          return res;
        });
      },
      wsConnect: function(url) { return rpc("net.wsConnect", { url: url }); },
      wsSend: function(wsId, data) { return rpc("net.wsSend", { wsId: wsId, data: typeof data === "string" ? data : JSON.stringify(data) }); },
      wsClose: function(wsId) { return rpc("net.wsClose", { wsId: wsId }); }
    }),
    clipboard: Object.freeze({
      writeText: function(text) { return rpc("clipboard.writeText", { text: text }); }
    }),
    system: Object.freeze({
      openUrl: function(url) { return rpc("system.openUrl", { url: url }); },
      notify: function(opts) { return rpc("system.notify", typeof opts === "string" ? { title: META.name, body: opts } : (opts || {})); },
      getAppInfo: function() { return rpc("system.getAppInfo"); }
    }),
    messaging: Object.freeze({
      send: function(payload) { return rpc("messaging.send", { payload: payload }); }
    }),
    audio: Object.freeze({
      subscribeVisualizer: function() { return rpc("audio.setVisualizerSubscribed", { subscribed: true }); },
      unsubscribeVisualizer: function() { return rpc("audio.setVisualizerSubscribed", { subscribed: false }); }
    }),
    server: Object.freeze({
      start: function(opts) { return rpc("server.start", opts || {}); },
      stop: function(id) { return rpc("server.stop", { id: id || "default" }); },
      setState: function(id, path, data) { return rpc("server.setState", { id: id, path: path, data: data }); },
      publish: function(id, event, data) { return rpc("server.publish", { id: id, event: event, data: data }); },
      respond: function(id, requestId, response) { return rpc("server.respond", { id: id, requestId: requestId, response: response }); }
    }),
    hud: Object.freeze({
      open: function(opts) { return rpc("hud.open", opts || {}); },
      update: function(id, patch) { return rpc("hud.update", { id: id, patch: patch || {} }); },
      close: function(id) { return rpc("hud.close", { id: id }); },
      show: function(id, autoHideMs) { return rpc("hud.update", { id: id, patch: { visible: true, autoHideMs: autoHideMs } }); },
      hide: function(id) { return rpc("hud.update", { id: id, patch: { visible: false } }); },
      startDragging: function() { return rpc("hud.startDragging"); }
    })
  });

  function notifyReady() {
    try {
      window.parent.postMessage({
        __genesis: true,
        token: TOKEN,
        type: "ready"
      }, "*");
    } catch (_) {}
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", notifyReady, { once: true });
  } else {
    notifyReady();
  }
})();
`;
}

function resolveRelativePath(baseDir: string, rel: string): string {
  const cleaned = rel.split(/[?#]/)[0].trim().replace(/\\/g, "/");
  if (!cleaned) return "";
  const rawParts = cleaned.startsWith("/")
    ? cleaned.slice(1).split("/")
    : (baseDir ? `${baseDir}/${cleaned}` : cleaned).split("/");
  const out: string[] = [];
  for (const part of rawParts) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (out.length > 0) out.pop();
      continue;
    }
    out.push(part);
  }
  return out.join("/");
}

function inlineCssUrls(
  css: string,
  assets: Record<string, string>,
  cssDir: string,
): string {
  return css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (full, _q, raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed || /^(https?:|data:|blob:|#)/i.test(trimmed)) return full;
    const resolved = resolveRelativePath(cssDir, trimmed);
    const dataUrl = assets[resolved] ?? assets[trimmed.replace(/^\.\//, "").replace(/^\/+/, "")];
    return dataUrl ? `url("${dataUrl}")` : full;
  });
}

function inlineLocalAssetsInHtml(
  html: string,
  files: Record<string, string>,
  assets: Record<string, string>,
  baseDir: string,
): string {
  const resolveText = (rel: string): { path: string; content: string } | null => {
    const resolved = resolveRelativePath(baseDir, rel);
    const fallback = rel.replace(/^\.\//, "").replace(/^\/+/, "");
    if (files[resolved] !== undefined) return { path: resolved, content: files[resolved] };
    if (files[fallback] !== undefined) return { path: fallback, content: files[fallback] };
    return null;
  };
  const resolveAsset = (rel: string): string | undefined => {
    const resolved = resolveRelativePath(baseDir, rel);
    const fallback = rel.replace(/^\.\//, "").replace(/^\/+/, "");
    return assets[resolved] ?? assets[fallback];
  };

  let out = html;
  // Inline <link rel="stylesheet" href="..."> and rewrite CSS url(...) assets
  out = out.replace(
    /<link\s+[^>]*rel=["']stylesheet["'][^>]*href=["']([^"']+)["'][^>]*\/?>/gi,
    (full, href: string) => {
      if (/^(https?:|data:|blob:)/i.test(href)) return full;
      const found = resolveText(href);
      if (!found) return "";
      const cssDir = found.path.includes("/")
        ? found.path.slice(0, found.path.lastIndexOf("/"))
        : "";
      const css = Object.keys(assets).length > 0
        ? inlineCssUrls(found.content, assets, cssDir)
        : found.content;
      return `<style>\n${css}\n</style>`;
    },
  );
  // Inline <script src="..."></script>
  out = out.replace(
    /<script\s+[^>]*src=["']([^"']+)["'][^>]*>\s*<\/script>/gi,
    (full, src: string) => {
      if (/^(https?:|data:|blob:)/i.test(src)) return full;
      const found = resolveText(src);
      return found ? `<script>\n${escapeScriptContent(found.content)}\n</script>` : "";
    },
  );
  if (Object.keys(assets).length > 0) {
    // Rewrite url(...) inside inline <style> blocks
    out = out.replace(
      /(<style[^>]*>)([\s\S]*?)(<\/style>)/gi,
      (_full, open: string, css: string, close: string) =>
        `${open}${inlineCssUrls(css, assets, baseDir)}${close}`,
    );
    // Rewrite local <img ... src="..."> and <source ... src="...">
    out = out.replace(
      /(<(?:img|source)\b[^>]*?\bsrc=["'])([^"']+)(["'][^>]*>)/gi,
      (full, prefix: string, src: string, suffix: string) => {
        if (/^(https?:|data:|blob:)/i.test(src)) return full;
        const dataUrl = resolveAsset(src);
        return dataUrl ? `${prefix}${dataUrl}${suffix}` : full;
      },
    );
  }
  return out;
}

export function buildSandboxedSrcdoc(
  opts: SandboxDocOptions,
  files?: Record<string, string>,
  filePath?: string,
  assets?: Record<string, string>,
): string {
  const csp = buildSandboxCsp(opts.approvedPermissions, opts.approvedNetworkDomains);
  const bootstrap = escapeScriptContent(buildSdkBootstrapScript(opts));

  const baseCss = `
    *, *::before, *::after { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: transparent;
      color: var(--fg, #f4f4f6);
      font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      font-size: 14px;
      line-height: 1.45;
      -webkit-font-smoothing: antialiased;
    }
    button, input, select, textarea { font: inherit; color: inherit; }
  `;

  if (opts.mode === "background") {
    const userJs = escapeScriptContent(opts.scriptCode ?? "");
    return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<script>${bootstrap}</script>
</head>
<body>
<script>
(function(){
${userJs}
})();
</script>
</body>
</html>`;
  }

  const dir = filePath && filePath.includes("/")
    ? filePath.slice(0, filePath.lastIndexOf("/"))
    : "";
  const rawHtml = opts.bodyHtml ?? "<div style=\"padding:16px\">Empty view</div>";
  const inlined = files
    ? inlineLocalAssetsInHtml(rawHtml, files, assets ?? {}, dir)
    : rawHtml;

  // Inject CSP, base style, and bootstrap right after <head> if full HTML document, otherwise wrap
  if (/<head[^>]*>/i.test(inlined)) {
    return inlined.replace(
      /<head([^>]*)>/i,
      `<head$1>\n<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="${csp}">\n<style>${baseCss}</style>\n<script>${bootstrap}</script>`,
    );
  }

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<style>${baseCss}</style>
<script>${bootstrap}</script>
</head>
<body>
${inlined}
</body>
</html>`;
}
