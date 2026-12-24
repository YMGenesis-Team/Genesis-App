import { useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  CaretRight,
  CircleNotch,
  Disc,
  DownloadSimple,
  GearSix,
  Heart,
  HeartBreak,
  Link,
  ListDashes,
  ListPlus,
  Palette,
  Playlist,
  Queue,
  SquaresFour,
  Trash,
  UploadSimple,
  User,
} from "../../icons";
import { useTranslation } from "react-i18next";
import { tauriApi, type TrackItem } from "../../api/tauriApi";
import { LyricsIcon, WaveIcon } from "../../components/GenesisIcons";
import { MarqueeText } from "../../components/MarqueeText";
import { useAppStore } from "../../store/appStore";
import { useIsMobile } from "../../utils/isMobile";
import { useClampedMenuPosition } from "../../utils/useClampedMenuPosition";
import { triggerHaptic } from "../../utils/haptics";
import { hasAndroidWidgets, pinEntityToHomeScreen } from "../../utils/androidWidgets";
import { addonRuntime } from "../../addons/addonRuntime";
import { useAddonStore } from "../../addons/addonStore";
import { AddonIcon } from "../../addons/icons";
import {
  ArtistPickerModal,
  LyricsSettingsModal,
  PlaylistPickerModal,
  SwipeableBottomSheet,
} from "./TrackContextMenuModals";
import { GeniusBadge } from "../genius/GeniusBadge";

