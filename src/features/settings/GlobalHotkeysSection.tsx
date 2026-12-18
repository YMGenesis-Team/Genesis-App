import { Fragment, useEffect, useState } from "react";
import {
  Keyboard,
  Minus,
  Plus,
  Trash,
  WarningCircle,
} from "@phosphor-icons/react";
import {
  isTauriRuntime,
  tauriApi,
  type GlobalHotkeyAction,
  type GlobalHotkeyBinding,
  type HotkeyDisplayMode,
} from "../../api/tauriApi";
import { useAppStore } from "../../store/appStore";
import { SettingsSectionHeader, SettingsSwitch } from "./SettingsPrimitives";
import { useTranslation } from "react-i18next";

const ACTION_OPTIONS: {
  id: GlobalHotkeyAction;
  labelKey: string;
  hasPercent: boolean;
  defaultPercent?: number;
  minPercent?: number;
}[] = [
  {
    id: "volume_up",
    labelKey: "settings.gromkost_4fca3",
    hasPercent: true,
    defaultPercent: 5,
    minPercent: 1,
  },
  {
    id: "volume_down",
    labelKey: "settings.gromkost_068fd",
    hasPercent: true,
    defaultPercent: 5,
    minPercent: 1,
  },
  {
    id: "volume_set",
    labelKey: "settings.gromkost_256d7",
    hasPercent: true,
    defaultPercent: 50,
    minPercent: 0,
  },
  { id: "next_track", labelKey: "settings.sleduyushchiy_trek", hasPercent: false },
  { id: "prev_track", labelKey: "settings.predydushchiy_trek", hasPercent: false },
  { id: "stop", labelKey: "settings.stop", hasPercent: false },
  { id: "play_pause", labelKey: "settings.pauza_pley", hasPercent: false },
  { id: "like", labelKey: "settings.layk", hasPercent: false },
  { id: "dislike", labelKey: "settings.dizlayk", hasPercent: false },
];

const MODIFIER_CODES = new Set([
  "ControlLeft",
  "ControlRight",
  "AltLeft",
  "AltRight",
  "ShiftLeft",
  "ShiftRight",
  "MetaLeft",
  "MetaRight",
  "OSLeft",
  "OSRight",
]);

function formatKeyCode(code: string): string {
  if (!code) return "";
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  if (code.startsWith("Numpad")) {
    const tail = code.slice(6);
    const map: Record<string, string> = {
      Add: "Num +",
      Subtract: "Num −",
      Multiply: "Num *",
      Divide: "Num /",
      Decimal: "Num .",
      Enter: "Num Enter",
    };
    return map[tail] ?? `Num ${tail}`;
  }
  const map: Record<string, string> = {
    ArrowUp: "↑",
    ArrowDown: "↓",
    ArrowLeft: "←",
    ArrowRight: "→",
    Space: "Space",
    Backspace: "Backspace",
    Delete: "Del",
    Insert: "Ins",
    PageUp: "PgUp",
    PageDown: "PgDn",
    Minus: "−",
    Equal: "=",
    BracketLeft: "[",
    BracketRight: "]",
    Backslash: "\\",
    Semicolon: ";",
    Quote: "'",
    Comma: ",",
    Period: ".",
    Slash: "/",
    Backquote: "`",
    MediaTrackNext: "Media Next",
    MediaTrackPrevious: "Media Prev",
    MediaPlayPause: "Media Play/Pause",
    MediaStop: "Media Stop",
    AudioVolumeUp: "Vol +",
    AudioVolumeDown: "Vol −",
    AudioVolumeMute: "Mute",
  };
  return map[code] ?? code;
}

function getShortcutParts(b: GlobalHotkeyBinding): string[] {
  if (!b.code) return [];
  const parts: string[] = [];
  if (b.ctrl) parts.push("Ctrl");
  if (b.alt) parts.push("Alt");
  if (b.shift) parts.push("Shift");
  if (b.meta) parts.push("Win");
  parts.push(formatKeyCode(b.code));
  return parts;
}

const KEY_TOOLTIP_KEYS: Record<string, string> = {
  ".": "settings.tochka",
  ",": "settings.zapyataya",
  "/": "settings.slesh",
  "\\": "settings.obratnyy_slesh",
  ";": "settings.tochka_s_zapyatoy",
  "'": "settings.apostrof",
  "`": "settings.tilda_yo",
  "−": "settings.minus",
  "=": "settings.ravno",
  "[": "settings.levaya_skobka",
  "]": "settings.pravaya_skobka",
};

const SINGLE_PUNCTUATION_KEYS = new Set(Object.keys(KEY_TOOLTIP_KEYS));

