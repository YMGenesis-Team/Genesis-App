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

function renderKindIcon(kind: HotkeyHudKind, volumePct: number, size = 17) {
  switch (kind) {
    case "volume":
      return (
        <DynamicSpeakerIcon
          volume={volumePct / 100}
          className="h-[18px] w-[18px]"
        />
      );
    case "track_next":
      return <SkipForward size={size} weight="fill" />;
    case "track_prev":
      return <SkipBack size={size} weight="fill" />;
    case "play":
      return <Play size={size} weight="fill" />;
    case "pause":
      return <Pause size={size} weight="fill" />;
    case "stop":
      return <Stop size={size} weight="fill" />;
    case "like":
      return <Heart size={size} weight="fill" />;
    case "unlike":
      return <Heart size={size} weight="regular" />;
    case "dislike":
    case "undislike":
      return <HeartBreak size={size} weight="fill" />;
    default:
      return <MusicNote size={size} weight="fill" />;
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

  const tintRgb = isReactionLike
    ? "251, 113, 133"
    : isReactionDislike
      ? "239, 68, 68"
      : accentRgb;

  const surfaceCls =
    "relative overflow-hidden bg-bg/88 border border-fg/[0.09] shadow-[0_10px_28px_rgba(0,0,0,0.42)] backdrop-blur-xl transition-[opacity,transform] duration-200 ease-out";

  if (isVertical) {
    const motionCls = visible
      ? "translate-x-0 opacity-100"
      : edge === "left"
        ? "-translate-x-3 opacity-0"
        : "translate-x-3 opacity-0";

    return (
      <div
        className={`${surfaceCls} rounded-full ${
          isVolume
            ? "flex h-[188px] w-[50px] flex-col items-center justify-between px-1.5 py-3.5"
            : "flex w-[56px] flex-col items-center justify-center gap-2 p-2"
        } ${motionCls}`}
      >
        {isVolume ? (
          <>
            <div
              aria-hidden="true"
              style={{
                height: `${volumePct}%`,
                opacity: volumePct === 0 ? 0 : 1,
                backgroundImage: `linear-gradient(160deg, rgba(${accentRgb}, 0.16) 0%, rgba(${accentRgb}, 0.34) 50%, rgba(${accentRgb}, 0.18) 100%)`,
                borderTop:
                  volumePct > 0 && volumePct < 100
                    ? `1px solid rgba(${accentRgb}, 0.45)`
                    : "none",
              }}
              className="pointer-events-none absolute inset-x-0 bottom-0 animate-hud-liquid transition-[height,opacity] duration-150 ease-out"
            />

            <span className="relative z-10 font-mono text-[11px] font-semibold tabular-nums text-fg">
              {volumePct}%
            </span>

            <span className={`relative z-10 shrink-0 ${actionIconColor}`}>
              {renderKindIcon("volume", volumePct)}
            </span>
          </>
        ) : (
          <>
            <div
              aria-hidden="true"
              style={{
                backgroundImage: `linear-gradient(165deg, rgba(${tintRgb}, 0.18) 0%, rgba(${tintRgb}, 0.05) 55%, rgba(${tintRgb}, 0.14) 100%)`,
              }}
              className="pointer-events-none absolute inset-0 animate-hud-liquid"
            />

            {payload.coverUrl ? (
              <>
                <img
                  src={payload.coverUrl}
                  alt=""
                  className="relative z-10 h-10 w-10 shrink-0 rounded-full object-cover ring-1 ring-fg/10"
                  draggable={false}
                />
                <span
                  className={`relative z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-fg/[0.08] ${actionIconColor}`}
                >
                  {renderKindIcon(payload.kind, 100, 22)}
                </span>
              </>
            ) : (
              <span
                className={`relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-fg/[0.08] ${actionIconColor}`}
              >
                {renderKindIcon(payload.kind, 100, 22)}
              </span>
            )}
          </>
        )}
      </div>
    );
  }

  return (
    <div
      className={`${surfaceCls} rounded-full ${
        isVolume
          ? "flex h-11 w-[176px] items-center justify-between px-4"
          : "flex h-[52px] max-w-[300px] items-center gap-3 pl-2 pr-4"
      } ${visible ? "scale-100 opacity-100" : "scale-95 opacity-0"}`}
    >
      {isVolume ? (
        <>
          <div
            aria-hidden="true"
            style={{
              width: `${volumePct}%`,
              opacity: volumePct === 0 ? 0 : 1,
              backgroundImage: `linear-gradient(110deg, rgba(${accentRgb}, 0.16) 0%, rgba(${accentRgb}, 0.34) 50%, rgba(${accentRgb}, 0.18) 100%)`,
              borderRight:
                volumePct > 0 && volumePct < 100
                  ? `1px solid rgba(${accentRgb}, 0.45)`
                  : "none",
            }}
            className="pointer-events-none absolute inset-y-0 left-0 animate-hud-liquid transition-[width,opacity] duration-150 ease-out"
          />

          <span className={`relative z-10 shrink-0 ${actionIconColor}`}>
            {renderKindIcon("volume", volumePct)}
          </span>

          <span className="relative z-10 font-mono text-xs font-semibold tabular-nums text-fg">
            {volumePct}%
          </span>
        </>
      ) : (
        <>
          <div
            aria-hidden="true"
            style={{
              backgroundImage: `linear-gradient(110deg, rgba(${tintRgb}, 0.18) 0%, rgba(${tintRgb}, 0.05) 55%, rgba(${tintRgb}, 0.14) 100%)`,
            }}
            className="pointer-events-none absolute inset-0 animate-hud-liquid"
          />

          {payload.coverUrl ? (
            <img
              src={payload.coverUrl}
              alt=""
              className="relative z-10 h-9 w-9 shrink-0 rounded-full object-cover ring-1 ring-fg/10"
              draggable={false}
            />
          ) : (
            <span
              className={`relative z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-fg/[0.08] ${actionIconColor}`}
            >
              {renderKindIcon(payload.kind, 100)}
            </span>
          )}

          <div className="relative z-10 min-w-0 flex-1">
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
            <span className={`relative z-10 shrink-0 ${actionIconColor}`}>
              {renderKindIcon(payload.kind, 100)}
            </span>
          )}
        </>
      )}
    </div>
  );
}
