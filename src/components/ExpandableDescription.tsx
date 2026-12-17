import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

interface ExpandableDescriptionProps {
  text?: string | null;
  className?: string;
}

export function ExpandableDescription({
  text,
  className = "",
}: ExpandableDescriptionProps) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const [canExpand, setCanExpand] = useState(false);
  const pRef = useRef<HTMLParagraphElement>(null);

  useLayoutEffect(() => {
    setExpanded(false);
  }, [text]);

  useLayoutEffect(() => {
    const el = pRef.current;
    if (!el || expanded) return;
    setCanExpand(el.scrollHeight > el.clientHeight + 2);
  }, [text, expanded]);

  if (!text || !text.trim()) return null;

  return (
    <div className={`space-y-1 ${className}`}>
      <p
        ref={pRef}
        onClick={() => {
          if (canExpand || expanded) setExpanded((v) => !v);
        }}
        className={`max-w-2xl whitespace-pre-line text-xs leading-relaxed text-muted ${
          expanded ? "" : "line-clamp-3"
        } ${canExpand || expanded ? "cursor-pointer" : ""}`}
      >
        {text}
      </p>
      {(canExpand || expanded) && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="text-xs font-semibold text-accent transition-opacity hover:opacity-80"
        >
          {expanded ? t("components.svernut") : t("components.podrobnee")}
        </button>
      )}
    </div>
  );
}
