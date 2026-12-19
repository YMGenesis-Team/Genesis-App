import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowCounterClockwise,
  CaretRight,
  Check,
  MagnifyingGlass,
  Playlist,
  Plus,
  User,
  X,
} from "@phosphor-icons/react";
import { useTranslation } from "react-i18next";
import type { PlaylistItem, TrackItem } from "../../api/tauriApi";
import i18n from "../../i18n";
import {
  playlistKey,
  type LyricsProviderId,
  type TrackLyricsOverride,
  type TrackLyricsSyncMode,
} from "../../store/appStore";
import { triggerHaptic } from "../../utils/haptics";
import { useIsMobile } from "../../utils/isMobile";

export const LYRICS_PROVIDER_OPTIONS: {
  id: LyricsProviderId | null;
  labelKey?: string;
  label?: string;
}[] = [
  { id: null, labelKey: "tracks.avto" },
  { id: "better_lyrics", label: "Better Lyrics" },
  { id: "lrcmux", label: "LrcMux" },
  { id: "lrclib", label: "LRCLIB" },
  { id: "yandex", labelKey: "tracks.yandeks" },
];

export const LYRICS_SYNC_MODE_OPTIONS: {
  id: TrackLyricsSyncMode;
  labelKey: string;
}[] = [
  { id: "default", labelKey: "tracks.avto" },
  { id: "word", labelKey: "tracks.poslovno" },
  { id: "line", labelKey: "tracks.postrochno" },
];

export function formatMenuOffset(sec: number): string {
  const rounded = Math.round(sec * 100) / 100;
  const v = Object.is(rounded, -0) ? 0 : rounded;
  return i18n.t("tracks.arg0_arg1_s", {
    arg0: v > 0 ? "+" : "",
    arg1: v.toFixed(1),
  });
}

interface SwipeableBottomSheetProps {
  open: boolean;
  onClose: () => void;
  ariaLabel: string;
  children: React.ReactNode;
  maxHeightClass?: string;
  header?: React.ReactNode;
  footer?: React.ReactNode;
  sheetRef?: React.RefObject<HTMLDivElement | null>;
}

