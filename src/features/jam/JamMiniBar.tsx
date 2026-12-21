import { Broadcast, SkipForward, UsersThree } from "@phosphor-icons/react";
import { useShallow } from "zustand/react/shallow";
import { useAppStore } from "../../store/appStore";
import { JAM_QUICK_REACTIONS, jamClient } from "../../utils/jamClient";

export function JamMiniBar({ className = "" }: { className?: string }) {
  const {
    jamStatus,
    jamRoomCode,
    jamSettings,
    jamMembers,
    jamVoteSkipIds,
    jamReactions,
    openJamPanel,
    sendJamReaction,
    voteSkipJamTrack,
  } = useAppStore(
    useShallow((s) => ({
      jamStatus: s.jamStatus,
      jamRoomCode: s.jamRoomCode,
      jamSettings: s.jamSettings,
      jamMembers: s.jamMembers,
      jamVoteSkipIds: s.jamVoteSkipIds,
      jamReactions: s.jamReactions,
      openJamPanel: s.openJamPanel,
      sendJamReaction: s.sendJamReaction,
      voteSkipJamTrack: s.voteSkipJamTrack,
    })),
  );

  if (jamStatus !== "connected" && jamStatus !== "reconnecting") return null;

  const myId = jamClient.getClientId();
  const voted = Boolean(myId && jamVoteSkipIds.includes(myId));
  const skipNeeded = Math.floor(Math.max(1, jamMembers.length) / 2) + 1;

  return (
    <div className={`relative z-30 ${className}`}>
      {/* Floating reaction bursts */}
      {jamReactions.length > 0 && (
        <div className="pointer-events-none absolute -top-9 right-2 flex items-center gap-1.5">
          {jamReactions.slice(-5).map((r) => (
            <div
              key={r.id}
              className="animate-bounce rounded-full bg-bg/85 px-2 py-0.5 text-sm shadow-lg ring-1 ring-border/50 backdrop-blur-md"
              title={r.senderName}
            >
              {r.emoji}
            </div>
          ))}
        </div>
      )}

      <div className="flex items-center justify-between gap-2 rounded-2xl bg-accent/15 px-3 py-1.5 text-xs shadow-lg ring-1 ring-accent/35 backdrop-blur-xl">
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
          <span className="truncate font-bold text-fg">
            {jamSettings?.title || `Jam · ${jamRoomCode}`}
          </span>
          <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-bg/50 px-1.5 py-0.5 text-[10px] font-bold text-muted">
            <UsersThree size={11} weight="bold" />
            {jamMembers.length}
          </span>
        </button>

        <div className="flex shrink-0 items-center gap-1">
          {(jamSettings?.allowReactions ?? true) && (
            <div className="hidden items-center gap-0.5 sm:flex">
              {JAM_QUICK_REACTIONS.slice(0, 4).map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => sendJamReaction(emoji)}
                  className="rounded-lg px-1 py-0.5 text-sm transition-transform hover:scale-125 active:scale-95"
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}

          {(jamSettings?.allowVoteSkip ?? true) && (
            <button
              type="button"
              onClick={voteSkipJamTrack}
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ring-1 ${
                voted
                  ? "bg-accent text-accent-fg ring-accent"
                  : "bg-bg/60 text-fg ring-border/50 hover:bg-hover"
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
    </div>
  );
}
