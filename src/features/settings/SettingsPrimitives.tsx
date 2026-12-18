import { useEffect, useId, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { ArrowLeft, CaretRight, Check, X } from "@phosphor-icons/react";
import { triggerHaptic } from "../../utils/haptics";
import { useIsMobile } from "../../utils/isMobile";

// Stack of currently open SettingsBottomSheet close handlers so Android back
// can dismiss the topmost sheet before popping a settings subpage/section.
const openSheetClosers: Array<() => void> = [];

export function closeTopSettingsBottomSheet(): boolean {
  const top = openSheetClosers[openSheetClosers.length - 1];
  if (!top) return false;
  top();
  return true;
}

export function SettingsSectionHeader({
  title,
  description,
  action,
  eyebrow,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  eyebrow?: string;
}) {
  const { t } = useTranslation();
  const resolvedEyebrow = eyebrow === undefined ? t("settings.razdel") : eyebrow;
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        {resolvedEyebrow && (
          <div className="mb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-accent/85">
            {resolvedEyebrow}
          </div>
        )}
        <h2 className="font-display text-lg font-bold tracking-tight text-fg/95 [text-wrap:balance] sm:text-xl">
          {title}
        </h2>
        {description && (
          <p className="mt-1 text-xs leading-relaxed text-fg/70 [text-wrap:pretty]">
            {description}
          </p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function SettingsSubpageHeader({
  title,
  description,
  backLabel,
  onBack,
  action,
}: {
  title: string;
  description?: string;
  backLabel: string;
  onBack: () => void;
  action?: ReactNode;
}) {
  return (
    <div className="space-y-2 border-b border-border/45 pb-4">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="-ml-2 inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-accent transition-colors hover:bg-accent/10 active:bg-accent/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <ArrowLeft size={15} weight="bold" aria-hidden="true" />
          <span>{backLabel}</span>
        </button>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      <div>
        <h2 className="font-display text-lg font-bold tracking-tight text-fg/95 [text-wrap:balance] sm:text-xl">
          {title}
        </h2>
        {description && (
          <p className="mt-1 text-xs leading-relaxed text-fg/70 [text-wrap:pretty]">
            {description}
          </p>
        )}
      </div>
    </div>
  );
}

export function SettingsGroup({
  title,
  footer,
  children,
}: {
  title?: string;
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0">
      {title && (
        <h3 className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wider text-fg/60">
          {title}
        </h3>
      )}
      <div className="min-w-0 divide-y divide-border/40 overflow-hidden rounded-2xl bg-surface/55 ring-1 ring-border/45">
        {children}
      </div>
      {footer && (
        <div className="mt-1.5 px-1 text-[11px] leading-relaxed text-fg/60">
          {footer}
        </div>
      )}
    </div>
  );
}

export function SettingsRow({
  id,
  title,
  description,
  control,
  stacked = false,
  highlighted = false,
}: {
  id?: string;
  title: ReactNode;
  description?: ReactNode;
  control: ReactNode;
  stacked?: boolean;
  highlighted?: boolean;
}) {
  return (
    <div
      id={id}
      className={`scroll-mt-20 px-4 py-3 transition-colors first:rounded-t-2xl last:rounded-b-2xl sm:px-5 sm:py-3.5 ${
        highlighted ? "bg-accent/[0.09] ring-1 ring-inset ring-accent/35" : ""
      }`}
    >
      {stacked ? (
        <div className="space-y-3">
          <div>
            <div className="text-sm font-semibold text-fg">{title}</div>
            {description && (
              <div className="mt-0.5 text-xs leading-relaxed text-fg/68 [text-wrap:pretty]">
                {description}
              </div>
            )}
          </div>
          <div className="min-w-0 max-w-full">{control}</div>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-4 sm:gap-5">
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-fg">{title}</div>
            {description && (
              <div className="mt-0.5 text-xs leading-relaxed text-fg/68 [text-wrap:pretty]">
                {description}
              </div>
            )}
          </div>
          <div className="min-w-0 max-w-[55%] shrink-0">{control}</div>
        </div>
      )}
    </div>
  );
}

export function SettingsNavRow({
  id,
  icon,
  iconClassName,
  title,
  description,
  value,
  badge,
  onClick,
  highlighted = false,
  chevron = true,
}: {
  id?: string;
  icon?: ReactNode;
  iconClassName?: string;
  title: ReactNode;
  description?: ReactNode;
  value?: ReactNode;
  badge?: ReactNode;
  onClick: () => void;
  highlighted?: boolean;
  chevron?: boolean;
}) {
  return (
    <button
      id={id}
      type="button"
      onClick={onClick}
      className={`scroll-mt-20 flex min-h-[54px] w-full items-center gap-3.5 px-4 py-3 text-left transition-colors first:rounded-t-2xl last:rounded-b-2xl hover:bg-hover active:bg-active focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent sm:px-5 sm:py-3.5 ${
        highlighted ? "bg-accent/[0.09] ring-1 ring-inset ring-accent/35" : ""
      }`}
    >
      {icon && (
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
            iconClassName ?? "bg-surface-2 text-fg/85 ring-1 ring-border/45"
          }`}
          aria-hidden="true"
        >
          {icon}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-fg">{title}</span>
        {description && (
          <span className="mt-0.5 block text-xs leading-snug text-fg/65 [text-wrap:pretty]">
            {description}
          </span>
        )}
      </span>
      <span className="flex shrink-0 items-center gap-2">
        {badge}
        {value !== undefined && value !== null && value !== "" && (
          <span className="max-w-[140px] truncate text-xs font-medium text-fg/65">
            {value}
          </span>
        )}
        {chevron && (
          <CaretRight
            size={16}
            weight="bold"
            className="text-fg/45"
            aria-hidden="true"
          />
        )}
      </span>
    </button>
  );
}

export function SettingsSwitch({
  checked,
  label,
  onChange,
  disabled = false,
}: {
  checked: boolean;
  label: string;
  onChange: (next: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-45 sm:h-6 sm:w-11 ${
        checked ? "bg-accent" : "bg-surface-2 ring-1 ring-border/50"
      }`}
    >
      <span
        className={`h-5 w-5 rounded-full transition-transform duration-150 ${
          checked
            ? "translate-x-[24px] bg-accent-fg sm:translate-x-[22px]"
            : "translate-x-1 bg-muted sm:translate-x-0.5"
        }`}
      />
    </button>
  );
}

export function SettingsSegmented<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  columns,
  disabled = false,
}: {
  options: readonly { id: T; label: string }[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  fullWidth?: boolean;
  columns?: 2 | 3;
  disabled?: boolean;
}) {
  const effectiveCols =
    columns ?? (options.length === 2 ? 2 : options.length === 3 ? 3 : 2);
  const containerClass =
    effectiveCols === 3
      ? "grid w-full grid-cols-1 gap-1.5 rounded-xl bg-bg/55 p-1 ring-1 ring-border/45 sm:grid-cols-3"
      : "grid w-full grid-cols-2 gap-1.5 rounded-xl bg-bg/55 p-1 ring-1 ring-border/45";

  return (
    <div role="group" aria-label={ariaLabel} className={containerClass}>
      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <button
            key={opt.id}
            type="button"
            disabled={disabled}
            aria-pressed={active}
            onClick={() => onChange(opt.id)}
            className={`inline-flex min-h-[36px] w-full items-center justify-center rounded-lg px-3 py-1.5 text-center text-xs font-semibold transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50 ${
              active
                ? "bg-accent/18 text-fg ring-1 ring-accent/35"
                : "text-fg/72 hover:bg-fg/[0.06] hover:text-fg"
            }`}
          >
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function SettingsSelect<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  title,
  className = "",
}: {
  options: readonly { id: T; label: string; hint?: string }[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  title?: string;
  className?: string;
}) {
  const selectedOption = options.find((opt) => opt.id === value);
  return (
    <select
      aria-label={ariaLabel}
      title={title ?? selectedOption?.hint ?? selectedOption?.label}
      value={value}
      onChange={(e) => onChange(e.target.value as T)}
      className={`genesis-select min-w-0 max-w-full ${className}`}
    >
      {options.map((opt) => (
        <option key={opt.id} value={opt.id} title={opt.hint}>
          {opt.label}
        </option>
      ))}
    </select>
  );
}

export function SettingsBottomSheet({
  open,
  onClose,
  title,
  description,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const closer = () => onClose();
    openSheetClosers.push(closer);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      const idx = openSheetClosers.lastIndexOf(closer);
      if (idx >= 0) openSheetClosers.splice(idx, 1);
    };
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-bg/70 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[82dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-surface-2 shadow-2xl ring-1 ring-border-strong/80 sm:rounded-3xl">
        <div className="flex justify-center pt-2.5 pb-1 sm:hidden">
          <span className="h-1 w-10 rounded-full bg-fg/20" aria-hidden="true" />
        </div>
        <div className="flex items-start justify-between gap-3 border-b border-border/45 px-5 py-3.5">
          <div className="min-w-0">
            <h3 id={titleId} className="text-base font-bold text-fg">
              {title}
            </h3>
            {description && (
              <p className="mt-0.5 text-xs leading-relaxed text-fg/68">
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("common.zakryt", { defaultValue: "Закрыть" })}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface/75 text-fg/75 transition-colors hover:bg-hover hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <X size={16} weight="bold" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-4 py-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          {children}
        </div>
      </div>
    </div>,
    document.body,
  );
}

export interface SettingsPickerOption<T extends string> {
  id: T;
  label: string;
  description?: string;
  hint?: string;
}

export function SettingsPickerRow<T extends string>({
  id,
  title,
  description,
  options,
  value,
  onChange,
  ariaLabel,
  highlighted = false,
  columns,
  disabled = false,
  desktopMode = "auto",
  sheetOpen,
  onSheetOpenChange,
}: {
  id?: string;
  title: string;
  description?: string;
  options: readonly SettingsPickerOption<T>[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel?: string;
  highlighted?: boolean;
  columns?: 2 | 3;
  disabled?: boolean;
  desktopMode?: "auto" | "segmented" | "select";
  sheetOpen?: boolean;
  onSheetOpenChange?: (open: boolean) => void;
}) {
  const isMobile = useIsMobile();
  const [internalOpen, setInternalOpen] = useState(false);
  const open = sheetOpen ?? internalOpen;
  const setOpen = onSheetOpenChange ?? setInternalOpen;
  const selected = options.find((o) => o.id === value) ?? options[0];

  if (isMobile) {
    return (
      <>
        <SettingsNavRow
          id={id}
          title={title}
          description={description}
          value={selected?.label ?? value}
          highlighted={highlighted}
          onClick={() => {
            if (disabled) return;
            triggerHaptic("light");
            setOpen(true);
          }}
        />
        <SettingsBottomSheet
          open={open}
          onClose={() => setOpen(false)}
          title={title}
          description={description}
        >
          <div className="space-y-1.5" role="radiogroup" aria-label={ariaLabel ?? title}>
            {options.map((opt) => {
              const active = opt.id === value;
              const optDesc = opt.description ?? opt.hint;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => {
                    triggerHaptic("light");
                    onChange(opt.id);
                    setOpen(false);
                  }}
                  className={`flex min-h-[50px] w-full items-center justify-between gap-3 rounded-2xl px-4 py-3 text-left transition-colors ${
                    active
                      ? "bg-accent/15 text-fg ring-1 ring-accent/45"
                      : "bg-surface/60 text-fg/85 hover:bg-hover active:bg-active"
                  }`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">{opt.label}</span>
                    {optDesc && (
                      <span className="mt-0.5 block text-xs leading-snug text-fg/65">
                        {optDesc}
                      </span>
                    )}
                  </span>
                  {active && (
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent text-accent-fg">
                      <Check size={14} weight="bold" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </SettingsBottomSheet>
      </>
    );
  }

  const useSegmented =
    desktopMode === "segmented" ||
    (desktopMode === "auto" && options.length <= 3);

  if (useSegmented) {
    return (
      <SettingsRow
        id={id}
        highlighted={highlighted}
        stacked={options.length >= 3}
        title={title}
        description={description}
        control={
          <SettingsSegmented
            ariaLabel={ariaLabel ?? title}
            columns={columns}
            disabled={disabled}
            value={value}
            onChange={onChange}
            options={options.map((o) => ({ id: o.id, label: o.label }))}
          />
        }
      />
    );
  }

  return (
    <SettingsRow
      id={id}
      highlighted={highlighted}
      title={title}
      description={description}
      control={
        <SettingsSelect
          ariaLabel={ariaLabel ?? title}
          value={value}
          onChange={onChange}
          options={options.map((o) => ({
            id: o.id,
            label: o.label,
            hint: o.hint ?? o.description,
          }))}
        />
      }
    />
  );
}

export function SettingsVisualGrid<T extends string>({
  id,
  title,
  description,
  options,
  value,
  onChange,
  columns = 3,
  highlighted = false,
  ariaLabel,
  footer,
}: {
  id?: string;
  title?: string;
  description?: string;
  options: readonly {
    id: T;
    label: string;
    hint?: string;
    preview: ReactNode;
  }[];
  value: T;
  onChange: (next: T) => void;
  columns?: 2 | 3 | 4;
  highlighted?: boolean;
  ariaLabel?: string;
  footer?: ReactNode;
}) {
  const gridCols =
    columns === 4
      ? "grid-cols-2 sm:grid-cols-4"
      : columns === 2
        ? "grid-cols-2"
        : "grid-cols-2 sm:grid-cols-3";

  return (
    <div
      id={id}
      className={`scroll-mt-20 space-y-3 px-4 py-3.5 transition-colors first:rounded-t-2xl last:rounded-b-2xl sm:px-5 ${
        highlighted ? "bg-accent/[0.09] ring-1 ring-inset ring-accent/35" : ""
      }`}
    >
      {(title || description) && (
        <div>
          {title && <div className="text-sm font-semibold text-fg">{title}</div>}
          {description && (
            <div className="mt-0.5 text-xs leading-relaxed text-fg/68 [text-wrap:pretty]">
              {description}
            </div>
          )}
        </div>
      )}
      <div
        role="radiogroup"
        aria-label={ariaLabel ?? title}
        className={`grid gap-2.5 ${gridCols}`}
      >
        {options.map((opt) => {
          const active = opt.id === value;
          return (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => {
                triggerHaptic("light");
                onChange(opt.id);
              }}
              className={`group relative flex flex-col overflow-hidden rounded-2xl p-2 text-left transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                active
                  ? "bg-accent/14 ring-2 ring-accent"
                  : "bg-bg/45 ring-1 ring-border/45 hover:bg-hover hover:ring-border-strong/75"
              }`}
            >
              <div className="relative mb-2 w-full overflow-hidden rounded-xl">
                {opt.preview}
                {active && (
                  <span
                    className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-accent text-accent-fg shadow-sm"
                    aria-hidden="true"
                  >
                    <Check size={11} weight="bold" />
                  </span>
                )}
              </div>
              <span className="text-xs font-semibold text-fg">{opt.label}</span>
              {opt.hint && (
                <span className="mt-0.5 text-[11px] leading-snug text-fg/60">
                  {opt.hint}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {footer}
    </div>
  );
}

export function SettingsSliderRow({
  id,
  title,
  description,
  valueLabel,
  min,
  max,
  step,
  value,
  onChange,
  action,
  highlighted = false,
  disabled = false,
}: {
  id?: string;
  title: string;
  description?: string;
  valueLabel?: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (next: number) => void;
  action?: ReactNode;
  highlighted?: boolean;
  disabled?: boolean;
}) {
  const autoId = useId();
  const inputId = id ? `${id}-input` : autoId;
  const descId = description ? `${inputId}-desc` : undefined;

  return (
    <div
      id={id}
      className={`scroll-mt-20 space-y-2.5 px-4 py-3 transition-colors first:rounded-t-2xl last:rounded-b-2xl sm:px-5 sm:py-3.5 ${
        highlighted ? "bg-accent/[0.09] ring-1 ring-inset ring-accent/35" : ""
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <label
            htmlFor={inputId}
            className="text-sm font-semibold text-fg"
          >
            {title}
          </label>
          {description && (
            <p
              id={descId}
              className="mt-0.5 text-xs leading-relaxed text-fg/68 [text-wrap:pretty]"
            >
              {description}
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {valueLabel && (
            <span className="font-mono text-xs font-semibold tabular-nums text-accent">
              {valueLabel}
            </span>
          )}
          {action}
        </div>
      </div>
      <input
        id={inputId}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-describedby={descId}
        onChange={(e) => onChange(Number(e.target.value))}
        className="genesis-slider w-full"
      />
    </div>
  );
}