const DISPLAY_MODE_OPTIONS: {
  id: HotkeyDisplayMode;
  labelKey: string;
  hintKey: string;
}[] = [
  { id: "app", labelKey: "settings.v_prilozhenii", hintKey: "settings.pokazyvat_tolko_v_prilozhenii" },
  {
    id: "global",
    labelKey: "settings.globalno",
    hintKey: "settings.pokazyvat_globalno_poverkh_okon",
  },
  { id: "none", labelKey: "settings.ne_pokazyvat", hintKey: "settings.ne_pokazyvat_otklik" },
];

function PercentStepper({
  value,
  min,
  max = 100,
  onChange,
}: {
  value: number;
  min: number;
  max?: number;
  onChange: (next: number) => void;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<string | null>(null);

  const commitDraft = (raw: string | null) => {
    if (raw !== null && raw !== "") {
      const parsed = Number(raw);
      if (!Number.isNaN(parsed)) {
        const clamped = Math.max(min, Math.min(max, Math.round(parsed)));
        onChange(clamped);
      }
    }
    setDraft(null);
  };

  return (
    <div className="flex min-h-[38px] items-center justify-between gap-1 rounded-xl bg-bg/60 px-1.5 ring-1 ring-border/45">
      <button
        type="button"
        aria-label={t("settings.umenshit_protsent")}
        title={t("settings.umenshit_shift_na_5")}
        disabled={value <= min}
        onClick={(e) => {
          const delta = e.shiftKey ? 5 : 1;
          onChange(Math.max(min, value - delta));
        }}
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-fg/75 transition-colors hover:bg-hover hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-30"
      >
        <Minus size={14} weight="bold" />
      </button>

      <label className="flex min-w-[44px] flex-1 cursor-text items-center justify-center rounded-md px-0.5 py-0.5 transition-colors focus-within:bg-surface-2/80 focus-within:ring-1 focus-within:ring-accent/70">
        <input
          type="text"
          inputMode="numeric"
          aria-label={t("settings.znachenie_gromkosti_v_protsentakh")}
          title={t("settings.kliknite_dlya_vvoda_s_klaviatury")}
          value={draft ?? String(value)}
          onFocus={(e) => {
            setDraft(String(value));
            e.currentTarget.select();
          }}
          onChange={(e) => setDraft(e.target.value.replace(/\D/g, ""))}
          onBlur={() => commitDraft(draft)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              commitDraft(draft);
              e.currentTarget.blur();
            } else if (e.key === "Escape") {
              setDraft(null);
              e.currentTarget.blur();
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              const delta = e.shiftKey ? 5 : 1;
              const next = Math.min(max, value + delta);
              onChange(next);
              setDraft(String(next));
            } else if (e.key === "ArrowDown") {
              e.preventDefault();
              const delta = e.shiftKey ? 5 : 1;
              const next = Math.max(min, value - delta);
              onChange(next);
              setDraft(String(next));
            }
          }}
          className="w-[2.2ch] min-w-[20px] max-w-[28px] bg-transparent text-right font-mono text-xs font-bold tabular-nums text-fg outline-none"
        />
        <span className="font-mono text-[11px] font-semibold text-fg/65 select-none">
          %
        </span>
      </label>

      <button
        type="button"
        aria-label={t("settings.uvelichit_protsent")}
        title={t("settings.uvelichit_shift_na_5")}
        disabled={value >= max}
        onClick={(e) => {
          const delta = e.shiftKey ? 5 : 1;
          onChange(Math.min(max, value + delta));
        }}
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-fg/75 transition-colors hover:bg-hover hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-30"
      >
        <Plus size={14} weight="bold" />
      </button>
    </div>
  );
}

