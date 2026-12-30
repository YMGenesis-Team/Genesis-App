import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useShallow } from "zustand/react/shallow";
import { ArrowLeft, CaretRight, MagnifyingGlass, Sparkle, X } from "../../icons";
import { useAppStore } from "../../store/appStore";
import { triggerHaptic } from "../../utils/haptics";
import { useIsMobile } from "../../utils/isMobile";
import { hasAndroidWidgets } from "../../utils/androidWidgets";
import { DesktopSystemSettings } from "./DesktopSystemSettings";
import { GlobalHotkeysSection } from "./GlobalHotkeysSection";
import {
  closeTopSettingsBottomSheet,
  SettingsGroup,
  SettingsNavRow,
  SettingsSectionHeader,
} from "./SettingsPrimitives";
import {
  getSettingsNavItems,
  getSettingsSearchIndex,
  normalizeLegacyTab,
  type SettingsSearchEntry,
  type SettingsSectionId,
  type SettingsSubpageId,
} from "./settingsNavigation";
import { AccountCard } from "./sections/AccountCard";
import { AddonsSection } from "./sections/AddonsSection";
import { WidgetsSection } from "./sections/WidgetsSection";
import { useAddonStore } from "../../addons/addonStore";
import { AddonIframeView } from "../../addons/components/AddonIframeView";
import { AddonSettingsSectionView } from "../../addons/components/AddonSettingsForm";
import {
  AppPerformanceSection,
  DiagnosticsSubpage,
} from "./sections/AppPerformanceSection";
import { AppearanceSection } from "./sections/AppearanceSection";
import { DataSyncSection } from "./sections/DataSyncSection";
import { DeveloperSection } from "./sections/DeveloperSection";
import {
  LyricsOverridesSubpage,
  LyricsSection,
  formatLyricsOffset,
} from "./sections/LyricsSection";
import {
  PlaybackAudioSection,
  SmartPauseSubpage,
} from "./sections/PlaybackAudioSection";
import {
  NpButtonsSubpage,
  NpCoverSubpage,
  NpFocusSubpage,
  PlayerNowPlayingSection,
} from "./sections/PlayerNowPlayingSection";

