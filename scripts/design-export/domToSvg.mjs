/**
 * Returns a self-contained JS expression string to evaluate inside headless Chrome
 * that serializes the currently rendered DOM into an editable, Penpot-compatible SVG.
 */
export function buildDomToSvgExpression({ width, height, title = "Screen" }) {
  return `(() => {
    const W = ${Number(width)};
    const H = ${Number(height)};
    const TITLE = ${JSON.stringify(title)};

    const colorCanvas = document.createElement("canvas");
    colorCanvas.width = 1;
    colorCanvas.height = 1;
    const colorCtx = colorCanvas.getContext("2d", { willReadFrequently: true });
    const colorCache = new Map();

    function parseColor(cssColor) {
      if (!cssColor || cssColor === "transparent" || cssColor === "none") {
        return { hex: "#000000", alpha: 0 };
      }
      const key = cssColor.trim();
      if (colorCache.has(key)) return colorCache.get(key);
      let res = { hex: "#000000", alpha: 0 };
      try {
        colorCtx.clearRect(0, 0, 1, 1);
        colorCtx.fillStyle = "rgba(0,0,0,0)";
        colorCtx.fillStyle = key;
        colorCtx.fillRect(0, 0, 1, 1);
        const [r, g, b, a] = colorCtx.getImageData(0, 0, 1, 1).data;
        const hex =
          "#" +
          r.toString(16).padStart(2, "0") +
          g.toString(16).padStart(2, "0") +
          b.toString(16).padStart(2, "0");
        res = { hex, alpha: Number((a / 255).toFixed(3)) };
      } catch {
        res = { hex: "#000000", alpha: 0 };
      }
      colorCache.set(key, res);
      return res;
    }

    function esc(s) {
      return String(s)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&apos;");
    }

    function num(v) {
      return Number.isFinite(v) ? Number(v.toFixed(2)) : 0;
    }

    function sanitizeId(raw, fallback) {
      const cleaned = String(raw || "")
        .trim()
        .replace(/[^a-zA-Z0-9_\\-\\u0400-\\u04FF]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .slice(0, 40);
      return cleaned || fallback;
    }

    const usedIds = new Set();
    function uniqueId(base) {
      let id = sanitizeId(base, "layer");
      if (!usedIds.has(id)) {
        usedIds.add(id);
        return id;
      }
      let i = 2;
      while (usedIds.has(id + "_" + i)) i++;
      const out = id + "_" + i;
      usedIds.add(out);
      return out;
    }

    const defs = [];
    let defCounter = 0;

    function addClipRect(x, y, w, h, r) {
      const id = "cp_" + ++defCounter;
      const rx = Math.max(0, Math.min(r, w / 2, h / 2));
      const rect =
        rx > 0.1
          ? '<rect x="' + num(x) + '" y="' + num(y) + '" width="' + num(w) + '" height="' + num(h) + '" rx="' + num(rx) + '" ry="' + num(rx) + '"/>'
          : '<rect x="' + num(x) + '" y="' + num(y) + '" width="' + num(w) + '" height="' + num(h) + '"/>';
      defs.push('<clipPath id="' + id + '">' + rect + "</clipPath>");
      return id;
    }

    function splitTopLevelCommas(str) {
      const parts = [];
      let depth = 0;
      let cur = "";
      for (let i = 0; i < str.length; i++) {
        const ch = str[i];
        if (ch === "(") depth++;
        else if (ch === ")") depth = Math.max(0, depth - 1);
        if (ch === "," && depth === 0) {
          parts.push(cur.trim());
          cur = "";
        } else {
          cur += ch;
        }
      }
      if (cur.trim()) parts.push(cur.trim());
      return parts;
    }

    function parseGradientStops(rawStops) {
      const stops = [];
      for (let i = 0; i < rawStops.length; i++) {
        const s = rawStops[i].trim();
        // Match trailing percentage/length stop position
        const m = s.match(/^(.*?)\\s+(-?\\d+(?:\\.\\d+)?%)\\s*$/);
        const colorStr = m ? m[1].trim() : s;
        const c = parseColor(colorStr);
        let offset = m ? parseFloat(m[2]) / 100 : rawStops.length > 1 ? i / (rawStops.length - 1) : 0;
        offset = Math.max(0, Math.min(1, offset));
        stops.push({ offset: num(offset * 100) + "%", hex: c.hex, alpha: c.alpha });
      }
      return stops;
    }

    function addLinearGradient(raw) {
      const inside = raw.slice(raw.indexOf("(") + 1, raw.lastIndexOf(")"));
      const parts = splitTopLevelCommas(inside);
      if (parts.length < 2) return null;
      let angleDeg = 180;
      let stopStart = 0;
      const first = parts[0].toLowerCase();
      if (first.endsWith("deg")) {
        angleDeg = parseFloat(first);
        stopStart = 1;
      } else if (first.startsWith("to ")) {
        if (first.includes("right") && first.includes("bottom")) angleDeg = 135;
        else if (first.includes("left") && first.includes("bottom")) angleDeg = 225;
        else if (first.includes("right") && first.includes("top")) angleDeg = 45;
        else if (first.includes("left") && first.includes("top")) angleDeg = 315;
        else if (first.includes("right")) angleDeg = 90;
        else if (first.includes("left")) angleDeg = 270;
        else if (first.includes("top")) angleDeg = 0;
        else angleDeg = 180;
        stopStart = 1;
      }
      const stops = parseGradientStops(parts.slice(stopStart));
      if (stops.length < 2) return null;
      const rad = ((angleDeg - 90) * Math.PI) / 180;
      const x1 = 50 - Math.cos(rad) * 50;
      const y1 = 50 - Math.sin(rad) * 50;
      const x2 = 50 + Math.cos(rad) * 50;
      const y2 = 50 + Math.sin(rad) * 50;
      const id = "lg_" + ++defCounter;
      const stopXml = stops
        .map(
          (st) =>
            '<stop offset="' + st.offset + '" stop-color="' + st.hex + '"' + (st.alpha < 1 ? ' stop-opacity="' + st.alpha + '"' : "") + "/>",
        )
        .join("");
      defs.push(
        '<linearGradient id="' + id + '" x1="' + num(x1) + '%" y1="' + num(y1) + '%" x2="' + num(x2) + '%" y2="' + num(y2) + '%">' + stopXml + "</linearGradient>",
      );
      return id;
    }

    function addRadialGradient(raw) {
      const inside = raw.slice(raw.indexOf("(") + 1, raw.lastIndexOf(")"));
      const parts = splitTopLevelCommas(inside);
      if (parts.length < 2) return null;
      let stopStart = 0;
      let cx = 50;
      let cy = 50;
      const first = parts[0].toLowerCase();
      if (first.includes("circle") || first.includes("ellipse") || first.includes("at ")) {
        const at = first.match(/at\\s+([\\d.]+%)\\s+([\\d.]+%)/);
        if (at) {
          cx = parseFloat(at[1]);
          cy = parseFloat(at[2]);
        }
        stopStart = 1;
      }
      const stops = parseGradientStops(parts.slice(stopStart));
      if (stops.length < 2) return null;
      const id = "rg_" + ++defCounter;
      const stopXml = stops
        .map(
          (st) =>
            '<stop offset="' + st.offset + '" stop-color="' + st.hex + '"' + (st.alpha < 1 ? ' stop-opacity="' + st.alpha + '"' : "") + "/>",
        )
        .join("");
      defs.push(
        '<radialGradient id="' + id + '" cx="' + num(cx) + '%" cy="' + num(cy) + '%" r="65%">' + stopXml + "</radialGradient>",
      );
      return id;
    }

    function extractRadius(cs, w, h) {
      const tl = parseFloat(cs.borderTopLeftRadius) || 0;
      const tr = parseFloat(cs.borderTopRightRadius) || 0;
      const br = parseFloat(cs.borderBottomRightRadius) || 0;
      const bl = parseFloat(cs.borderBottomLeftRadius) || 0;
      const avg = (tl + tr + br + bl) / 4;
      return Math.max(0, Math.min(avg, w / 2, h / 2));
    }

    function normalizeFontFamily(ff) {
      if (!ff) return "Manrope, system-ui, sans-serif";
      return ff.replace(/"/g, "'");
    }

    function intersectRect(a, b) {
      if (!b) return a;
      const left = Math.max(a.left, b.left);
      const top = Math.max(a.top, b.top);
      const right = Math.min(a.right, b.right);
      const bottom = Math.min(a.bottom, b.bottom);
      if (right <= left || bottom <= top) return null;
      return { left, top, right, bottom, width: right - left, height: bottom - top };
    }

    function cloneSvgNode(el, rect, parentColor) {
      const vbAttr = el.getAttribute("viewBox");
      let vbX = 0, vbY = 0, vbW = rect.width, vbH = rect.height;
      if (vbAttr) {
        const parts = vbAttr.trim().split(/[\\s,]+/).map(Number);
        if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
          [vbX, vbY, vbW, vbH] = parts;
        }
      }
      const sx = rect.width / (vbW || 1);
      const sy = rect.height / (vbH || 1);
      const tx = rect.left - vbX * sx;
      const ty = rect.top - vbY * sy;

      function serializeSvgChild(node) {
        if (node.nodeType !== 1) return "";
        const tag = node.tagName.toLowerCase();
        if (["defs", "style", "title", "desc", "script"].includes(tag)) return "";
        const ncs = getComputedStyle(node);
        if (ncs.display === "none" || ncs.visibility === "hidden") return "";
        const attrs = [];
        const skip = new Set(["class", "xmlns", "style", "data-testid"]);
        for (const a of node.attributes) {
          if (skip.has(a.name)) continue;
          let val = a.value;
          if ((a.name === "fill" || a.name === "stroke") && val === "currentColor") {
            val = parentColor.hex;
          }
          attrs.push(a.name + '="' + esc(val) + '"');
        }
        // Resolve computed fill/stroke if missing on shapes
        if (["path", "circle", "rect", "ellipse", "line", "polyline", "polygon"].includes(tag)) {
          if (!node.hasAttribute("fill")) {
            const cf = parseColor(ncs.fill);
            if (cf.alpha > 0) attrs.push('fill="' + cf.hex + '"' + (cf.alpha < 1 ? ' fill-opacity="' + cf.alpha + '"' : ""));
            else attrs.push('fill="none"');
          }
          if (!node.hasAttribute("stroke")) {
            const cst = parseColor(ncs.stroke);
            if (cst.alpha > 0) {
              attrs.push('stroke="' + cst.hex + '"' + (cst.alpha < 1 ? ' stroke-opacity="' + cst.alpha + '"' : ""));
              const sw = parseFloat(ncs.strokeWidth);
              if (sw > 0 && !node.hasAttribute("stroke-width")) attrs.push('stroke-width="' + num(sw) + '"');
            }
          }
        }
        let inner = "";
        for (const child of node.childNodes) {
          inner += serializeSvgChild(child);
        }
        if (inner) return "<" + tag + " " + attrs.join(" ") + ">" + inner + "</" + tag + ">";
        return "<" + tag + " " + attrs.join(" ") + "/>";
      }

      let body = "";
      for (const child of el.childNodes) {
        body += serializeSvgChild(child);
      }
      if (!body.trim()) return "";
      const fillAttr = parentColor.alpha > 0 ? ' fill="' + parentColor.hex + '"' : "";
      return '<g transform="translate(' + num(tx) + "," + num(ty) + ") scale(" + num(sx) + "," + num(sy) + ')"' + fillAttr + ">" + body + "</g>";
    }

    function renderTextNode(textNode, parentEl, cs, clipRect) {
      const raw = textNode.nodeValue || "";
      if (!raw.trim()) return "";
      const color = parseColor(cs.color);
      if (color.alpha <= 0.01) return "";
      const fontSize = parseFloat(cs.fontSize) || 14;
      const fontWeight = cs.fontWeight || "400";
      const fontFamily = normalizeFontFamily(cs.fontFamily);
      const letterSpacing = cs.letterSpacing && cs.letterSpacing !== "normal" ? cs.letterSpacing : "";
      const lineHeight = parseFloat(cs.lineHeight) || fontSize * 1.25;
      const textTransform = cs.textTransform || "none";

      function applyTransform(t) {
        if (textTransform === "uppercase") return t.toUpperCase();
        if (textTransform === "lowercase") return t.toLowerCase();
        return t;
      }

      const range = document.createRange();
      range.selectNodeContents(textNode);
      const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0.5 && r.height > 0.5);
      if (!rects.length) return "";

      // Check viewport intersection with overall range
      const overall = range.getBoundingClientRect();
      if (!intersectRect(overall, clipRect)) return "";

      const baseAttrs =
        'font-family="' + esc(fontFamily) + '" font-size="' + num(fontSize) + '" font-weight="' + esc(fontWeight) + '" fill="' + color.hex + '"' +
        (color.alpha < 1 ? ' fill-opacity="' + color.alpha + '"' : "") +
        (letterSpacing ? ' letter-spacing="' + esc(letterSpacing) + '"' : "") +
        ' xml:space="preserve"';

      // Group single line cleanly or split multi-line by character offsets
      if (rects.length === 1) {
        const r = rects[0];
        const baselineY = r.top + (r.height + fontSize * 0.72) / 2;
        const text = applyTransform(raw.replace(/\\s+/g, " ").trim());
        if (!text) return "";
        return '<text x="' + num(r.left) + '" y="' + num(baselineY) + '" ' + baseAttrs + ">" + esc(text) + "</text>";
      }

      // Multi-line text splitting via binary-free character walk
      const lines = [];
      let currentTop = null;
      let currentLeft = 0;
      let currentText = "";
      let currentHeight = lineHeight;
      const chRange = document.createRange();
      for (let i = 0; i < raw.length; i++) {
        chRange.setStart(textNode, i);
        chRange.setEnd(textNode, i + 1);
        const cr = chRange.getBoundingClientRect();
        if (cr.width <= 0 && cr.height <= 0) {
          if (raw[i] === " " || raw[i] === "\\n") {
            if (raw[i] === "\\n" && currentText.trim()) {
              lines.push({ left: currentLeft, top: currentTop ?? overall.top, height: currentHeight, text: currentText });
              currentText = "";
              currentTop = null;
            } else {
              currentText += " ";
            }
          }
          continue;
        }
        if (currentTop === null || Math.abs(cr.top - currentTop) > fontSize * 0.55) {
          if (currentText.trim()) {
            lines.push({ left: currentLeft, top: currentTop, height: currentHeight, text: currentText });
          }
          currentTop = cr.top;
          currentLeft = cr.left;
          currentHeight = cr.height || lineHeight;
          currentText = raw[i];
        } else {
          currentText += raw[i];
        }
      }
      if (currentText.trim()) {
        lines.push({ left: currentLeft, top: currentTop ?? overall.top, height: currentHeight, text: currentText });
      }

      return lines
        .map((ln) => {
          const t = applyTransform(ln.text.replace(/\\s+/g, " ").trim());
          if (!t) return "";
          const baselineY = ln.top + (ln.height + fontSize * 0.72) / 2;
          return '<text x="' + num(ln.left) + '" y="' + num(baselineY) + '" ' + baseAttrs + ">" + esc(t) + "</text>";
        })
        .join("");
    }

    function getSortedChildren(el) {
      const children = Array.from(el.childNodes);
      const indexed = children.map((node, idx) => {
        if (node.nodeType !== 1) return { node, idx, z: 0 };
        const cs = getComputedStyle(node);
        const pos = cs.position;
        const rawZ = cs.zIndex;
        const z = pos !== "static" && rawZ !== "auto" ? parseInt(rawZ, 10) || 0 : 0;
        return { node, idx, z };
      });
      indexed.sort((a, b) => (a.z !== b.z ? a.z - b.z : a.idx - b.idx));
      return indexed.map((x) => x.node);
    }

    function walk(node, clipRect, inheritedOpacity) {
      if (node.nodeType === 3) {
        const parent = node.parentElement;
        if (!parent) return "";
        return renderTextNode(node, parent, getComputedStyle(parent), clipRect);
      }
      if (node.nodeType !== 1) return "";
      const el = node;
      const tag = el.tagName.toLowerCase();
      if (["script", "style", "noscript", "meta", "link", "head", "title"].includes(tag)) {
        return "";
      }

      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden") return "";
      const ownOpacity = parseFloat(cs.opacity);
      const effOpacity = Number.isFinite(ownOpacity) ? ownOpacity : 1;
      if (effOpacity <= 0.01 || inheritedOpacity * effOpacity <= 0.01) return "";

      const rect = el.getBoundingClientRect();
      const hasBox = rect.width > 0.5 && rect.height > 0.5;
      const visibleBox = hasBox ? intersectRect(rect, clipRect) : null;

      // Skip elements fully outside viewport/clip unless they might have overflowing positioned children
      const overflowClips =
        cs.overflow === "hidden" ||
        cs.overflow === "clip" ||
        cs.overflow === "auto" ||
        cs.overflow === "scroll" ||
        cs.overflowX === "hidden" ||
        cs.overflowY === "hidden";

      if (overflowClips && hasBox && !visibleBox) {
        return "";
      }

      const parts = [];
      const radius = hasBox ? extractRadius(cs, rect.width, rect.height) : 0;
      const isRootBg = tag === "html" || tag === "body";

      // Background fill & gradients
      if (hasBox && visibleBox && !isRootBg) {
        const bg = parseColor(cs.backgroundColor);
        if (bg.alpha > 0.01) {
          parts.push(
            '<rect x="' + num(rect.left) + '" y="' + num(rect.top) + '" width="' + num(rect.width) + '" height="' + num(rect.height) + '"' +
              (radius > 0.1 ? ' rx="' + num(radius) + '" ry="' + num(radius) + '"' : "") +
              ' fill="' + bg.hex + '"' + (bg.alpha < 1 ? ' fill-opacity="' + bg.alpha + '"' : "") + "/>",
          );
        }

        const bgImg = cs.backgroundImage;
        if (bgImg && bgImg !== "none") {
          if (bgImg.includes("linear-gradient(")) {
            const start = bgImg.indexOf("linear-gradient(");
            let depth = 0, end = start;
            for (let i = start; i < bgImg.length; i++) {
              if (bgImg[i] === "(") depth++;
              else if (bgImg[i] === ")") {
                depth--;
                if (depth === 0) { end = i; break; }
              }
            }
            const gradId = addLinearGradient(bgImg.slice(start, end + 1));
            if (gradId) {
              parts.push(
                '<rect x="' + num(rect.left) + '" y="' + num(rect.top) + '" width="' + num(rect.width) + '" height="' + num(rect.height) + '"' +
                  (radius > 0.1 ? ' rx="' + num(radius) + '" ry="' + num(radius) + '"' : "") +
                  ' fill="url(#' + gradId + ')"/>',
              );
            }
          } else if (bgImg.includes("radial-gradient(")) {
            const start = bgImg.indexOf("radial-gradient(");
            let depth = 0, end = start;
            for (let i = start; i < bgImg.length; i++) {
              if (bgImg[i] === "(") depth++;
              else if (bgImg[i] === ")") {
                depth--;
                if (depth === 0) { end = i; break; }
              }
            }
            const gradId = addRadialGradient(bgImg.slice(start, end + 1));
            if (gradId) {
              parts.push(
                '<rect x="' + num(rect.left) + '" y="' + num(rect.top) + '" width="' + num(rect.width) + '" height="' + num(rect.height) + '"' +
                  (radius > 0.1 ? ' rx="' + num(radius) + '" ry="' + num(radius) + '"' : "") +
                  ' fill="url(#' + gradId + ')"/>',
              );
            }
          }
        }

        // Borders
        const bt = parseFloat(cs.borderTopWidth) || 0;
        const br = parseFloat(cs.borderRightWidth) || 0;
        const bb = parseFloat(cs.borderBottomWidth) || 0;
        const bl = parseFloat(cs.borderLeftWidth) || 0;
        if (bt > 0 && br > 0 && bb > 0 && bl > 0 && Math.abs(bt - br) < 0.2 && Math.abs(bt - bb) < 0.2) {
          const bc = parseColor(cs.borderTopColor);
          if (bc.alpha > 0.01) {
            parts.push(
              '<rect x="' + num(rect.left + bt / 2) + '" y="' + num(rect.top + bt / 2) + '" width="' + num(Math.max(0, rect.width - bt)) + '" height="' + num(Math.max(0, rect.height - bt)) + '"' +
                (radius > 0.1 ? ' rx="' + num(radius) + '" ry="' + num(radius) + '"' : "") +
                ' fill="none" stroke="' + bc.hex + '"' + (bc.alpha < 1 ? ' stroke-opacity="' + bc.alpha + '"' : "") +
                ' stroke-width="' + num(bt) + '"/>',
            );
          }
        } else {
          if (bt > 0) {
            const c = parseColor(cs.borderTopColor);
            if (c.alpha > 0.01) parts.push('<line x1="' + num(rect.left) + '" y1="' + num(rect.top + bt / 2) + '" x2="' + num(rect.right) + '" y2="' + num(rect.top + bt / 2) + '" stroke="' + c.hex + '" stroke-opacity="' + c.alpha + '" stroke-width="' + num(bt) + '"/>');
          }
          if (bb > 0) {
            const c = parseColor(cs.borderBottomColor);
            if (c.alpha > 0.01) parts.push('<line x1="' + num(rect.left) + '" y1="' + num(rect.bottom - bb / 2) + '" x2="' + num(rect.right) + '" y2="' + num(rect.bottom - bb / 2) + '" stroke="' + c.hex + '" stroke-opacity="' + c.alpha + '" stroke-width="' + num(bb) + '"/>');
          }
          if (bl > 0) {
            const c = parseColor(cs.borderLeftColor);
            if (c.alpha > 0.01) parts.push('<line x1="' + num(rect.left + bl / 2) + '" y1="' + num(rect.top) + '" x2="' + num(rect.left + bl / 2) + '" y2="' + num(rect.bottom) + '" stroke="' + c.hex + '" stroke-opacity="' + c.alpha + '" stroke-width="' + num(bl) + '"/>');
          }
          if (br > 0) {
            const c = parseColor(cs.borderRightColor);
            if (c.alpha > 0.01) parts.push('<line x1="' + num(rect.right - br / 2) + '" y1="' + num(rect.top) + '" x2="' + num(rect.right - br / 2) + '" y2="' + num(rect.bottom) + '" stroke="' + c.hex + '" stroke-opacity="' + c.alpha + '" stroke-width="' + num(br) + '"/>');
          }
        }
      }

      // Special tags
      if (tag === "svg") {
        if (visibleBox) {
          parts.push(cloneSvgNode(el, rect, parseColor(cs.color)));
        }
        return parts.join("");
      }

      if (tag === "img") {
        if (visibleBox) {
          const src = el.currentSrc || el.getAttribute("src") || "";
          if (src) {
            const clipAttr = radius > 0.1 ? ' clip-path="url(#' + addClipRect(rect.left, rect.top, rect.width, rect.height, radius) + ')"' : "";
            parts.push(
              '<image href="' + esc(src) + '" x="' + num(rect.left) + '" y="' + num(rect.top) + '" width="' + num(rect.width) + '" height="' + num(rect.height) + '" preserveAspectRatio="xMidYMid slice"' + clipAttr + "/>",
            );
          }
        }
        return parts.join("");
      }

      if (tag === "canvas") {
        if (visibleBox) {
          try {
            const dataUrl = el.toDataURL("image/png");
            if (dataUrl && dataUrl.length > 100) {
              const clipAttr = radius > 0.1 ? ' clip-path="url(#' + addClipRect(rect.left, rect.top, rect.width, rect.height, radius) + ')"' : "";
              parts.push(
                '<image href="' + dataUrl + '" x="' + num(rect.left) + '" y="' + num(rect.top) + '" width="' + num(rect.width) + '" height="' + num(rect.height) + '" preserveAspectRatio="none"' + clipAttr + "/>",
              );
            }
          } catch {
            // Ignore tainted/unreadable canvas
          }
        }
        return parts.join("");
      }

      if (tag === "input" || tag === "textarea") {
        if (visibleBox) {
          const type = (el.getAttribute("type") || "text").toLowerCase();
          if (type !== "checkbox" && type !== "radio" && type !== "range" && type !== "file" && type !== "hidden") {
            const val = el.value || el.getAttribute("placeholder") || "";
            if (val) {
              const isPlaceholder = !el.value;
              const col = parseColor(isPlaceholder ? cs.color : cs.color);
              const padL = parseFloat(cs.paddingLeft) || 10;
              const fs = parseFloat(cs.fontSize) || 14;
              parts.push(
                '<text x="' + num(rect.left + padL) + '" y="' + num(rect.top + rect.height / 2 + fs * 0.35) + '"' +
                  ' font-family="' + esc(normalizeFontFamily(cs.fontFamily)) + '" font-size="' + num(fs) + '"' +
                  ' fill="' + col.hex + '" fill-opacity="' + (isPlaceholder ? num(col.alpha * 0.5) : col.alpha) + '">' + esc(val) + "</text>",
              );
            }
          }
        }
        return parts.join("");
      }

      // Recurse into children with optional overflow clip
      const nextClip = overflowClips && hasBox ? intersectRect(rect, clipRect) : clipRect;
      const childParts = [];
      for (const child of getSortedChildren(el)) {
        const xml = walk(child, nextClip || clipRect, inheritedOpacity * effOpacity);
        if (xml) childParts.push(xml);
      }

      if (childParts.length > 0) {
        if (overflowClips && hasBox && visibleBox) {
          const cid = addClipRect(rect.left, rect.top, rect.width, rect.height, radius);
          parts.push('<g clip-path="url(#' + cid + ')">' + childParts.join("") + "</g>");
        } else {
          parts.push(childParts.join(""));
        }
      }

      if (!parts.length) return "";
      const joined = parts.join("");
      const semantic =
        el.getAttribute("data-design-name") ||
        el.getAttribute("aria-label") ||
        el.id ||
        "";
      const wrapOpacity = effOpacity < 0.99 ? ' opacity="' + num(effOpacity) + '"' : "";
      if (semantic || wrapOpacity) {
        const idAttr = semantic ? ' id="' + uniqueId(semantic) + '"' : "";
        return "<g" + idAttr + wrapOpacity + ">" + joined + "</g>";
      }
      return joined;
    }

    const viewport = { left: 0, top: 0, right: W, bottom: H, width: W, height: H };
    const bodyBg = parseColor(getComputedStyle(document.body).backgroundColor);
    const htmlBg = parseColor(getComputedStyle(document.documentElement).backgroundColor);
    const bgHex = bodyBg.alpha > 0.05 ? bodyBg.hex : htmlBg.alpha > 0.05 ? htmlBg.hex : "#0b0c10";

    const content = walk(document.body, viewport, 1);

    return (
      '<?xml version="1.0" encoding="UTF-8"?>\\n' +
      '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + " " + H + '">\\n' +
      "<title>" + esc(TITLE) + "</title>\\n" +
      "<defs>\\n" + defs.join("\\n") + "\\n</defs>\\n" +
      '<rect id="background" x="0" y="0" width="' + W + '" height="' + H + '" fill="' + bgHex + '"/>\\n' +
      content +
      "\\n</svg>"
    );
  })()`;
}
