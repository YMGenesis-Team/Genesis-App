import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { triggerHaptic } from "../utils/haptics";

export interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  zIndexClass?: string;
  maxHeightClass?: string;
  sheetClassName?: string;
  contentClassName?: string;
  header?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  sheetRef?: RefObject<HTMLDivElement | null>;
  showHandle?: boolean;
}

const EXIT_DURATION_MS = 230;
const PANEL_EASE = "cubic-bezier(0.32, 0.72, 0, 1)";

export function BottomSheet({
  open,
  onClose,
  ariaLabel,
  ariaLabelledBy,
  zIndexClass = "z-50",
  maxHeightClass = "max-h-[85dvh]",
  sheetClassName = "bg-bg/95 ring-1 ring-border-strong backdrop-blur-xl",
  contentClassName = "px-4",
  header,
  footer,
  children,
  sheetRef,
  showHandle = true,
}: BottomSheetProps) {
  const { t } = useTranslation();
  const [mounted, setMounted] = useState(open);
  const [visible, setVisible] = useState(false);

  const internalPanelRef = useRef<HTMLDivElement | null>(null);
  const backdropRef = useRef<HTMLButtonElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const dragDismissingRef = useRef(false);

  const dragRef = useRef<{
    active: boolean;
    startedInHeader: boolean;
    startY: number;
    startTime: number;
    lastDy: number;
    sheetHeight: number;
  }>({
    active: false,
    startedInHeader: false,
    startY: 0,
    startTime: 0,
    lastDy: 0,
    sheetHeight: 400,
  });

  function setPanelNode(node: HTMLDivElement | null) {
    internalPanelRef.current = node;
    if (sheetRef) {
      sheetRef.current = node;
    }
  }

  useEffect(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }

    if (open) {
      dragDismissingRef.current = false;
      setMounted(true);
      let raf1 = 0;
      let raf2 = 0;
      raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => {
          setVisible(true);
        });
      });
      return () => {
        window.cancelAnimationFrame(raf1);
        window.cancelAnimationFrame(raf2);
      };
    }

    setVisible(false);
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setMounted(false);
      dragDismissingRef.current = false;
    }, EXIT_DURATION_MS + 10);

    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!mounted || typeof document === "undefined") return null;

  function applyDragDom(dy: number, animating: boolean) {
    const panel = internalPanelRef.current;
    const backdrop = backdropRef.current;
    const h = Math.max(240, dragRef.current.sheetHeight);
    const visualY =
      dy >= 0 ? dy : Math.max(-14, -Math.pow(-dy, 0.7) * 0.35);
    const backdropOpacity =
      dy >= 0 ? Math.max(0.08, 1 - dy / h) : 1;

    if (panel) {
      panel.style.transition = animating
        ? `transform ${EXIT_DURATION_MS}ms ${PANEL_EASE}`
        : "none";
      panel.style.transform = `translate3d(0, ${visualY.toFixed(1)}px, 0)`;
    }
    if (backdrop) {
      backdrop.style.transition = animating
        ? `opacity ${EXIT_DURATION_MS}ms ease-out`
        : "none";
      backdrop.style.opacity = String(backdropOpacity);
    }
  }

  function clearDragStyles() {
    const panel = internalPanelRef.current;
    const backdrop = backdropRef.current;
    if (panel) {
      panel.style.transition = `transform ${EXIT_DURATION_MS}ms ${PANEL_EASE}`;
      panel.style.transform = "translate3d(0, 0, 0)";
    }
    if (backdrop) {
      backdrop.style.transition = `opacity ${EXIT_DURATION_MS}ms ease-out`;
      backdrop.style.opacity = "1";
    }
  }

  function beginDrag(clientY: number, fromHeader: boolean) {
    if (dragDismissingRef.current) return;
    const h = internalPanelRef.current?.getBoundingClientRect().height ?? 400;
    dragRef.current = {
      active: false,
      startedInHeader: fromHeader,
      startY: clientY,
      startTime: performance.now(),
      lastDy: 0,
      sheetHeight: h,
    };
  }

  function handleTouchMove(e: React.TouchEvent) {
    if (dragDismissingRef.current) return;
    const d = dragRef.current;
    const y = e.touches[0]?.clientY;
    if (y === undefined || d.startTime === 0) return;

    const delta = y - d.startY;

    if (!d.active) {
      const scrollTop = scrollRef.current?.scrollTop ?? 0;
      const canStartDown = delta > 6 && (d.startedInHeader || scrollTop <= 0);
      const canStartUp = d.startedInHeader && delta < -6;
      if (!canStartDown && !canStartUp) {
        if (!d.startedInHeader && delta < -6) {
          d.startTime = 0;
        }
        return;
      }
      d.active = true;
    }

    d.lastDy = delta;
    applyDragDom(delta, false);
  }

  function handleTouchEnd() {
    const d = dragRef.current;
    if (d.startTime === 0) return;
    const wasActive = d.active;
    const dy = d.lastDy;
    const elapsed = Math.max(1, performance.now() - d.startTime);
    const velocity = dy / elapsed;
    const threshold = Math.min(110, d.sheetHeight * 0.3);
    const shouldClose =
      wasActive && (dy > threshold || (dy > 36 && velocity > 0.45));

    d.active = false;
    d.startTime = 0;
    d.lastDy = 0;

    if (shouldClose) {
      dragDismissingRef.current = true;
      triggerHaptic("light");
      const panel = internalPanelRef.current;
      const backdrop = backdropRef.current;
      if (panel) {
        panel.style.transition = `transform ${EXIT_DURATION_MS}ms ${PANEL_EASE}`;
        panel.style.transform = "translate3d(0, 100%, 0)";
      }
      if (backdrop) {
        backdrop.style.transition = `opacity ${EXIT_DURATION_MS}ms ease-out`;
        backdrop.style.opacity = "0";
      }
      onClose();
    } else if (wasActive) {
      clearDragStyles();
    }
  }

  return createPortal(
    <div
      className={`fixed inset-0 ${zIndexClass} flex flex-col justify-end overscroll-none ${
        visible ? "" : "pointer-events-none"
      }`}
    >
      <button
        ref={backdropRef}
        type="button"
        aria-label={t("common.zakryt", { defaultValue: "Закрыть" })}
        onClick={onClose}
        style={{
          opacity: visible ? 1 : 0,
          transition: `opacity ${EXIT_DURATION_MS}ms ease-out`,
        }}
        className="absolute inset-0 bg-bg/65 backdrop-blur-xs"
      />
      <div
        ref={setPanelNode}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        style={{
          transform: visible ? "translate3d(0, 0, 0)" : "translate3d(0, 100%, 0)",
          transition: `transform ${EXIT_DURATION_MS}ms ${PANEL_EASE}`,
          willChange: "transform",
          paddingBottom: footer ? undefined : "max(16px, env(safe-area-inset-bottom))",
        }}
        className={`relative z-10 flex flex-col ${maxHeightClass} rounded-t-3xl shadow-2xl ${sheetClassName}`}
      >
        {(showHandle || header) && (
          <div
            onTouchStart={(e) => beginDrag(e.touches[0]?.clientY ?? 0, true)}
            className="shrink-0 touch-none px-4 pt-3"
          >
            {showHandle && (
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-border-strong" />
            )}
            {header}
          </div>
        )}
        <div
          ref={scrollRef}
          onTouchStart={(e) => beginDrag(e.touches[0]?.clientY ?? 0, false)}
          className={`min-h-0 flex-1 overflow-y-auto overscroll-contain ${contentClassName}`}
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
    </div>,
    document.body,
  );
}