export function SwipeableBottomSheet({
  open,
  onClose,
  ariaLabel,
  children,
  maxHeightClass = "max-h-[85vh]",
  header,
  footer,
  sheetRef,
}: SwipeableBottomSheetProps) {
  const { t } = useTranslation();
  const scrollRef = useRef<HTMLDivElement>(null);
  const startYRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);
  const startedInHeaderRef = useRef(false);
  const draggingRef = useRef(false);
  const [dragY, setDragY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    if (!open) {
      setDragY(0);
      setIsDragging(false);
      startYRef.current = null;
      draggingRef.current = false;
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  function beginDrag(clientY: number, fromHeader: boolean) {
    startYRef.current = clientY;
    startTimeRef.current = performance.now();
    startedInHeaderRef.current = fromHeader;
    draggingRef.current = false;
  }

  function handleTouchMove(e: React.TouchEvent) {
    if (startYRef.current === null) return;
    const currentY = e.touches[0]?.clientY;
    if (currentY === undefined) return;
    const delta = currentY - startYRef.current;

    if (!draggingRef.current) {
      const scrollTop = scrollRef.current?.scrollTop ?? 0;
      const canDrag =
        delta > 6 && (startedInHeaderRef.current || scrollTop <= 0);
      if (!canDrag) {
        if (delta < -6) {
          startYRef.current = null;
        }
        return;
      }
      draggingRef.current = true;
      setIsDragging(true);
    }

    if (delta > 0) {
      setDragY(delta);
    } else {
      setDragY(0);
    }
  }

  function handleTouchEnd() {
    if (startYRef.current === null) return;
    const elapsed = Math.max(1, performance.now() - startTimeRef.current);
    const velocity = dragY / elapsed; // px/ms
    const shouldClose = draggingRef.current && (dragY > 96 || (dragY > 40 && velocity > 0.55));

    startYRef.current = null;
    startedInHeaderRef.current = false;
    draggingRef.current = false;
    setIsDragging(false);

    if (shouldClose) {
      triggerHaptic("light");
      setDragY(0);
      onClose();
    } else {
      setDragY(0);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end">
      <button
        type="button"
        aria-label={t("tracks.zakryt_menyu")}
        onClick={onClose}
        style={{
          opacity: dragY > 0 ? Math.max(0.15, 1 - dragY / 320) : 1,
        }}
        className="absolute inset-0 bg-bg/65 backdrop-blur-xs transition-opacity"
      />
      <div
        ref={sheetRef}
        role="dialog"
        aria-label={ariaLabel}
        style={{
          transform: dragY > 0 ? `translateY(${dragY}px)` : undefined,
          transition: isDragging ? "none" : "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)",
          paddingBottom: footer ? undefined : "max(16px, env(safe-area-inset-bottom))",
        }}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        className={`animate-overlay-enter relative z-10 flex flex-col ${maxHeightClass} rounded-t-3xl bg-bg/95 shadow-2xl ring-1 ring-border-strong backdrop-blur-xl`}
      >
        <div
          onTouchStart={(e) => beginDrag(e.touches[0]?.clientY ?? 0, true)}
          className="shrink-0 touch-none px-4 pt-3"
        >
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-border-strong" />
          {header}
        </div>
        <div
          ref={scrollRef}
          onTouchStart={(e) => beginDrag(e.touches[0]?.clientY ?? 0, false)}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4"
        >
          {children}
        </div>
        {footer && (
          <div
            style={{ paddingBottom: "max(16px, env(safe-area-inset-bottom))" }}
            className="shrink-0 border-t border-border px-4 pt-3"
          >
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

interface AdaptiveTrackModalProps {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export function AdaptiveTrackModal({
  title,
  subtitle,
  onClose,
  children,
  footer,
}: AdaptiveTrackModalProps) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const headerContent = (
    <div className="mb-3 flex items-start justify-between gap-3">
      <div className="min-w-0 flex-1">
        <h3 className="truncate text-base font-bold text-fg">{title}</h3>
        {subtitle && (
          <p className="mt-0.5 truncate text-xs text-muted">{subtitle}</p>
        )}
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label={t("tracks.zakryt_menyu")}
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface text-muted transition-colors hover:bg-hover hover:text-fg"
      >
        <X size={16} weight="bold" />
      </button>
    </div>
  );

  if (isMobile) {
    return (
      <SwipeableBottomSheet
        open
        onClose={onClose}
        ariaLabel={title}
        header={headerContent}
        footer={footer}
      >
        {children}
      </SwipeableBottomSheet>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        aria-label={t("tracks.zakryt_menyu")}
        onClick={onClose}
        className="absolute inset-0 bg-bg/65 backdrop-blur-xs"
      />
      <div
        role="dialog"
        aria-label={title}
        className="animate-overlay-enter relative z-10 flex max-h-[82vh] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-bg/95 shadow-2xl ring-1 ring-border-strong backdrop-blur-xl"
      >
        <div className="shrink-0 px-5 pt-4">{headerContent}</div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-4">
          {children}
        </div>
        {footer && (
          <div className="shrink-0 border-t border-border px-5 py-3">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export function ArtistPickerModal({
  track,
  onSelectArtist,
  onClose,
}: {
  track: TrackItem;
  onSelectArtist: (artistId: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const artists = track.artists ?? [];

  return (
    <AdaptiveTrackModal
      title={t("tracks.vyberite_ispolnitelya")}
      subtitle={track.title}
      onClose={onClose}
    >
      <div className="space-y-1 pb-1">
        {artists.map((art) => (
          <button
            key={art.id}
            type="button"
            onClick={() => onSelectArtist(art.id)}
            className={`flex w-full items-center gap-3 rounded-2xl bg-surface/50 px-3 text-left transition-colors hover:bg-hover ${
              isMobile ? "py-3" : "py-2.5"
            }`}
          >
            {art.coverUrl ? (
              <img
                src={art.coverUrl}
                alt=""
                className={`shrink-0 rounded-full object-cover ring-1 ring-border ${
                  isMobile ? "h-11 w-11" : "h-10 w-10"
                }`}
              />
            ) : (
              <div
                className={`flex shrink-0 items-center justify-center rounded-full bg-surface text-muted ring-1 ring-border ${
                  isMobile ? "h-11 w-11" : "h-10 w-10"
                }`}
              >
                <User size={isMobile ? 20 : 18} />
              </div>
            )}
            <span
              className={`min-w-0 flex-1 truncate font-medium text-fg ${
                isMobile ? "text-sm" : "text-sm"
              }`}
            >
              {art.name}
            </span>
            <CaretRight size={16} weight="bold" className="shrink-0 text-subtle" />
          </button>
        ))}
      </div>
    </AdaptiveTrackModal>
  );
}

export function PlaylistPickerModal({
  track,
  isLocalTrack,
  ownedPlaylists,
  onAddToPlaylist,
  onCreateAndAdd,
  onClose,
}: {
  track: TrackItem;
  isLocalTrack: boolean;
  ownedPlaylists: PlaylistItem[];
  onAddToPlaylist: (pl: PlaylistItem) => Promise<void>;
  onCreateAndAdd: (title: string) => Promise<PlaylistItem | null>;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const [searchQuery, setSearchQuery] = useState("");
  const [quickCreateOpen, setQuickCreateOpen] = useState(false);
  const [quickTitle, setQuickTitle] = useState("");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [addedKeys, setAddedKeys] = useState<Set<string>>(() => new Set());
  const [error, setError] = useState<string | null>(null);

  const filteredPlaylists = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return ownedPlaylists;
    return ownedPlaylists.filter((pl) => pl.title.toLowerCase().includes(q));
  }, [ownedPlaylists, searchQuery]);

  async function handleSelectPlaylist(pl: PlaylistItem) {
    const key = playlistKey(pl);
    setBusyKey(key);
    setError(null);
    try {
      await onAddToPlaylist(pl);
      setAddedKeys((prev) => {
        const next = new Set(prev);
        next.add(key);
        return next;
      });
      if (isMobile) triggerHaptic("confirm");
    } catch (err) {
      setError(String(err));
    } finally {
      setBusyKey(null);
    }
  }

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    const title = quickTitle.trim();
    if (!title) return;
    setBusyKey("creating");
    setError(null);
    try {
      const created = await onCreateAndAdd(title);
      if (created) {
        const key = playlistKey(created);
        setAddedKeys((prev) => {
          const next = new Set(prev);
          next.add(key);
          return next;
        });
      }
      setQuickTitle("");
      setQuickCreateOpen(false);
      if (isMobile) triggerHaptic("confirm");
    } catch (err) {
      setError(String(err));
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <AdaptiveTrackModal
      title={
        isLocalTrack
          ? t("tracks.zagruzit_v_pleylist")
          : t("tracks.dobavit_v_pleylist")
      }
      subtitle={track.title}
      onClose={onClose}
      footer={
        <button
          type="button"
          onClick={onClose}
          className="w-full rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-accent-fg transition-opacity hover:opacity-90"
        >
          {t("tracks.gotovo")}
        </button>
      }
    >
      <div className="space-y-2.5 pb-2">
        {/* Search */}
        {ownedPlaylists.length > 0 && (
          <div className="relative">
            <MagnifyingGlass
              size={16}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t("tracks.poisk_pleylista")}
              className={`w-full rounded-xl bg-surface pl-9 pr-3 text-fg placeholder:text-subtle ring-1 ring-border/60 focus-visible:outline-none focus-visible:ring-accent ${
                isMobile ? "py-2.5 text-sm" : "py-2 text-xs"
              }`}
            />
          </div>
        )}

        {/* Quick create */}
        {quickCreateOpen ? (
          <form
            onSubmit={(e) => void handleCreateSubmit(e)}
            className="flex items-center gap-2 rounded-xl bg-surface/70 p-1.5 ring-1 ring-accent/40"
          >
            <input
              autoFocus
              value={quickTitle}
              onChange={(e) => setQuickTitle(e.target.value)}
              placeholder={t("tracks.nazvanie")}
              className={`min-w-0 flex-1 rounded-lg bg-transparent px-2 text-fg placeholder:text-subtle focus-visible:outline-none ${
                isMobile ? "py-1.5 text-sm" : "py-1 text-xs"
              }`}
            />
            <button
              type="submit"
              disabled={!quickTitle.trim() || busyKey !== null}
              className="shrink-0 rounded-lg bg-accent px-3 py-1.5 text-xs font-bold text-accent-fg disabled:opacity-40"
            >
              {busyKey === "creating" ? "…" : t("tracks.gotovo")}
            </button>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setQuickCreateOpen(true)}
            className={`flex w-full items-center gap-2.5 rounded-2xl bg-accent/12 px-3 text-left font-semibold text-accent ring-1 ring-accent/25 transition-colors hover:bg-accent/18 ${
              isMobile ? "py-3 text-sm" : "py-2.5 text-xs"
            }`}
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent/20 text-accent">
              <Plus size={18} weight="bold" />
            </span>
            <span className="truncate">{t("tracks.novyy_pleylist")}</span>
          </button>
        )}

        {error && (
          <div className="rounded-xl bg-danger/15 px-3 py-2 text-xs text-danger">
            {error}
          </div>
        )}

        {/* Playlists list */}
        <div className="space-y-1">
          {ownedPlaylists.length === 0 ? (
            <div className="py-6 text-center text-xs text-subtle">
              {t("tracks.net_svoikh_pleylistov")}
            </div>
          ) : filteredPlaylists.length === 0 ? (
            <div className="py-6 text-center text-xs text-subtle">
              {t("tracks.nichego_ne_naydeno_po_filtru")}
            </div>
          ) : (
            filteredPlaylists.map((pl) => {
              const k = playlistKey(pl);
              const busy = busyKey === k;
              const added = addedKeys.has(k);
              return (
                <button
                  key={k}
                  type="button"
                  disabled={busyKey !== null}
                  onClick={() => void handleSelectPlaylist(pl)}
                  className={`flex w-full items-center gap-3 rounded-2xl px-3 text-left transition-colors disabled:opacity-60 ${
                    added
                      ? "bg-accent/10 ring-1 ring-accent/30 hover:bg-accent/15"
                      : "bg-surface/40 hover:bg-hover"
                  } ${isMobile ? "py-2.5" : "py-2"}`}
                >
                  <div className="h-10 w-10 shrink-0 overflow-hidden rounded-xl bg-surface ring-1 ring-border/60">
                    {pl.coverUrl ? (
                      <img
                        src={pl.coverUrl}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-muted">
                        <Playlist size={18} />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div
                      className={`truncate font-medium ${
                        added ? "text-accent" : "text-fg"
                      } ${isMobile ? "text-sm" : "text-xs"}`}
                    >
                      {pl.title}
                    </div>
                    <div className="text-[11px] text-subtle">
                      {added
                        ? t("tracks.dobavleno")
                        : t("tracks.arg0_trekov", { arg0: pl.trackCount })}
                    </div>
                  </div>
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-mono ${
                      added
                        ? "bg-accent text-accent-fg"
                        : "text-subtle"
                    }`}
                  >
                    {busy ? (
                      "…"
                    ) : added ? (
                      <Check size={14} weight="bold" />
                    ) : (
                      <Plus size={15} weight="bold" />
                    )}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </AdaptiveTrackModal>
  );
}

export function LyricsSettingsModal({
  track,
  lyricsOffsetSec,
  trackOverride,
  onUpdateOverride,
  onResetOverride,
  onClose,
}: {
  track: TrackItem;
  lyricsOffsetSec: number;
  trackOverride?: TrackLyricsOverride;
  onUpdateOverride: (patch: Partial<TrackLyricsOverride>) => void;
  onResetOverride: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const trackOffsetSec = trackOverride?.offsetSec ?? 0;
  const trackSyncMode: TrackLyricsSyncMode =
    trackOverride?.syncMode ?? "default";
  const trackProviderId = trackOverride?.providerId ?? null;

  return (
    <AdaptiveTrackModal
      title={t("tracks.nastroyki_subtitrov")}
      subtitle={track.title}
      onClose={onClose}
      footer={
        <button
          type="button"
          onClick={onClose}
          className="w-full rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-accent-fg transition-opacity hover:opacity-90"
        >
          {t("tracks.gotovo")}
        </button>
      }
    >
      <div className="space-y-4 pb-2">
        {/* Offset */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>{t("tracks.sdvig_offset")}</span>
            {lyricsOffsetSec !== 0 && (
              <span className="text-[11px] text-subtle">
                {t("tracks.itogo")}{" "}
                {formatMenuOffset(lyricsOffsetSec + trackOffsetSec)}
              </span>
            )}
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            <button
              type="button"
              onClick={() =>
                onUpdateOverride({ offsetSec: trackOffsetSec - 0.5 })
              }
              className={`rounded-xl bg-surface font-mono font-semibold text-muted transition-colors hover:bg-hover hover:text-fg ${
                isMobile ? "py-2.5 text-xs" : "py-2 text-[11px]"
              }`}
            >
              -0.5
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateOverride({ offsetSec: trackOffsetSec - 0.1 })
              }
              className={`rounded-xl bg-surface font-mono font-semibold text-muted transition-colors hover:bg-hover hover:text-fg ${
                isMobile ? "py-2.5 text-xs" : "py-2 text-[11px]"
              }`}
            >
              -0.1
            </button>
            <button
              type="button"
              onClick={() => onUpdateOverride({ offsetSec: 0 })}
              title={t("tracks.sbrosit_sdvig_treka")}
              className={`rounded-xl px-1 font-mono font-bold tabular-nums transition-colors ${
                trackOffsetSec !== 0
                  ? "bg-accent/20 text-accent"
                  : "bg-surface/70 text-fg/85 hover:bg-hover"
              } ${isMobile ? "py-2.5 text-xs" : "py-2 text-[11px]"}`}
            >
              {formatMenuOffset(trackOffsetSec)}
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateOverride({ offsetSec: trackOffsetSec + 0.1 })
              }
              className={`rounded-xl bg-surface font-mono font-semibold text-muted transition-colors hover:bg-hover hover:text-fg ${
                isMobile ? "py-2.5 text-xs" : "py-2 text-[11px]"
              }`}
            >
              +0.1
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateOverride({ offsetSec: trackOffsetSec + 0.5 })
              }
              className={`rounded-xl bg-surface font-mono font-semibold text-muted transition-colors hover:bg-hover hover:text-fg ${
                isMobile ? "py-2.5 text-xs" : "py-2 text-[11px]"
              }`}
            >
              +0.5
            </button>
          </div>
        </div>

        {/* Sync mode */}
        <div className="space-y-2">
          <div className="text-xs text-muted">{t("tracks.rezhim")}</div>
          <div className="grid grid-cols-3 gap-1.5">
            {LYRICS_SYNC_MODE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onUpdateOverride({ syncMode: opt.id })}
                className={`rounded-xl px-2 font-medium transition-colors ${
                  trackSyncMode === opt.id
                    ? "bg-accent/20 text-accent ring-1 ring-accent/30"
                    : "bg-surface text-muted hover:bg-hover hover:text-fg"
                } ${isMobile ? "py-2.5 text-xs" : "py-2 text-xs"}`}
              >
                {t(opt.labelKey)}
              </button>
            ))}
          </div>
        </div>

        {/* Provider */}
        <div className="space-y-2">
          <div className="text-xs text-muted">{t("tracks.istochnik")}</div>
          <div className="flex flex-wrap gap-1.5">
            {LYRICS_PROVIDER_OPTIONS.map((opt) => (
              <button
                key={opt.id ?? "auto"}
                type="button"
                onClick={() => onUpdateOverride({ providerId: opt.id })}
                className={`rounded-xl px-3 font-medium transition-colors ${
                  trackProviderId === opt.id
                    ? "bg-accent/20 text-accent ring-1 ring-accent/30"
                    : "bg-surface text-muted hover:bg-hover hover:text-fg"
                } ${isMobile ? "py-2.5 text-xs" : "py-2 text-xs"}`}
              >
                {opt.labelKey ? t(opt.labelKey) : opt.label}
              </button>
            ))}
          </div>
        </div>

        {trackOverride && (
          <button
            type="button"
            onClick={onResetOverride}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-surface px-3 py-2.5 text-xs font-medium text-muted transition-colors hover:bg-danger/15 hover:text-danger"
          >
            <ArrowCounterClockwise size={14} weight="bold" />
            {t("tracks.sbrosit_dlya_treka")}
          </button>
        )}
      </div>
    </AdaptiveTrackModal>
  );
}
