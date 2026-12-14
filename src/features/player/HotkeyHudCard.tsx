import {
  Heart,
  HeartBreak,
  MusicNote,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Stop,
} from "@phosphor-icons/react";
import type { HotkeyHudKind, HotkeyHudPayload } from "../../api/tauriApi";
import { DynamicSpeakerIcon } from "../../components/SpeakerIcon";

function renderKindIcon(kind: HotkeyHudKind, volumePct: number) {
  switch (kind) {
    case "volume":
      return (
        <DynamicSpeakerIcon
          volume={volumePct / 100}
          className="h-[18px] w-[18px]"
        />
      );
    case "track_next":
      return <SkipForward size={17} weight="fill" />;
    case "track_prev":
      return <SkipBack size={17} weight="fill" />;
    case "play":
      return <Play size={17} weight="fill" />;
    case "pause":
      return <Pause size={17} weight="fill" />;
    case "stop":
      return <Stop size={17} weight="fill" />;
    case "like":
      return <Heart size={17} weight="fill" />;
    case "unlike":
      return <Heart size={17} weight="regular" />;
    case "dislike":
    case "undislike":
      return <HeartBreak size={17} weight="fill" />;
    default:
      return <MusicNote size={17} weight="fill" />;
  }
}

export function HotkeyHudCard({
  payload,
  visible,
}: {
  payload: HotkeyHudPayload;
  visible: boolean;
}) {
  const isVolume = payload.kind === "volume";
  const isVertical = payload.layout === "edge_vertical";
  const edge = payload.edge === "left" ? "left" : "right";
  const volumePct = Math.max(
    0,
    Math.min(100, Math.round(payload.progress ?? 0)),
  );
  const accentRgb = payload.accentRgb || "112, 134, 214";
  const isReactionLike = payload.kind === "like";
  const isReactionDislike = payload.kind === "dislike";

  const actionIconColor = isReactionLike
    ? "text-rose-400"
    : isReactionDislike
      ? "text-danger"
      : isVolume && volumePct === 0
        ? "text-muted"
        : "text-accent";

  const capsuleStyle = {
    backgroundImage: isVertical
      ? `radial-gradient(circle at 50% 82%, rgba(${accentRgb}, 0.22), transparent 68%)`
      : `radial-gradient(circle at 18% 50%, rgba(${accentRgb}, 0.22), transparent 68%)`,
  };

  if (isVertical) {
    const motionCls = visible
      ? "translate-x-0 opacity-100"
      : edge === "left"
        ? "-translate-x-3 opacity-0"
        : "translate-x-3 opacity-0";

    return (
      <div
        style={capsuleStyle}
        className={`rounded-full bg-bg/92 ring-1 ring-border-strong/75 shadow-[0_14px_38px_rgba(0,0,0,0.58)] backdrop-blur-xl transition-[opacity,transform] duration-200 ease-out ${
          isVolume
            ? "flex w-[52px] flex-col items-center gap-2.5 px-2 py-3.5"
            : "flex w-[56px] max-h-[248px] flex-col items-center gap-2.5 px-2 py-3"
        } ${motionCls}`}
      >
        {isVolume ? (
          <>
            <span className="font-mono text-[11px] font-bold tabular-nums text-fg">
              {volumePct}%
            </span>

            <div className="relative h-[132px] w-2.5 overflow-hidden rounded-full bg-fg/15">
              <div
                style={{ height: `${volumePct}%` }}
                className="absolute inset-x-0 bottom-0 rounded-full bg-accent transition-[height] duration-100 ease-out"
              />
            </div>

            <span className={`shrink-0 ${actionIconColor}`}>
              {renderKindIcon("volume", volumePct)}
            </span>
          </>
        ) : (
          <>
            {payload.coverUrl ? (
              <img
                src={payload.coverUrl}
                alt=""
                className="h-10 w-10 shrink-0 rounded-full object-cover ring-1 ring-border/50"
                draggable={false}
              />
            ) : (
              <span
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-fg/[0.07] ${actionIconColor}`}
              >
                {renderKindIcon(payload.kind, 100)}
              </span>
            )}

            <div className="flex max-h-[124px] min-h-0 items-center gap-0.5 overflow-hidden [writing-mode:vertical-rl] rotate-180">
              <div className="truncate text-[11px] font-semibold leading-tight text-fg">
                {payload.title}
              </div>
              {payload.subtitle && (
                <div className="truncate text-[10px] leading-tight text-muted">
                  {payload.subtitle}
                </div>
              )}
            </div>

            {payload.coverUrl && (
              <span className={`shrink-0 ${actionIconColor}`}>
                {renderKindIcon(payload.kind, 100)}
              </span>
            )}
          </>
        )}
      </div>
    );
  }

  return (
    <div
      style={capsuleStyle}
      className={`rounded-full bg-bg/92 ring-1 ring-border-strong/75 shadow-[0_14px_38px_rgba(0,0,0,0.58)] backdrop-blur-xl transition-[opacity,transform] duration-200 ease-out ${
        isVolume
          ? "flex h-11 items-center gap-3 px-4"
          : "flex h-[52px] max-w-[300px] items-center gap-3 pl-2 pr-4"
      } ${visible ? "scale-100 opacity-100" : "scale-95 opacity-0"}`}
    >
      {isVolume ? (
        <>
          <span className={`shrink-0 ${actionIconColor}`}>
            {renderKindIcon("volume", volumePct)}
          </span>

          <div className="h-1.5 w-28 overflow-hidden rounded-full bg-fg/15">
            <div
              style={{ width: `${volumePct}%` }}
              className="h-full rounded-full bg-accent transition-[width] duration-100 ease-out"
            />
          </div>

          <span className="w-[38px] shrink-0 text-right font-mono text-xs font-bold tabular-nums text-fg">
            {volumePct}%
          </span>
        </>
      ) : (
        <>
          {payload.coverUrl ? (
            <img
              src={payload.coverUrl}
              alt=""
              className="h-9 w-9 shrink-0 rounded-full object-cover ring-1 ring-border/50"
              draggable={false}
            />
          ) : (
            <span
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-fg/[0.07] ${actionIconColor}`}
            >
              {renderKindIcon(payload.kind, 100)}
            </span>
          )}

          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-semibold text-fg">
              {payload.title}
            </div>
            {payload.subtitle && (
              <div className="truncate text-[11px] text-muted">
                {payload.subtitle}
              </div>
            )}
          </div>

          {payload.coverUrl && (
            <span className={`shrink-0 ${actionIconColor}`}>
              {renderKindIcon(payload.kind, 100)}
            </span>
          )}
        </>
      )}
    </div>
  );
}
