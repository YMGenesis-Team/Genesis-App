import { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  ArrowCounterClockwise,
  Camera,
  Check,
  Image as ImageIcon,
  MagnifyingGlassMinus,
  MagnifyingGlassPlus,
  SpinnerGap,
  UploadSimple,
  X,
} from "@phosphor-icons/react";
import { useTranslation } from "react-i18next";
import type { PlaylistItem } from "../../api/tauriApi";
import { useAppStore } from "../../store/appStore";

interface PlaylistCoverModalProps {
  playlist: PlaylistItem | null;
  onClose: () => void;
}

const CROP_VIEWPORT_PX = 280;
const EXPORT_SIZE_PX = 800;
const MIN_ZOOM = 1;
const MAX_ZOOM = 3;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function PlaylistCoverModal({
  playlist,
  onClose,
}: PlaylistCoverModalProps) {
  const { t } = useTranslation();
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cropViewportRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const uploadPlaylistCover = useAppStore((s) => s.uploadPlaylistCover);
  const clearPlaylistCover = useAppStore((s) => s.clearPlaylistCover);

  const [imgEl, setImgEl] = useState<HTMLImageElement | null>(null);
  const [imgSrc, setImgSrc] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartRef = useRef<{ dist: number; zoom: number } | null>(null);
  const dragStartRef = useRef<{
    x: number;
    y: number;
    offX: number;
    offY: number;
  } | null>(null);

  const clampOffset = useCallback(
    (
      nextX: number,
      nextY: number,
      nextZoom: number,
      image: HTMLImageElement | null,
    ) => {
      if (!image || image.naturalWidth <= 0 || image.naturalHeight <= 0) {
        return { x: 0, y: 0 };
      }
      const baseScale =
        CROP_VIEWPORT_PX / Math.min(image.naturalWidth, image.naturalHeight);
      const dispW = image.naturalWidth * baseScale * nextZoom;
      const dispH = image.naturalHeight * baseScale * nextZoom;
      const maxX = Math.max(0, (dispW - CROP_VIEWPORT_PX) / 2);
      const maxY = Math.max(0, (dispH - CROP_VIEWPORT_PX) / 2);
      return {
        x: clamp(nextX, -maxX, maxX),
        y: clamp(nextY, -maxY, maxY),
      };
    },
    [],
  );

  const playlistIdKey = playlist ? `${playlist.uid}:${playlist.kind}` : null;

  // Sync native <dialog> open/close state only when the target playlist identity changes
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (playlistIdKey) {
      setError(null);
      setZoom(1);
      setOffset({ x: 0, y: 0 });
      setImgEl(null);
      setImgSrc((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [playlistIdKey]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const onDialogCancel = (e: Event) => {
      if (saving || resetting) {
        e.preventDefault();
      }
    };
    const onDialogClose = () => {
      dialog.returnValue = "";
      onClose();
    };
    dialog.addEventListener("cancel", onDialogCancel);
    dialog.addEventListener("close", onDialogClose);

    // Light-dismiss fallback for WebViews/browsers without <dialog closedby> support
    const supportsClosedBy = "closedBy" in HTMLDialogElement.prototype;
    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };
    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e) && !saving && !resetting) {
        dialog.close();
      }
      pressedOutside = false;
    };

    if (!supportsClosedBy) {
      dialog.addEventListener("pointerdown", onPointerDown);
      dialog.addEventListener("pointerup", onPointerUp);
    }

    return () => {
      dialog.removeEventListener("cancel", onDialogCancel);
      dialog.removeEventListener("close", onDialogClose);
      if (!supportsClosedBy) {
        dialog.removeEventListener("pointerdown", onPointerDown);
        dialog.removeEventListener("pointerup", onPointerUp);
      }
    };
  }, [onClose, saving, resetting]);

  useEffect(() => {
    return () => {
      if (imgSrc) URL.revokeObjectURL(imgSrc);
    };
  }, [imgSrc]);

  const loadImageFile = useCallback((file: File | null | undefined) => {
    if (!file) return;
    // Android WebView file pickers sometimes report an empty MIME type for valid images;
    // only reject when a non-empty non-image MIME type is explicitly reported.
    if (file.type && !file.type.startsWith("image/")) {
      setError(t("playlists.vyberi_izobrazhenie"));
      return;
    }
    setError(null);
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setImgSrc((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return objectUrl;
      });
      setImgEl(img);
      setZoom(1);
      setOffset({ x: 0, y: 0 });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      setError(t("playlists.ne_udalos_prochitat_izobrazhenie"));
    };
    img.src = objectUrl;
  }, [t]);

  const handleZoomChange = useCallback(
    (nextZoom: number) => {
      const clampedZ = clamp(nextZoom, MIN_ZOOM, MAX_ZOOM);
      setZoom(clampedZ);
      setOffset((prev) => clampOffset(prev.x, prev.y, clampedZ, imgEl));
    },
    [clampOffset, imgEl],
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!imgEl) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      pinchStartRef.current = { dist: Math.max(1, dist), zoom };
      dragStartRef.current = null;
    } else if (pointersRef.current.size === 1) {
      setDragging(true);
      dragStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        offX: offset.x,
        offY: offset.y,
      };
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!imgEl || !pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2 && pinchStartRef.current) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const scaleFactor = dist / pinchStartRef.current.dist;
      handleZoomChange(pinchStartRef.current.zoom * scaleFactor);
      return;
    }

    if (pointersRef.current.size === 1 && dragStartRef.current) {
      const dx = e.clientX - dragStartRef.current.x;
      const dy = e.clientY - dragStartRef.current.y;
      setOffset(
        clampOffset(
          dragStartRef.current.offX + dx,
          dragStartRef.current.offY + dy,
          zoom,
          imgEl,
        ),
      );
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) {
      pinchStartRef.current = null;
    }
    if (pointersRef.current.size === 1) {
      const remaining = Array.from(pointersRef.current.values())[0];
      setDragging(true);
      dragStartRef.current = {
        x: remaining.x,
        y: remaining.y,
        offX: offset.x,
        offY: offset.y,
      };
    } else if (pointersRef.current.size === 0) {
      setDragging(false);
      dragStartRef.current = null;
    }
  };

  useEffect(() => {
    const el = cropViewportRef.current;
    if (!el || !imgEl) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const delta = -e.deltaY * 0.0025;
      setZoom((prevZoom) => {
        const nextZ = clamp(prevZoom + delta, MIN_ZOOM, MAX_ZOOM);
        setOffset((prevOff) => clampOffset(prevOff.x, prevOff.y, nextZ, imgEl));
        return nextZ;
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", onWheel);
    };
  }, [imgEl, clampOffset]);

  async function handleSave() {
    if (!playlist || !imgEl || saving || resetting) return;
    setSaving(true);
    setError(null);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = EXPORT_SIZE_PX;
      canvas.height = EXPORT_SIZE_PX;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        throw new Error("Canvas 2D context unavailable");
      }

      const baseScale =
        CROP_VIEWPORT_PX / Math.min(imgEl.naturalWidth, imgEl.naturalHeight);
      const totalScale = baseScale * zoom;
      const ratioToExport = EXPORT_SIZE_PX / CROP_VIEWPORT_PX;

      const drawW = imgEl.naturalWidth * totalScale * ratioToExport;
      const drawH = imgEl.naturalHeight * totalScale * ratioToExport;
      const drawX =
        (EXPORT_SIZE_PX - drawW) / 2 + offset.x * ratioToExport;
      const drawY =
        (EXPORT_SIZE_PX - drawH) / 2 + offset.y * ratioToExport;

      ctx.fillStyle = "#111117";
      ctx.fillRect(0, 0, EXPORT_SIZE_PX, EXPORT_SIZE_PX);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(imgEl, drawX, drawY, drawW, drawH);

      const dataUrl = canvas.toDataURL("image/jpeg", 0.92);
      await uploadPlaylistCover(playlist, dataUrl, "image/jpeg");
      dialogRef.current?.close();
    } catch (err) {
      setError(
        t("playlists.ne_udalos_zagruzit_oblozhku_arg0", {
          arg0: String(err),
        }),
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleResetCover() {
    if (!playlist || saving || resetting) return;
    setResetting(true);
    setError(null);
    try {
      await clearPlaylistCover(playlist);
      dialogRef.current?.close();
    } catch (err) {
      setError(
        t("playlists.ne_udalos_sbrosit_oblozhku_arg0", {
          arg0: String(err),
        }),
      );
    } finally {
      setResetting(false);
    }
  }

  const baseScale =
    imgEl && imgEl.naturalWidth > 0 && imgEl.naturalHeight > 0
      ? CROP_VIEWPORT_PX / Math.min(imgEl.naturalWidth, imgEl.naturalHeight)
      : 1;
  const dispW = imgEl ? imgEl.naturalWidth * baseScale * zoom : 0;
  const dispH = imgEl ? imgEl.naturalHeight * baseScale * zoom : 0;

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: saving || resetting ? "none" : "any" } as Record<string, string>)}
      aria-labelledby={titleId}
      className="m-auto w-[min(92vw,420px)] max-w-none overflow-hidden rounded-3xl border border-border-strong bg-bg/95 p-0 text-fg shadow-2xl backdrop-blur-xl"
    >
      <div className="flex items-center justify-between border-b border-border/60 px-5 py-4">
        <div className="min-w-0">
          <h1
            id={titleId}
            className="font-display truncate text-base font-bold text-fg"
          >
            {t("playlists.oblozhka_pleylista")}
          </h1>
          {playlist && (
            <p className="truncate text-xs text-muted">{playlist.title}</p>
          )}
        </div>
        <button
          type="button"
          aria-label={t("wave.zakryt")}
          disabled={saving || resetting}
          onClick={() => dialogRef.current?.close()}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-hover hover:text-fg disabled:opacity-40"
        >
          <X size={16} weight="bold" />
        </button>
      </div>

      <div className="space-y-4 p-5">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={(e) => {
            loadImageFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />

        {/* Interactive square cropper viewport */}
        <div className="flex flex-col items-center gap-3">
          <div
            ref={cropViewportRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onDragOver={(e) => {
              e.preventDefault();
            }}
            onDrop={(e) => {
              e.preventDefault();
              loadImageFile(e.dataTransfer.files?.[0]);
            }}
            style={{
              width: `${CROP_VIEWPORT_PX}px`,
              height: `${CROP_VIEWPORT_PX}px`,
              touchAction: "none",
            }}
            className={`relative overflow-hidden rounded-2xl bg-surface ring-1 ring-border-strong select-none ${
              imgEl
                ? dragging
                  ? "cursor-grabbing"
                  : "cursor-grab"
                : "cursor-pointer"
            }`}
            onClick={() => {
              if (!imgEl) fileInputRef.current?.click();
            }}
          >
            {imgEl && imgSrc ? (
              <>
                <img
                  src={imgSrc}
                  alt=""
                  draggable={false}
                  style={{
                    width: `${dispW}px`,
                    height: `${dispH}px`,
                    maxWidth: "none",
                    transform: `translate3d(${(CROP_VIEWPORT_PX - dispW) / 2 + offset.x}px, ${(CROP_VIEWPORT_PX - dispH) / 2 + offset.y}px, 0)`,
                  }}
                  className="pointer-events-none block select-none"
                />
                {/* Rule-of-thirds crop guide */}
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-0 transition-opacity duration-150 ${
                    dragging ? "opacity-80" : "opacity-25"
                  }`}
                >
                  <div className="absolute inset-x-0 top-1/3 h-px bg-white/50" />
                  <div className="absolute inset-x-0 top-2/3 h-px bg-white/50" />
                  <div className="absolute inset-y-0 left-1/3 w-px bg-white/50" />
                  <div className="absolute inset-y-0 left-2/3 w-px bg-white/50" />
                </div>
              </>
            ) : playlist?.coverUrl ? (
              <div className="group relative h-full w-full">
                <img
                  src={playlist.coverUrl}
                  alt={playlist.title}
                  className="h-full w-full object-cover opacity-80 transition-opacity group-hover:opacity-60"
                />
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-bg/45 p-4 text-center backdrop-blur-[2px]">
                  <Camera size={28} weight="duotone" className="text-fg" />
                  <span className="text-xs font-semibold text-fg">
                    {t("playlists.vybrat_novuyu_oblozhku")}
                  </span>
                </div>
              </div>
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center gap-2.5 p-6 text-center text-muted transition-colors hover:bg-surface-2/60">
                <ImageIcon size={36} weight="duotone" className="text-subtle" />
                <div className="text-xs font-semibold text-fg">
                  {t("playlists.vybrat_izobrazhenie")}
                </div>
                <div className="text-[11px] text-muted">
                  {t("playlists.peretashchi_fayl_ili_nazhmi")}
                </div>
              </div>
            )}
          </div>

          {/* Zoom slider when an image is loaded */}
          {imgEl && (
            <div className="flex w-full max-w-[280px] items-center gap-2.5">
              <button
                type="button"
                aria-label={t("playlists.umenshit")}
                onClick={() => handleZoomChange(zoom - 0.15)}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface text-muted hover:bg-surface-2 hover:text-fg"
              >
                <MagnifyingGlassMinus size={14} weight="bold" />
              </button>
              <input
                type="range"
                aria-label={t("playlists.masshtab")}
                min={MIN_ZOOM}
                max={MAX_ZOOM}
                step={0.01}
                value={zoom}
                onChange={(e) => handleZoomChange(Number(e.target.value))}
                className="genesis-slider flex-1"
              />
              <button
                type="button"
                aria-label={t("playlists.uvelichit")}
                onClick={() => handleZoomChange(zoom + 0.15)}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface text-muted hover:bg-surface-2 hover:text-fg"
              >
                <MagnifyingGlassPlus size={14} weight="bold" />
              </button>
            </div>
          )}

          <button
            type="button"
            disabled={saving || resetting}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-full bg-surface px-4 py-1.5 text-xs font-semibold text-fg transition-colors hover:bg-surface-2 disabled:opacity-40"
          >
            <UploadSimple size={14} weight="bold" />
            {imgEl
              ? t("playlists.vybrat_drugoe_izobrazhenie")
              : t("playlists.vybrat_fayl")}
          </button>
        </div>

        {error && (
          <div className="rounded-xl bg-danger/15 px-3.5 py-2.5 text-xs text-danger">
            {error}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-4">
          <button
            type="button"
            disabled={saving || resetting || !playlist}
            onClick={() => void handleResetCover()}
            className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold text-muted transition-colors hover:bg-hover hover:text-danger disabled:opacity-35"
          >
            {resetting ? (
              <SpinnerGap size={14} className="animate-spin" />
            ) : (
              <ArrowCounterClockwise size={14} weight="bold" />
            )}
            {t("playlists.sbrosit_oblozhku")}
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={saving || resetting}
              onClick={() => dialogRef.current?.close()}
              className="rounded-full bg-surface px-4 py-2 text-xs font-semibold text-muted transition-colors hover:bg-surface-2 hover:text-fg disabled:opacity-40"
            >
              {t("playlists.otmenit")}
            </button>
            <button
              type="button"
              disabled={!imgEl || saving || resetting}
              onClick={() => void handleSave()}
              className="inline-flex items-center gap-1.5 rounded-full bg-accent px-5 py-2 text-xs font-bold text-accent-fg shadow-md transition-opacity hover:opacity-95 disabled:opacity-40"
            >
              {saving ? (
                <SpinnerGap size={14} className="animate-spin" />
              ) : (
                <Check size={14} weight="bold" />
              )}
              {t("wave.sokhranit")}
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
