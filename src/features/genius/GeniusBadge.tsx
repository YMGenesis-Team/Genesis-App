import type { MouseEvent } from "react";

interface GeniusBadgeProps {
  compact?: boolean;
  label?: string;
  title?: string;
  onClick?: (e: MouseEvent<HTMLButtonElement>) => void;
  className?: string;
}

export function GeniusBadge({
  compact = false,
  label = "Genius",
  title = "Genius",
  onClick,
  className = "",
}: GeniusBadgeProps) {
  const base =
    "inline-flex items-center gap-1 rounded-full border border-[#F5E663]/40 bg-[#F5E663]/15 text-[#F5E663] font-semibold tracking-tight select-none transition-colors";
  const size = compact
    ? "px-1.5 py-0.5 text-[10px] leading-none"
    : "px-2 py-0.5 text-[11px] leading-tight";
  const interactive = onClick
    ? "cursor-pointer hover:bg-[#F5E663]/25 hover:border-[#F5E663]/60"
    : "";

  const dot = (
    <span
      className={compact ? "h-1.5 w-1.5 rounded-full bg-[#F5E663]" : "h-2 w-2 rounded-full bg-[#F5E663]"}
      aria-hidden="true"
    />
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        title={title}
        className={`${base} ${size} ${interactive} ${className}`}
      >
        {dot}
        <span>{label}</span>
      </button>
    );
  }

  return (
    <span title={title} className={`${base} ${size} ${className}`}>
      {dot}
      <span>{label}</span>
    </span>
  );
}
