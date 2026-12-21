import assert from "node:assert/strict";
import test from "node:test";
import {
  inferRenderMode,
  normalizeIconUrl,
  resolveIconSpec,
  resolveStationIconSpec,
} from "../src/icons/resolveIcon.ts";
import type { IconsManifest } from "../src/icons/types.ts";

const SAMPLE_MANIFEST: IconsManifest = {
  version: 1,
  ui: {
    SvgString: "custom/my-heart.svg",
    PngString: "custom/my-heart.png",
    WebpString: "custom/my-heart.webp",
    WithVariants: {
      default: "ui/regular/star.svg",
      variants: {
        regular: "ui/regular/star.svg",
        fill: "ui/fill/star.svg",
        bold: "custom/star-bold.png",
      },
      scale: 1.15,
    },
    TopLevelWeights: {
      regular: "ui/regular/play.svg",
      fill: "custom/play-fill.png",
    },
    ForceTintPng: {
      default: "custom/mask-icon.png",
      colorMode: "tint",
    },
    ForceOriginalSvg: {
      default: "custom/multicolor.svg",
      colorMode: "original",
    },
  },
  custom: {
    Wave: "custom/wave.svg",
  },
  stations: {
    "genre:rock": "stations/rock.png",
    "mood:chill": {
      default: "stations/chill.svg",
      colorMode: "tint",
      scale: 0.9,
    },
  },
};

test("normalizeIconUrl prefixes relative paths with /icons/ and preserves absolute/data URLs", () => {
  assert.equal(normalizeIconUrl("ui/regular/heart.svg"), "/icons/ui/regular/heart.svg");
  assert.equal(normalizeIconUrl("./custom/icon.png"), "/icons/custom/icon.png");
  assert.equal(normalizeIconUrl("/GenesisWaveWhite.svg"), "/GenesisWaveWhite.svg");
  assert.equal(normalizeIconUrl("https://example.com/a.png"), "https://example.com/a.png");
  assert.equal(normalizeIconUrl("data:image/png;base64,abc"), "data:image/png;base64,abc");
});

test("inferRenderMode chooses tint for SVG and original for raster formats", () => {
  assert.equal(inferRenderMode("/icons/a.svg"), "tint");
  assert.equal(inferRenderMode("/icons/a.svg?v=2#hash"), "tint");
  assert.equal(inferRenderMode("data:image/svg+xml;base64,abc"), "tint");
  assert.equal(inferRenderMode("/icons/a.png"), "original");
  assert.equal(inferRenderMode("/icons/a.webp"), "original");
  assert.equal(inferRenderMode("/icons/a.jpg"), "original");
  assert.equal(inferRenderMode("/icons/a.png", "tint"), "tint");
  assert.equal(inferRenderMode("/icons/a.svg", "original"), "original");
});

test("resolveIconSpec handles string shorthand for SVG and raster formats", () => {
  assert.deepEqual(resolveIconSpec(SAMPLE_MANIFEST, "SvgString", "fill"), {
    url: "/icons/custom/my-heart.svg",
    renderMode: "tint",
    scale: 1,
  });
  assert.deepEqual(resolveIconSpec(SAMPLE_MANIFEST, "PngString", "bold"), {
    url: "/icons/custom/my-heart.png",
    renderMode: "original",
    scale: 1,
  });
  assert.deepEqual(resolveIconSpec(SAMPLE_MANIFEST, "WebpString"), {
    url: "/icons/custom/my-heart.webp",
    renderMode: "original",
    scale: 1,
  });
});

test("resolveIconSpec handles variants, fallback chain, scale, and colorMode overrides", () => {
  assert.deepEqual(resolveIconSpec(SAMPLE_MANIFEST, "WithVariants", "fill"), {
    url: "/icons/ui/fill/star.svg",
    renderMode: "tint",
    scale: 1.15,
  });
  // Variant replaced with PNG automatically switches to original mode
  assert.deepEqual(resolveIconSpec(SAMPLE_MANIFEST, "WithVariants", "bold"), {
    url: "/icons/custom/star-bold.png",
    renderMode: "original",
    scale: 1.15,
  });
  // Missing weight falls back to default
  assert.deepEqual(resolveIconSpec(SAMPLE_MANIFEST, "WithVariants", "duotone"), {
    url: "/icons/ui/regular/star.svg",
    renderMode: "tint",
    scale: 1.15,
  });
  // Top-level weight shorthand
  assert.deepEqual(resolveIconSpec(SAMPLE_MANIFEST, "TopLevelWeights", "fill"), {
    url: "/icons/custom/play-fill.png",
    renderMode: "original",
    scale: 1,
  });
  // Missing default falls back to regular/bold/fill order
  assert.deepEqual(resolveIconSpec(SAMPLE_MANIFEST, "TopLevelWeights", "duotone"), {
    url: "/icons/ui/regular/play.svg",
    renderMode: "tint",
    scale: 1,
  });
  // Explicit colorMode overrides
  assert.deepEqual(resolveIconSpec(SAMPLE_MANIFEST, "ForceTintPng"), {
    url: "/icons/custom/mask-icon.png",
    renderMode: "tint",
    scale: 1,
  });
  assert.deepEqual(resolveIconSpec(SAMPLE_MANIFEST, "ForceOriginalSvg"), {
    url: "/icons/custom/multicolor.svg",
    renderMode: "original",
    scale: 1,
  });
  // Lookup falls through ui -> custom when section omitted
  assert.deepEqual(resolveIconSpec(SAMPLE_MANIFEST, "Wave"), {
    url: "/icons/custom/wave.svg",
    renderMode: "tint",
    scale: 1,
  });
  // Unknown icon returns null
  assert.equal(resolveIconSpec(SAMPLE_MANIFEST, "DoesNotExist"), null);
});

test("resolveStationIconSpec prioritizes icons.json overrides over backend-cached fallback", () => {
  assert.deepEqual(
    resolveStationIconSpec(SAMPLE_MANIFEST, "genre:rock", "data:image/png;base64,cached"),
    {
      url: "/icons/stations/rock.png",
      renderMode: "original",
      scale: 1,
    }
  );
  assert.deepEqual(
    resolveStationIconSpec(SAMPLE_MANIFEST, "mood:chill", "https://example.com/chill.png"),
    {
      url: "/icons/stations/chill.svg",
      renderMode: "tint",
      scale: 0.9,
    }
  );
  assert.deepEqual(
    resolveStationIconSpec(SAMPLE_MANIFEST, "genre:jazz", "data:image/png;base64,cached"),
    {
      url: "data:image/png;base64,cached",
      renderMode: "original",
      scale: 1,
    }
  );
  assert.equal(resolveStationIconSpec(SAMPLE_MANIFEST, "genre:jazz", null), null);
});
