import { AppIcon } from "../icons";

export function DynamicSpeakerIcon({
  volume,
  className = "h-[18px] w-[18px]",
}: {
  volume: number;
  className?: string;
}) {
  const pct = Math.round(volume * 100);
  const name =
    pct === 0
      ? "SpeakerMute"
      : pct <= 33
        ? "SpeakerLow"
        : pct <= 66
          ? "SpeakerMid"
          : "SpeakerHigh";

  return <AppIcon name={name} section="custom" className={className} />;
}
