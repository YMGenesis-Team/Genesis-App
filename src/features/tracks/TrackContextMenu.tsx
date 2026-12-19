import { useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  ArrowCounterClockwise,
  CaretDown,
  CaretRight,
  Disc,
  DownloadSimple,
  Heart,
  HeartBreak,
  Link,
  ListDashes,
  ListPlus,
  Palette,
  Playlist,
  Plus,
  Queue,
  Trash,
  UploadSimple,
  User,
} from "@phosphor-icons/react";
import { tauriApi, type PlaylistItem } from "../../api/tauriApi";
import { LyricsIcon, WaveIcon } from "../../components/GenesisIcons";
import { MarqueeText } from "../../components/MarqueeText";
import {
  playlistKey,
  useAppStore,
  type LyricsProviderId,
  type TrackLyricsSyncMode,
} from "../../store/appStore";
import { useIsMobile } from "../../utils/isMobile";
import { useClampedMenuPosition } from "../../utils/useClampedMenuPosition";
import { useTranslation } from "react-i18next";
import i18n from "../../i18n";
import { addonRuntime } from "../../addons/addonRuntime";
import { useAddonStore } from "../../addons/addonStore";
import { AddonIcon } from "../../addons/icons";

const PROVIDER_OPTIONS: { id: LyricsProviderId | null; labelKey?: string; label?: string }[] = [
  { id: null, labelKey: "tracks.avto" },
  { id: "better_lyrics", label: "Better Lyrics" },
  { id: "lrcmux", label: "LrcMux" },
  { id: "lrclib", label: "LRCLIB" },
  { id: "yandex", labelKey: "tracks.yandeks" },
];

const SYNC_MODE_OPTIONS: { id: TrackLyricsSyncMode; labelKey: string }[] = [
  { id: "default", labelKey: "tracks.avto" },
  { id: "word", labelKey: "tracks.poslovno" },
  { id: "line", labelKey: "tracks.postrochno" },
];

function formatMenuOffset(sec: number): string {
  const rounded = Math.round(sec * 100) / 100;
  const v = Object.is(rounded, -0) ? 0 : rounded;
  return i18n.t("tracks.arg0_arg1_s", { arg0: v > 0 ? "+" : "", arg1: v.toFixed(1) });
}

