import type { CSSProperties } from "react";
import {
  Broadcast,
  Car,
  ClockCounterClockwise,
  Crown,
  Disc,
  Faders,
  Fire,
  Globe,
  Headphones,
  Heart,
  Heartbeat,
  Lightning,
  MoonStars,
  MusicNotes,
  Play,
} from "../../icons";
import { WaveIcon } from "../../components/GenesisIcons";

export interface DiscoveryStationItem {
  id: string;
  name: string;
  subtitle: string;
  category?: string;
  bgColor?: string | null;
  iconUrl?: string | null;
}

const FALLBACK_GRADIENTS: readonly [string, string][] = [
  ["#e13300", "#8b1a00"],
  ["#1e3264", "#0d1a3d"],
  ["#8d67ab", "#482669"],
  ["#148a08", "#0a4c04"],
  ["#e8115b", "#7a0832"],
  ["#006450", "#00352a"],
  ["#dc148c", "#6f0948"],
  ["#503750", "#261626"],
  ["#27856a", "#114335"],
  ["#bc5900", "#632d00"],
];

function hashStationId(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i += 1) {
    h = (h * 31 + id.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

function buildCardBackground(station: DiscoveryStationItem): string {
  const base = station.bgColor?.trim();
  if (base && /^#[0-9a-fA-F]{6}$/.test(base)) {
    return `radial-gradient(circle at 18% 12%, rgba(255,255,255,0.22) 0%, transparent 52%), linear-gradient(145deg, ${base} 0%, ${base}cc 46%, color-mix(in srgb, ${base} 62%, #000000) 100%)`;
  }
  if (base) {
    return `radial-gradient(circle at 18% 12%, rgba(255,255,255,0.2) 0%, transparent 52%), linear-gradient(145deg, ${base} 0%, color-mix(in srgb, ${base} 60%, #000000) 100%)`;
  }
  const [from, to] =
    FALLBACK_GRADIENTS[hashStationId(station.id) % FALLBACK_GRADIENTS.length];
  return `radial-gradient(circle at 18% 12%, rgba(255,255,255,0.2) 0%, transparent 52%), linear-gradient(145deg, ${from} 0%, ${to} 100%)`;
}

function renderStationVectorIcon(station: DiscoveryStationItem) {
  const hay = `${station.category ?? ""} ${station.id} ${station.name} ${station.subtitle}`.toLowerCase();

  if (/(language|язык|русск|иностр|english|french|spanish|korean|japanese|german)/.test(hay)) {
    return <Globe size={20} weight="duotone" />;
  }
  if (/(спорт|бег|тренир|фитнес|workout|running|sport|gym|cardio)/.test(hay)) {
    return <Heartbeat size={20} weight="duotone" />;
  }
  if (/(сон|ноч|колыбел|спокойн|чилл|релакс|sleep|night|chill|relax|calm|ambient|lullaby)/.test(hay)) {
    return <MoonStars size={20} weight="duotone" />;
  }
  if (/(дорог|машин|авто|driving|road|trip|car)/.test(hay)) {
    return <Car size={20} weight="duotone" />;
  }
  if (/(эпох|ретро|epoch|retro|70|80|90|00|2000|2010|old|vintage|nostalg)/.test(hay)) {
    return <ClockCounterClockwise size={20} weight="duotone" />;
  }
  if (/(техно|хаус|электрон|танц|диджей|транс|рейв|techno|house|electro|dance|edm|club|dnb|drum)/.test(hay)) {
    return <Faders size={20} weight="duotone" />;
  }
  if (/(фильм|кино|саундтрек|сериал|ost|soundtrack|cinema|movie)/.test(hay)) {
    return <Broadcast size={20} weight="duotone" />;
  }
  if (/(игр|гейм|фокус|работ|учёб|учеб|game|gaming|focus|study|work)/.test(hay)) {
    return <Headphones size={20} weight="duotone" />;
  }
  if (/(энерг|бодр|рок|панк|метал|хард|драйв|energy|rock|punk|metal|hard|drive|grunge)/.test(hay)) {
    return <Lightning size={20} weight="duotone" />;
  }
  if (/(рэп|хип-хоп|хип хоп|трэп|hip-hop|hiphop|rap|trap|phonk|фонк)/.test(hay)) {
    return <Fire size={20} weight="duotone" />;
  }
  if (/(любов|романт|груст|настроен|mood|love|sad|romantic|soul|r&b|rnb)/.test(hay)) {
    return <Heart size={20} weight="duotone" />;
  }
  if (/(поп|хит|топ|эстрад|pop|top|hit|chart|mainstream)/.test(hay)) {
    return <Crown size={20} weight="duotone" />;
  }
  if (/(джаз|классик|опер|инди|блюз|фолк|jazz|classic|opera|indie|blues|folk|acoustic)/.test(hay)) {
    return <Disc size={20} weight="duotone" />;
  }
  if (/(волна|микс|wave|mix)/.test(hay)) {
    return <WaveIcon size={20} weight="duotone" />;
  }
  return <MusicNotes size={20} weight="duotone" />;
}

export function DiscoveryStationCard({
  station,
  onClick,
  className = "",
  style,
}: {
  station: DiscoveryStationItem;
  onClick: () => void;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        background: buildCardBackground(station),
        ...style,
      }}
      className={`group relative flex aspect-[4/1] flex-row items-center justify-between gap-2.5 overflow-hidden rounded-xl px-3.5 py-2 text-left shadow-lg ring-1 ring-inset ring-white/15 transition-all duration-200 hover:brightness-110 hover:ring-white/35 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${className}`}
    >
      <div className="min-w-0 flex-1">
        <div className="truncate text-[10px] font-semibold uppercase tracking-wider text-white/75">
          {station.subtitle}
        </div>
        <div className="truncate font-display text-sm font-extrabold leading-tight tracking-tight text-white drop-shadow-sm">
          {station.name}
        </div>
      </div>

      <div className="relative flex h-10 w-10 shrink-0 items-center justify-center">
        <div className="pointer-events-none flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white/90 ring-1 ring-inset ring-white/25 backdrop-blur-sm transition-all duration-200 group-hover:scale-90 group-hover:opacity-0">
          {renderStationVectorIcon(station)}
        </div>
        <div className="pointer-events-none absolute inset-0 flex scale-75 items-center justify-center rounded-full bg-white text-black opacity-0 shadow-md transition-all duration-200 group-hover:scale-100 group-hover:opacity-100">
          <Play size={14} weight="fill" className="translate-x-[1px]" />
        </div>
      </div>
    </button>
  );
}
