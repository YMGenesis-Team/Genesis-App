export function DynamicSpeakerIcon({
  volume,
  className = "h-[18px] w-[18px]",
}: {
  volume: number;
  className?: string;
}) {
  const pct = Math.round(volume * 100);
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M11 5L6 9H3v6h3l5 4V5z" />
      {pct === 0 ? (
        <>
          <line x1="22" y1="9" x2="16" y2="15" />
          <line x1="16" y1="9" x2="22" y2="15" />
        </>
      ) : (
        <>
          <path d="M14.5 9.5a3.5 3.5 0 0 1 0 5" />
          {pct > 33 && <path d="M17.2 7.2a6.8 6.8 0 0 1 0 9.6" />}
          {pct > 66 && <path d="M19.8 4.8a10.2 10.2 0 0 1 0 14.4" />}
        </>
      )}
    </svg>
  );
}
