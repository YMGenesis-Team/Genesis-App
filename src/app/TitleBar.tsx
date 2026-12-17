import { useEffect, useRef } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  CaretLeft,
  CaretRight,
  MagnifyingGlass,
  Minus,
  SidebarSimple,
  Square,
  X,
} from "@phosphor-icons/react";
import { isTauriRuntime } from "../api/tauriApi";
import { useAppStore } from "../store/appStore";
import { openYandexMusicUrl, parseYandexMusicUrl } from "../utils/yandexLinks";
import { useTranslation } from "react-i18next";

export function TitleBar() {
  const { t } = useTranslation();
  const {
    route,
    history,
    historyIndex,
    searchQuery,
    useNativeTitlebar,
    goBack,
    goForward,
    toggleSidebar,
    navigate,
    runSearch,
  } = useAppStore();

  const searchInputRef = useRef<HTMLInputElement>(null);
  const lastLiveQueryRef = useRef("");

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      lastLiveQueryRef.current = "";
      return;
    }
    if (parseYandexMusicUrl(trimmed) || trimmed.length < 2) return;
    if (trimmed === lastLiveQueryRef.current) return;
    const timer = window.setTimeout(() => {
      lastLiveQueryRef.current = trimmed;
      if (route.view !== "search") {
        navigate({ view: "search", query: trimmed });
      }
      void runSearch(trimmed);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [searchQuery, route.view, navigate, runSearch]);

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    if (parseYandexMusicUrl(trimmed)) {
      void openYandexMusicUrl(trimmed);
      return;
    }
    lastLiveQueryRef.current = trimmed;
    navigate({ view: "search", query: searchQuery });
    void runSearch(searchQuery);
  }

  const canBack = historyIndex > 0;
  const canForward = historyIndex < history.length - 1;

  return (
    <header
      {...(useNativeTitlebar ? {} : { "data-tauri-drag-region": "" })}
      className="relative z-20 flex h-12 shrink-0 items-center justify-between bg-bg/30 px-3 backdrop-blur-md transition-colors duration-500"
    >
      <div className="flex items-center gap-1">
        <button
          aria-label={t("app.svernut_ili_razvernut_menyu")}
          onClick={toggleSidebar}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-fg/75 transition-colors hover:bg-hover hover:text-fg"
        >
          <SidebarSimple size={18} weight="regular" />
        </button>

        <button
          aria-label={t("app.nazad")}
          disabled={!canBack}
          onClick={goBack}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-fg/75 transition-colors hover:bg-hover hover:text-fg disabled:opacity-25"
        >
          <CaretLeft size={16} weight="bold" />
        </button>
        <button
          aria-label={t("app.vperyod")}
          disabled={!canForward}
          onClick={goForward}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-fg/75 transition-colors hover:bg-hover hover:text-fg disabled:opacity-25"
        >
          <CaretRight size={16} weight="bold" />
        </button>
      </div>

      {/* Center Search */}
      <form
        onSubmit={handleSearchSubmit}
        className="mx-4 flex max-w-md flex-1 items-center gap-2 rounded-full bg-bg/45 px-3.5 py-1.5 ring-1 ring-border/50 transition-colors focus-within:bg-bg/70 focus-within:ring-accent/50"
      >
        <MagnifyingGlass
          size={15}
          weight="regular"
          className="shrink-0 text-subtle"
        />
        <input
          ref={searchInputRef}
          aria-label={t("app.poisk_po_katalogu")}
          value={searchQuery}
          onChange={(e) => {
            const val = e.target.value;
            useAppStore.getState().setSearchQuery(val);
            if (parseYandexMusicUrl(val.trim())) {
              void openYandexMusicUrl(val.trim());
            }
          }}
          placeholder={t("app.poisk_ili_ssylka_yandeks_muzyki")}
          className="w-full bg-transparent text-xs text-fg placeholder:text-subtle"
        />
      </form>

      {/* Window Controls */}
      <div className="flex items-center gap-0.5">
        {isTauriRuntime() && !useNativeTitlebar ? (
          <>
            <button
              aria-label={t("app.svernut_okno")}
              onClick={() => void getCurrentWindow().minimize()}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-hover hover:text-fg"
            >
              <Minus size={15} weight="bold" />
            </button>
            <button
              aria-label={t("app.razvernut_okno")}
              onClick={() => void getCurrentWindow().toggleMaximize()}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-hover hover:text-fg"
            >
              <Square size={13} weight="bold" />
            </button>
            <button
              aria-label={t("app.zakryt_okno")}
              onClick={() => void getCurrentWindow().close()}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-danger/80 hover:text-white"
            >
              <X size={15} weight="bold" />
            </button>
          </>
        ) : (
          <div aria-hidden="true" className="w-[100px] shrink-0" />
        )}
      </div>
    </header>
  );
}
