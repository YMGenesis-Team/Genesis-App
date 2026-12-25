import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowCounterClockwise, X } from "../../icons";
import { useTranslation } from "react-i18next";
import { addonRuntime } from "../addonRuntime";
import {
  SettingsGroup,
  SettingsRow,
  SettingsSectionHeader,
  SettingsSelect,
  SettingsSliderRow,
  SettingsSwitch,
} from "../../features/settings/SettingsPrimitives";
import type { InstalledAddon, SettingsSchemaField } from "../types";
import { AddonIframeView } from "./AddonIframeView";

function fieldInitialValue(
  field: SettingsSchemaField,
  stored: Record<string, unknown>,
): unknown {
  if (field.key in stored) return stored[field.key];
  if (field.default !== undefined) return field.default;
  if (field.type === "toggle" || field.type === "boolean") return false;
  if (field.type === "number" || field.type === "range") return field.min ?? 0;
  return "";
}

function getEffectiveValueByKey(
  key: string,
  stored: Record<string, unknown>,
  schema: SettingsSchemaField[],
): unknown {
  if (key in stored) return stored[key];
  const ref = schema.find((f) => f.key === key);
  return ref ? fieldInitialValue(ref, stored) : undefined;
}

function isFieldVisible(
  field: SettingsSchemaField,
  stored: Record<string, unknown>,
  schema: SettingsSchemaField[],
): boolean {
  const cond = field.visibleIf;
  if (!cond) return true;
  const actual = getEffectiveValueByKey(cond.key, stored, schema);
  if (cond.equals !== undefined && actual !== cond.equals) return false;
  if (cond.notEquals !== undefined && actual === cond.notEquals) return false;
  return true;
}

