import { useId, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { useShallow } from "zustand/react/shallow";
import {
  ArrowCounterClockwise,
  Disc,
  MagnifyingGlass,
  SlidersHorizontal,
  Trash,
} from "../../../icons";
import i18n from "../../../i18n";
import {
  useAppStore,
  type LyricsProviderId,
  type TrackLyricsSyncMode,
} from "../../../store/appStore";
import {
  SettingsGroup,
  SettingsNavRow,
  SettingsSectionHeader,
  SettingsSubpageHeader,
} from "../SettingsPrimitives";
import type { SettingsSubpageId } from "../settingsNavigation";
import { LyricsSettingsModule } from "../modules/LyricsSettingsModule";

function getTrackSyncModeLabels(
  t: TFunction,
): { id: TrackLyricsSyncMode; label: string }[] {
  return [
    { id: "default", label: t("settings.po_umolch") },
    { id: "word", label: t("settings.poslovno") },
    { id: "line", label: t("settings.postrochno") },
  ];
}

function getTrackProviderOptions(
  t: TFunction,
): { id: LyricsProviderId | null; label: string }[] {
  return [
    { id: null, label: t("settings.avto") },
    { id: "better_lyrics", label: "Better Lyrics" },
    { id: "lrcmux", label: "LrcMux" },
    { id: "lrclib", label: "LRCLIB" },
    { id: "yandex", label: t("settings.yandeks") },
  ];
}

export function formatLyricsOffset(sec: number): string {
  const rounded = Math.round(sec * 100) / 100;
  const v = Object.is(rounded, -0) ? 0 : rounded;
  return i18n.t("settings.arg0_arg1_s", {
    arg0: v > 0 ? "+" : "",
    arg1: v.toFixed(1),
  });
}

export function LyricsOverridesSubpage({
  onBack,
  highlightedId,
}: {
  onBack: () => void;
  highlightedId: string | null;
}) {
  const { t } = useTranslation();
  const lyricsSearchId = useId();
  const [trackLyricsFilter, setTrackLyricsFilter] = useState("");
  const [confirmResetAllLyrics, setConfirmResetAllLyrics] = useState(false);

  const TRACK_SYNC_MODE_LABELS = useMemo(() => getTrackSyncModeLabels(t), [t]);
  const TRACK_PROVIDER_OPTIONS = useMemo(() => getTrackProviderOptions(t), [t]);

  const {
    trackLyricsOverrides,
    setTrackLyricsOverride,
    resetTrackLyricsOverride,
    resetAllTrackLyricsOverrides,
  } = useAppStore(
    useShallow((s) => ({
      trackLyricsOverrides: s.trackLyricsOverrides,
      setTrackLyricsOverride: s.setTrackLyricsOverride,
      resetTrackLyricsOverride: s.resetTrackLyricsOverride,
      resetAllTrackLyricsOverrides: s.resetAllTrackLyricsOverrides,
    })),
  );

  const overriddenTracks = Object.values(trackLyricsOverrides).sort(
    (a, b) => b.updatedAt - a.updatedAt,
  );
  const normalizedLyricsFilter = trackLyricsFilter.trim().toLowerCase();
  const filteredOverriddenTracks = normalizedLyricsFilter
    ? overriddenTracks.filter((item) => {
        const hay = `${item.title} ${item.artist}`.toLowerCase();
        return hay.includes(normalizedLyricsFilter);
      })
    : overriddenTracks;

  return (
    <div className="space-y-5">
      <SettingsSubpageHeader
        backLabel={t("settings.teksty_pesen")}
        onBack={onBack}
        title={t("settings.individualnye_nastroyki_subtitrov")}
        action={
          overriddenTracks.length > 0 && (
            <button
              type="button"
              onClick={() => {
                if (!confirmResetAllLyrics) {
                  setConfirmResetAllLyrics(true);
                  return;
                }
                resetAllTrackLyricsOverrides();
                setConfirmResetAllLyrics(false);
                setTrackLyricsFilter("");
              }}
              className={`flex min-h-[34px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                confirmResetAllLyrics
                  ? "bg-danger/20 text-danger"
                  : "bg-surface/75 text-fg/75 ring-1 ring-border/45 hover:bg-danger/15 hover:text-danger"
              }`}
            >
              <Trash size={14} weight="bold" />
              {confirmResetAllLyrics
                ? t("settings.podtverdit_sbros_vsekh")
                : t("settings.sbrosit_vse")}
            </button>
          )
        }
      />

      <div
        id="setting-lyrics-overrides"
        className={`scroll-mt-20 space-y-3 rounded-2xl transition-colors ${
          highlightedId === "setting-lyrics-overrides" ? "bg-accent/[0.06] p-2" : ""
        }`}
      >
        {overriddenTracks.length === 0 ? (
          <div className="rounded-2xl bg-surface/55 px-5 py-8 text-center text-xs text-fg/70 ring-1 ring-border/45">
            {t("settings.poka_net_trekov_s_izmenyonnymi")}
          </div>
        ) : (
          <>
            {overriddenTracks.length > 1 && (
              <div className="flex items-center gap-2 rounded-xl bg-surface/75 px-3.5 py-2 ring-1 ring-border/55 focus-within:ring-accent/60">
                <label htmlFor={lyricsSearchId} className="sr-only">
                  {t("settings.poisk_po_treku_ili_ispolnitelyu")}
                </label>
                <MagnifyingGlass
                  size={15}
                  className="shrink-0 text-fg/55"
                  aria-hidden="true"
                />
                <input
                  id={lyricsSearchId}
                  type="search"
                  autoCorrect="off"
                  spellCheck={false}
                  value={trackLyricsFilter}
                  onChange={(e) => setTrackLyricsFilter(e.target.value)}
                  placeholder={t("settings.poisk_po_treku_ili_ispolnitelyu_44ce6")}
                  className="w-full bg-transparent text-xs text-fg placeholder:text-fg/45 focus:outline-none"
                />
              </div>
            )}

            {filteredOverriddenTracks.length === 0 ? (
              <div className="rounded-2xl bg-surface/55 py-6 text-center text-xs text-fg/65 ring-1 ring-border/45">
                {t("settings.nichego_ne_naydeno_po_zaprosu")}
                {trackLyricsFilter}»
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredOverriddenTracks.map((item) => {
                  const trackMeta = {
                    id: item.trackId,
                    title: item.title,
                    artist: item.artist,
                    coverUrl: item.coverUrl ?? null,
                  };
                  return (
                    <div
                      key={item.trackId}
                      className="space-y-3 rounded-2xl bg-surface/60 p-3.5 ring-1 ring-border/45"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-surface-2">
                            {item.coverUrl ? (
                              <img
                                src={item.coverUrl}
                                alt={item.title}
                                className="h-full w-full object-cover"
                                loading="lazy"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center text-subtle">
                                <Disc size={18} weight="duotone" />
                              </div>
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="truncate text-sm font-semibold text-fg">
                              {item.title}
                            </div>
                            <div className="truncate text-xs text-fg/65">
                              {item.artist || t("settings.neizvestnyy_ispolnitel")}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          title={t("settings.sbrosit_nastroyki_dlya_treka")}
                          onClick={() => resetTrackLyricsOverride(item.trackId)}
                          className="flex min-h-[34px] shrink-0 items-center gap-1 rounded-xl bg-surface-2 px-2.5 py-1 text-xs font-semibold text-fg/75 transition-colors hover:bg-danger/15 hover:text-danger focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                        >
                          <ArrowCounterClockwise size={13} weight="bold" />
                          {t("settings.sbrosit")}
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/40 pt-2.5">
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="mr-1 text-xs text-fg/65">
                            {t("settings.sdvig")}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setTrackLyricsOverride(trackMeta, {
                                offsetSec: item.offsetSec - 0.5,
                              })
                            }
                            className="rounded-lg bg-surface-2 px-2 py-1 font-mono text-xs font-semibold text-fg/75 transition-colors hover:bg-hover hover:text-fg"
                          >
                            -0.5
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setTrackLyricsOverride(trackMeta, {
                                offsetSec: item.offsetSec - 0.1,
                              })
                            }
                            className="rounded-lg bg-surface-2 px-2 py-1 font-mono text-xs font-semibold text-fg/75 transition-colors hover:bg-hover hover:text-fg"
                          >
                            -0.1
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setTrackLyricsOverride(trackMeta, { offsetSec: 0 })
                            }
                            title={t("settings.sbrosit_sdvig_treka_v_0")}
                            className={`min-w-[54px] rounded-lg px-2 py-1 font-mono text-xs font-bold tabular-nums transition-colors ${
                              item.offsetSec !== 0
                                ? "bg-accent/20 text-accent"
                                : "bg-surface-2/60 text-fg/80 hover:bg-hover"
                            }`}
                          >
                            {formatLyricsOffset(item.offsetSec)}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setTrackLyricsOverride(trackMeta, {
                                offsetSec: item.offsetSec + 0.1,
                              })
                            }
                            className="rounded-lg bg-surface-2 px-2 py-1 font-mono text-xs font-semibold text-fg/75 transition-colors hover:bg-hover hover:text-fg"
                          >
                            +0.1
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setTrackLyricsOverride(trackMeta, {
                                offsetSec: item.offsetSec + 0.5,
                              })
                            }
                            className="rounded-lg bg-surface-2 px-2 py-1 font-mono text-xs font-semibold text-fg/75 transition-colors hover:bg-hover hover:text-fg"
                          >
                            +0.5
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-1">
                          {TRACK_SYNC_MODE_LABELS.map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() =>
                                setTrackLyricsOverride(trackMeta, {
                                  syncMode: opt.id,
                                })
                              }
                              className={`rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                                item.syncMode === opt.id
                                  ? "bg-accent/20 text-accent"
                                  : "bg-surface-2 text-fg/70 hover:bg-hover hover:text-fg"
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs text-fg/65">
                          {t("settings.istochnik")}
                        </span>
                        {TRACK_PROVIDER_OPTIONS.map((opt) => (
                          <button
                            key={opt.id ?? "auto"}
                            type="button"
                            onClick={() =>
                              setTrackLyricsOverride(trackMeta, {
                                providerId: opt.id,
                              })
                            }
                            className={`rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors ${
                              item.providerId === opt.id
                                ? "bg-accent/20 text-accent"
                                : "bg-surface-2 text-fg/70 hover:bg-hover hover:text-fg"
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export function LyricsSection({
  highlightedId,
  onOpenSubpage,
}: {
  highlightedId: string | null;
  onOpenSubpage: (subpage: SettingsSubpageId) => void;
}) {
  const { t } = useTranslation();
  const trackLyricsOverrides = useAppStore((s) => s.trackLyricsOverrides);
  const overridesCount = Object.keys(trackLyricsOverrides).length;

  return (
    <div className="space-y-6">
      <SettingsSectionHeader
        title={t("settings.teksty_pesen")}
      />

      <LyricsSettingsModule highlightedId={highlightedId} />

      <SettingsGroup title={t("settings.isklyucheniya_po_trekam")}>
        <SettingsNavRow
          id="setting-lyrics-overrides"
          highlighted={highlightedId === "setting-lyrics-overrides"}
          icon={<SlidersHorizontal size={18} weight="duotone" />}
          title={t("settings.individualnye_nastroyki_subtitrov")}
          value={String(overridesCount)}
          onClick={() => onOpenSubpage("lyrics-overrides")}
        />
      </SettingsGroup>
    </div>
  );
}