function makeBindingId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `hk-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function GlobalHotkeysSection() {
  const { t } = useTranslation();
  const {
    globalHotkeys,
    hotkeyErrors,
    addGlobalHotkey,
    updateGlobalHotkey,
    removeGlobalHotkey,
  } = useAppStore();

  const [recordingId, setRecordingId] = useState<string | null>(null);

  useEffect(() => {
    if (!recordingId) return;

    if (isTauriRuntime()) {
      void tauriApi.setGlobalHotkeysSuspended(true).catch(() => {});
    }

    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();

      if (MODIFIER_CODES.has(e.code)) {
        return;
      }

      if (
        e.code === "Escape" &&
        !e.ctrlKey &&
        !e.altKey &&
        !e.shiftKey &&
        !e.metaKey
      ) {
        setRecordingId(null);
        return;
      }

      updateGlobalHotkey(recordingId, {
        ctrl: e.ctrlKey,
        alt: e.altKey,
        shift: e.shiftKey,
        meta: e.metaKey,
        code: e.code,
        enabled: true,
      });
      setRecordingId(null);
    };

    const onBlur = () => setRecordingId(null);

    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("blur", onBlur);

    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("blur", onBlur);
      if (isTauriRuntime()) {
        void tauriApi.setGlobalHotkeysSuspended(false).catch(() => {});
      }
    };
  }, [recordingId, updateGlobalHotkey]);

  function handleAdd() {
    const id = makeBindingId();
    addGlobalHotkey({
      id,
      enabled: true,
      ctrl: false,
      alt: false,
      shift: false,
      meta: false,
      code: "",
      action: "next_track",
      displayMode: "app",
    });
    setRecordingId(id);
  }

  return (
    <div id="setting-hotkeys" className="scroll-mt-6 space-y-6">
      <SettingsSectionHeader
        title={t("settings.globalnye_bindy")}
        description={t("settings.goryachie_klavishi_rabotayut_poverkh_lyuby")}
        action={
          <button
            type="button"
            onClick={handleAdd}
            className="flex min-h-[38px] items-center gap-1.5 rounded-full border border-accent/80 bg-accent/15 px-4 py-1.5 text-xs font-bold text-fg ring-1 ring-fg/15 transition-colors hover:bg-accent hover:text-accent-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <Plus size={14} weight="bold" />
            {t("settings.dobavit_bind")}
          </button>
        }
      />

      {globalHotkeys.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2.5 rounded-2xl border border-dashed border-border/60 bg-surface/40 px-5 py-10 text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent/12 text-accent/70 ring-1 ring-accent/15">
            <Keyboard size={24} weight="duotone" />
          </div>
          <div className="text-sm font-semibold text-fg">
            {t("settings.globalnykh_bindov_poka_net")}
          </div>
          <p className="max-w-md text-xs leading-relaxed text-fg/70 [text-wrap:pretty]">
            {t("settings.nazhmi_dobavit_bind_vyberi_deystvie")}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {globalHotkeys.map((bind) => {
            const isRecording = recordingId === bind.id;
            const actionMeta =
              ACTION_OPTIONS.find((a) => a.id === bind.action) ??
              ACTION_OPTIONS[0];
            const errorMsg = hotkeyErrors[bind.id];
            const keyParts = getShortcutParts(bind);
            const currentPct = bind.value ?? actionMeta.defaultPercent ?? 5;
            const minPct = actionMeta.minPercent ?? 0;
            const currentDisplayMode = bind.displayMode ?? "app";
            const displayMeta =
              DISPLAY_MODE_OPTIONS.find((d) => d.id === currentDisplayMode) ??
              DISPLAY_MODE_OPTIONS[0];
            const percentFieldLabel =
              bind.action === "volume_set"
                ? t("settings.hotkey_field_level", {
                    defaultValue: "Уровень громкости",
                  })
                : t("settings.hotkey_field_step", {
                    defaultValue: "Шаг изменения",
                  });

            return (
              <div
                key={bind.id}
                className={`rounded-2xl bg-surface/55 p-4 ring-1 ring-border/45 transition-opacity sm:p-5 ${
                  bind.enabled ? "" : "opacity-65"
                }`}
              >
                {/* Card Header: Action summary + enable/delete controls */}
                <div className="flex items-center justify-between gap-3 border-b border-border/35 pb-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="truncate text-sm font-bold text-fg">
                      {t(actionMeta.labelKey)}
                    </span>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                        bind.enabled
                          ? "bg-accent/15 text-accent"
                          : "bg-surface-2 text-fg/55"
                      }`}
                    >
                      {bind.enabled
                        ? t("settings.hotkey_enabled", { defaultValue: "Вкл" })
                        : t("settings.hotkey_disabled", { defaultValue: "Выкл" })}
                    </span>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <SettingsSwitch
                      checked={bind.enabled}
                      label={t("settings.vklyuchit_bind")}
                      onChange={(enabled) =>
                        updateGlobalHotkey(bind.id, { enabled })
                      }
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (isRecording) setRecordingId(null);
                        removeGlobalHotkey(bind.id);
                      }}
                      title={t("settings.udalit_bind")}
                      aria-label={t("settings.udalit_bind")}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-fg/55 transition-colors hover:bg-danger/15 hover:text-danger focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    >
                      <Trash size={17} weight="bold" />
                    </button>
                  </div>
                </div>

                {/* Labeled Fields Grid */}
                <div className="mt-3.5 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  {/* Field 1: Key combination */}
                  <div>
                    <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-fg/55">
                      {t("settings.hotkey_field_shortcut", {
                        defaultValue: "Сочетание клавиш",
                      })}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setRecordingId(isRecording ? null : bind.id)
                      }
                      className={`flex min-h-[38px] w-full items-center gap-1 rounded-xl border px-3 py-1.5 text-left text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                        isRecording
                          ? "border-accent bg-accent/15 text-accent"
                          : keyParts.length > 0
                            ? "border-border/60 bg-bg/60 text-fg hover:border-accent/60"
                            : "border-dashed border-border/70 bg-bg/35 text-fg/65 hover:text-fg"
                      }`}
                    >
                      {isRecording ? (
                        <span className="font-mono">
                          {t("settings.nazhmite_klavishi_esc")}
                        </span>
                      ) : keyParts.length > 0 ? (
                        <span className="flex flex-wrap items-center gap-1">
                          {keyParts.map((part, i) => {
                            const isPunctuation =
                              SINGLE_PUNCTUATION_KEYS.has(part);
                            return (
                              <Fragment key={`${part}-${i}`}>
                                {i > 0 && (
                                  <span className="text-[11px] font-medium text-fg/45">
                                    +
                                  </span>
                                )}
                                <kbd
                                  title={
                                    KEY_TOOLTIP_KEYS[part]
                                      ? t(KEY_TOOLTIP_KEYS[part])
                                      : undefined
                                  }
                                  className={`inline-flex items-center justify-center rounded-md bg-surface-2 py-0.5 font-mono ring-1 shadow-[0_1px_0_rgba(255,255,255,0.1)] ${
                                    isPunctuation
                                      ? "min-w-[30px] px-2 text-sm font-extrabold leading-none text-fg ring-border-strong"
                                      : "min-w-[26px] px-1.5 text-[11px] font-bold text-fg ring-border-strong/80"
                                  }`}
                                >
                                  {part}
                                </kbd>
                              </Fragment>
                            );
                          })}
                        </span>
                      ) : (
                        <span>{t("settings.nazhat_sochetanie")}</span>
                      )}
                    </button>
                  </div>

                  {/* Field 2: Action */}
                  <div>
                    <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-fg/55">
                      {t("settings.hotkey_field_action", {
                        defaultValue: "Действие",
                      })}
                    </div>
                    <select
                      aria-label={t("settings.deystvie_binda")}
                      title={t(actionMeta.labelKey)}
                      value={bind.action}
                      onChange={(e) => {
                        const nextAction = e.target.value as GlobalHotkeyAction;
                        const meta = ACTION_OPTIONS.find(
                          (a) => a.id === nextAction,
                        );
                        updateGlobalHotkey(bind.id, {
                          action: nextAction,
                          value: meta?.hasPercent
                            ? bind.value ?? meta.defaultPercent ?? 5
                            : undefined,
                        });
                      }}
                      className="genesis-select w-full"
                    >
                      {ACTION_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {t(opt.labelKey)}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Field 3 (conditional): Volume step or level */}
                  {actionMeta.hasPercent && (
                    <div>
                      <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-fg/55">
                        {percentFieldLabel}
                      </div>
                      <PercentStepper
                        value={currentPct}
                        min={minPct}
                        onChange={(nextVal) =>
                          updateGlobalHotkey(bind.id, { value: nextVal })
                        }
                      />
                    </div>
                  )}

                  {/* Field 4: Notification HUD mode */}
                  <div className={actionMeta.hasPercent ? "" : "sm:col-span-2"}>
                    <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-fg/55">
                      {t("settings.hotkey_field_hud", {
                        defaultValue: "Всплывающее уведомление",
                      })}
                    </div>
                    <select
                      value={currentDisplayMode}
                      title={t(displayMeta.hintKey)}
                      onChange={(e) =>
                        updateGlobalHotkey(bind.id, {
                          displayMode: e.target.value as HotkeyDisplayMode,
                        })
                      }
                      aria-label={t("settings.gde_pokazyvat_uvedomlenie")}
                      className="genesis-select w-full"
                    >
                      {DISPLAY_MODE_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id} title={t(opt.hintKey)}>
                          {t(opt.labelKey)}
                        </option>
                      ))}
                    </select>
                    <div className="mt-1 text-[11px] text-fg/55">
                      {t(displayMeta.hintKey)}
                    </div>
                  </div>
                </div>

                {errorMsg && (
                  <div className="mt-3 flex items-center gap-1.5 rounded-xl bg-danger/12 px-3 py-2 text-xs text-danger ring-1 ring-danger/25">
                    <WarningCircle size={14} weight="fill" className="shrink-0" />
                    <span>{errorMsg}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
