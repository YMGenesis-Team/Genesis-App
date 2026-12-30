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
    return <Globe size={30} weight="duotone" />;
  }
  if (/(спорт|бег|тренир|фитнес|workout|running|sport|gym|cardio)/.test(hay)) {
    return <Heartbeat size={30} weight="duotone" />;
  }
  if (/(сон|ноч|колыбел|спокойн|чилл|релакс|sleep|night|chill|relax|calm|ambient|lullaby)/.test(hay)) {
    return <MoonStars size={30} weight="duotone" />;
  }
  if (/(дорог|машин|авто|driving|road|trip|car)/.test(hay)) {
    return <Car size={30} weight="duotone" />;
  }
  if (/(эпох|ретро|epoch|retro|70|80|90|00|2000|2010|old|vintage|nostalg)/.test(hay)) {
    return <ClockCounterClockwise size={30} weight="duotone" />;
  }
  if (/(техно|хаус|электрон|танц|диджей|транс|рейв|techno|house|electro|dance|edm|club|dnb|drum)/.test(hay)) {
    return <Faders size={30} weight="duotone" />;
  }
  if (/(фильм|кино|саундтрек|сериал|ost|soundtrack|cinema|movie)/.test(hay)) {
    return <Broadcast size={30} weight="duotone" />;
  }
  if (/(игр|гейм|фокус|работ|учёб|учеб|game|gaming|focus|study|work)/.test(hay)) {
    return <Headphones size={30} weight="duotone" />;
  }
  if (/(энерг|бодр|рок|панк|метал|хард|драйв|energy|rock|punk|metal|hard|drive|grunge)/.test(hay)) {
    return <Lightning size={30} weight="duotone" />;
  }
  if (/(рэп|хип-хоп|хип хоп|трэп|hip-hop|hiphop|rap|trap|phonk|фонк)/.test(hay)) {
    return <Fire size={30} weight="duotone" />;
  }
  if (/(любов|романт|груст|настроен|mood|love|sad|romantic|soul|r&b|rnb)/.test(hay)) {
    return <Heart size={30} weight="duotone" />;
  }
  if (/(поп|хит|топ|эстрад|pop|top|hit|chart|mainstream)/.test(hay)) {
    return <Crown size={30} weight="duotone" />;
  }
  if (/(джаз|классик|опер|инди|блюз|фолк|jazz|classic|opera|indie|blues|folk|acoustic)/.test(hay)) {
    return <Disc size={30} weight="duotone" />;
  }
  if (/(волна|микс|wave|mix)/.test(hay)) {
    return <WaveIcon size={30} weight="duotone" />;
  }
  return <MusicNotes size={30} weight="duotone" />;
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
      className={`group relative flex aspect-square flex-col justify-between overflow-hidden rounded-2xl p-4 text-left shadow-lg ring-1 ring-inset ring-white/15 transition-all duration-200 hover:scale-[1.03] hover:shadow-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${className}`}
    >
      <div className="relative z-10">
        <div className="truncate text-[11px] font-semibold uppercase tracking-wider text-white/75">
          {station.subtitle}
        </div>
        <div className="mt-1 line-clamp-3 break-words font-display text-base font-extrabold leading-snug tracking-tight text-white drop-shadow-sm sm:text-[17px]">
          {station.name}
        </div>
      </div>

      <div className="relative z-10 flex h-10 w-10 translate-y-2 items-center justify-center rounded-full bg-white text-black opacity-0 shadow-lg transition-all duration-200 group-hover:translate-y-0 group-hover:opacity-100">
        <Play size={16} weight="fill" className="translate-x-[1px]" />
      </div>

      <div className="pointer-events-none absolute bottom-3 right-3 flex h-14 w-14 items-center justify-center rounded-full bg-white/15 text-white/90 shadow-md ring-1 ring-inset ring-white/25 backdrop-blur-sm transition-transform duration-300 group-hover:scale-110">
        {renderStationVectorIcon(station)}
      </div>
    </button>
  );
}
