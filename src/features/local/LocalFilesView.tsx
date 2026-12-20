import { useEffect, useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  FolderPlus,
  FolderSimple,
  MagnifyingGlass,
  Play,
  Shuffle,
  Trash,
} from "@phosphor-icons/react";
import { isTauriRuntime, tauriApi, type TrackItem } from "../../api/tauriApi";
import { useAppStore } from "../../store/appStore";
import { TrackList } from "../tracks/TrackList";
import { useTranslation } from "react-i18next";

export function LocalFilesView({
  scrollContainerRef,
}: {
  scrollContainerRef: React.RefObject<HTMLElement | null>;
}) {
  const { t } = useTranslation();
  const { wideLayout, playList } = useAppStore(
    useShallow((s) => ({ wideLayout: s.wideLayout, playList: s.playList })),
  );
  const [folders, setFolders] = useState<string[]>([]);
  const [tracks, setTracks] = useState<TrackItem[]>([]);
  const [folderInput, setFolderInput] = useState("");
  const [filter, setFilter] = useState("");
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    void tauriApi
      .getLocalLibrary()
      .then(([f, t]) => {
        setFolders(f);
        setTracks(t);
      })
      .catch(() => {});
  }, []);

  async function handleAddFolder(e: React.FormEvent) {
    e.preventDefault();
    const path = folderInput.trim();
    if (!path || !isTauriRuntime()) return;
    setScanning(true);
    setError(null);
    try {
      const updated = await tauriApi.scanLocalFolder(path);
      setTracks(updated);
      setFolders((prev) => (prev.includes(path) ? prev : [...prev, path]));
      setFolderInput("");
    } catch (err) {
      setError(String(err));
    } finally {
      setScanning(false);
    }
  }

  async function handleRemoveFolder(path: string) {
    if (!isTauriRuntime()) return;
    const [f, t] = await tauriApi.removeLocalFolder(path);
    setFolders(f);
    setTracks(t);
  }

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return tracks;
    return tracks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q),
    );
  }, [tracks, filter]);

  function playShuffled() {
    if (filtered.length === 0) return;
    void playList(filtered, {
      shuffle: true,
      source: { kind: "local", title: t("local.lokalnye") },
    });
  }

  return (
    <div
      className={`mx-auto ${wideLayout ? "max-w-none" : "max-w-6xl"} space-y-8 px-8 py-10 pb-16 lg:px-12`}
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-fg sm:text-4xl">
            {t("local.lokalnye_fayly")}
          </h1>
          <p className="text-xs text-muted">
            {tracks.length} {t("app.trekov")}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            disabled={filtered.length === 0}
            onClick={() =>
              void playList(filtered, {
                source: { kind: "local", title: t("local.lokalnye") },
              })
            }
            className="flex items-center gap-2 rounded-full bg-accent px-5 py-2 text-xs font-bold text-accent-fg transition-transform hover:scale-105 disabled:opacity-40"
          >
            <Play size={14} weight="fill" />
            {t("local.slushat")}
          </button>
          <button
            disabled={filtered.length === 0}
            onClick={playShuffled}
            className="flex items-center gap-2 rounded-full bg-surface/85 px-4 py-2 text-xs font-semibold text-fg transition-colors hover:bg-surface-2 disabled:opacity-40"
          >
            <Shuffle size={14} weight="bold" />
            {t("local.peremeshat")}
          </button>
        </div>
      </div>

      {/* Add folder bar */}
      <form
        onSubmit={(e) => void handleAddFolder(e)}
        className="flex flex-wrap items-center gap-3"
      >
        <div className="flex min-w-64 flex-1 items-center gap-2.5 rounded-full bg-surface/80 px-4 py-2.5 focus-within:ring-1 focus-within:ring-accent/40">
          <FolderPlus size={16} className="shrink-0 text-subtle" />
          <input
            aria-label={t("local.put_k_papke_s_muzykoy")}
            value={folderInput}
            onChange={(e) => setFolderInput(e.target.value)}
            placeholder={t("local.vstav_put_k_papke_naprimer")}
            className="w-full bg-transparent text-xs text-fg placeholder:text-subtle"
          />
        </div>
        <button
          type="submit"
          disabled={scanning || !folderInput.trim()}
          className="rounded-full bg-surface-2 px-5 py-2.5 text-xs font-semibold text-fg transition-colors hover:bg-hover disabled:opacity-40"
        >
          {scanning ? t("local.skaniruem") : t("local.dobavit_papku")}
        </button>

        <div className="flex w-full items-center gap-2 rounded-full bg-surface/80 px-3.5 py-2.5 sm:w-56">
          <MagnifyingGlass size={14} className="text-subtle" />
          <input
            aria-label={t("local.filtr_lokalnykh_trekov")}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder={t("local.filtr")}
            className="w-full bg-transparent text-xs text-fg placeholder:text-subtle"
          />
        </div>
      </form>

      {error && (
        <div className="rounded-xl bg-danger/12 px-4 py-2.5 text-xs text-danger">
          {error}
        </div>
      )}

      {folders.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {folders.map((f) => (
            <div
              key={f}
              className="flex items-center gap-2 rounded-full bg-surface/75 py-1.5 pl-3.5 pr-2 text-xs text-muted"
            >
              <FolderSimple size={14} className="text-accent" />
              <span className="max-w-xs truncate font-mono">{f}</span>
              <button
                aria-label={t("local.udalit_papku_arg0", { arg0: f })}
                onClick={() => void handleRemoveFolder(f)}
                className="rounded-full p-1 text-subtle transition-colors hover:text-danger"
              >
                <Trash size={13} />
              </button>
            </div>
          ))}
        </div>
      )}

      <TrackList
        tracks={filtered}
        scrollContainerRef={scrollContainerRef}
        emptyText={t("local.dobav_papku_s_audiofaylami_vyshe")}
      />
    </div>
  );
}
