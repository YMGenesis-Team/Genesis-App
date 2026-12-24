import {
  AppIcon,
  BookmarkSimple,
  ChartBar,
  Compass,
  DownloadSimple,
  FolderSimple,
  GearSix,
  Heart,
  HeartBreak,
  MusicNotes,
  Playlist,
  Star,
  VinylRecord,
} from "../icons";
import type { CollectionSectionId } from "../store/appStore";

export interface GenesisIconProps {
  size?: number;
  weight?: "thin" | "light" | "regular" | "bold" | "fill" | "duotone";
  className?: string;
}

export type SectionIconId =
  | CollectionSectionId
  | "albums"
  | "likedPlaylists"
  | "wave"
  | "foryou"
  | "collection"
  | "settings";

export const ALL_COLLECTION_SECTIONS: readonly CollectionSectionId[] = [
  "likes",
  "playlists",
  "favorites",
  "offline",
  "local",
  "stats",
  "dislikes",
];

/**
 * Custom lyrics icon: crisp Cyrillic/Latin «Т» on the left with 3 horizontal
 * lyric lines beside it. Loaded from `public/icons/icons.json` (`custom.Lyrics`).
 */
export function LyricsIcon({
  size = 18,
  weight = "regular",
  className,
}: GenesisIconProps) {
  return (
    <AppIcon
      name="Lyrics"
      section="custom"
      size={size}
      weight={weight}
      className={className}
    />
  );
}

/**
 * Custom "My Wave" icon loaded from `public/icons/icons.json` (`custom.Wave`).
 * SVGs automatically tint to `currentColor` via CSS mask; raster replacements
 * render in their original colors with `object-contain`.
 */
export function WaveIcon({
  size = 18,
  weight = "regular",
  className,
}: GenesisIconProps) {
  return (
    <AppIcon
      name="Wave"
      section="custom"
      size={size}
      weight={weight}
      className={weight === "duotone" ? `opacity-90 ${className ?? ""}` : className}
    />
  );
}

export const SECTION_ICON_MAP = {
  wave: WaveIcon,
  foryou: Compass,
  collection: MusicNotes,
  likes: Heart,
  playlists: Playlist,
  likedPlaylists: BookmarkSimple,
  albums: VinylRecord,
  favorites: Star,
  offline: DownloadSimple,
  local: FolderSimple,
  stats: ChartBar,
  dislikes: HeartBreak,
  settings: GearSix,
} as const;

export function SectionIcon({
  section,
  size = 18,
  weight = "regular",
  className,
}: {
  section: SectionIconId;
  size?: number;
  weight?: "thin" | "light" | "regular" | "bold" | "fill" | "duotone";
  className?: string;
}) {
  const Icon = SECTION_ICON_MAP[section];
  return <Icon size={size} weight={weight} className={className} />;
}
