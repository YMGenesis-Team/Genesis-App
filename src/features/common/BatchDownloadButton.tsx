import { Check, CircleNotch, DownloadSimple } from "@phosphor-icons/react";
import { useShallow } from "zustand/react/shallow";
import type { TrackItem } from "../../api/tauriApi";
import { useAppStore } from "../../store/appStore";

interface BatchDownloadButtonProps {
  batchKey: string;
  tracks: TrackItem[];
  compact?: boolean;
}

export function BatchDownloadButton({
  batchKey,
  tracks,
  compact = false,
}: BatchDownloadButtonProps) {
  const { batchDownload, offlineIds, toggleBatchDownload } = useAppStore(
    useShallow((s) => ({
      batchDownload: s.batchDownload,
      offlineIds: s.offlineIds,
      toggleBatchDownload: s.toggleBatchDownload,
    })),
  );

  const downloadable = tracks.filter(
    (t) => t.id && !t.id.startsWith("local:"),
  );
  const downloadedCount = downloadable.filter((t) =>
    offlineIds.has(t.id),
  ).length;
  const allDownloaded =
    downloadable.length > 0 && downloadedCount >= downloadable.length;
  const isActive = batchDownload?.key === batchKey;

  if (isActive && batchDownload) {
    return (
      <button
        type="button"
        title="Нажмите, чтобы остановить скачивание"
        onClick={() => toggleBatchDownload(batchKey, tracks)}
        className={`flex items-center gap-1.5 rounded-full bg-accent/20 font-semibold text-accent transition-colors hover:bg-accent/30 ${
          compact ? "min-h-[38px] px-3.5 py-1.5 text-xs" : "px-4 py-2.5 text-xs"
        }`}
      >
        <CircleNotch size={14} weight="bold" className="animate-spin" />
        <span className="tabular-nums">
          {compact
            ? `${batchDownload.completed}/${batchDownload.total}`
            : `Остановить (${batchDownload.completed}/${batchDownload.total})`}
        </span>
      </button>
    );
  }

  if (allDownloaded) {
    return (
      <button
        type="button"
        disabled
        title="Все треки скачаны"
        className={`flex items-center gap-1.5 rounded-full bg-emerald-500/15 font-semibold text-emerald-400 ${
          compact ? "min-h-[38px] px-3.5 py-1.5 text-xs" : "px-4 py-2.5 text-xs"
        }`}
      >
        <Check size={14} weight="bold" />
        <span>Скачано</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      disabled={downloadable.length === 0}
      title="Скачать все треки по порядку"
      onClick={() => toggleBatchDownload(batchKey, tracks)}
      className={`flex items-center gap-1.5 rounded-full bg-surface/85 font-semibold text-fg transition-colors hover:bg-surface-2 disabled:opacity-40 ${
        compact ? "min-h-[38px] px-3.5 py-1.5 text-xs" : "px-4 py-2.5 text-xs"
      }`}
    >
      <DownloadSimple size={15} weight="bold" />
      <span>Скачать</span>
    </button>
  );
}
