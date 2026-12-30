export type AddonPermission =
  // Safe
  | "player.read"
  | "queue.read"
  | "library.read"
  | "catalog.read"
  | "lyrics.read"
  | "stats.read"
  | "account.read"
  | "storage"
  | "ui.toast"
  | "ui.settings"
  // Standard
  | "player.control"
  | "queue.write"
  | "wave.control"
  | "ui.slots"
  | "audio.visualizer"
  | "eq.control"
  | "clipboard.write"
  | "lyrics.provider"
  | "ui.hotkeys"
  | "system.notify"
  // Elevated
  | "library.write"
  | "ui.css"
  | "network"
  | "devices.control"
  | "lyrics.write"
  | "system.openUrl"
  | "server.local"
  | "hud.window"
  // Dangerous
  | "library.delete"
  | "stats.clear"
  | "network.any"
  | "offline.manage";

export type AddonPlatform = "both" | "android" | "windows";

export type PermissionRisk = "safe" | "standard" | "elevated" | "dangerous";

export type SettingsSchemaFieldType =
  | "toggle"
  | "boolean"
  | "text"
  | "string"
  | "password"
  | "number"
  | "range"
  | "select"
  | "textarea"
  | "color"
  | "section"
  | "button";

export interface SettingsSchemaOption {
  value: string;
  label: string;
}

export interface SettingsVisibleIf {
  key: string;
  equals?: string | number | boolean;
  notEquals?: string | number | boolean;
}

export interface SettingsSchemaField {
  key: string;
  type: SettingsSchemaFieldType;
  label: string;
  description?: string;
  default?: string | number | boolean;
  placeholder?: string;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  buttonLabel?: string;
  visibleIf?: SettingsVisibleIf;
  options?: SettingsSchemaOption[];
}

export interface AddonManifest {
  id: string;
  name: string;
  version: string;
  apiVersion: number;
  platform: AddonPlatform;
  main: string;
  description: string;
  author: string;
  homepage?: string | null;
  icon?: string | null;
  permissions: AddonPermission[];
  networkDomains: string[];
  styles: string[];
  settingsSchema: SettingsSchemaField[];
  settingsPage?: string | null;
  minAppVersion?: string | null;
  updateUrl?: string | null;
}

export interface InstalledAddon {
  id: string;
  folderName: string;
  valid: boolean;
  compatible: boolean;
  incompatibleReason?: string | null;
  error?: string | null;
  manifest?: AddonManifest | null;
  enabled: boolean;
  approvedPermissions: AddonPermission[];
  approvedNetworkDomains: string[];
  needsPermissionApproval: boolean;
  installedAt: number;
  iconDataUrl?: string | null;
  sourceUrl?: string | null;
  registryUrl?: string | null;
  official?: boolean;
}

export type AddonSafeModeReason = "cli" | "crash-guard";

export interface AddonBootStartResponse {
  safeMode: boolean;
  reason: AddonSafeModeReason | null;
}

export interface AddonListResponse {
  globalEnabled: boolean;
  autoUpdate?: boolean;
  safeMode?: boolean;
  safeModeReason?: AddonSafeModeReason | null;
  devMode?: boolean;
  addonsDir: string;
  officialRegistryUrl?: string;
  customRegistries?: string[];
  addons: InstalledAddon[];
}

export interface CatalogAddonEntry {
  id: string;
  name: string;
  version: string;
  platform: AddonPlatform;
  minAppVersion?: string | null;
  author: string;
  description: string;
  tags: string[];
  iconUrl?: string | null;
  downloadUrl: string;
  sha256?: string | null;
  homepage?: string | null;
  permissions: AddonPermission[];
  networkDomains: string[];
  registryName: string;
  registryUrl: string;
  compatible: boolean;
  incompatibleReason?: string | null;
  official?: boolean;
}

export interface CatalogRegistryStatus {
  url: string;
  name: string;
  ok: boolean;
  error?: string | null;
  addonCount: number;
}

export interface AddonCatalogResponse {
  registries: CatalogRegistryStatus[];
  addons: CatalogAddonEntry[];
  fetchedAt: number;
}

export interface AddonUpdateInfo {
  addonId: string;
  currentVersion: string;
  latestVersion: string;
  downloadUrl: string;
  sha256?: string | null;
  registryUrl?: string | null;
  notes?: string | null;
  requiresPermissionApproval?: boolean;
}

export interface AddonAutoInstallResult {
  status:
    | "updated"
    | "already_up_to_date"
    | "needs_permission_approval"
    | "incompatible"
    | "uninstalled"
    | string;
  addon?: InstalledAddon | null;
  reason?: string | null;
}

export interface AddonPackResult {
  fileName: string;
  outputPath: string;
  sizeBytes: number;
  sha256: string;
}

export type AddonTemplateKind = "minimal" | "page" | "visualizer" | "scrobbler";

export interface AddonCreateTemplateRequest {
  id: string;
  name: string;
  author?: string;
  platform: AddonPlatform;
  template: AddonTemplateKind;
}