export function TrackContextMenu() {
  const { t } = useTranslation();
  const addonContextItems = useAddonStore((s) => s.contextMenuItems);
  const {
    route,
    account,
    playlists,
    contextMenu,
    likedIds,
    dislikedIds,
    offlineIds,
    downloadingIds,
    lyricsOffsetSec,
    trackLyricsOverrides,
    closeTrackMenu,
    playNextInQueue,
    addToQueueEnd,
    queueFromHere,
    startStationWave,
    setAccentFromTrack,
    markTrackLiked,
    dislikeTrack,
    downloadTrackOffline,
    removeOfflineTrack,
    addTrackToPlaylist,
    removeTrackFromPlaylist,
    createPlaylist,
    setTrackLyricsOverride,
    resetTrackLyricsOverride,
    navigate,
    setNowPlayingOpen,
  } = useAppStore(
    useShallow((s) => ({
      route: s.route,
      account: s.account,
      playlists: s.playlists,
      contextMenu: s.contextMenu,
      likedIds: s.likedIds,
      dislikedIds: s.dislikedIds,
      offlineIds: s.offlineIds,
      downloadingIds: s.downloadingIds,
      lyricsOffsetSec: s.lyricsOffsetSec,
      trackLyricsOverrides: s.trackLyricsOverrides,
      closeTrackMenu: s.closeTrackMenu,
      playNextInQueue: s.playNextInQueue,
      addToQueueEnd: s.addToQueueEnd,
      queueFromHere: s.queueFromHere,
      startStationWave: s.startStationWave,
      setAccentFromTrack: s.setAccentFromTrack,
      markTrackLiked: s.markTrackLiked,
      dislikeTrack: s.dislikeTrack,
      downloadTrackOffline: s.downloadTrackOffline,
      removeOfflineTrack: s.removeOfflineTrack,
      addTrackToPlaylist: s.addTrackToPlaylist,
      removeTrackFromPlaylist: s.removeTrackFromPlaylist,
      createPlaylist: s.createPlaylist,
      setTrackLyricsOverride: s.setTrackLyricsOverride,
      resetTrackLyricsOverride: s.resetTrackLyricsOverride,
      navigate: s.navigate,
      setNowPlayingOpen: s.setNowPlayingOpen,
    })),
  );

  const menuRef = useRef<HTMLDivElement>(null);
  const isMobile = useIsMobile();
  const [playlistPickerOpen, setPlaylistPickerOpen] = useState(false);
  const [lyricsSettingsOpen, setLyricsSettingsOpen] = useState(false);
  const [busyPlaylistKey, setBusyPlaylistKey] = useState<string | null>(null);
  const [quickCreateOpen, setQuickCreateOpen] = useState(false);
  const [quickTitle, setQuickTitle] = useState("");
  const [menuError, setMenuError] = useState<string | null>(null);

  const menuW = 264;
  const menuPos = useClampedMenuPosition(
    menuRef,
    contextMenu?.x ?? 0,
    contextMenu?.y ?? 0,
    Boolean(contextMenu) && !isMobile,
    menuW,
    460,
  );

  useEffect(() => {
    setPlaylistPickerOpen(false);
    setLyricsSettingsOpen(false);
    setBusyPlaylistKey(null);
    setQuickCreateOpen(false);
    setQuickTitle("");
    setMenuError(null);
  }, [contextMenu]);

  useEffect(() => {
    if (!contextMenu) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        closeTrackMenu();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeTrackMenu();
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
      closeTrackMenu();
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [contextMenu, closeTrackMenu]);

  if (!contextMenu) return null;

  const { track } = contextMenu;
  const liked = likedIds.has(track.id);
  const disliked = dislikedIds.has(track.id);
  const isOffline = offlineIds.has(track.id);
  const isDownloading = downloadingIds.has(track.id);
  const isLocalTrack = track.id.startsWith("local:");
  const artists = track.artists ?? [];
  const trackOverride = trackLyricsOverrides[track.id];
  const trackOffsetSec = trackOverride?.offsetSec ?? 0;
  const trackSyncMode: TrackLyricsSyncMode = trackOverride?.syncMode ?? "default";
  const trackProviderId = trackOverride?.providerId ?? null;
  const trackMeta = {
    id: track.id,
    title: track.title,
    artist: track.artist,
    coverUrl: track.coverUrl ?? null,
  };
  const ownedPlaylists = account
    ? playlists.filter((p) => p.uid === account.account.uid)
    : [];
  const activeOwnedPlaylist =
    route.view === "playlist" &&
    account &&
    route.playlist.uid === account.account.uid
      ? route.playlist
      : null;

  async function handleAddToPlaylist(pl: PlaylistItem) {
    const key = playlistKey(pl);
    setBusyPlaylistKey(key);
    setMenuError(null);
    try {
      await addTrackToPlaylist(pl, track);
      closeTrackMenu();
    } catch (err) {
      setMenuError(String(err));
    } finally {
      setBusyPlaylistKey(null);
    }
  }

  async function handleQuickCreateAndAdd(e: React.FormEvent) {
    e.preventDefault();
    const title = quickTitle.trim();
    if (!title) return;
    setBusyPlaylistKey("creating");
    setMenuError(null);
    try {
      const created = await createPlaylist(title, "private");
      if (created) {
        await addTrackToPlaylist(created, track);
      }
      closeTrackMenu();
    } catch (err) {
      setMenuError(String(err));
    } finally {
      setBusyPlaylistKey(null);
    }
  }

  async function handleRemoveFromActivePlaylist() {
    if (!activeOwnedPlaylist) return;
    setMenuError(null);
    try {
      await removeTrackFromPlaylist(activeOwnedPlaylist, track);
      closeTrackMenu();
    } catch (err) {
      setMenuError(String(err));
    }
  }

  async function handleToggleLike() {
    const next = !liked;
    markTrackLiked(track.id, next, track);
    closeTrackMenu();
    try {
      await tauriApi.toggleTrackLike(track.id, next);
    } catch {
      markTrackLiked(track.id, !next, track);
    }
  }

  function handleCopyLink() {
    const url = track.albumId
      ? `https://music.yandex.ru/album/${track.albumId}/track/${track.id}`
      : `https://music.yandex.ru/track/${track.id}`;
    void navigator.clipboard?.writeText(url);
    closeTrackMenu();
  }

  const menuBody = (
    <>
      {/* Header track preview */}
      <div className="mb-1 flex items-center gap-2.5 border-b border-border px-2.5 pb-2.5 pt-1">
        <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-surface">
          {track.coverUrl ? (
            <img
              src={track.coverUrl}
              alt={track.title}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-subtle">
              <Disc size={16} weight="duotone" />
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <MarqueeText className="text-sm font-semibold text-fg">
            {track.title}
          </MarqueeText>
          <MarqueeText className="text-xs text-muted">
            {track.artist}
          </MarqueeText>
        </div>
      </div>

      <MenuButton
        icon={<Queue size={18} />}
        label={t("tracks.slushat_dalee")}
        onClick={() => {
          playNextInQueue(track);
          closeTrackMenu();
        }}
      />
      <MenuButton
        icon={<ListPlus size={18} />}
        label={t("tracks.dobavit_v_ochered")}
        onClick={() => {
          addToQueueEnd(track);
          closeTrackMenu();
        }}
      />
      <MenuButton
        icon={<ListDashes size={18} />}
        label={t("tracks.ochered_otsyuda")}
        onClick={() => {
          queueFromHere(
            track,
            contextMenu.contextTracks ?? [track],
            contextMenu.playbackSource,
          );
          closeTrackMenu();
        }}
      />
      <MenuButton
        icon={<WaveIcon size={18} />}
        label={t("tracks.volna_po_treku")}
        onClick={() => {
          closeTrackMenu();
          void startStationWave(`track:${track.id}`, t("tracks.po_treku_arg0", { arg0: track.title }));
        }}
      />
      <MenuButton
        icon={<Palette size={18} />}
        label={t("tracks.sdelat_tsvetom_prilozheniya")}
        onClick={() => {
          closeTrackMenu();
          void setAccentFromTrack(track);
        }}
      />

      <div className="my-1 border-t border-border" />

      <MenuButton
        icon={<Heart size={18} weight={liked ? "fill" : "regular"} />}
        label={liked ? t("tracks.ubrat_iz_lyubimykh") : t("tracks.mne_nravitsya")}
        onClick={() => void handleToggleLike()}
      />
      <MenuButton
        icon={<HeartBreak size={18} weight={disliked ? "fill" : "regular"} />}
        label={disliked ? t("tracks.ubrat_dizlayk") : t("tracks.ne_nravitsya")}
        danger
        onClick={() => {
          closeTrackMenu();
          void dislikeTrack(track.id);
        }}
      />

      {account && (
        <>
          <div className="my-1 border-t border-border" />
          <button
            onClick={() => setPlaylistPickerOpen((v) => !v)}
            className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-fg transition-colors hover:bg-hover"
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <span className="shrink-0 text-muted">
                {isLocalTrack ? (
                  <UploadSimple size={18} />
                ) : (
                  <Playlist size={18} />
                )}
              </span>
              <span className="truncate">
                {isLocalTrack
                  ? t("tracks.zagruzit_v_pleylist")
                  : t("tracks.dobavit_v_pleylist")}
              </span>
            </span>
            <span className="shrink-0 text-muted">
              {playlistPickerOpen ? (
                <CaretDown size={13} weight="bold" />
              ) : (
                <CaretRight size={13} weight="bold" />
              )}
            </span>
          </button>

          {playlistPickerOpen && (
            <div className="mb-1 ml-2 max-h-44 space-y-0.5 overflow-y-auto border-l border-border pl-2">
              {quickCreateOpen ? (
                <form
                  onSubmit={(e) => void handleQuickCreateAndAdd(e)}
                  className="flex items-center gap-1 py-1"
                >
                  <input
                    autoFocus
                    value={quickTitle}
                    onChange={(e) => setQuickTitle(e.target.value)}
                    placeholder={t("tracks.nazvanie")}
                    className="min-w-0 flex-1 rounded-lg bg-surface px-2 py-1 text-xs text-fg placeholder:text-subtle focus-visible:ring-1 focus-visible:ring-accent"
                  />
                  <button
                    type="submit"
                    disabled={!quickTitle.trim() || busyPlaylistKey !== null}
                    className="rounded-lg bg-accent px-2 py-1 text-xs font-bold text-accent-fg disabled:opacity-40"
                  >
                    OK
                  </button>
                </form>
              ) : (
                <button
                  onClick={() => setQuickCreateOpen(true)}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs font-semibold text-accent transition-colors hover:bg-hover"
                >
                  <Plus size={13} weight="bold" />
                  {t("tracks.novyy_pleylist")}
                </button>
              )}

              {ownedPlaylists.length === 0 ? (
                <div className="px-2 py-1.5 text-xs text-subtle">
                  {t("tracks.net_svoikh_pleylistov")}
                </div>
              ) : (
                ownedPlaylists.map((pl) => {
                  const k = playlistKey(pl);
                  const busy = busyPlaylistKey === k;
                  return (
                    <button
                      key={k}
                      disabled={busyPlaylistKey !== null}
                      onClick={() => void handleAddToPlaylist(pl)}
                      className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-fg transition-colors hover:bg-hover disabled:opacity-50"
                    >
                      <span className="truncate">{pl.title}</span>
                      <span className="shrink-0 font-mono text-[10px] text-subtle">
                        {busy ? "…" : pl.trackCount}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          )}

          {activeOwnedPlaylist && !isLocalTrack && (
            <MenuButton
              icon={<Trash size={18} />}
              label={t("tracks.udalit_iz_etogo_pleylista")}
              danger
              onClick={() => void handleRemoveFromActivePlaylist()}
            />
          )}

          {menuError && (
            <div className="mx-2 my-1 rounded-lg bg-danger/15 px-2 py-1 text-[11px] text-danger">
              {menuError}
            </div>
          )}
        </>
      )}

      {(track.albumId || artists.length > 0) && (
        <div className="my-1 border-t border-border" />
      )}

      {track.albumId && (
        <MenuButton
          icon={<Disc size={18} />}
          label={t("tracks.pereyti_k_albomu")}
          onClick={() => {
            closeTrackMenu();
            setNowPlayingOpen(false);
            navigate({
              view: "album",
              albumId: track.albumId!,
              highlightTrackId: track.id,
            });
          }}
        />
      )}

      {artists.slice(0, 3).map((art) => (
        <MenuButton
          key={art.id}
          icon={
            art.coverUrl ? (
              <img
                src={art.coverUrl}
                alt=""
                className="h-[18px] w-[18px] rounded-full object-cover"
              />
            ) : (
              <User size={18} />
            )
          }
          label={art.name}
          onClick={() => {
            closeTrackMenu();
            setNowPlayingOpen(false);
            navigate({ view: "artist", artistId: art.id });
          }}
        />
      ))}

      <div className="my-1 border-t border-border" />

      <MenuButton
        icon={isOffline ? <Trash size={18} /> : <DownloadSimple size={18} />}
        label={
          isDownloading
            ? t("tracks.skachivaetsya")
            : isOffline
              ? t("tracks.udalit_iz_skachannykh")
              : t("tracks.skachat_offlayn")
        }
        onClick={() => {
          closeTrackMenu();
          if (isOffline) void removeOfflineTrack(track.id);
          else void downloadTrackOffline(track);
        }}
      />

      <MenuButton
        icon={<Link size={18} />}
        label={t("tracks.skopirovat_ssylku")}
        onClick={handleCopyLink}
      />

      <div className="my-1 border-t border-border" />

      <button
        type="button"
        onClick={() => setLyricsSettingsOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-fg transition-colors hover:bg-hover"
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <span className="shrink-0 text-muted">
            <LyricsIcon size={18} />
          </span>
          <span className="truncate">{t("tracks.nastroyki_subtitrov")}</span>
          {trackOverride && (
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
          )}
        </span>
        <span className="shrink-0 text-muted">
          {lyricsSettingsOpen ? (
            <CaretDown size={13} weight="bold" />
          ) : (
            <CaretRight size={13} weight="bold" />
          )}
        </span>
      </button>

      {lyricsSettingsOpen && (
        <div className="mb-1 ml-2 space-y-2.5 border-l border-border py-1.5 pl-2.5 pr-1">
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] text-muted">
              <span>{t("tracks.sdvig_offset")}</span>
              {lyricsOffsetSec !== 0 && (
                <span className="text-[10px] text-subtle">
                  {t("tracks.itogo")}{" "}{formatMenuOffset(lyricsOffsetSec + trackOffsetSec)}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  setTrackLyricsOverride(trackMeta, {
                    offsetSec: trackOffsetSec - 0.5,
                  })
                }
                className="flex-1 rounded-lg bg-surface py-1 font-mono text-[11px] font-semibold text-muted transition-colors hover:bg-hover hover:text-fg"
              >
                -0.5
              </button>
              <button
                type="button"
                onClick={() =>
                  setTrackLyricsOverride(trackMeta, {
                    offsetSec: trackOffsetSec - 0.1,
                  })
                }
                className="flex-1 rounded-lg bg-surface py-1 font-mono text-[11px] font-semibold text-muted transition-colors hover:bg-hover hover:text-fg"
              >
                -0.1
              </button>
              <button
                type="button"
                onClick={() =>
                  setTrackLyricsOverride(trackMeta, { offsetSec: 0 })
                }
                title={t("tracks.sbrosit_sdvig_treka")}
                className={`min-w-[48px] rounded-lg px-1.5 py-1 font-mono text-[11px] font-bold tabular-nums transition-colors ${
                  trackOffsetSec !== 0
                    ? "bg-accent/20 text-accent"
                    : "bg-surface/60 text-fg/80 hover:bg-hover"
                }`}
              >
                {formatMenuOffset(trackOffsetSec)}
              </button>
              <button
                type="button"
                onClick={() =>
                  setTrackLyricsOverride(trackMeta, {
                    offsetSec: trackOffsetSec + 0.1,
                  })
                }
                className="flex-1 rounded-lg bg-surface py-1 font-mono text-[11px] font-semibold text-muted transition-colors hover:bg-hover hover:text-fg"
              >
                +0.1
              </button>
              <button
                type="button"
                onClick={() =>
                  setTrackLyricsOverride(trackMeta, {
                    offsetSec: trackOffsetSec + 0.5,
                  })
                }
                className="flex-1 rounded-lg bg-surface py-1 font-mono text-[11px] font-semibold text-muted transition-colors hover:bg-hover hover:text-fg"
              >
                +0.5
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <div className="text-[11px] text-muted">{t("tracks.rezhim")}</div>
            <div className="grid grid-cols-3 gap-1">
              {SYNC_MODE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    setTrackLyricsOverride(trackMeta, { syncMode: opt.id })
                  }
                  className={`rounded-lg px-1.5 py-1 text-[11px] font-medium transition-colors ${
                    trackSyncMode === opt.id
                      ? "bg-accent/20 text-accent"
                      : "bg-surface text-muted hover:bg-hover hover:text-fg"
                  }`}
                >
                  {t(opt.labelKey)}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <div className="text-[11px] text-muted">{t("tracks.istochnik")}</div>
            <div className="flex flex-wrap gap-1">
              {PROVIDER_OPTIONS.map((opt) => (
                <button
                  key={opt.id ?? "auto"}
                  type="button"
                  onClick={() =>
                    setTrackLyricsOverride(trackMeta, { providerId: opt.id })
                  }
                  className={`rounded-lg px-2 py-1 text-[11px] font-medium transition-colors ${
                    trackProviderId === opt.id
                      ? "bg-accent/20 text-accent"
                      : "bg-surface text-muted hover:bg-hover hover:text-fg"
                  }`}
                >
                  {opt.labelKey ? t(opt.labelKey) : opt.label}
                </button>
              ))}
            </div>
          </div>

          {trackOverride && (
            <button
              type="button"
              onClick={() => resetTrackLyricsOverride(track.id)}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-surface px-2 py-1 text-[11px] font-medium text-muted transition-colors hover:bg-danger/15 hover:text-danger"
            >
              <ArrowCounterClockwise size={12} weight="bold" />
              {t("tracks.sbrosit_dlya_treka")}
            </button>
          )}
        </div>
      )}

      {addonContextItems.length > 0 && (
        <>
          <div className="my-1 border-t border-border/50" />
          {addonContextItems.map((item) => (
            <MenuButton
              key={`${item.addonId}:${item.id}`}
              icon={<AddonIcon addonId={item.addonId} name={item.icon} size={15} />}
              label={item.label}
              onClick={() => {
                addonRuntime.dispatchUiAction(item.addonId, {
                  kind: "contextMenu",
                  id: item.id,
                  track,
                });
                closeTrackMenu();
              }}
            />
          ))}
        </>
      )}
    </>
  );

  if (isMobile) {
    return (
      <div className="fixed inset-0 z-50 flex flex-col justify-end">
        <button
          type="button"
          aria-label={t("tracks.zakryt_menyu")}
          onClick={closeTrackMenu}
          className="absolute inset-0 bg-bg/65 backdrop-blur-xs"
        />
        <div
          ref={menuRef}
          style={{ paddingBottom: "max(16px, env(safe-area-inset-bottom))" }}
          className="animate-overlay-enter relative z-10 max-h-[82vh] overflow-y-auto rounded-t-3xl bg-bg/92 px-4 pt-3 shadow-2xl ring-1 ring-border-strong backdrop-blur-xl"
        >
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-border-strong" />
          {menuBody}
        </div>
      </div>
    );
  }

  return (
    <div
      ref={menuRef}
      style={{ left: `${menuPos.left}px`, top: `${menuPos.top}px`, width: `${menuW}px` }}
      className="fixed z-50 max-h-[calc(100vh-24px)] max-w-[calc(100vw-24px)] overflow-y-auto rounded-2xl bg-bg/92 p-1.5 shadow-2xl ring-1 ring-border-strong backdrop-blur-xl"
    >
      {menuBody}
    </div>
  );
}

function MenuButton({
  icon,
  label,
  danger,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  danger?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium transition-colors hover:bg-hover ${
        danger ? "text-muted hover:text-danger" : "text-fg"
      }`}
    >
      <span className="shrink-0 text-muted">{icon}</span>
      <span className="truncate">{label}</span>
    </button>
  );
}
