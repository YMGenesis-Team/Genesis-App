import { useEffect, useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  ArrowClockwise,
  Camera,
  Check,
  Globe,
  ListPlus,
  LockSimple,
  MagnifyingGlass,
  PencilSimple,
  Play,
  Playlist,
  Plus,
  PushPin,
  Trash,
  X,
} from "@phosphor-icons/react";
import { isTauriRuntime, tauriApi, type PlaylistItem } from "../../api/tauriApi";
import { playlistKey, useAppStore } from "../../store/appStore";
import { useClampedMenuPosition } from "../../utils/useClampedMenuPosition";
import { ALBUM_GRID, PlaylistCard } from "../common/Cards";
import { PlaylistCoverModal } from "./PlaylistCoverModal";
import { useTranslation } from "react-i18next";
import { AddonEntityActions } from "../../addons/components/AddonEntityActions";

type PlaylistFilter = "all" | "mine" | "liked";

interface PlaylistMenuState {
  playlist: PlaylistItem;
  x: number;
  y: number;
}

export function PlaylistsView() {
  const { t } = useTranslation();
  const {
    account,
    playlists,
    likedPlaylists,
    pinnedItems,
    togglePinPlaylist,
    createPlaylist,
    renamePlaylist,
    deletePlaylist,
    playList,
    addTracksToQueue,
    navigate,
    setAuthModalOpen,
    refreshPlaylists,
  } = useAppStore(
    useShallow((s) => ({
      account: s.account,
      playlists: s.playlists,
      likedPlaylists: s.likedPlaylists,
      pinnedItems: s.pinnedItems,
      togglePinPlaylist: s.togglePinPlaylist,
      createPlaylist: s.createPlaylist,
      renamePlaylist: s.renamePlaylist,
      deletePlaylist: s.deletePlaylist,
      playList: s.playList,
      addTracksToQueue: s.addTracksToQueue,
      navigate: s.navigate,
      setAuthModalOpen: s.setAuthModalOpen,
      refreshPlaylists: s.refreshPlaylists,
    })),
  );

  const [filter, setFilter] = useState<PlaylistFilter>("all");
  const [search, setSearch] = useState("");
  const [menu, setMenu] = useState<PlaylistMenuState | null>(null);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newVisibility, setNewVisibility] = useState<"private" | "public">("private");
  const [creating, setCreating] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [renamingPlaylist, setRenamingPlaylist] = useState<PlaylistItem | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [renamingBusy, setRenamingBusy] = useState(false);
  const [coverEditPlaylist, setCoverEditPlaylist] = useState<PlaylistItem | null>(null);

  const accountUid = account?.account.uid ?? null;
  useEffect(() => {
    if (!accountUid || !isTauriRuntime()) return;
    void refreshPlaylists();
  }, [accountUid, refreshPlaylists]);

  async function handleRefreshPlaylists() {
    if (refreshing || !accountUid || !isTauriRuntime()) return;
    setRefreshing(true);
    try {
      await refreshPlaylists();
    } finally {
      setRefreshing(false);
    }
  }
  const menuRef = useRef<HTMLDivElement>(null);
  const menuPos = useClampedMenuPosition(
    menuRef,
    menu?.x ?? 0,
    menu?.y ?? 0,
    Boolean(menu),
    224,
    200,
  );

  const pinnedKeys = useMemo(
    () =>
      new Set(
        pinnedItems
          .filter((i): i is Extract<typeof i, { kind: "playlist" }> => i.kind === "playlist")
          .map((i) => playlistKey(i.playlist)),
      ),
    [pinnedItems],
  );

  useEffect(() => {
    if (!menu) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenu(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenu(null);
    };
    const onScroll = (e: Event) => {
      if (
        menuRef.current &&
        e.target instanceof Node &&
        menuRef.current.contains(e.target)
      ) {
        return;
      }
      if (
        e.target instanceof Element &&
        e.target.closest("[data-lyrics-scroller]")
      ) {
        return;
      }
      setMenu(null);
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [menu]);

  const items = useMemo(() => {
    const map = new Map<string, PlaylistItem>();
    const add = (list: PlaylistItem[]) => {
      for (const pl of list) {
        const k = playlistKey(pl);
        if (!map.has(k)) map.set(k, pl);
      }
    };
    if (filter === "all" || filter === "mine") add(playlists);
    if (filter === "all" || filter === "liked") add(likedPlaylists);

    const q = search.trim().toLowerCase();
    const list = Array.from(map.values()).filter((pl) =>
      q ? pl.title.toLowerCase().includes(q) : true,
    );

    // Pinned playlists float to the top so they are easy to spot and manage
    list.sort((a, b) => {
      const pa = pinnedKeys.has(playlistKey(a)) ? 0 : 1;
      const pb = pinnedKeys.has(playlistKey(b)) ? 0 : 1;
      return pa - pb;
    });
    return list;
  }, [playlists, likedPlaylists, filter, search, pinnedKeys]);

  if (!account) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 px-8 py-20 text-center">
        <h1 className="font-display text-2xl font-bold text-fg">
          {t("playlists.moi_pleylisty")}
        </h1>
        <p className="max-w-md text-sm text-muted">
          {t("playlists.voydi_v_akkaunt_yandeks_id")}
        </p>
        <button
          onClick={() => setAuthModalOpen(true)}
          className="rounded-full bg-accent px-6 py-2.5 text-xs font-bold text-accent-fg"
        >
          {t("playlists.voyti_v_akkaunt")}
        </button>
      </div>
    );
  }

  async function quickPlay(pl: PlaylistItem) {
    setMenu(null);
    setConfirmDeleteKey(null);
    try {
      const tracks = await tauriApi.getPlaylistTracks(pl.uid, pl.kind);
      if (tracks.length > 0) {
        await playList(tracks, {
          source: {
            kind: "playlist",
            id: `${pl.uid}_${pl.kind}`,
            title: pl.title,
          },
        });
      }
    } catch (err) {
      console.error("Failed to play playlist:", err);
    }
  }

  async function quickAddToQueue(pl: PlaylistItem) {
    setMenu(null);
    setConfirmDeleteKey(null);
    try {
      const tracks = await tauriApi.getPlaylistTracks(pl.uid, pl.kind);
      if (tracks.length > 0) {
        addTracksToQueue(tracks);
      }
    } catch (err) {
      console.error("Failed to queue playlist:", err);
    }
  }

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    const title = newTitle.trim();
    if (!title || creating) return;
    setCreating(true);
    setActionError(null);
    try {
      const created = await createPlaylist(title, newVisibility);
      setNewTitle("");
      setCreateOpen(false);
      if (created) {
        navigate({ view: "playlist", playlist: created });
      }
    } catch (err) {
      setActionError(t("playlists.ne_udalos_sozdat_pleylist_arg0", { arg0: String(err) }));
    } finally {
      setCreating(false);
    }
  }

  async function handleRenameSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!renamingPlaylist || renamingBusy) return;
    const trimmed = renameDraft.trim();
    if (!trimmed) return;
    setRenamingBusy(true);
    setActionError(null);
    try {
      await renamePlaylist(renamingPlaylist, trimmed);
      setRenamingPlaylist(null);
      setRenameDraft("");
    } catch (err) {
      setActionError(String(err));
    } finally {
      setRenamingBusy(false);
    }
  }

  async function handleDeletePlaylist(pl: PlaylistItem) {
    const k = playlistKey(pl);
    if (confirmDeleteKey !== k) {
      setConfirmDeleteKey(k);
      return;
    }
    setMenu(null);
    setConfirmDeleteKey(null);
    setActionError(null);
    try {
      await deletePlaylist(pl);
    } catch (err) {
      setActionError(t("playlists.ne_udalos_udalit_pleylist_arg0", { arg0: String(err) }));
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-8 py-10 pb-16 lg:px-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-fg sm:text-4xl">
            {t("playlists.moi_pleylisty")}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex w-full items-center gap-2 rounded-full bg-surface/80 px-3.5 py-2 sm:w-60">
            <MagnifyingGlass size={15} weight="regular" className="text-subtle" />
            <input
              aria-label={t("playlists.poisk_pleylista")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("playlists.poisk_pleylista_ac859")}
              className="w-full bg-transparent text-xs text-fg placeholder:text-subtle focus-visible:outline-none"
            />
          </div>
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void handleRefreshPlaylists()}
            aria-label={t("playlists.obnovit_pleylisty")}
            title={t("playlists.obnovit_pleylisty")}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-surface/85 text-muted transition-colors hover:bg-surface-2 hover:text-fg disabled:opacity-45"
          >
            <ArrowClockwise
              size={15}
              weight="bold"
              className={refreshing ? "animate-spin text-accent" : ""}
            />
          </button>
          <button
            onClick={() => {
              setCreateOpen((v) => !v);
              setActionError(null);
            }}
            className="flex items-center gap-1.5 rounded-full bg-accent px-4 py-2 text-xs font-bold text-accent-fg transition-opacity hover:opacity-90"
          >
            <Plus size={14} weight="bold" />
            {t("playlists.sozdat_pleylist")}
          </button>
        </div>
      </div>

      {createOpen && (
        <form
          onSubmit={(e) => void handleCreateSubmit(e)}
          className="flex flex-wrap items-center gap-3 rounded-2xl bg-surface/80 p-4 ring-1 ring-border"
        >
          <input
            autoFocus
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder={t("playlists.nazvanie_novogo_pleylista")}
            className="min-w-[220px] flex-1 rounded-xl bg-surface-2 px-3.5 py-2 text-xs font-medium text-fg placeholder:text-subtle focus-visible:ring-2 focus-visible:ring-accent/40"
          />
          <div className="flex items-center gap-1 rounded-xl bg-surface-2 p-1">
            <button
              type="button"
              onClick={() => setNewVisibility("private")}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                newVisibility === "private"
                  ? "bg-accent text-accent-fg"
                  : "text-muted hover:text-fg"
              }`}
            >
              <LockSimple size={13} weight="bold" />
              {t("playlists.privatnyy")}
            </button>
            <button
              type="button"
              onClick={() => setNewVisibility("public")}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                newVisibility === "public"
                  ? "bg-accent text-accent-fg"
                  : "text-muted hover:text-fg"
              }`}
            >
              <Globe size={13} weight="bold" />
              {t("playlists.publichnyy")}
            </button>
          </div>
          <button
            type="submit"
            disabled={!newTitle.trim() || creating}
            className="rounded-xl bg-accent px-4 py-2 text-xs font-bold text-accent-fg disabled:opacity-40"
          >
            {creating ? t("playlists.sozdanie") : t("playlists.sozdat")}
          </button>
          <button
            type="button"
            aria-label={t("playlists.otmenit")}
            onClick={() => setCreateOpen(false)}
            className="flex h-8 w-8 items-center justify-center rounded-xl text-muted hover:bg-surface-2 hover:text-fg"
          >
            <X size={15} weight="bold" />
          </button>
        </form>
      )}

      {renamingPlaylist && (
        <form
          onSubmit={(e) => void handleRenameSubmit(e)}
          className="flex flex-wrap items-center gap-3 rounded-2xl bg-surface/80 p-4 ring-1 ring-accent/40"
        >
          <input
            autoFocus
            value={renameDraft}
            onChange={(e) => setRenameDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.stopPropagation();
                setRenamingPlaylist(null);
              }
            }}
            placeholder={t("app.novoe_nazvanie_pleylista")}
            className="min-w-[220px] flex-1 rounded-xl bg-surface-2 px-3.5 py-2 text-xs font-medium text-fg placeholder:text-subtle focus-visible:ring-2 focus-visible:ring-accent/40"
          />
          <button
            type="submit"
            disabled={!renameDraft.trim() || renamingBusy}
            className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-bold text-accent-fg disabled:opacity-40"
          >
            <Check size={14} weight="bold" />
            {t("wave.sokhranit")}
          </button>
          <button
            type="button"
            aria-label={t("playlists.otmenit")}
            onClick={() => setRenamingPlaylist(null)}
            className="flex h-8 w-8 items-center justify-center rounded-xl text-muted hover:bg-surface-2 hover:text-fg"
          >
            <X size={15} weight="bold" />
          </button>
        </form>
      )}

      {actionError && (
        <div className="rounded-xl bg-danger/15 px-4 py-2.5 text-xs text-danger">
          {actionError}
        </div>
      )}

      {/* Filter chips */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            {
              id: "all",
              label: t("playlists.vse_arg0", { arg0: playlists.length + likedPlaylists.length }),
            },
            { id: "mine", label: t("playlists.moi_arg0", { arg0: playlists.length }) },
            { id: "liked", label: t("playlists.layknutye_arg0", { arg0: likedPlaylists.length }) },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            onClick={() => setFilter(tab.id)}
            className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
              filter === tab.id
                ? "bg-accent text-accent-fg"
                : "bg-surface text-muted hover:bg-surface-2 hover:text-fg"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {items.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-20 text-center">
          <Playlist size={36} weight="duotone" className="text-subtle" />
          <div className="text-sm text-muted">
            {search.trim()
              ? t("playlists.pleylisty_po_zaprosu_ne_naydeny")
              : t("playlists.v_etoy_kategorii_poka_net")}
          </div>
        </div>
      ) : (
        <div className={ALBUM_GRID}>
          {items.map((pl) => {
            const key = playlistKey(pl);
            const isPinned = pinnedKeys.has(key);
            return (
              <PlaylistCard
                key={key}
                playlist={pl}
                pinned={isPinned}
                onTogglePin={() => togglePinPlaylist(pl)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setConfirmDeleteKey(null);
                  setMenu({ playlist: pl, x: e.clientX, y: e.clientY });
                }}
              />
            );
          })}
        </div>
      )}

      {/* Right-click context menu for playlist card */}
      {menu && (
        <div
          ref={menuRef}
          style={{
            left: `${menuPos.left}px`,
            top: `${menuPos.top}px`,
            width: "224px",
          }}
          className="fixed z-50 max-h-[calc(100vh-24px)] max-w-[calc(100vw-24px)] overflow-y-auto rounded-2xl bg-bg/95 p-1.5 shadow-2xl ring-1 ring-border-strong backdrop-blur-xl"
        >
          <button
            onClick={() => void quickPlay(menu.playlist)}
            className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-fg transition-colors hover:bg-hover"
          >
            <Play size={15} weight="fill" className="text-muted" />
            {t("playlists.slushat_pleylist")}
          </button>
          <button
            onClick={() => void quickAddToQueue(menu.playlist)}
            className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-fg transition-colors hover:bg-hover"
          >
            <ListPlus size={15} weight="bold" className="text-muted" />
            {t("playlists.dobavit_v_ochered")}
          </button>
          <button
            onClick={() => {
              navigate({ view: "playlist", playlist: menu.playlist });
              setMenu(null);
            }}
            className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-fg transition-colors hover:bg-hover"
          >
            <Playlist size={15} className="text-muted" />
            {t("playlists.otkryt")}
          </button>
          <button
            onClick={() => {
              togglePinPlaylist(menu.playlist);
              setMenu(null);
            }}
            className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-fg transition-colors hover:bg-hover"
          >
            <PushPin
              size={15}
              weight={
                pinnedKeys.has(playlistKey(menu.playlist)) ? "fill" : "regular"
              }
              className={
                pinnedKeys.has(playlistKey(menu.playlist))
                  ? "text-accent"
                  : "text-muted"
              }
            />
            {pinnedKeys.has(playlistKey(menu.playlist))
              ? t("playlists.otkrepit_iz_paneli")
              : t("playlists.zakrepit_v_paneli")}
          </button>
          <AddonEntityActions entity="playlist" item={menu.playlist} compact />
          {menu.playlist.uid === account.account.uid && (
            <>
              <div className="my-1 border-t border-border" />
              <button
                onClick={() => {
                  setRenamingPlaylist(menu.playlist);
                  setRenameDraft(menu.playlist.title);
                  setActionError(null);
                  setMenu(null);
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-fg transition-colors hover:bg-hover"
              >
                <PencilSimple size={15} weight="bold" className="text-muted" />
                {t("app.pereimenovat_pleylist")}
              </button>
              <button
                onClick={() => {
                  setCoverEditPlaylist(menu.playlist);
                  setMenu(null);
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-fg transition-colors hover:bg-hover"
              >
                <Camera size={15} weight="duotone" className="text-muted" />
                {t("playlists.izmenit_oblozhku")}
              </button>
              <button
                onClick={() => void handleDeletePlaylist(menu.playlist)}
                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-danger transition-colors hover:bg-danger/15"
              >
                <Trash size={15} weight="bold" />
                {confirmDeleteKey === playlistKey(menu.playlist)
                  ? t("playlists.nazhmi_eshchyo_raz_dlya_udaleniya")
                  : t("playlists.udalit_pleylist")}
              </button>
            </>
          )}
        </div>
      )}

      <PlaylistCoverModal
        playlist={coverEditPlaylist}
        onClose={() => setCoverEditPlaylist(null)}
      />
    </div>
  );
}
