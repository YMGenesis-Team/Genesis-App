import { addonRuntime } from "../addonRuntime";
import { useAddonStore } from "../addonStore";
import { AddonIcon } from "../icons";
import type { AddonEntityKind } from "../types";

export function AddonEntityActions({
  entity,
  item,
  compact = false,
}: {
  entity: AddonEntityKind;
  item: unknown;
  compact?: boolean;
}) {
  const entityMenuItems = useAddonStore((s) => s.entityMenuItems);
  const matching = entityMenuItems.filter((x) => x.entity === entity);
  if (matching.length === 0) return null;

  const kind =
    entity === "album"
      ? "albumContextMenu"
      : entity === "artist"
        ? "artistContextMenu"
        : "playlistContextMenu";

  if (compact) {
    return (
      <>
        <div className="my-1 border-t border-border" />
        {matching.map((entry) => (
          <button
            key={`${entry.addonId}:${entry.id}`}
            type="button"
            onClick={() =>
              addonRuntime.dispatchUiAction(entry.addonId, {
                kind,
                id: entry.id,
                item,
              })
            }
            className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-fg transition-colors hover:bg-hover"
          >
            <AddonIcon addonId={entry.addonId} name={entry.icon} size={15} />
            <span>{entry.label}</span>
          </button>
        ))}
      </>
    );
  }

  return (
    <>
      {matching.map((entry) => (
        <button
          key={`${entry.addonId}:${entry.id}`}
          type="button"
          title={entry.label}
          onClick={() =>
            addonRuntime.dispatchUiAction(entry.addonId, {
              kind,
              id: entry.id,
              item,
            })
          }
          className="flex items-center gap-2 rounded-full bg-surface/85 px-4 py-2.5 text-xs font-semibold text-muted transition-colors hover:bg-surface-2 hover:text-fg"
        >
          <AddonIcon addonId={entry.addonId} name={entry.icon} size={15} />
          <span>{entry.label}</span>
        </button>
      ))}
    </>
  );
}
