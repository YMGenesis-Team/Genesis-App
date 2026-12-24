import { addonRuntime } from "../addonRuntime";
import { useAddonStore } from "../addonStore";
import { AddonIcon } from "../icons";

interface AddonTrackBadgesProps {
  trackId: string;
  compact?: boolean;
  className?: string;
}

/**
 * Renders native Genesis-theme badges registered by addons for a given track.
 * Clicking a badge dispatches `ui:action` with `kind: "trackBadge"` to the addon.
 */
export function AddonTrackBadges({
  trackId,
  compact = true,
  className = "",
}: AddonTrackBadgesProps) {
  const badges = useAddonStore((s) => s.trackBadges[trackId]);
  if (!trackId || trackId === "idle" || !badges || badges.length === 0) {
    return null;
  }

  return (
    <span className={`inline-flex shrink-0 items-center gap-1 ${className}`}>
      {badges.map((badge) => (
        <button
          key={`${badge.addonId}:${badge.trackId}`}
          type="button"
          title={badge.tooltip || badge.label}
          onClick={(e) => {
            e.stopPropagation();
            addonRuntime.dispatchUiAction(badge.addonId, {
              kind: "trackBadge",
              id: badge.trackId,
            });
          }}
          className={`inline-flex items-center gap-1 rounded-full bg-surface/85 font-semibold text-muted ring-1 ring-border/50 transition-colors hover:bg-surface-2 hover:text-fg ${
            compact
              ? "px-1.5 py-0.5 text-[10px] leading-none"
              : "px-2 py-0.5 text-[11px] leading-tight"
          }`}
        >
          {badge.icon && (
            <AddonIcon addonId={badge.addonId} name={badge.icon} size={compact ? 11 : 12} />
          )}
          <span>{badge.label}</span>
        </button>
      ))}
    </span>
  );
}
