import type { CSSProperties } from "react";
import { Play, StationIcon } from "../../icons";
import { WaveIcon } from "../../components/GenesisIcons";

export interface DiscoveryStationItem {
  id: string;
  name: string;
  subtitle: string;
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
      <div className="relative z-10 pr-2">
        <div className="truncate text-[11px] font-semibold uppercase tracking-wider text-white/75">
          {station.subtitle}
        </div>
        <div className="mt-1 line-clamp-2 font-display text-lg font-extrabold leading-tight tracking-tight text-white drop-shadow-sm">
          {station.name}
        </div>
      </div>

      <div className="relative z-10 flex h-10 w-10 translate-y-2 items-center justify-center rounded-full bg-white text-black opacity-0 shadow-lg transition-all duration-200 group-hover:translate-y-0 group-hover:opacity-100">
        <Play size={16} weight="fill" className="translate-x-[1px]" />
      </div>

      <div className="pointer-events-none absolute -bottom-3 -right-3 rotate-[18deg] text-white/30 drop-shadow-[0_10px_18px_rgba(0,0,0,0.35)] transition-transform duration-300 group-hover:rotate-[12deg] group-hover:scale-110">
        <StationIcon
          stationId={station.id}
          fallbackUrl={station.iconUrl}
          size={76}
          fallback={<WaveIcon size={76} weight="duotone" />}
        />
      </div>
    </button>
  );
}
