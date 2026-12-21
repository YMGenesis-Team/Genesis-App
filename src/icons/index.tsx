import { AppIcon } from "./AppIcon";
import type { IconProps } from "./types";

export { AppIcon, StationIcon, ICON_MANIFEST } from "./AppIcon";
export {
  resolveIconSpec,
  resolveStationIconSpec,
  normalizeIconUrl,
  inferRenderMode,
} from "./resolveIcon";
export type {
  AppIconProps,
  IconColorMode,
  IconEntry,
  IconEntryObject,
  IconProps,
  IconRenderMode,
  IconSection,
  IconsManifest,
  IconWeight,
  ResolvedIconSpec,
} from "./types";

function createUiIcon(name: string) {
  function UiIcon(props: IconProps) {
    return <AppIcon name={name} section="ui" {...props} />;
  }
  UiIcon.displayName = name;
  return UiIcon;
}

export const ArrowCircleUp = createUiIcon("ArrowCircleUp");
export const ArrowClockwise = createUiIcon("ArrowClockwise");
export const ArrowCounterClockwise = createUiIcon("ArrowCounterClockwise");
export const ArrowDown = createUiIcon("ArrowDown");
export const ArrowLeft = createUiIcon("ArrowLeft");
export const ArrowsClockwise = createUiIcon("ArrowsClockwise");
export const ArrowsLeftRight = createUiIcon("ArrowsLeftRight");
export const ArrowsOutSimple = createUiIcon("ArrowsOutSimple");
export const ArrowSquareOut = createUiIcon("ArrowSquareOut");
export const ArrowUp = createUiIcon("ArrowUp");
export const Bell = createUiIcon("Bell");
export const BellSimple = createUiIcon("BellSimple");
export const Bluetooth = createUiIcon("Bluetooth");
export const BookmarkSimple = createUiIcon("BookmarkSimple");
export const Broadcast = createUiIcon("Broadcast");
export const CalendarBlank = createUiIcon("CalendarBlank");
export const Camera = createUiIcon("Camera");
export const Car = createUiIcon("Car");
export const CaretDown = createUiIcon("CaretDown");
export const CaretLeft = createUiIcon("CaretLeft");
export const CaretRight = createUiIcon("CaretRight");
export const CaretUp = createUiIcon("CaretUp");
export const ChartBar = createUiIcon("ChartBar");
export const Check = createUiIcon("Check");
export const CheckCircle = createUiIcon("CheckCircle");
export const CircleNotch = createUiIcon("CircleNotch");
export const Clock = createUiIcon("Clock");
export const ClockCounterClockwise = createUiIcon("ClockCounterClockwise");
export const CloudArrowUp = createUiIcon("CloudArrowUp");
export const Code = createUiIcon("Code");
export const Compass = createUiIcon("Compass");
export const Copy = createUiIcon("Copy");
export const CopySimple = createUiIcon("CopySimple");
export const CornersIn = createUiIcon("CornersIn");
export const CornersOut = createUiIcon("CornersOut");
export const Crosshair = createUiIcon("Crosshair");
export const Crown = createUiIcon("Crown");
export const Database = createUiIcon("Database");
export const Desktop = createUiIcon("Desktop");
export const DeviceMobile = createUiIcon("DeviceMobile");
export const Disc = createUiIcon("Disc");
export const DotsSixVertical = createUiIcon("DotsSixVertical");
export const DotsThree = createUiIcon("DotsThree");
export const DotsThreeVertical = createUiIcon("DotsThreeVertical");
export const DownloadSimple = createUiIcon("DownloadSimple");
export const Eye = createUiIcon("Eye");
export const EyeSlash = createUiIcon("EyeSlash");
export const Faders = createUiIcon("Faders");
export const Fire = createUiIcon("Fire");
export const FloppyDisk = createUiIcon("FloppyDisk");
export const Folder = createUiIcon("Folder");
export const FolderOpen = createUiIcon("FolderOpen");
export const FolderPlus = createUiIcon("FolderPlus");
export const FolderSimple = createUiIcon("FolderSimple");
export const Funnel = createUiIcon("Funnel");
export const GearSix = createUiIcon("GearSix");
export const Globe = createUiIcon("Globe");
export const Headphones = createUiIcon("Headphones");
export const Heart = createUiIcon("Heart");
export const Heartbeat = createUiIcon("Heartbeat");
export const HeartBreak = createUiIcon("HeartBreak");
export const Image = createUiIcon("Image");
export const Images = createUiIcon("Images");
export const Info = createUiIcon("Info");
export const Key = createUiIcon("Key");
export const Keyboard = createUiIcon("Keyboard");
export const Lightning = createUiIcon("Lightning");
export const Link = createUiIcon("Link");
export const LinkBreak = createUiIcon("LinkBreak");
export const LinkSimple = createUiIcon("LinkSimple");
export const ListDashes = createUiIcon("ListDashes");
export const ListPlus = createUiIcon("ListPlus");
export const Lock = createUiIcon("Lock");
export const LockSimple = createUiIcon("LockSimple");
export const MagnifyingGlass = createUiIcon("MagnifyingGlass");
export const MagnifyingGlassMinus = createUiIcon("MagnifyingGlassMinus");
export const MagnifyingGlassPlus = createUiIcon("MagnifyingGlassPlus");
export const Minus = createUiIcon("Minus");
export const MoonStars = createUiIcon("MoonStars");
export const MusicNote = createUiIcon("MusicNote");
export const MusicNotes = createUiIcon("MusicNotes");
export const Package = createUiIcon("Package");
export const Palette = createUiIcon("Palette");
export const PaperPlaneRight = createUiIcon("PaperPlaneRight");
export const Pause = createUiIcon("Pause");
export const PencilSimple = createUiIcon("PencilSimple");
export const Play = createUiIcon("Play");
export const PlayCircle = createUiIcon("PlayCircle");
export const Playlist = createUiIcon("Playlist");
export const Plugs = createUiIcon("Plugs");
export const PlugsConnected = createUiIcon("PlugsConnected");
export const Plus = createUiIcon("Plus");
export const Prohibit = createUiIcon("Prohibit");
export const PushPin = createUiIcon("PushPin");
export const PuzzlePiece = createUiIcon("PuzzlePiece");
export const QrCode = createUiIcon("QrCode");
export const Queue = createUiIcon("Queue");
export const Quotes = createUiIcon("Quotes");
export const Repeat = createUiIcon("Repeat");
export const RepeatOnce = createUiIcon("RepeatOnce");
export const Screencast = createUiIcon("Screencast");
export const ShareNetwork = createUiIcon("ShareNetwork");
export const ShieldCheck = createUiIcon("ShieldCheck");
export const ShieldWarning = createUiIcon("ShieldWarning");
export const Shuffle = createUiIcon("Shuffle");
export const SidebarSimple = createUiIcon("SidebarSimple");
export const SignIn = createUiIcon("SignIn");
export const SignOut = createUiIcon("SignOut");
export const SkipBack = createUiIcon("SkipBack");
export const SkipForward = createUiIcon("SkipForward");
export const SlidersHorizontal = createUiIcon("SlidersHorizontal");
export const Sparkle = createUiIcon("Sparkle");
export const SpeakerHigh = createUiIcon("SpeakerHigh");
export const SpeakerSlash = createUiIcon("SpeakerSlash");
export const SpinnerGap = createUiIcon("SpinnerGap");
export const Square = createUiIcon("Square");
export const SquaresFour = createUiIcon("SquaresFour");
export const Stack = createUiIcon("Stack");
export const Star = createUiIcon("Star");
export const Stop = createUiIcon("Stop");
export const Television = createUiIcon("Television");
export const Terminal = createUiIcon("Terminal");
export const TerminalWindow = createUiIcon("TerminalWindow");
export const ThumbsDown = createUiIcon("ThumbsDown");
export const Translate = createUiIcon("Translate");
export const Trash = createUiIcon("Trash");
export const TrendDown = createUiIcon("TrendDown");
export const TrendUp = createUiIcon("TrendUp");
export const UploadSimple = createUiIcon("UploadSimple");
export const User = createUiIcon("User");
export const UserPlus = createUiIcon("UserPlus");
export const UsersThree = createUiIcon("UsersThree");
export const VinylRecord = createUiIcon("VinylRecord");
export const Warning = createUiIcon("Warning");
export const WarningCircle = createUiIcon("WarningCircle");
export const WarningOctagon = createUiIcon("WarningOctagon");
export const Waveform = createUiIcon("Waveform");
export const WifiHigh = createUiIcon("WifiHigh");
export const X = createUiIcon("X");
