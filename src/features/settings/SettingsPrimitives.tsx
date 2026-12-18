import { useId, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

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
        <h2 className="font-display text-lg font-bold tracking-tight text-fg/95 [text-wrap:balance]">
          {title}
        </h2>
        {description && (
          <p className="mt-1 text-xs leading-relaxed text-fg/75 [text-wrap:pretty]">
            {description}
          </p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function SettingsGroup({
  title,
  children,
}: {
  title?: string;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0">
      {title && (
        <h3 className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wider text-fg/65">
          {title}
        </h3>
      )}
      <div className="min-w-0 divide-y divide-border/40 overflow-hidden rounded-2xl bg-surface/55 ring-1 ring-border/45">
        {children}
      </div>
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
      className={`scroll-mt-6 px-5 py-3.5 transition-colors first:rounded-t-2xl last:rounded-b-2xl ${
        highlighted ? "bg-accent/[0.08]" : ""
      }`}
    >
      {stacked ? (
        <div className="space-y-3">
          <div>
            <div className="text-sm font-semibold text-fg">{title}</div>
            {description && (
              <div className="mt-0.5 text-xs leading-relaxed text-fg/75 [text-wrap:pretty]">
                {description}
              </div>
            )}
          </div>
          <div className="min-w-0 max-w-full">{control}</div>
        </div>
      ) : (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-5">
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-fg">{title}</div>
            {description && (
              <div className="mt-0.5 text-xs leading-relaxed text-fg/75 [text-wrap:pretty]">
                {description}
              </div>
            )}
          </div>
          <div className="min-w-0 max-w-full sm:shrink-0">{control}</div>
        </div>
      )}
    </div>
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
      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-45 ${
        checked ? "bg-accent" : "bg-surface-2 ring-1 ring-border/50"
      }`}
    >
      <span
        className={`h-5 w-5 rounded-full transition-transform duration-150 ${
          checked
            ? "translate-x-[22px] bg-accent-fg"
            : "translate-x-0.5 bg-muted"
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
      : "grid w-full grid-cols-1 gap-1.5 rounded-xl bg-bg/55 p-1 ring-1 ring-border/45 sm:grid-cols-2";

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
            className={`inline-flex min-h-[34px] w-full items-center justify-center rounded-lg px-3.5 py-1.5 text-center text-xs font-semibold transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50 ${
              active
                ? "bg-accent/18 text-fg"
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
}) {
  const autoId = useId();
  const inputId = id ? `${id}-input` : autoId;
  const descId = description ? `${inputId}-desc` : undefined;

  return (
    <div
      id={id}
      className={`scroll-mt-6 space-y-2.5 px-5 py-3.5 transition-colors first:rounded-t-2xl last:rounded-b-2xl ${
        highlighted ? "bg-accent/[0.08]" : ""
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
              className="mt-0.5 text-xs leading-relaxed text-fg/75 [text-wrap:pretty]"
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
        aria-describedby={descId}
        onChange={(e) => onChange(Number(e.target.value))}
        className="genesis-slider w-full"
      />
    </div>
  );
}
