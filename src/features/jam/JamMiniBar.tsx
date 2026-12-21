import { Broadcast, SkipForward, UsersThree } from "@phosphor-icons/react";
import { useShallow } from "zustand/react/shallow";
import { useAppStore } from "../../store/appStore";
import { jamClient } from "../../utils/jamClient";

const MODE_LABELS: Record<string, string> = {
  radio: "Радио",
  party: "Вечеринка",
  round_robin: "По очереди",
};

export function JamMiniBar({ className = "" }: { className?: string }) {
  const {
    jamStatus,
    jamRoomCode,
    jamSettings,
    jamMembers,
    jamVoteSkipIds,
    openJamPanel,
    voteSkipJamTrack,
  } = useAppStore(
    useShallow((s) => ({
      jamStatus: s.jamStatus,
      jamRoomCode: s.jamRoomCode,
      jamSettings: s.jamSettings,
      jamMembers: s.jamMembers,
      jamVoteSkipIds: s.jamVoteSkipIds,
      openJamPanel: s.openJamPanel,
      voteSkipJamTrack: s.voteSkipJamTrack,
    })),
  );

  if (jamStatus !== "connected" && jamStatus !== "reconnecting") return null;

  const myId = jamClient.getClientId();
  const voted = Boolean(myId && jamVoteSkipIds.includes(myId));
  const skipNeeded = Math.floor(Math.max(1, jamMembers.length) / 2) + 1;
  const modeLabel = MODE_LABELS[jamSettings?.mode ?? "party"] ?? "Вечеринка";

  return (
    <div className={`relative z-30 ${className}`}>
      <div className="flex items-center justify-between gap-2 rounded-2xl bg-surface/95 px-3 py-1.5 text-[12px] shadow-lg ring-1 ring-border/50 backdrop-blur-xl">
        <button
          type="button"
          onClick={openJamPanel}
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
        >
          <span
            className={`inline-block h-2 w-2 shrink-0 rounded-full ${
              jamStatus === "connected" ? "bg-emerald-400" : "bg-amber-400 animate-pulse"
            }`}
          />
          <Broadcast size={14} weight="duotone" className="shrink-0 text-accent" />
          <span className="truncate font-semibold text-fg">
            {jamSettings?.title || `Jam ${jamRoomCode}`}
          </span>
          <span className="hidden shrink-0 text-[11px] text-muted sm:inline">
            {modeLabel}
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-surface-2 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-muted">
            <UsersThree size={11} weight="bold" />
            {jamMembers.length}
          </span>
        </button>

        {(jamSettings?.allowVoteSkip ?? true) && (
          <button
            type="button"
            onClick={voteSkipJamTrack}
            className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold tabular-nums transition-colors ${
              voted
                ? "bg-accent text-accent-fg"
                : "bg-surface-2 text-fg hover:bg-hover"
            }`}
          >
            <SkipForward size={11} weight="fill" />
            <span>
              {jamVoteSkipIds.length}/{skipNeeded}
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