export interface AddonStyleAsset {
  path: string;
  css: string;
}

export interface AddonBundle {
  manifest: AddonManifest;
  mainCode: string;
  styles: AddonStyleAsset[];
  files: Record<string, string>;
  assets?: Record<string, string>;
  approvedPermissions: AddonPermission[];
  approvedNetworkDomains: string[];
}

export type AddonRuntimeStatus = "stopped" | "running" | "error";

export interface AddonLogEntry {
  id: number;
  ts: number;
  level: "log" | "info" | "warn" | "error";
  source: string;
  message: string;
}

export interface AddonPageRegistration {
  addonId: string;
  id: string;
  title: string;
  icon?: string;
  file: string;
}

export interface AddonPlayerBarButton {
  addonId: string;
  id: string;
  title: string;
  icon: string;
  active?: boolean;
  badge?: string;
}

export interface AddonContextMenuItem {
  addonId: string;
  id: string;
  label: string;
  icon?: string;
}

export interface AddonNowPlayingWidget {
  addonId: string;
  id: string;
  title: string;
  icon?: string;
  file: string;
  height?: number;
}

export type AddonEntityKind = "album" | "artist" | "playlist";

export interface AddonEntityMenuItem {
  addonId: string;
  id: string;
  entity: AddonEntityKind;
  label: string;
  icon?: string;
}

export interface AddonStatusBadge {
  addonId: string;
  id: string;
  text: string;
  icon?: string;
  tooltip?: string;
  clickable?: boolean;
}

export interface AddonHomeSection {
  addonId: string;
  id: string;
  title: string;
  file: string;
  height?: number;
  order?: number;
}

export interface AddonHotkeyRegistration {
  addonId: string;
  id: string;
  shortcut: string;
  description?: string;
}

export interface AddonLyricsProviderRegistration {
  addonId: string;
  id: string;
  name: string;
  priority: number;
  supportsTranslation?: boolean;
}

export interface AddonSettingsTabRegistration {
  addonId: string;
  id: string;
  label: string;
  subtitle?: string;
  icon?: string;
  file?: string;
}

export interface AddonShellConfig {
  addonId: string;
  bentoEnabled?: boolean;
  bentoGap?: number;
  bentoRadius?: number;
  bentoSplitSidebar?: boolean;
  bentoEditMode?: boolean;
  sidebarProfileButton?: boolean;
}

export interface AddonToastItem {
  id: string;
  addonId: string;
  addonName: string;
  message: string;
  kind: "info" | "success" | "warning" | "error";
  createdAt: number;
}

export type AddonModalRequest =
  | {
      kind: "alert";
      requestId: string;
      addonId: string;
      addonName: string;
      title: string;
      message: string;
      resolve: () => void;
    }
  | {
      kind: "confirm";
      requestId: string;
      addonId: string;
      addonName: string;
      title: string;
      message: string;
      resolve: (ok: boolean) => void;
    }
  | {
      kind: "iframe";
      requestId: string;
      addonId: string;
      addonName: string;
      title: string;
      file: string;
      width?: number;
      height?: number;
      data?: unknown;
      resolve: () => void;
    };

export interface AddonNetFetchRequest {
  url: string;
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  responseType?: "text" | "json" | "base64";
}

export interface AddonNetFetchResponse {
  status: number;
  statusText: string;
  ok: boolean;
  url: string;
  headers: Record<string, string>;
  body: string;
  isBase64: boolean;
}

export interface AddonServerInfo {
  serverId: string;
  host: string;
  port: number;
  url: string;
}

export interface AddonServerStartOptions {
  serverId?: string;
  port?: number;
  staticDir?: string;
  enableRequestHandler?: boolean;
}

export interface AddonHttpResponse {
  status?: number;
  headers?: Record<string, string>;
  body?: string;
}

export interface AddonHudInit {
  addonId: string;
  hudId: string;
  label: string;
  srcdoc: string;
  token: string;
  interactive: boolean;
}

export interface AddonHudOpenOptions {
  hudId: string;
  srcdoc: string;
  token: string;
  width: number;
  height: number;
  x?: number;
  y?: number;
  position?:
    | "top-left"
    | "top-center"
    | "top-right"
    | "bottom-left"
    | "bottom-center"
    | "bottom-right"
    | "center";
  interactive?: boolean;
  alwaysOnTop?: boolean;
  skipTaskbar?: boolean;
  resizable?: boolean;
  autoHideMs?: number;
}

export interface AddonHudUpdatePatch {
  visible?: boolean;
  width?: number;
  height?: number;
  x?: number;
  y?: number;
  alwaysOnTop?: boolean;
  interactive?: boolean;
  autoHideMs?: number;
  srcdoc?: string;
  token?: string;
}

export interface AddonTrackBadgeItem {
  addonId: string;
  trackId: string;
  label: string;
  icon?: string;
  tooltip?: string;
}

export interface AddonLyricsTabRegistration {
  addonId: string;
  id: string;
  label: string;
  icon?: string;
  file: string;
}