type ActiveModalState =
  | { kind: "playlists"; track: TrackItem }
  | { kind: "artists"; track: TrackItem }
  | { kind: "lyrics"; track: TrackItem }
  | null;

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
    openSettingsModal,
    openNpLayoutEditor,
    openGeniusModal,
    nowPlayingOpen,
    nowPlayingSideMode,
    jamStatus,
    jamRole,
    jamSettings,
    addTrackToJamQueue,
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
      openSettingsModal: s.openSettingsModal,
      openNpLayoutEditor: s.openNpLayoutEditor,
      openGeniusModal: s.openGeniusModal,
      nowPlayingOpen: s.nowPlayingOpen,
      nowPlayingSideMode: s.nowPlayingSideMode,
      jamStatus: s.jamStatus,
      jamRole: s.jamRole,
      jamSettings: s.jamSettings,
      addTrackToJamQueue: s.addTrackToJamQueue,
    })),
  );

  const menuRef = useRef<HTMLDivElement>(null);
  const isMobile = useIsMobile();
  const [activeModal, setActiveModal] = useState<ActiveModalState>(null);
  const [menuError, setMenuError] = useState<string | null>(null);

  const menuW = 296;
  const menuPos = useClampedMenuPosition(
    menuRef,
    contextMenu?.x ?? 0,
    contextMenu?.y ?? 0,
    Boolean(contextMenu) && !isMobile,
    menuW,
    520,
  );

  useEffect(() => {
    setMenuError(null);
    if (contextMenu) {
      setActiveModal(null);
    }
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
    if (!isMobile) {
      window.addEventListener("scroll", onScroll, true);
    }
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
      if (!isMobile) {
        window.removeEventListener("scroll", onScroll, true);
      }
    };
  }, [contextMenu, closeTrackMenu, isMobile]);

  if (!contextMenu && !activeModal) return null;

  const ownedPlaylists = account
    ? playlists.filter((p) => p.uid === account.account.uid)
    : [];

  const renderModal = () => {
    if (!activeModal) return null;
    const modalTrack = activeModal.track;
    const isLocalModalTrack = modalTrack.id.startsWith("local:");
    const modalTrackMeta = {
      id: modalTrack.id,
      title: modalTrack.title,
      artist: modalTrack.artist,
      coverUrl: modalTrack.coverUrl ?? null,
    };

    if (activeModal.kind === "artists") {
      return (
        <ArtistPickerModal
          track={modalTrack}
          onClose={() => setActiveModal(null)}
          onSelectArtist={(artistId) => {
            setActiveModal(null);
            setNowPlayingOpen(false);
            navigate({ view: "artist", artistId });
          }}
        />
      );
    }

    if (activeModal.kind === "playlists") {
      return (
        <PlaylistPickerModal
          track={modalTrack}
          isLocalTrack={isLocalModalTrack}
          ownedPlaylists={ownedPlaylists}
          onClose={() => setActiveModal(null)}
          onAddToPlaylist={async (pl) => {
            await addTrackToPlaylist(pl, modalTrack);
          }}
          onCreateAndAdd={async (title) => {
            const created = await createPlaylist(title, "private");
            if (created) {
              await addTrackToPlaylist(created, modalTrack);
            }
            return created ?? null;
          }}
        />
      );
    }

    return (
      <LyricsSettingsModal
        track={modalTrack}
        lyricsOffsetSec={lyricsOffsetSec}
        trackOverride={trackLyricsOverrides[modalTrack.id]}
        onClose={() => setActiveModal(null)}
        onUpdateOverride={(patch) =>
          setTrackLyricsOverride(modalTrackMeta, patch)
        }
        onResetOverride={() => resetTrackLyricsOverride(modalTrack.id)}
      />
    );
  };

  if (!contextMenu) {
    return renderModal();
  }

  const { track } = contextMenu;
  const liked = likedIds.has(track.id);
  const disliked = dislikedIds.has(track.id);
  const isOffline = offlineIds.has(track.id);
  const isDownloading = downloadingIds.has(track.id);
  const isLocalTrack = track.id.startsWith("local:");
  const artists = track.artists ?? [];
  const trackOverride = trackLyricsOverrides[track.id];
  const activeOwnedPlaylist =
    route.view === "playlist" &&
    account &&
    route.playlist.uid === account.account.uid
      ? route.playlist
      : null;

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
    if (isMobile) triggerHaptic("light");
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
    if (isMobile) triggerHaptic("confirm");
    closeTrackMenu();
  }

  function openModalFromMenu(kind: "playlists" | "artists" | "lyrics") {
    const targetTrack = track;
    setActiveModal({ kind, track: targetTrack });
    closeTrackMenu();
  }

  function handleArtistsCardClick() {
    if (artists.length === 1) {
      closeTrackMenu();
      setNowPlayingOpen(false);
      navigate({ view: "artist", artistId: artists[0].id });
      return;
    }
    openModalFromMenu("artists");
  }

  const iconSize = isMobile ? 20 : 17;

  const headerPreview = (
    <div
      className={`flex items-center gap-3 ${
        isMobile ? "pb-3" : "border-b border-border px-2 pb-2.5 pt-1"
      }`}
    >
      <div
        className={`shrink-0 overflow-hidden rounded-xl bg-surface ring-1 ring-border/60 ${
          isMobile ? "h-12 w-12" : "h-10 w-10"
        }`}
      >
        {track.coverUrl ? (
          <img
            src={track.coverUrl}
            alt={track.title}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-subtle">
            <Disc size={isMobile ? 20 : 16} weight="duotone" />
          </div>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <MarqueeText
          className={`font-semibold text-fg ${isMobile ? "text-base" : "text-sm"}`}
        >
          {track.title}
        </MarqueeText>
        <MarqueeText className={`text-muted ${isMobile ? "text-xs" : "text-xs"}`}>
          {track.artist}
        </MarqueeText>
      </div>
    </div>
  );

  const menuBody = (
    <div className={isMobile ? "space-y-3 pb-1" : "space-y-2"}>
      {/* Block 1: Featured cards (Wave, Album, Artists) */}
      <div className={isMobile ? "space-y-2" : "space-y-1.5 pt-1.5"}>
        {/* Wave by track */}
        <button
          type="button"
          onClick={() => {
            closeTrackMenu();
            void startStationWave(
              `track:${track.id}`,
              t("tracks.po_treku_arg0", { arg0: track.title }),
            );
          }}
          className={`flex w-full items-center gap-3 rounded-2xl bg-gradient-to-r from-accent/20 via-accent/10 to-surface/60 text-left ring-1 ring-accent/25 transition-colors hover:from-accent/28 ${
            isMobile ? "px-3 py-2.5" : "px-2.5 py-2"
          }`}
        >
          <span
            className={`flex shrink-0 items-center justify-center rounded-xl bg-accent/20 text-accent ${
              isMobile ? "h-10 w-10" : "h-9 w-9"
            }`}
          >
            <WaveIcon size={isMobile ? 20 : 18} />
          </span>
          <span className="min-w-0 flex-1">
            <span
              className={`block truncate font-semibold text-fg ${
                isMobile ? "text-sm" : "text-xs"
              }`}
            >
              {t("tracks.volna_po_treku")}
            </span>
            <span className="block truncate text-[11px] text-muted">
              {track.title}
            </span>
          </span>
          <CaretRight size={15} weight="bold" className="shrink-0 text-accent/80" />
        </button>

        {/* Album */}
        {track.albumId && (
          <button
            type="button"
            onClick={() => {
              closeTrackMenu();
              setNowPlayingOpen(false);
              navigate({
                view: "album",
                albumId: track.albumId!,
                highlightTrackId: track.id,
              });
            }}
            className={`flex w-full items-center gap-3 rounded-2xl bg-surface/75 text-left ring-1 ring-border/60 transition-colors hover:bg-hover ${
              isMobile ? "px-3 py-2.5" : "px-2.5 py-2"
            }`}
          >
            <div
              className={`shrink-0 overflow-hidden rounded-xl bg-surface ring-1 ring-border/60 ${
                isMobile ? "h-10 w-10" : "h-9 w-9"
              }`}
            >
              {track.coverUrl ? (
                <img
                  src={track.coverUrl}
                  alt=""
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-muted">
                  <Disc size={18} />
                </div>
              )}
            </div>
            <span className="min-w-0 flex-1">
              <span className="block text-[10px] font-medium uppercase tracking-wider text-subtle">
                {t("tracks.albom")}
              </span>
              <span
                className={`block truncate font-semibold text-fg ${
                  isMobile ? "text-sm" : "text-xs"
                }`}
              >
                {track.album || t("tracks.pereyti_k_albomu")}
              </span>
            </span>
            <CaretRight size={15} weight="bold" className="shrink-0 text-subtle" />
          </button>
        )}

        {/* Artists */}
        {artists.length > 0 && (
          <button
            type="button"
            onClick={handleArtistsCardClick}
            className={`flex w-full items-center gap-3 rounded-2xl bg-surface/75 text-left ring-1 ring-border/60 transition-colors hover:bg-hover ${
              isMobile ? "px-3 py-2.5" : "px-2.5 py-2"
            }`}
          >
            <div className="flex shrink-0 items-center -space-x-2.5">
              {artists.slice(0, 4).map((art) =>
                art.coverUrl ? (
                  <img
                    key={art.id}
                    src={art.coverUrl}
                    alt=""
                    className={`rounded-full object-cover ring-2 ring-bg ${
                      isMobile ? "h-9 w-9" : "h-8 w-8"
                    }`}
                  />
                ) : (
                  <div
                    key={art.id}
                    className={`flex items-center justify-center rounded-full bg-surface text-muted ring-2 ring-bg ${
                      isMobile ? "h-9 w-9" : "h-8 w-8"
                    }`}
                  >
                    <User size={isMobile ? 16 : 14} />
                  </div>
                ),
              )}
            </div>
            <span className="min-w-0 flex-1">
              <span className="block text-[10px] font-medium uppercase tracking-wider text-subtle">
                {artists.length > 1
                  ? t("tracks.ispolniteli")
                  : t("tracks.ispolnitel")}
              </span>
              <span
                className={`block truncate font-semibold text-fg ${
                  isMobile ? "text-sm" : "text-xs"
                }`}
              >
                {artists.map((a) => a.name).join(", ")}
              </span>
            </span>
            <CaretRight size={15} weight="bold" className="shrink-0 text-subtle" />
          </button>
        )}
      </div>

      <button
        type="button"
        onClick={() => {
          closeTrackMenu();
          openGeniusModal({
            kind: "track",
            trackId: track.id,
            title: track.title,
            artist: track.artist,
            album: track.album,
          });
        }}
        className={`flex w-full items-center justify-between gap-3 rounded-2xl bg-surface/75 text-left ring-1 ring-[#F5E663]/25 transition-colors hover:bg-[#F5E663]/10 ${
          isMobile ? "px-3 py-2.5" : "px-2.5 py-2"
        }`}
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <GeniusBadge compact />
          <span
            className={`truncate font-semibold text-fg ${
              isMobile ? "text-sm" : "text-xs"
            }`}
          >
            {t("genius.track_info", { defaultValue: "Информация Genius" })}
          </span>
        </span>
        <CaretRight size={15} weight="bold" className="shrink-0 text-subtle" />
      </button>

      {/* Block 2: Quick actions horizontal grid */}
      <div className="grid grid-cols-4 gap-1.5">
        <QuickActionTile
          isMobile={isMobile}
          active={liked}
          activeClass="bg-accent/15 text-accent ring-accent/30"
          icon={<Heart size={isMobile ? 20 : 18} weight={liked ? "fill" : "regular"} />}
          label={t("tracks.layk")}
          onClick={() => void handleToggleLike()}
        />
        <QuickActionTile
          isMobile={isMobile}
          active={disliked}
          activeClass="bg-danger/15 text-danger ring-danger/30"
          icon={
            <HeartBreak
              size={isMobile ? 20 : 18}
              weight={disliked ? "fill" : "regular"}
            />
          }
          label={t("tracks.dizlayk")}
          onClick={() => {
            if (isMobile) triggerHaptic("light");
            closeTrackMenu();
            void dislikeTrack(track.id);
          }}
        />
        <QuickActionTile
          isMobile={isMobile}
          active={isOffline}
          activeClass="bg-accent/15 text-accent ring-accent/30"
          icon={
            isDownloading ? (
              <CircleNotch size={isMobile ? 20 : 18} className="animate-spin" />
            ) : isOffline ? (
              <Trash size={isMobile ? 20 : 18} />
            ) : (
              <DownloadSimple size={isMobile ? 20 : 18} />
            )
          }
          label={
            isDownloading
              ? "…"
              : isOffline
                ? t("tracks.skachano_korotko")
                : t("tracks.skachat_korotko")
          }
          onClick={() => {
            closeTrackMenu();
            if (isOffline) void removeOfflineTrack(track.id);
            else void downloadTrackOffline(track);
          }}
        />
        <QuickActionTile
          isMobile={isMobile}
          icon={<Link size={isMobile ? 20 : 18} />}
          label={t("tracks.ssylka_korotko")}
          onClick={handleCopyLink}
        />
      </div>

      {/* Block 3: Main actions list */}
      <div className="space-y-0.5">
        <MenuButton
          isMobile={isMobile}
          icon={<Queue size={iconSize} />}
          label={t("tracks.slushat_dalee")}
          onClick={() => {
            playNextInQueue(track);
            closeTrackMenu();
          }}
        />
        <MenuButton
          isMobile={isMobile}
          icon={<ListPlus size={iconSize} />}
          label={t("tracks.dobavit_v_ochered")}
          onClick={() => {
            addToQueueEnd(track);
            closeTrackMenu();
          }}
        />
        {jamStatus === "connected" &&
          (jamRole === "host" ||
            jamRole === "dj" ||
            (jamSettings?.mode !== "radio" && (jamSettings?.guestCanAddQueue ?? true))) && (
            <MenuButton
              isMobile={isMobile}
              icon={<ListPlus size={iconSize} className="text-accent" />}
              label="Добавить в Jam-очередь"
              onClick={() => {
                addTrackToJamQueue(track);
                closeTrackMenu();
              }}
            />
          )}
        <MenuButton
          isMobile={isMobile}
          icon={<ListDashes size={iconSize} />}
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

        {account && (
          <>
            <div className="my-1 border-t border-border" />
            <MenuButton
              isMobile={isMobile}
              icon={
                isLocalTrack ? (
                  <UploadSimple size={iconSize} />
                ) : (
                  <Playlist size={iconSize} />
                )
              }
              label={
                isLocalTrack
                  ? t("tracks.zagruzit_v_pleylist")
                  : t("tracks.dobavit_v_pleylist")
              }
              trailing={<CaretRight size={14} weight="bold" className="text-subtle" />}
              onClick={() => openModalFromMenu("playlists")}
            />
            {activeOwnedPlaylist && !isLocalTrack && (
              <MenuButton
                isMobile={isMobile}
                icon={<Trash size={iconSize} />}
                label={t("tracks.udalit_iz_etogo_pleylista")}
                danger
                onClick={() => void handleRemoveFromActivePlaylist()}
              />
            )}
            {menuError && (
              <div className="mx-2 my-1 rounded-lg bg-danger/15 px-2.5 py-1.5 text-xs text-danger">
                {menuError}
              </div>
            )}
          </>
        )}

        <div className="my-1 border-t border-border" />

        <MenuButton
          isMobile={isMobile}
          icon={<Palette size={iconSize} />}
          label={t("tracks.sdelat_tsvetom_prilozheniya")}
          onClick={() => {
            closeTrackMenu();
            void setAccentFromTrack(track);
          }}
        />
        {hasAndroidWidgets() && !isLocalTrack && (
          <MenuButton
            isMobile={isMobile}
            icon={<SquaresFour size={iconSize} />}
            label={t("widgets.add_to_home", {
              defaultValue: "Виджет на рабочий стол",
            })}
            onClick={() => {
              closeTrackMenu();
              pinEntityToHomeScreen({
                type: "track",
                id: track.id,
                albumId: track.albumId ? String(track.albumId) : "",
                title: track.title,
                subtitle: track.artist,
                coverUrl: track.coverUrl,
              });
            }}
          />
        )}
        <MenuButton
          isMobile={isMobile}
          icon={<LyricsIcon size={iconSize} />}
          label={t("tracks.nastroyki_subtitrov")}
          badge={Boolean(trackOverride)}
          trailing={<CaretRight size={14} weight="bold" className="text-subtle" />}
          onClick={() => openModalFromMenu("lyrics")}
        />
        {(contextMenu?.source === "now_playing" || nowPlayingOpen) && (
          <MenuButton
            isMobile={isMobile}
            icon={<GearSix size={iconSize} />}
            label={t("settings.nastroit_seychas_igraet", {
              defaultValue: "Настроить «Сейчас играет»",
            })}
            onClick={() => {
              closeTrackMenu();
              openSettingsModal("now_playing");
            }}
          />
        )}
        {!isMobile && (contextMenu?.source === "now_playing" || nowPlayingOpen) && (
          <MenuButton
            isMobile={isMobile}
            icon={<SquaresFour size={iconSize} />}
            label={t("settings.redaktirovat_maket", {
              defaultValue: "Редактировать макет",
            })}
            onClick={() => {
              closeTrackMenu();
              openNpLayoutEditor();
            }}
          />
        )}
        {contextMenu?.source === "player_bar" && (
          <MenuButton
            isMobile={isMobile}
            icon={<GearSix size={iconSize} />}
            label={t("settings.nastroit_pleer", {
              defaultValue: "Настроить плеер",
            })}
            onClick={() => {
              closeTrackMenu();
              openSettingsModal("player_bar");
            }}
          />
        )}
        {(contextMenu?.source === "now_playing" || nowPlayingSideMode === "lyrics") && (
          <MenuButton
            isMobile={isMobile}
            icon={<LyricsIcon size={iconSize} />}
            label={t("settings.nastroit_teksty", {
              defaultValue: "Настроить тексты",
            })}
            onClick={() => {
              closeTrackMenu();
              openSettingsModal("lyrics");
            }}
          />
        )}

        {addonContextItems.length > 0 && (
          <>
            <div className="my-1 border-t border-border/50" />
            {addonContextItems.map((item) => (
              <MenuButton
                key={`${item.addonId}:${item.id}`}
                isMobile={isMobile}
                icon={
                  <AddonIcon
                    addonId={item.addonId}
                    name={item.icon}
                    size={isMobile ? 18 : 15}
                  />
                }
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
      </div>
    </div>
  );

  return (
    <>
      {isMobile ? (
        <SwipeableBottomSheet
          open
          onClose={closeTrackMenu}
          ariaLabel={t("tracks.deystviya_s_trekom")}
          sheetRef={menuRef}
          header={headerPreview}
          maxHeightClass="max-h-[86vh]"
        >
          {menuBody}
        </SwipeableBottomSheet>
      ) : (
        <div
          ref={menuRef}
          style={{
            left: `${menuPos.left}px`,
            top: `${menuPos.top}px`,
            width: `${menuW}px`,
          }}
          className="fixed z-50 max-h-[calc(100vh-24px)] max-w-[calc(100vw-24px)] overflow-y-auto rounded-2xl bg-bg/92 p-2 shadow-2xl ring-1 ring-border-strong backdrop-blur-xl"
        >
          {headerPreview}
          {menuBody}
        </div>
      )}
      {renderModal()}
    </>
  );
}

function QuickActionTile({
  icon,
  label,
  active,
  activeClass,
  isMobile,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  active?: boolean;
  activeClass?: string;
  isMobile: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex flex-col items-center justify-center gap-1 rounded-2xl px-1 ring-1 transition-colors ${
        active && activeClass
          ? activeClass
          : "bg-surface/65 text-fg ring-border/50 hover:bg-hover"
      } ${isMobile ? "py-2.5" : "py-2"}`}
    >
      <span className={active ? "" : "text-muted"}>{icon}</span>
      <span className="max-w-full truncate text-[10px] font-medium leading-tight">
        {label}
      </span>
    </button>
  );
}

function MenuButton({
  icon,
  label,
  danger,
  badge,
  trailing,
  isMobile,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  danger?: boolean;
  badge?: boolean;
  trailing?: React.ReactNode;
  isMobile: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-center justify-between rounded-xl text-left font-medium transition-colors hover:bg-hover ${
        isMobile ? "gap-3 px-3 py-3 text-sm" : "gap-2.5 px-2.5 py-2 text-xs"
      } ${danger ? "text-muted hover:text-danger" : "text-fg"}`}
    >
      <span className={`flex min-w-0 items-center ${isMobile ? "gap-3" : "gap-2.5"}`}>
        <span className="shrink-0 text-muted">{icon}</span>
        <span className="truncate">{label}</span>
        {badge && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />}
      </span>
      {trailing && <span className="shrink-0">{trailing}</span>}
    </button>
  );
}
