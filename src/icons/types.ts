import type { CSSProperties, AriaAttributes } from "react";

export type IconWeight =
  | "thin"
  | "light"
  | "regular"
  | "bold"
  | "fill"
  | "duotone";

export type IconColorMode = "auto" | "tint" | "original";

export type IconRenderMode = "tint" | "original";

export interface IconEntryObject {
  default?: string;
  variants?: Partial<Record<IconWeight, string>>;
  thin?: string;
  light?: string;
  regular?: string;
  bold?: string;
  fill?: string;
  duotone?: string;
  colorMode?: IconColorMode;
  scale?: number;
  description?: string;
  usedIn?: string[];
}

export type IconEntry = string | IconEntryObject;

export interface IconsManifest {
  $schema?: string;
  version?: number;
  ui?: Record<string, IconEntry>;
  custom?: Record<string, IconEntry>;
  stations?: Record<string, IconEntry>;
}

export type IconSection = "ui" | "custom" | "stations";

export interface ResolvedIconSpec {
  url: string;
  renderMode: IconRenderMode;
  scale: number;
}

export interface IconProps extends AriaAttributes {
  size?: number | string;
  weight?: IconWeight;
  color?: string;
  mirrored?: boolean;
  className?: string;
  style?: CSSProperties;
  alt?: string;
  title?: string;
  id?: string;
  role?: string;
}

export interface AppIconProps extends IconProps {
  name: string;
  section?: IconSection;
}
