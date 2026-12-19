import { useState } from "react";
import { Plus, X } from "@phosphor-icons/react";
import { useTranslation } from "react-i18next";
import { tauriApi } from "../../api/tauriApi";
import { addonRuntime } from "../addonRuntime";
import type { AddonPlatform, AddonTemplateKind } from "../types";

const ID_RE = /^[a-z0-9][a-z0-9_-]{1,47}$/;

const TEMPLATES: Array<{
  id: AddonTemplateKind;
  title: string;
  desc: string;
}> = [
  {
    id: "minimal",
    title: "Minimal",
    desc: "PlayerBar button that shows a toast with the current track.",
  },
  {
    id: "page",
    title: "Custom Page",
    desc: "Sidebar page with theme-synced HTML view.",
  },
  {
    id: "visualizer",
    title: "Audio Visualizer",
    desc: "Real-time spectrum canvas widget in Now Playing.",
  },
  {
    id: "scrobbler",
    title: "Track Scrobbler",
    desc: "Background listener tracking plays in isolated storage.",
  },
];

export function AddonCreateModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: () => void;
}) {
  const { t } = useTranslation();
  const [id, setId] = useState("");
  const [name, setName] = useState("");
  const [author, setAuthor] = useState("");
  const [platform, setPlatform] = useState<AddonPlatform>("both");
  const [template, setTemplate] = useState<AddonTemplateKind>("minimal");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const trimmedId = id.trim();
  const idValid = ID_RE.test(trimmedId);
  const canSubmit = idValid && name.trim().length > 0 && !submitting;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      await tauriApi.addonCreateTemplate({
        id: trimmedId,
        name: name.trim(),
        author: author.trim() || undefined,
        platform,
        template,
      });
      await addonRuntime.refresh();
      onCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[85] flex items-center justify-center p-4">
      <button
        type="button"
        onClick={onClose}
        aria-label="Close"
        className="absolute inset-0 bg-bg/75 backdrop-blur-sm"
      />
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="relative z-10 flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-bg/95 shadow-2xl ring-1 ring-border-strong backdrop-blur-xl"
      >
        <div className="flex items-center justify-between gap-3 border-b border-border/45 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-accent ring-1 ring-border/45">
              <Plus size={18} weight="bold" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-fg">
                {t("addons.create_addon_title", {
                  defaultValue: "Create starter addon",
                })}
              </h3>
              <p className="text-[11px] text-muted">
                {t("addons.create_addon_desc", {
                  defaultValue: "Scaffolds manifest.json and starter files in the addons folder.",
                })}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted hover:bg-hover hover:text-fg"
          >
            <X size={16} weight="bold" />
          </button>
        </div>

        <div className="flex-1 space-y-3.5 overflow-y-auto p-5">
          {error && (
            <div className="rounded-xl bg-danger/12 px-3 py-2 text-xs text-danger ring-1 ring-danger/30">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="text-xs font-semibold text-fg">
                {t("addons.field_id", { defaultValue: "Addon ID" })}
              </span>
              <input
                type="text"
                value={id}
                onChange={(e) => setId(e.target.value.toLowerCase())}
                placeholder="my-addon"
                className="mt-1 w-full rounded-lg bg-surface/80 px-3 py-1.5 font-mono text-xs text-fg ring-1 ring-border/60 focus:outline-none focus:ring-accent"
              />
              {id.length > 0 && !idValid && (
                <span className="mt-1 block text-[10px] text-danger">
                  2–48 chars: a-z, 0-9, -, _
                </span>
              )}
            </label>

            <label className="block">
              <span className="text-xs font-semibold text-fg">
                {t("addons.field_name", { defaultValue: "Name" })}
              </span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="My Awesome Addon"
                className="mt-1 w-full rounded-lg bg-surface/80 px-3 py-1.5 text-xs text-fg ring-1 ring-border/60 focus:outline-none focus:ring-accent"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="text-xs font-semibold text-fg">
                {t("addons.field_author", { defaultValue: "Author (optional)" })}
              </span>
              <input
                type="text"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                placeholder="Your name"
                className="mt-1 w-full rounded-lg bg-surface/80 px-3 py-1.5 text-xs text-fg ring-1 ring-border/60 focus:outline-none focus:ring-accent"
              />
            </label>

            <label className="block">
              <span className="text-xs font-semibold text-fg">
                {t("addons.field_platform", { defaultValue: "Platform" })}
              </span>
              <select
                value={platform}
                onChange={(e) => setPlatform(e.target.value as AddonPlatform)}
                className="mt-1 w-full rounded-lg bg-surface/80 px-3 py-1.5 text-xs text-fg ring-1 ring-border/60 focus:outline-none focus:ring-accent"
              >
                <option value="both">Windows & Android</option>
                <option value="windows">Windows only</option>
                <option value="android">Android only</option>
              </select>
            </label>
          </div>

          <div>
            <span className="text-xs font-semibold text-fg">
              {t("addons.field_template", { defaultValue: "Template" })}
            </span>
            <div className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {TEMPLATES.map((tpl) => {
                const active = template === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => setTemplate(tpl.id)}
                    className={`rounded-xl px-3 py-2.5 text-left ring-1 transition-colors ${
                      active
                        ? "bg-accent/15 ring-accent/60"
                        : "bg-surface/60 ring-border/45 hover:bg-hover"
                    }`}
                  >
                    <div className="text-xs font-bold text-fg">{tpl.title}</div>
                    <div className="mt-0.5 text-[11px] leading-snug text-muted">
                      {tpl.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-border/45 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-surface px-4 py-1.5 text-xs font-semibold text-fg/80 ring-1 ring-border/50 hover:bg-hover"
          >
            {t("addons.cancel", { defaultValue: "Cancel" })}
          </button>
          <button
            type="submit"
            disabled={!canSubmit}
            className="rounded-xl bg-accent px-4 py-1.5 text-xs font-semibold text-accent-fg hover:opacity-90 disabled:opacity-45"
          >
            {submitting
              ? "..."
              : t("addons.create_addon_btn", { defaultValue: "Create addon" })}
          </button>
        </div>
      </form>
    </div>
  );
}
