/// <reference types="vite/client" />

declare module "virtual:icons-manifest" {
  import type { IconsManifest } from "./icons/types";
  const manifest: IconsManifest;
  export default manifest;
}
