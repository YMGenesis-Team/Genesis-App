export interface GenesisIconProps {
  size?: number;
  weight?: "thin" | "light" | "regular" | "bold" | "fill" | "duotone";
  className?: string;
}

/**
 * Custom lyrics icon: crisp Cyrillic/Latin «Т» on the left with 3 horizontal
 * lyric lines beside it.
 */
export function LyricsIcon({
  size = 18,
  weight = "regular",
  className,
}: GenesisIconProps) {
  const strokeWidth = weight === "fill" || weight === "bold" ? 2.15 : 1.85;
  const lineOpacity = weight === "fill" ? 0.95 : 0.72;

  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      {/* Letter «Т» */}
      <path d="M3.5 6.5 H11.5" />
      <path d="M7.5 6.5 V18" />

      {/* Three text lines */}
      <path d="M14.5 7.5 H20.5" opacity={lineOpacity} />
      <path d="M13.5 12.25 H20.5" opacity={lineOpacity} />
      <path d="M12 17 H18.5" opacity={lineOpacity} />
    </svg>
  );
}

/**
 * Custom "My Wave" icon using `/GenesisWaveWhite.svg` as a CSS mask so it
 * adapts to `currentColor` (muted, hover, active accent).
 */
export function WaveIcon({
  size = 18,
  weight = "regular",
  className,
}: GenesisIconProps) {
  return (
    <span
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        backgroundColor: "currentColor",
        maskImage: 'url("/GenesisWaveWhite.svg")',
        WebkitMaskImage: 'url("/GenesisWaveWhite.svg")',
        maskRepeat: "no-repeat",
        WebkitMaskRepeat: "no-repeat",
        maskPosition: "center",
        WebkitMaskPosition: "center",
        maskSize: "contain",
        WebkitMaskSize: "contain",
      }}
      className={`inline-block shrink-0 ${
        weight === "duotone" ? "opacity-90" : ""
      } ${className ?? ""}`}
    />
  );
}
