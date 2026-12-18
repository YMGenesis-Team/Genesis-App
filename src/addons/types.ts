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
  // Elevated
  | "library.write"
  | "ui.css"
  | "network"
  | "devices.control"
  | "lyrics.write"
  | "system.openUrl"
  // Dangerous
  | "library.delete"
  | "stats.clear"
  | "network.any"
  | "offline.manage";

export type PermissionRisk = "safe" | "standard" | "elevated" | "dangerous";

export type SettingsSchemaFieldType =
  | "toggle"
  | "boolean"
  | "text"
  | "string"
  | "password"
  | "number"
  | "select"
  | "textarea"
  | "color";

export interface SettingsSchemaOption {
  value: string;
  label: string;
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
  options?: SettingsSchemaOption[];
}

export interface AddonManifest {
  id: string;
  name: string;
  version: string;
  apiVersion: number;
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
}

export interface InstalledAddon {
  id: string;
  folderName: string;
  valid: boolean;
  error?: string | null;
  manifest?: AddonManifest | null;
  enabled: boolean;
  approvedPermissions: AddonPermission[];
  approvedNetworkDomains: string[];
  needsPermissionApproval: boolean;
  installedAt: number;
  iconDataUrl?: string | null;
}

export interface AddonListResponse {
  globalEnabled: boolean;
  addonsDir: string;
  addons: InstalledAddon[];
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
