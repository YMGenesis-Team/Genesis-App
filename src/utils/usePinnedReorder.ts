import { useCallback, useEffect, useRef, useState } from "react";
import {
  forceClaimGesture,
  releaseGestureDeferred,
} from "./gestureLock";
import { triggerHaptic } from "./haptics";

interface UsePinnedReorderOptions {
  onReorder: (fromId: string, toId: string) => void;
  longPressMs?: number;
}

export function usePinnedReorder({
  onReorder,
  longPressMs = 380,
}: UsePinnedReorderOptions) {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [touchDraggingId, setTouchDraggingId] = useState<string | null>(null);

  const onReorderRef = useRef(onReorder);
  onReorderRef.current = onReorder;

  const timerRef = useRef<number | null>(null);
  const pendingTouchRef = useRef<{
    id: string;
    startX: number;
    startY: number;
  } | null>(null);
  const activeTouchIdRef = useRef<string | null>(null);

  const pendingPointerRef = useRef<{
    id: string;
    pointerId: number;
    startX: number;
    startY: number;
  } | null>(null);
  const activePointerIdRef = useRef<{ id: string; pointerId: number } | null>(
    null,
  );
  const suppressClickUntilRef = useRef<number>(0);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const endTouchDrag = useCallback(() => {
    clearTimer();
    pendingTouchRef.current = null;
    if (activeTouchIdRef.current !== null) {
      suppressClickUntilRef.current = Date.now() + 350;
      activeTouchIdRef.current = null;
      setTouchDraggingId(null);
      setDragOverId(null);
      releaseGestureDeferred("pin-reorder");
    }
  }, [clearTimer]);

  const endPointerDrag = useCallback(() => {
    pendingPointerRef.current = null;
    if (activePointerIdRef.current !== null) {
      suppressClickUntilRef.current = Date.now() + 250;
      activePointerIdRef.current = null;
      setDraggingId(null);
      setDragOverId(null);
      document.body.classList.remove("select-none");
    }
  }, []);

  useEffect(() => {
    const handleTouchMove = (e: TouchEvent) => {
      const touch = e.touches[0];
      if (!touch) return;

      const activeId = activeTouchIdRef.current;
      if (activeId !== null) {
        e.preventDefault();
        const el = document.elementFromPoint(touch.clientX, touch.clientY);
        const target = el?.closest<HTMLElement>("[data-pin-id]");
        const targetId = target?.dataset.pinId ?? null;
        if (targetId && targetId !== activeId) {
          setDragOverId(targetId);
          onReorderRef.current(activeId, targetId);
          triggerHaptic("light");
        }
        return;
      }

      const pending = pendingTouchRef.current;
      if (pending) {
        const dx = touch.clientX - pending.startX;
        const dy = touch.clientY - pending.startY;
        if (Math.hypot(dx, dy) > 10) {
          clearTimer();
          pendingTouchRef.current = null;
        }
      }
    };

    const handleTouchEnd = () => {
      endTouchDrag();
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const active = activePointerIdRef.current;
      if (active && active.pointerId === e.pointerId) {
        const el = document.elementFromPoint(e.clientX, e.clientY);
        const target = el?.closest<HTMLElement>("[data-pin-id]");
        const targetId = target?.dataset.pinId ?? null;
        if (targetId && targetId !== active.id) {
          setDragOverId(targetId);
          onReorderRef.current(active.id, targetId);
        }
        return;
      }

      const pending = pendingPointerRef.current;
      if (pending && pending.pointerId === e.pointerId) {
        const dx = e.clientX - pending.startX;
        const dy = e.clientY - pending.startY;
        if (Math.hypot(dx, dy) > 6) {
          activePointerIdRef.current = {
            id: pending.id,
            pointerId: pending.pointerId,
          };
          pendingPointerRef.current = null;
          setDraggingId(pending.id);
          document.body.classList.add("select-none");
        }
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      if (
        pendingPointerRef.current?.pointerId === e.pointerId ||
        activePointerIdRef.current?.pointerId === e.pointerId
      ) {
        endPointerDrag();
      }
    };

    window.addEventListener("touchmove", handleTouchMove, { passive: false });
    window.addEventListener("touchend", handleTouchEnd, { passive: true });
    window.addEventListener("touchcancel", handleTouchEnd, { passive: true });
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
    return () => {
      clearTimer();
      document.body.classList.remove("select-none");
      window.removeEventListener("touchmove", handleTouchMove);
      window.removeEventListener("touchend", handleTouchEnd);
      window.removeEventListener("touchcancel", handleTouchEnd);
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
    };
  }, [clearTimer, endPointerDrag, endTouchDrag]);

  const consumeClickIfDragged = useCallback(() => {
    if (
      activeTouchIdRef.current !== null ||
      activePointerIdRef.current !== null
    ) {
      return true;
    }
    if (Date.now() < suppressClickUntilRef.current) {
      suppressClickUntilRef.current = 0;
      return true;
    }
    return false;
  }, []);

  const getItemProps = useCallback(
    (id: string, enabled = true) => {
      if (!enabled) {
        return {
          "data-pin-id": undefined as string | undefined,
        };
      }
      return {
        "data-pin-id": id,
        draggable: false,
        onPointerDown: (e: React.PointerEvent) => {
          if (e.pointerType === "touch" || e.button !== 0) return;
          if (
            e.target instanceof Element &&
            e.target.closest('[data-pin-unpin="true"]')
          ) {
            return;
          }
          pendingPointerRef.current = {
            id,
            pointerId: e.pointerId,
            startX: e.clientX,
            startY: e.clientY,
          };
        },
        onTouchStart: (e: React.TouchEvent) => {
          const touch = e.touches[0];
          if (!touch) return;
          if (
            e.target instanceof Element &&
            e.target.closest('[data-pin-unpin="true"]')
          ) {
            return;
          }
          clearTimer();
          pendingTouchRef.current = {
            id,
            startX: touch.clientX,
            startY: touch.clientY,
          };
          timerRef.current = window.setTimeout(() => {
            pendingTouchRef.current = null;
            activeTouchIdRef.current = id;
            forceClaimGesture("pin-reorder");
            setTouchDraggingId(id);
            triggerHaptic("long_press");
          }, longPressMs);
        },
        onContextMenu: (e: React.MouseEvent) => {
          if (
            activeTouchIdRef.current !== null ||
            activePointerIdRef.current !== null ||
            Date.now() < suppressClickUntilRef.current
          ) {
            e.preventDefault();
          }
        },
      };
    },
    [clearTimer, longPressMs],
  );

  return {
    draggingId,
    dragOverId,
    touchDraggingId,
    isReordering: draggingId !== null || touchDraggingId !== null,
    getItemProps,
    consumeClickIfDragged,
  };
}