export function SettingsView() {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const searchInputId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const skipScrollResetRef = useRef(false);

  const {
    route,
    bootstrap,
    qualityMode,
    eqEnabled,
    accentMode,
    backdropStyle,
    developerMode,
    npFocusDelaySec,
    lyricsProviders,
    lyricsOffsetSec,
    syncPreferences,
    globalHotkeys,
    discordRpcEnabled,
    closeToTray,
    updateState,
  } = useAppStore(
    useShallow((s) => ({
      route: s.route,
      bootstrap: s.bootstrap,
      qualityMode: s.qualityMode,
      eqEnabled: s.eqEnabled,
      accentMode: s.accentMode,
      backdropStyle: s.backdropStyle,
      developerMode: s.developerMode,
      npFocusDelaySec: s.npFocusDelaySec,
      lyricsProviders: s.lyricsProviders,
      lyricsOffsetSec: s.lyricsOffsetSec,
      syncPreferences: s.syncPreferences,
      globalHotkeys: s.globalHotkeys,
      discordRpcEnabled: s.discordRpcEnabled,
      closeToTray: s.closeToTray,
      updateState: s.updateState,
    })),
  );

  // Required by AGENTS.md: keep fallback version string synchronized here.
  const appVersion = bootstrap?.version ?? "1.23.0-alpha.10";

  const NAV_ITEMS = useMemo(() => getSettingsNavItems(t), [t]);
  const SETTINGS_SEARCH_INDEX = useMemo(() => getSettingsSearchIndex(t), [t]);

  const settingsTabs = useAddonStore((s) => s.settingsTabs);
  const installedAddons = useAddonStore((s) => s.addons);

  type SettingsViewSection = SettingsSectionId | `addon-tab:${string}:${string}`;

  const [desktopSection, setDesktopSection] = useState<SettingsViewSection>(() =>
    route.view === "settings" && route.tab
      ? normalizeLegacyTab(route.tab)
      : "playback",
  );
  const [mobileSection, setMobileSection] = useState<SettingsViewSection | null>(
    () =>
      route.view === "settings" && route.tab && route.tab !== "all"
        ? normalizeLegacyTab(route.tab)
        : null,
  );

  useEffect(() => {
    if (
      desktopSection.startsWith("addon-tab:") &&
      !settingsTabs.some((t) => `addon-tab:${t.addonId}:${t.id}` === desktopSection)
    ) {
      setDesktopSection("addons");
    }
    if (
      mobileSection &&
      mobileSection.startsWith("addon-tab:") &&
      !settingsTabs.some((t) => `addon-tab:${t.addonId}:${t.id}` === mobileSection)
    ) {
      setMobileSection(null);
    }
  }, [desktopSection, mobileSection, settingsTabs]);
  const [activeSubpage, setActiveSubpage] = useState<SettingsSubpageId | null>(
    null,
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const highlightTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!developerMode) {
      if (desktopSection === "developer") setDesktopSection("app");
      if (mobileSection === "developer") setMobileSection(null);
    }
  }, [developerMode, desktopSection, mobileSection]);

  const visibleNavItems = useMemo(
    () =>
      NAV_ITEMS.filter((item) => {
        if (item.desktopOnly && isMobile) return false;
        if (item.mobileOnly && !hasAndroidWidgets()) return false;
        if (item.developerOnly && !developerMode) return false;
        return true;
      }),
    [isMobile, developerMode, NAV_ITEMS],
  );

  // Sync incoming route tab changes
  useEffect(() => {
    if (route.view === "settings" && route.tab) {
      const normalized = normalizeLegacyTab(route.tab);
      const allowed =
        !isMobile || !NAV_ITEMS.find((n) => n.id === normalized)?.desktopOnly;
      if (isMobile) {
        setMobileSection(route.tab === "all" || !allowed ? null : normalized);
      } else {
        setDesktopSection(allowed ? normalized : "playback");
      }
      setActiveSubpage(null);
    }
  }, [route, isMobile, NAV_ITEMS]);

  // Guard desktop-only sections when viewport switches to mobile
  useEffect(() => {
    if (isMobile && (mobileSection === "hotkeys" || mobileSection === "system")) {
      setMobileSection(null);
      setActiveSubpage(null);
    }
  }, [isMobile, mobileSection]);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  // Mobile system back button / gesture support for layered Settings navigation
  useEffect(() => {
    if (!isMobile) {
      delete window.__genesisCloseSettingsLayer;
      return;
    }
    window.__genesisCloseSettingsLayer = () => {
      if (closeTopSettingsBottomSheet()) return true;
      if (searchQuery.trim().length > 0) {
        setSearchQuery("");
        return true;
      }
      if (activeSubpage !== null) {
        setActiveSubpage(null);
        return true;
      }
      if (mobileSection !== null) {
        setMobileSection(null);
        return true;
      }
      return false;
    };
    return () => {
      delete window.__genesisCloseSettingsLayer;
    };
  }, [isMobile, searchQuery, activeSubpage, mobileSection]);

  // Scroll to top when drilling into a section or subpage
  const activeViewKey = isMobile
    ? `${mobileSection ?? "hub"}:${activeSubpage ?? "root"}`
    : `${desktopSection}:${activeSubpage ?? "root"}`;

  useEffect(() => {
    if (skipScrollResetRef.current) {
      skipScrollResetRef.current = false;
      return;
    }
    const scrollParent = rootRef.current?.closest(
      '[class*="overflow-y-auto"]',
    ) as HTMLElement | null;
    if (scrollParent) {
      scrollParent.scrollTo({ top: 0 });
    } else {
      window.scrollTo({ top: 0 });
    }
  }, [activeViewKey]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return SETTINGS_SEARCH_INDEX.filter((item) => {
      if (isMobile && item.desktopOnly) return false;
      if (!isMobile && item.mobileOnly) return false;
      return (
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.keywords.toLowerCase().includes(q) ||
        item.sectionLabel.toLowerCase().includes(q)
      );
    });
  }, [searchQuery, isMobile, SETTINGS_SEARCH_INDEX]);

  function openSection(section: SettingsViewSection) {
    if (
      !section.startsWith("addon-tab:") &&
      NAV_ITEMS.find((i) => i.id === section)?.disabled
    ) {
      return;
    }
    if (isMobile) {
      triggerHaptic("light");
      setMobileSection(section);
    } else {
      setDesktopSection(section);
    }
    setActiveSubpage(null);
    setSearchQuery("");
  }

  function openSubpage(subpage: SettingsSubpageId) {
    if (isMobile) triggerHaptic("light");
    setActiveSubpage(subpage);
  }

  function jumpToSetting(entry: SettingsSearchEntry) {
    skipScrollResetRef.current = true;
    setSearchQuery("");
    if (isMobile) {
      setMobileSection(
        entry.id === "setting-account" ? null : entry.section,
      );
    } else {
      setDesktopSection(entry.section);
    }
    setActiveSubpage(entry.subpage ?? null);
    setHighlightedId(entry.id);

    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
    }
    window.requestAnimationFrame(() => {
      window.setTimeout(() => {
        document.getElementById(entry.id)?.scrollIntoView({
          behavior: "smooth",
          block: "center",
        });
      }, 60);
    });
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightedId(null);
    }, 2000);
  }

  const addonsCount = useAddonStore((s) =>
    Object.values(s.runtimeStatus).filter((st) => st === "running").length,
  );
  const addonUpdatesCount = useAddonStore(
    (s) => Object.keys(s.updates).length,
  );
  const updateAvailable =
    updateState?.status === "available" || updateState?.status === "ready";

  const sectionSummaries = useMemo<Record<SettingsSectionId, string>>(() => {
    const qualityLabel =
      qualityMode === "lossless"
        ? "FLAC"
        : qualityMode === "high"
          ? t("settings.vysokoe")
          : t("settings.avto");

    const accentLabel =
      accentMode === "dynamic"
        ? t("settings.pod_tsvet_oblozhki")
        : accentMode === "tidal"
          ? t("settings.strogiy_belyy")
          : t("settings.svoy_tsvet");

    const focusLabel =
      npFocusDelaySec <= 0
        ? t("settings.focus_off_short", { defaultValue: "Фокус выкл" })
        : t("settings.focus_on_short", {
            sec: npFocusDelaySec,
            defaultValue: `Фокус ${npFocusDelaySec}с`,
          });

    const enabledProvidersCount = lyricsProviders.filter((p) => p.enabled).length;
    const lyricsSummary =
      lyricsOffsetSec !== 0
        ? `${enabledProvidersCount} · ${formatLyricsOffset(lyricsOffsetSec)}`
        : t("settings.providers_count_short", {
            count: enabledProvidersCount,
            defaultValue: `${enabledProvidersCount} источн.`,
          });

    const enabledSyncCount = [
      syncPreferences.syncStats,
      syncPreferences.syncLyrics,
      syncPreferences.syncPins,
    ].filter(Boolean).length;

    const enabledHotkeysCount = globalHotkeys.filter((b) => b.enabled).length;

    return {
      playback:
        !isMobile && eqEnabled ? `${qualityLabel} · EQ` : qualityLabel,
      appearance:
        backdropStyle === "off"
          ? accentLabel
          : `${accentLabel}`,
      player: focusLabel,
      lyrics: lyricsSummary,
      data: `${enabledSyncCount}/3`,
      addons: addonsCount > 0 ? String(addonsCount) : "",
      widgets: "Android",
      hotkeys: t("settings.hotkeys_count_short", {
        count: enabledHotkeysCount,
        defaultValue: `${enabledHotkeysCount} активн.`,
      }),
      system: discordRpcEnabled
        ? "Discord RPC"
        : closeToTray
          ? t("settings.tray_short", { defaultValue: "Трей" })
          : "",
      app: `v${appVersion}`,
      developer: "JSON",
    };
  }, [
    t,
    isMobile,
    qualityMode,
    eqEnabled,
    accentMode,
    backdropStyle,
    developerMode,
    npFocusDelaySec,
    lyricsProviders,
    lyricsOffsetSec,
    syncPreferences,
    globalHotkeys,
    discordRpcEnabled,
    closeToTray,
    appVersion,
    addonsCount,
  ]);

  const isSearching = searchQuery.trim().length > 0;
  const activeSection = isMobile ? mobileSection : desktopSection;

  function renderSectionOrSubpage(section: SettingsViewSection) {
    if (section.startsWith("addon-tab:")) {
      const tab = settingsTabs.find(
        (item) => `addon-tab:${item.addonId}:${item.id}` === section,
      );
      if (!tab) return null;
      const addon = installedAddons.find((a) => a.id === tab.addonId);
      if (tab.file) {
        return (
          <div className="space-y-6">
            <SettingsSectionHeader
              title={tab.label}
              description={tab.subtitle ?? addon?.manifest?.description}
            />
            <AddonIframeView
              addonId={tab.addonId}
              file={tab.file}
              viewId={`settings-tab:${tab.addonId}:${tab.id}`}
              className="h-[520px] w-full rounded-2xl"
            />
          </div>
        );
      }
      if (!addon) return null;
      return (
        <AddonSettingsSectionView
          addon={addon}
          title={tab.label}
          subtitle={tab.subtitle}
        />
      );
    }
    if (activeSubpage === "smart-pause") {
      return (
        <SmartPauseSubpage
          highlightedId={highlightedId}
          onBack={() => setActiveSubpage(null)}
        />
      );
    }
    if (activeSubpage === "np-focus") {
      return (
        <NpFocusSubpage
          highlightedId={highlightedId}
          onBack={() => setActiveSubpage(null)}
        />
      );
    }
    if (activeSubpage === "np-cover") {
      return (
        <NpCoverSubpage
          highlightedId={highlightedId}
          onBack={() => setActiveSubpage(null)}
        />
      );
    }
    if (activeSubpage === "np-buttons") {
      return (
        <NpButtonsSubpage
          onBack={() => setActiveSubpage(null)}
        />
      );
    }
    if (activeSubpage === "lyrics-overrides") {
      return (
        <LyricsOverridesSubpage
          highlightedId={highlightedId}
          onBack={() => setActiveSubpage(null)}
        />
      );
    }
    if (activeSubpage === "diagnostics") {
      return (
        <DiagnosticsSubpage
          appVersion={appVersion}
          highlightedId={highlightedId}
          onBack={() => setActiveSubpage(null)}
        />
      );
    }

    switch (section) {
      case "playback":
        return (
          <PlaybackAudioSection
            highlightedId={highlightedId}
            onOpenSubpage={openSubpage}
          />
        );
      case "appearance":
        return <AppearanceSection highlightedId={highlightedId} />;
      case "player":
        return (
          <PlayerNowPlayingSection
            highlightedId={highlightedId}
            onOpenSubpage={openSubpage}
          />
        );
      case "lyrics":
        return (
          <LyricsSection
            highlightedId={highlightedId}
            onOpenSubpage={openSubpage}
          />
        );
      case "data":
        return <DataSyncSection highlightedId={highlightedId} />;
      case "addons":
        return <AddonsSection />;
      case "widgets":
        return hasAndroidWidgets() ? <WidgetsSection /> : null;
      case "hotkeys":
        return !isMobile ? <GlobalHotkeysSection /> : null;
      case "system":
        return !isMobile ? (
          <DesktopSystemSettings highlightedId={highlightedId} />
        ) : null;
      case "app":
        return (
          <AppPerformanceSection
            appVersion={appVersion}
            highlightedId={highlightedId}
            onOpenSubpage={openSubpage}
          />
        );
      case "developer":
        return developerMode ? (
          <DeveloperSection highlightedId={highlightedId} />
        ) : null;
      default:
        return null;
    }
  }

  function renderSearchBar() {
    return (
      <search className="w-full">
        <label htmlFor={searchInputId} className="sr-only">
          {t("settings.poisk_po_nastroykam")}
        </label>
        <div className="flex min-h-[42px] items-center gap-2 rounded-xl bg-surface/85 px-3.5 py-1.5 ring-1 ring-border-strong/75 transition-colors hover:ring-fg/35 focus-within:bg-bg/85 focus-within:ring-2 focus-within:ring-accent">
          <MagnifyingGlass
            size={16}
            className="shrink-0 text-fg/60"
            aria-hidden="true"
          />
          <input
            id={searchInputId}
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t("settings.nayti_nastroyku")}
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="search"
            className="w-full bg-transparent text-xs text-fg placeholder:text-fg/50 focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              aria-label={t("settings.ochistit_poisk")}
              onClick={() => setSearchQuery("")}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-fg/65 transition-colors hover:bg-hover hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <X size={13} weight="bold" />
            </button>
          )}
        </div>
      </search>
    );
  }

  function renderSearchResults() {
    return (
      <div className="space-y-4">
        <SettingsSectionHeader
          title={t("settings.rezultaty_poiska")}
          description={t("settings.po_zaprosu_arg0_naydeno_arg1", {
            arg0: searchQuery.trim(),
            arg1: searchResults.length,
          })}
        />
        {searchResults.length === 0 ? (
          <div className="rounded-2xl bg-surface/55 px-5 py-8 text-center text-xs text-fg/70 ring-1 ring-border/45">
            {t("settings.nichego_ne_naydeno_poprobuy_drugoe")}
          </div>
        ) : (
          <SettingsGroup>
            {searchResults.map((entry) => (
              <button
                key={entry.id}
                type="button"
                onClick={() => jumpToSetting(entry)}
                className="group flex min-h-[54px] w-full items-center justify-between gap-4 px-4 py-3 text-left transition-colors first:rounded-t-2xl last:rounded-b-2xl hover:bg-hover active:bg-active focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:px-5 sm:py-3.5"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-fg group-hover:text-accent">
                      {entry.title}
                    </span>
                    <span className="rounded-md bg-bg/70 px-2 py-0.5 text-[11px] font-medium text-fg/70 ring-1 ring-border/45">
                      {entry.sectionLabel}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-fg/68 [text-wrap:pretty]">
                    {entry.description}
                  </p>
                </div>
                <CaretRight
                  size={15}
                  weight="bold"
                  className="shrink-0 text-fg/45 transition-transform group-hover:translate-x-0.5 group-hover:text-fg"
                />
              </button>
            ))}
          </SettingsGroup>
        )}
      </div>
    );
  }

  // ==================== MOBILE LAYOUT (Hub -> Section -> Subpage) ====================
  if (isMobile) {
    const mainItems = visibleNavItems.filter((i) => i.group === "main");
    const appItems = visibleNavItems.filter((i) => i.group === "app");

    return (
      <div
        ref={rootRef}
        className="mx-auto w-full min-w-0 max-w-2xl px-4 py-5 pb-28"
      >
        {isSearching ? (
          <div className="space-y-5">
            <div className="space-y-3">
              <h1 className="font-display text-2xl font-extrabold tracking-tight text-fg">
                {t("settings.nastroyki")}
              </h1>
              {renderSearchBar()}
            </div>
            {renderSearchResults()}
          </div>
        ) : activeSubpage !== null && mobileSection !== null ? (
          renderSectionOrSubpage(mobileSection)
        ) : mobileSection !== null ? (
          <div className="space-y-4">
            <button
              type="button"
              onClick={() => {
                triggerHaptic("light");
                setMobileSection(null);
              }}
              className="-ml-2 inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-accent transition-colors hover:bg-accent/10 active:bg-accent/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <ArrowLeft size={15} weight="bold" aria-hidden="true" />
              <span>{t("settings.nastroyki")}</span>
            </button>
            {renderSectionOrSubpage(mobileSection)}
          </div>
        ) : (
          <div className="space-y-5">
            <div className="space-y-3">
              <h1 className="font-display text-2xl font-extrabold tracking-tight text-fg">
                {t("settings.nastroyki")}
              </h1>
              {renderSearchBar()}
            </div>

            <AccountCard highlighted={highlightedId === "setting-account"} />

            <SettingsGroup>
              {mainItems.map((item) => {
                const Icon = item.Icon;
                return (
                  <SettingsNavRow
                    key={item.id}
                    icon={<Icon size={18} weight="duotone" />}
                    title={item.label}
                    value={item.disabled ? undefined : sectionSummaries[item.id]}
                    disabled={item.disabled}
                    chevron={!item.disabled}
                    badge={
                      item.disabled ? (
                        <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-fg/55 ring-1 ring-border/45">
                          {t("settings.soon", { defaultValue: "Скоро" })}
                        </span>
                      ) : item.id === "addons" && addonUpdatesCount > 0 ? (
                        <span
                          className="rounded-full bg-accent/20 px-1.5 py-0.5 text-[10px] font-bold text-accent ring-1 ring-accent/35"
                          aria-label={`Доступно обновлений: ${addonUpdatesCount}`}
                        >
                          +{addonUpdatesCount}
                        </span>
                      ) : undefined
                    }
                    onClick={() => openSection(item.id)}
                  />
                );
              })}
            </SettingsGroup>

            {settingsTabs.length > 0 && (
              <SettingsGroup
                title={t("settings.nav_group_addons", {
                  defaultValue: "Аддоны",
                })}
              >
                {settingsTabs.map((tab) => {
                  const tabKey: SettingsViewSection = `addon-tab:${tab.addonId}:${tab.id}`;
                  const addon = installedAddons.find((a) => a.id === tab.addonId);
                  return (
                    <SettingsNavRow
                      key={tabKey}
                      icon={
                        addon?.iconDataUrl ? (
                          <img
                            src={addon.iconDataUrl}
                            alt=""
                            className="h-4.5 w-4.5 rounded-sm object-contain"
                          />
                        ) : (
                          <Sparkle size={18} weight="duotone" />
                        )
                      }
                      title={tab.label}
                      value={tab.subtitle}
                      chevron
                      onClick={() => openSection(tabKey)}
                    />
                  );
                })}
              </SettingsGroup>
            )}

            <SettingsGroup>
              {appItems.map((item) => {
                const Icon = item.Icon;
                return (
                  <SettingsNavRow
                    key={item.id}
                    icon={<Icon size={18} weight="duotone" />}
                    title={item.label}
                    value={sectionSummaries[item.id]}
                    badge={
                      item.id === "app" && updateAvailable ? (
                        <span
                          className="h-2 w-2 rounded-full bg-accent"
                          aria-label={t("settings.update_available_badge", {
                            defaultValue: "Доступно обновление",
                          })}
                        />
                      ) : undefined
                    }
                    onClick={() => openSection(item.id)}
                  />
                );
              })}
            </SettingsGroup>
          </div>
        )}
      </div>
    );
  }

  // ==================== DESKTOP LAYOUT (Sticky Sidebar + Pane) ====================
  const mainItems = visibleNavItems.filter((i) => i.group === "main");
  const desktopItems = visibleNavItems.filter((i) => i.group === "desktop");
  const appItems = visibleNavItems.filter((i) => i.group === "app");

  function renderSidebarGroup(
    items: typeof visibleNavItems,
    groupTitle?: string,
  ) {
    return (
      <div className="space-y-1">
        {groupTitle && (
          <div className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-fg/45">
            {groupTitle}
          </div>
        )}
        {items.map((item) => {
          const active = !isSearching && activeSection === item.id;
          const Icon = item.Icon;
          const summary = sectionSummaries[item.id];
          return (
            <button
              key={item.id}
              type="button"
              disabled={item.disabled}
              aria-disabled={item.disabled || undefined}
              aria-current={active ? "page" : undefined}
              onClick={() => openSection(item.id)}
              className={`group flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                item.disabled
                  ? "cursor-not-allowed text-fg/50 opacity-55"
                  : active
                    ? "bg-accent/14 text-fg ring-1 ring-accent/30"
                    : "text-fg/75 hover:bg-surface/80 hover:text-fg"
              }`}
            >
              <span
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors ${
                  active
                    ? "bg-accent text-accent-fg"
                    : item.disabled
                      ? "bg-accent/10 text-accent/55 ring-1 ring-accent/10"
                      : "bg-accent/12 text-accent/70 ring-1 ring-accent/15 group-hover:bg-accent/20 group-hover:text-accent/90"
                }`}
                aria-hidden="true"
              >
                <Icon size={16} weight={active ? "fill" : "duotone"} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-semibold leading-tight">
                  {item.label}
                </span>
                {summary && !item.disabled && (
                  <span className="mt-0.5 block truncate text-[11px] leading-tight text-fg/55">
                    {summary}
                  </span>
                )}
              </span>
              {item.disabled ? (
                <span className="shrink-0 rounded-full bg-surface-2 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-fg/55 ring-1 ring-border/45">
                  {t("settings.soon", { defaultValue: "Скоро" })}
                </span>
              ) : item.id === "addons" && addonUpdatesCount > 0 ? (
                <span
                  className="shrink-0 rounded-full bg-accent/20 px-1.5 py-0.5 text-[10px] font-bold text-accent ring-1 ring-accent/35"
                  aria-label={`Доступно обновлений: ${addonUpdatesCount}`}
                >
                  +{addonUpdatesCount}
                </span>
              ) : (
                item.id === "app" &&
                updateAvailable && (
                  <span
                    className="h-2 w-2 shrink-0 rounded-full bg-accent"
                    aria-label={t("settings.update_available_badge", {
                      defaultValue: "Доступно обновление",
                    })}
                  />
                )
              )}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div
      ref={rootRef}
      className="mx-auto w-full min-w-0 max-w-6xl px-6 py-8 pb-24 lg:px-10"
    >
      <div className="mb-6 flex items-end justify-between gap-6 border-b border-border/55 pb-5">
        <div>
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-fg">
            {t("settings.nastroyki")}
          </h1>
        </div>
        <div className="w-80 shrink-0">{renderSearchBar()}</div>
      </div>

      <div className="grid grid-cols-1 gap-8 md:grid-cols-[260px_minmax(0,1fr)] lg:gap-10">
        <aside
          aria-label={t("settings.razdely_nastroek")}
          className="space-y-4 md:sticky md:top-6 md:self-start"
        >
          <AccountCard compact highlighted={highlightedId === "setting-account"} />

          <nav className="space-y-2">
            {renderSidebarGroup(mainItems)}
            {renderSidebarGroup(
              desktopItems,
              t("settings.nav_group_desktop", { defaultValue: "Компьютер" }),
            )}
            {settingsTabs.length > 0 && (
              <div className="space-y-1">
                <div className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-fg/45">
                  {t("settings.nav_group_addons", { defaultValue: "Аддоны" })}
                </div>
                {settingsTabs.map((tab) => {
                  const tabKey: SettingsViewSection = `addon-tab:${tab.addonId}:${tab.id}`;
                  const active = !isSearching && activeSection === tabKey;
                  const addon = installedAddons.find((a) => a.id === tab.addonId);
                  return (
                    <button
                      key={tabKey}
                      type="button"
                      aria-current={active ? "page" : undefined}
                      onClick={() => openSection(tabKey)}
                      className={`group flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                        active
                          ? "bg-accent/14 text-fg ring-1 ring-accent/30"
                          : "text-fg/75 hover:bg-surface/80 hover:text-fg"
                      }`}
                    >
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors ${
                          active
                            ? "bg-accent text-accent-fg"
                            : "bg-accent/12 text-accent/70 ring-1 ring-accent/15 group-hover:bg-accent/20 group-hover:text-accent/90"
                        }`}
                        aria-hidden="true"
                      >
                        {addon?.iconDataUrl ? (
                          <img
                            src={addon.iconDataUrl}
                            alt=""
                            className="h-4 w-4 rounded-sm object-contain"
                          />
                        ) : (
                          <Sparkle size={16} weight={active ? "fill" : "duotone"} />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-semibold leading-tight">
                          {tab.label}
                        </span>
                        {tab.subtitle && (
                          <span className="mt-0.5 block truncate text-[11px] leading-tight text-fg/55">
                            {tab.subtitle}
                          </span>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
            {renderSidebarGroup(appItems)}
          </nav>
        </aside>

        <div className="min-w-0 max-w-3xl">
          {isSearching
            ? renderSearchResults()
            : renderSectionOrSubpage(desktopSection)}
        </div>
      </div>
    </div>
  );
}