export function AddonSettingsModal({
  addon,
  onClose,
}: {
  addon: InstalledAddon;
  onClose: () => void;
}) {
  const manifest = addon.manifest;
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    addonRuntime
      .getAddonSettings(addon.id)
      .then((res) => {
        if (active) {
          setValues(res);
          setLoaded(true);
        }
      })
      .catch(() => {
        if (active) setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [addon.id]);

  if (!manifest) return null;

  const updateKey = (key: string, val: unknown) => {
    setValues((prev) => ({ ...prev, [key]: val }));
    void addonRuntime.updateAddonSettings(addon.id, { [key]: val });
  };

  const handleResetDefaults = () => {
    void addonRuntime.resetAddonSettings(addon.id).then((effective) => {
      setValues(effective);
    });
  };

  const visibleFields = manifest.settingsSchema.filter((field) =>
    isFieldVisible(field, values, manifest.settingsSchema),
  );

  const modal = (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Закрыть"
        className="absolute inset-0 bg-bg/75 backdrop-blur-sm"
      />
      <div className="relative z-10 flex max-h-[min(86vh,680px)] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-bg/95 shadow-2xl ring-1 ring-border-strong backdrop-blur-xl">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border/45 px-5 py-3.5">
          <div className="min-w-0">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
              Настройки аддона
            </div>
            <h3 className="truncate text-base font-bold text-fg">
              {manifest.name}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="rounded-lg p-1.5 text-muted transition-colors hover:bg-hover hover:text-fg"
          >
            <X size={16} weight="bold" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {manifest.settingsPage ? (
            <AddonIframeView
              addonId={addon.id}
              file={manifest.settingsPage}
              viewId={`settings:${addon.id}`}
              className="h-[360px] w-full rounded-xl"
            />
          ) : !loaded ? (
            <div className="py-8 text-center text-xs text-muted">...</div>
          ) : (
            <div className="space-y-4">
              {visibleFields.map((field) => {
                if (field.type === "section") {
                  return (
                    <div
                      key={field.key}
                      className="border-b border-border/40 pb-1.5 pt-2 first:pt-0"
                    >
                      <div className="text-[11px] font-bold uppercase tracking-wider text-accent">
                        {field.label}
                      </div>
                      {field.description && (
                        <div className="mt-0.5 text-[11px] text-muted">
                          {field.description}
                        </div>
                      )}
                    </div>
                  );
                }

                if (field.type === "button") {
                  return (
                    <div
                      key={field.key}
                      className="flex items-center justify-between gap-4 rounded-xl bg-surface/60 px-3.5 py-3 ring-1 ring-border/40"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-fg">
                          {field.label}
                        </div>
                        {field.description && (
                          <div className="mt-0.5 text-[11px] text-muted">
                            {field.description}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={!addon.enabled}
                        onClick={() =>
                          addonRuntime.dispatchSettingsAction(addon.id, field.key)
                        }
                        className="shrink-0 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-accent-fg transition-opacity hover:opacity-90 disabled:opacity-45"
                      >
                        {field.buttonLabel || field.label}
                      </button>
                    </div>
                  );
                }

                const val = fieldInitialValue(field, values);
                if (field.type === "range") {
                  const min = field.min ?? 0;
                  const max = field.max ?? 100;
                  const step = field.step ?? 1;
                  const numVal = Number.isFinite(Number(val)) ? Number(val) : min;
                  return (
                    <label
                      key={field.key}
                      className="block rounded-xl bg-surface/60 px-3.5 py-3 ring-1 ring-border/40"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-fg">
                            {field.label}
                          </div>
                          {field.description && (
                            <div className="mt-0.5 text-[11px] text-muted">
                              {field.description}
                            </div>
                          )}
                        </div>
                        <span className="shrink-0 rounded-md bg-bg/75 px-2 py-0.5 font-mono text-[11px] font-semibold text-accent ring-1 ring-border/45">
                          {numVal}
                          {field.unit ? ` ${field.unit}` : ""}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={min}
                        max={max}
                        step={step}
                        value={numVal}
                        onChange={(e) =>
                          updateKey(field.key, Number(e.target.value))
                        }
                        className="mt-2.5 w-full cursor-pointer accent-[var(--accent)]"
                      />
                    </label>
                  );
                }

                if (field.type === "toggle" || field.type === "boolean") {
                  return (
                    <div
                      key={field.key}
                      className="flex items-center justify-between gap-4 rounded-xl bg-surface/60 px-3.5 py-3 ring-1 ring-border/40"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-fg">
                          {field.label}
                        </div>
                        {field.description && (
                          <div className="mt-0.5 text-[11px] text-muted">
                            {field.description}
                          </div>
                        )}
                      </div>
                      <SettingsSwitch
                        checked={Boolean(val)}
                        label={field.label}
                        onChange={(checked) => updateKey(field.key, checked)}
                      />
                    </div>
                  );
                }

                if (field.type === "select") {
                  return (
                    <label
                      key={field.key}
                      className="block rounded-xl bg-surface/60 px-3.5 py-3 ring-1 ring-border/40"
                    >
                      <div className="text-xs font-semibold text-fg">
                        {field.label}
                      </div>
                      {field.description && (
                        <div className="mt-0.5 text-[11px] text-muted">
                          {field.description}
                        </div>
                      )}
                      <select
                        value={String(val ?? "")}
                        onChange={(e) => updateKey(field.key, e.target.value)}
                        className="mt-2 w-full rounded-lg bg-bg/85 px-3 py-1.5 text-xs text-fg ring-1 ring-border/60 focus:outline-none focus:ring-accent"
                      >
                        {(field.options ?? []).map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  );
                }

                if (field.type === "textarea") {
                  return (
                    <label
                      key={field.key}
                      className="block rounded-xl bg-surface/60 px-3.5 py-3 ring-1 ring-border/40"
                    >
                      <div className="text-xs font-semibold text-fg">
                        {field.label}
                      </div>
                      {field.description && (
                        <div className="mt-0.5 text-[11px] text-muted">
                          {field.description}
                        </div>
                      )}
                      <textarea
                        rows={3}
                        value={String(val ?? "")}
                        placeholder={field.placeholder}
                        onChange={(e) => updateKey(field.key, e.target.value)}
                        className="mt-2 w-full rounded-lg bg-bg/85 px-3 py-1.5 text-xs text-fg ring-1 ring-border/60 focus:outline-none focus:ring-accent"
                      />
                    </label>
                  );
                }

                if (field.type === "color") {
                  return (
                    <label
                      key={field.key}
                      className="flex items-center justify-between gap-4 rounded-xl bg-surface/60 px-3.5 py-3 ring-1 ring-border/40"
                    >
                      <div>
                        <div className="text-xs font-semibold text-fg">
                          {field.label}
                        </div>
                        {field.description && (
                          <div className="mt-0.5 text-[11px] text-muted">
                            {field.description}
                          </div>
                        )}
                      </div>
                      <input
                        type="color"
                        value={String(val || "#ffffff")}
                        onChange={(e) => updateKey(field.key, e.target.value)}
                        className="h-8 w-12 cursor-pointer rounded border-0 bg-transparent"
                      />
                    </label>
                  );
                }

                const inputType =
                  field.type === "number"
                    ? "number"
                    : field.type === "password"
                      ? "password"
                      : "text";

                return (
                  <label
                    key={field.key}
                    className="block rounded-xl bg-surface/60 px-3.5 py-3 ring-1 ring-border/40"
                  >
                    <div className="text-xs font-semibold text-fg">
                      {field.label}
                    </div>
                    {field.description && (
                      <div className="mt-0.5 text-[11px] text-muted">
                        {field.description}
                      </div>
                    )}
                    <input
                      type={inputType}
                      min={field.min}
                      max={field.max}
                      step={field.step}
                      value={String(val ?? "")}
                      placeholder={field.placeholder}
                      onChange={(e) =>
                        updateKey(
                          field.key,
                          field.type === "number"
                            ? Number(e.target.value)
                            : e.target.value,
                        )
                      }
                      className="mt-2 w-full rounded-lg bg-bg/85 px-3 py-1.5 text-xs text-fg ring-1 ring-border/60 focus:outline-none focus:ring-accent"
                    />
                  </label>
                );
              })}
            </div>
          )}
        </div>

        {!manifest.settingsPage && loaded && manifest.settingsSchema.length > 0 && (
          <div className="flex shrink-0 items-center justify-between gap-2 border-t border-border/45 px-5 py-3">
            <button
              type="button"
              onClick={handleResetDefaults}
              className="inline-flex items-center gap-1.5 rounded-xl bg-surface px-3 py-1.5 text-xs font-medium text-muted ring-1 ring-border/50 transition-colors hover:bg-hover hover:text-fg"
            >
              <ArrowCounterClockwise size={13} weight="bold" />
              <span>Сбросить по умолчанию</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl bg-accent px-4 py-1.5 text-xs font-semibold text-accent-fg transition-opacity hover:opacity-90"
            >
              Закрыть
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(modal, document.body) : modal;
}

export function AddonSettingsSectionView({
  addon,
  title,
  subtitle,
}: {
  addon: InstalledAddon;
  title?: string;
  subtitle?: string;
}) {
  const { t } = useTranslation();
  const manifest = addon.manifest;
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    setLoaded(false);
    addonRuntime
      .getAddonSettings(addon.id)
      .then((res) => {
        if (active) {
          setValues(res);
          setLoaded(true);
        }
      })
      .catch(() => {
        if (active) setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [addon.id]);

  if (!manifest) return null;

  const updateKey = (key: string, val: unknown) => {
    setValues((prev) => ({ ...prev, [key]: val }));
    void addonRuntime.updateAddonSettings(addon.id, { [key]: val });
  };

  const handleResetDefaults = () => {
    void addonRuntime.resetAddonSettings(addon.id).then((effective) => {
      setValues(effective);
    });
  };

  const visibleFields = manifest.settingsSchema.filter((field) =>
    isFieldVisible(field, values, manifest.settingsSchema),
  );

  // Split flat schema into native SettingsGroup cards by `section` headers.
  const groups: { title?: string; fields: SettingsSchemaField[] }[] = [];
  for (const field of visibleFields) {
    if (field.type === "section") {
      groups.push({ title: field.label, fields: [] });
      continue;
    }
    if (groups.length === 0) {
      groups.push({ fields: [] });
    }
    groups[groups.length - 1].fields.push(field);
  }

  return (
    <div className="space-y-6">
      <SettingsSectionHeader
        title={title || manifest.name}
        description={subtitle || manifest.description}
        action={
          !manifest.settingsPage && manifest.settingsSchema.length > 0 ? (
            <button
              type="button"
              onClick={handleResetDefaults}
              className="inline-flex items-center gap-1.5 rounded-xl bg-surface/80 px-3 py-1.5 text-xs font-medium text-fg/75 ring-1 ring-border/55 transition-colors hover:bg-hover hover:text-fg"
            >
              <ArrowCounterClockwise size={13} weight="bold" />
              <span>
                {t("addons.reset_defaults", {
                  defaultValue: "Reset to defaults",
                })}
              </span>
            </button>
          ) : undefined
        }
      />

      {manifest.settingsPage ? (
        <AddonIframeView
          addonId={addon.id}
          file={manifest.settingsPage}
          viewId={`settings-tab:${addon.id}`}
          className="h-[520px] w-full rounded-2xl"
        />
      ) : !loaded ? (
        <div className="rounded-2xl bg-surface/55 py-10 text-center text-xs text-muted ring-1 ring-border/45">
          ...
        </div>
      ) : groups.length === 0 ? (
        <div className="rounded-2xl bg-surface/55 py-10 text-center text-xs text-muted ring-1 ring-border/45">
          {t("addons.no_settings", { defaultValue: "No settings available" })}
        </div>
      ) : (
        <div className="space-y-5">
          {groups.map((group, gIdx) => (
            <SettingsGroup key={group.title ?? `group-${gIdx}`} title={group.title}>
              {group.fields.map((field) => {
                const val = fieldInitialValue(field, values);
                if (field.type === "toggle" || field.type === "boolean") {
                  return (
                    <SettingsRow
                      key={field.key}
                      title={field.label}
                      description={field.description}
                      control={
                        <SettingsSwitch
                          checked={Boolean(val)}
                          label={field.label}
                          onChange={(next) => updateKey(field.key, next)}
                        />
                      }
                    />
                  );
                }
                if (field.type === "range") {
                  const min = field.min ?? 0;
                  const max = field.max ?? 100;
                  const step = field.step ?? 1;
                  const numVal = Number.isFinite(Number(val)) ? Number(val) : min;
                  const unit = field.unit ?? "";
                  return (
                    <SettingsSliderRow
                      key={field.key}
                      title={field.label}
                      description={field.description}
                      valueLabel={`${numVal}${unit}`}
                      min={min}
                      max={max}
                      step={step}
                      value={numVal}
                      onChange={(next) => updateKey(field.key, next)}
                    />
                  );
                }
                if (field.type === "select" && field.options) {
                  return (
                    <SettingsRow
                      key={field.key}
                      title={field.label}
                      description={field.description}
                      control={
                        <SettingsSelect
                          options={field.options.map((o) => ({
                            id: o.value,
                            label: o.label,
                          }))}
                          value={String(val ?? "")}
                          ariaLabel={field.label}
                          onChange={(next) => updateKey(field.key, next)}
                        />
                      }
                    />
                  );
                }
                if (field.type === "color") {
                  return (
                    <SettingsRow
                      key={field.key}
                      title={field.label}
                      description={field.description}
                      control={
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs text-fg/65">
                            {String(val || "#9fb3c4")}
                          </span>
                          <input
                            type="color"
                            aria-label={field.label}
                            value={String(val || "#9fb3c4")}
                            onChange={(e) => updateKey(field.key, e.target.value)}
                            className="h-8 w-10 cursor-pointer overflow-hidden rounded-lg border-0 bg-surface-2 p-0.5 ring-1 ring-border/60"
                          />
                        </div>
                      }
                    />
                  );
                }
                if (field.type === "button") {
                  return (
                    <SettingsRow
                      key={field.key}
                      title={field.label}
                      description={field.description}
                      control={
                        <button
                          type="button"
                          onClick={() =>
                            addonRuntime.dispatchSettingsAction(addon.id, field.key)
                          }
                          className="rounded-xl bg-surface-2 px-3.5 py-1.5 text-xs font-semibold text-fg ring-1 ring-border/60 transition-colors hover:bg-hover"
                        >
                          {field.buttonLabel || field.label}
                        </button>
                      }
                    />
                  );
                }
                if (field.type === "textarea") {
                  return (
                    <SettingsRow
                      key={field.key}
                      stacked
                      title={field.label}
                      description={field.description}
                      control={
                        <textarea
                          rows={3}
                          value={String(val ?? "")}
                          placeholder={field.placeholder}
                          onChange={(e) => updateKey(field.key, e.target.value)}
                          className="w-full rounded-xl bg-bg/85 px-3 py-2 text-xs text-fg ring-1 ring-border/60 focus:outline-none focus:ring-accent"
                        />
                      }
                    />
                  );
                }
                return (
                  <SettingsRow
                    key={field.key}
                    title={field.label}
                    description={field.description}
                    control={
                      <input
                        type={
                          field.type === "password"
                            ? "password"
                            : field.type === "number"
                              ? "number"
                              : "text"
                        }
                        min={field.min}
                        max={field.max}
                        step={field.step}
                        value={String(val ?? "")}
                        placeholder={field.placeholder}
                        onChange={(e) =>
                          updateKey(
                            field.key,
                            field.type === "number"
                              ? Number(e.target.value)
                              : e.target.value,
                          )
                        }
                        className="w-44 rounded-xl bg-bg/85 px-3 py-1.5 text-xs text-fg ring-1 ring-border/60 focus:outline-none focus:ring-accent"
                      />
                    }
                  />
                );
              })}
            </SettingsGroup>
          ))}
        </div>
      )}
    </div>
  );
}
