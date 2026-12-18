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

export function AddonIcon({
  name,
  size = 18,
  weight = "regular",
  className = "",
}: {
  name?: string | null;
  size?: number;
  weight?: "regular" | "fill" | "duotone" | "bold";
  className?: string;
}) {
  const key = (name ?? "").trim().toLowerCase();
  const Comp = ICON_MAP[key] ?? PuzzlePiece;
  return <Comp size={size} weight={weight} className={className} />;
}
