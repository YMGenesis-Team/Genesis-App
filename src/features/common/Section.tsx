import type { ReactNode } from "react";
import { ArrowLeft, CaretRight } from "@phosphor-icons/react";
import { useAppStore } from "../../store/appStore";
import { formatNumber } from "../../utils/formatLocale";
import { useTranslation } from "react-i18next";

interface SectionHeaderProps {
  title: string;
  subtitle?: string;
  /** When set, the title becomes a link to the full list and shows a caret. */
  onShowAll?: () => void;
  size?: "md" | "lg";
  right?: ReactNode;
}

export function SectionHeader({
  title,
  subtitle,
  onShowAll,
  size = "md",
  right,
}: SectionHeaderProps) {
  const titleCls =
    size === "lg"
      ? "font-display text-xl font-bold tracking-tight text-fg"
      : "font-display text-lg font-bold text-fg";

  return (
    <div className="flex items-end justify-between gap-4">
      <div className="min-w-0">
        {onShowAll ? (
          <button
            onClick={onShowAll}
            className="group flex items-center gap-1.5 text-left"
          >
            <h2 className={`${titleCls} transition-colors group-hover:text-accent`}>
              {title}
            </h2>
            <CaretRight
              size={size === "lg" ? 18 : 16}
              weight="bold"
              className="mt-0.5 text-subtle transition-[color,transform] group-hover:translate-x-0.5 group-hover:text-accent"
            />
          </button>
        ) : (
          <h2 className={titleCls}>{title}</h2>
        )}
        {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
      </div>
      {right}
    </div>
  );
}

interface ShowAllButtonProps {
  onClick: () => void;
  count?: number | null;
  label?: string;
}

/** Quiet "show everything" affordance placed at the end of a truncated list or shelf. */
export function ShowAllButton({ onClick, count, label }: ShowAllButtonProps) {
  const { t } = useTranslation();
  const resolvedLabel = label ?? t("common.pokazat_vse");
  return (
    <div className="flex justify-center pt-1">
      <button
        onClick={onClick}
        className="group flex items-center gap-2 rounded-full px-5 py-2 text-xs font-semibold text-muted transition-colors hover:bg-hover hover:text-fg"
      >
        {resolvedLabel}
        {count != null && count > 0 && (
          <span className="font-mono tabular-nums text-subtle group-hover:text-muted">
            {formatNumber(count)}
          </span>
        )}
        <CaretRight
          size={13}
          weight="bold"
          className="transition-transform group-hover:translate-x-0.5"
        />
      </button>
    </div>
  );
}

interface PageHeaderProps {
  eyebrow?: string;
  title: string;
  meta?: string;
  actions?: ReactNode;
}

/** Header for "show all" pages: back button, small eyebrow (source), big title. */
export function PageHeader({ eyebrow, title, meta, actions }: PageHeaderProps) {
  const { t } = useTranslation();
  const goBack = useAppStore((s) => s.goBack);
  return (
    <header className="space-y-4">
      <button
        onClick={goBack}
        className="flex items-center gap-1.5 rounded-full py-1 pr-3 text-xs font-semibold text-muted transition-colors hover:text-fg"
      >
        <ArrowLeft size={14} weight="bold" />
        {t("common.nazad")}
      </button>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 space-y-1">
          {eyebrow && (
            <div className="truncate text-xs font-semibold text-subtle">{eyebrow}</div>
          )}
          <h1 className="font-display truncate text-3xl font-extrabold tracking-tight text-fg sm:text-4xl">
            {title}
          </h1>
          {meta && <div className="text-sm tabular-nums text-muted">{meta}</div>}
        </div>
        {actions}
      </div>
    </header>
  );
}
