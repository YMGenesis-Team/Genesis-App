import fs from "node:fs";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const host = process.env.TAURI_DEV_HOST;
const ICONS_MANIFEST_ID = "virtual:icons-manifest";
const RESOLVED_ICONS_MANIFEST_ID = `\0${ICONS_MANIFEST_ID}`;
const ICONS_MANIFEST_PATH = path.resolve(__dirname, "public/icons/icons.json");

function genesisIconsManifestPlugin(): Plugin {
  return {
    name: "genesis-icons-manifest",
    resolveId(id) {
      if (id === ICONS_MANIFEST_ID) return RESOLVED_ICONS_MANIFEST_ID;
      return null;
    },
    load(id) {
      if (id === RESOLVED_ICONS_MANIFEST_ID) {
        this.addWatchFile(ICONS_MANIFEST_PATH);
        const raw = fs.readFileSync(ICONS_MANIFEST_PATH, "utf8");
        return `export default ${raw};`;
      }
      return null;
    },
    handleHotUpdate(ctx) {
      if (path.resolve(ctx.file) === ICONS_MANIFEST_PATH) {
        const mod = ctx.server.moduleGraph.getModuleById(
          RESOLVED_ICONS_MANIFEST_ID
        );
        if (mod) {
          ctx.server.moduleGraph.invalidateModule(mod);
          return [mod];
        }
      }
      return undefined;
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), genesisIconsManifestPlugin()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      ignored: ["**/src-tauri/**", "**/crates/**"],
    },
  },
});
