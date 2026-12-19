import type { ComponentType } from "react";
import {
  Bell,
  Broadcast,
  ChartBar,
  Check,
  Clock,
  Code,
  Compass,
  Copy,
  DownloadSimple,
  Eye,
  Folder,
  Funnel,
  GearSix,
  Globe,
  Heart,
  Image,
  Info,
  Lightning,
  Link,
  MusicNotes,
  Palette,
  Pause,
  PencilSimple,
  Play,
  Playlist,
  Plus,
  PuzzlePiece,
  Queue,
  ShareNetwork,
  SlidersHorizontal,
  Sparkle,
  Star,
  Terminal,
  Trash,
  UploadSimple,
  Waveform,
  X,
  ArrowSquareOut,
  MagnifyingGlass,
} from "@phosphor-icons/react";
import { LyricsIcon } from "../components/GenesisIcons";
import { addonRuntime } from "./addonRuntime";

type IconComp = ComponentType<{
  size?: number;
  weight?: "regular" | "fill" | "duotone" | "bold";
  className?: string;
}>;

const ICON_MAP: Record<string, IconComp> = {
  puzzle: PuzzlePiece,
  music: MusicNotes,
  heart: Heart,
  star: Star,
  sparkles: Sparkle,
  sparkle: Sparkle,
  search: MagnifyingGlass,
  settings: GearSix,
  info: Info,
  globe: Globe,
  link: Link,
  copy: Copy,
  download: DownloadSimple,
  upload: UploadSimple,
  play: Play,
  pause: Pause,
  queue: Queue,
  playlist: Playlist,
  lyrics: LyricsIcon,
  waveform: Waveform,
  sliders: SlidersHorizontal,
  radio: Broadcast,
  compass: Compass,
  clock: Clock,
  chart: ChartBar,
  terminal: Terminal,
  code: Code,
  bolt: Lightning,
  lightning: Lightning,
  bell: Bell,
  eye: Eye,
  filter: Funnel,
  folder: Folder,
  image: Image,
  palette: Palette,
  share: ShareNetwork,
  trash: Trash,
  edit: PencilSimple,
  plus: Plus,
  check: Check,
  x: X,
  external: ArrowSquareOut,
};

export const SUPPORTED_ADDON_ICON_NAMES = Object.keys(ICON_MAP);

export function sanitizeAddonSvg(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || !/<svg[\s>]/i.test(trimmed)) return null;
  let out = trimmed;
  out = out.replace(/<script[\s\S]*?<\/script>/gi, "");
  out = out.replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, "");
  out = out.replace(/<iframe[\s\S]*?<\/iframe>/gi, "");
  out = out.replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "");
  out = out.replace(/\s(?:xlink:)?href\s*=\s*("([^"]*)"|'([^']*)')/gi, (full, _q, d, s) => {
    const val = (d ?? s ?? "").trim();
    if (!val || val.startsWith("#")) return full;
    return "";
  });
  out = out.replace(/javascript\s*:/gi, "");
  out = out.replace(/<svg\b([^>]*)>/i, (_full, attrs: string) => {
    const cleaned = attrs
      .replace(/\b(width|height)\s*=\s*("[^"]*"|'[^']*')/gi, "")
      .trim();
    return `<svg width="100%" height="100%" ${cleaned}>`;
  });
  return out;
}

export function AddonIcon({
  name,
  addonId,
  size = 18,
  weight = "regular",
  className = "",
}: {
  name?: string | null;
  addonId?: string;
  size?: number;
  weight?: "regular" | "fill" | "duotone" | "bold";
  className?: string;
}) {
  const rawName = (name ?? "").trim();
  if (addonId && /\.svg$/i.test(rawName)) {
    const rawSvg = addonRuntime.getAddonSvgIcon(addonId, rawName);
    const safeSvg = rawSvg ? sanitizeAddonSvg(rawSvg) : null;
    if (safeSvg) {
      return (
        <span
          className={`inline-flex shrink-0 items-center justify-center ${className}`}
          style={{ width: size, height: size }}
          dangerouslySetInnerHTML={{ __html: safeSvg }}
        />
      );
    }
  }
  const key = rawName.toLowerCase();
  const Comp = ICON_MAP[key] ?? PuzzlePiece;
  return <Comp size={size} weight={weight} className={className} />;
}
