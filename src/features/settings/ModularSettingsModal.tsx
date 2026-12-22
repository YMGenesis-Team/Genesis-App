import { useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { useShallow } from "zustand/react/shallow";
import { ArrowSquareOut, Eye, EyeSlash, X } from "../../icons";
import { BottomSheet } from "../../components/BottomSheet";
import {
  useAppStore,
  type SettingsModalContext,
  type SettingsTabId,
} from "../../store/appStore";
import { useIsMobile } from "../../utils/isMobile";
import { AccentAndBackdropModule } from "./modules/AccentAndBackdropModule";
import { LyricsSettingsModule } from "./modules/LyricsSettingsModule";
import { NowPlayingCoverModule } from "./modules/NowPlayingCoverModule";
import { NowPlayingViewModule } from "./modules/NowPlayingViewModule";
import { NpButtonLayoutEditor } from "./modules/NpButtonLayoutEditor";
import { PlayerBarModule, TimelineModule } from "./modules/PlayerBarModule";
import { WaveVisualModule } from "./modules/WaveVisualModule";

interface ModalTab {
  id: string;
  label: string;
  content: ReactNode;
}

interface ModalSpec {
  title: string;
  settingsTab: SettingsTabId;
  tabs: ModalTab[];
}

export function ModularSettingsModal() {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const { settingsModal, closeSettingsModal, navigate, setNowPlayingOpen } =
    useAppStore(
      useShallow((s) => ({
        settingsModal: s.settingsModal,
        closeSettingsModal: s.closeSettingsModal,
        navigate: s.navigate,
        setNowPlayingOpen: s.setNowPlayingOpen,
      })),
    );

  const [activeTabId, setActiveTabId] = useState<string>("");
  const [peekMode, setPeekMode] = useState(false);

  const spec = useMemo<ModalSpec | null>(() => {
    if (!settingsModal) return null;
    const map: Record<SettingsModalContext, ModalSpec> = {
      now_playing: {
        title: t("settings.nastroit_seychas_igraet", {
          defaultValue: "Настроить «Сейчас играет»",
        }),
        settingsTab: "player",
        tabs: [
          {
            id: "view",
            label: t("settings.vid_seychas_igraet_i_fokus", {
              defaultValue: "Вид и фокус",
            }),
            content: <NowPlayingViewModule inModal includeAvatars />,
          },
          {
            id: "buttons",
            label: t("settings.np_buttons_tab", { defaultValue: "Кнопки" }),
            content: <NpButtonLayoutEditor inModal />,
          },
          {
            id: "cover",
            label: t("settings.oblozhka_tab", { defaultValue: "Обложка" }),
            content: <NowPlayingCoverModule inModal />,
          },
          {
            id: "backdrop",
            label: t("settings.fon_i_taymlayn", { defaultValue: "Фон и таймлайн" }),
            content: (
              <div className="space-y-6">
                <AccentAndBackdropModule inModal />
                <TimelineModule inModal />
              </div>
            ),
          },
          {
            id: "lyrics",
            label: t("settings.teksty_tab", { defaultValue: "Тексты" }),
            content: <LyricsSettingsModule inModal />,
          },
        ],
      },
      player_bar: {
        title: t("settings.nastroit_pleer", { defaultValue: "Настроить плеер" }),
        settingsTab: "player",
        tabs: [
          {
            id: "player",
            label: t("settings.nizhniy_pleer", { defaultValue: "Нижний плеер" }),
            content: (
              <div className="space-y-6">
                <PlayerBarModule inModal />
                <TimelineModule inModal />
              </div>
            ),
          },
          {
            id: "backdrop",
            label: t("settings.fon_i_aktsent", { defaultValue: "Фон и акцент" }),
            content: <AccentAndBackdropModule inModal />,
          },
        ],
      },
      wave: {
        title: t("settings.oformlenie_volny", {
          defaultValue: "Оформление Моей волны",
        }),
        settingsTab: "appearance",
        tabs: [
          {
            id: "wave",
            label: t("settings.moya_volna_vizual", { defaultValue: "Моя волна" }),
            content: (
              <div className="space-y-6">
                <WaveVisualModule inModal />
                <AccentAndBackdropModule inModal />
              </div>
            ),
          },
        ],
      },
      lyrics: {
        title: t("settings.nastroit_teksty", { defaultValue: "Настроить тексты" }),
        settingsTab: "lyrics",
        tabs: [
          {
            id: "lyrics",
            label: t("settings.teksty_pesen", { defaultValue: "Тексты песен" }),
            content: <LyricsSettingsModule inModal />,
          },
        ],
      },
    };
    return map[settingsModal];
  }, [settingsModal, t]);

  useEffect(() => {
    if (spec && spec.tabs.length > 0) {
      setActiveTabId(spec.tabs[0].id);
      setPeekMode(false);
    }
  }, [spec]);

  useEffect(() => {
    if (!settingsModal || isMobile) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closeSettingsModal();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [settingsModal, isMobile, closeSettingsModal]);

  if (!settingsModal || !spec) return null;

  const currentTab = spec.tabs.find((tab) => tab.id === activeTabId) ?? spec.tabs[0];

  function openFullSettings() {
    if (!spec) return;
    closeSettingsModal();
    setNowPlayingOpen(false);
    navigate({ view: "settings", tab: spec.settingsTab });
  }

  const tabsBar =
    spec.tabs.length > 1 ? (
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
        {spec.tabs.map((tab) => {
          const active = tab.id === currentTab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTabId(tab.id)}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                active
                  ? "bg-accent text-accent-fg shadow-sm"
                  : "bg-surface/65 text-fg/75 ring-1 ring-border/45 hover:bg-hover hover:text-fg"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
    ) : null;

  if (isMobile) {
    return (
      <BottomSheet
        open={Boolean(settingsModal)}
        onClose={closeSettingsModal}
        ariaLabel={spec.title}
        zIndexClass="z-[70]"
        maxHeightClass="max-h-[86dvh]"
        contentClassName="px-4 pb-6"
        header={
          <div className="space-y-3 px-4 pb-3 pt-1">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display min-w-0 truncate text-base font-bold text-fg">
                {spec.title}
              </h2>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={openFullSettings}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full bg-surface-2 px-3 text-xs font-semibold text-fg/85 ring-1 ring-border/45 active:bg-hover"
                >
                  <ArrowSquareOut size={13} weight="bold" />
                  <span>{t("settings.vse_nastroyki", { defaultValue: "Все" })}</span>
                </button>
                <button
                  type="button"
                  aria-label={t("common.zakryt", { defaultValue: "Закрыть" })}
                  onClick={closeSettingsModal}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-surface-2 text-fg/80 active:bg-hover"
                >
                  <X size={15} weight="bold" />
                </button>
              </div>
            </div>
            {tabsBar}
          </div>
        }
      >
        <div className="pt-2">{currentTab.content}</div>
      </BottomSheet>
    );
  }

  return createPortal(
    <div
      className={`fixed inset-0 z-[70] flex items-center justify-center p-4 transition-colors duration-200 sm:p-6 ${
        peekMode ? "bg-transparent pointer-events-none" : "bg-bg/45 backdrop-blur-[2px]"
      }`}
      onMouseDown={(e) => {
        if (!peekMode && e.target === e.currentTarget) {
          closeSettingsModal();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={spec.title}
        className={`pointer-events-auto flex max-h-[84vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl ring-1 ring-border-strong shadow-2xl transition-all duration-200 ${
          peekMode
            ? "bg-bg/25 opacity-45 backdrop-blur-sm hover:opacity-95 hover:bg-bg/75"
            : "bg-bg/82 backdrop-blur-2xl"
        }`}
      >
        <div className="shrink-0 space-y-3 border-b border-border/45 px-5 pb-3.5 pt-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display min-w-0 truncate text-lg font-bold tracking-tight text-fg">
              {spec.title}
            </h2>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPeekMode((v) => !v)}
                aria-pressed={peekMode}
                title={t("settings.prosmotr_fona", {
                  defaultValue: "Просмотр фона (сделать окно прозрачным)",
                })}
                className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold ring-1 transition-colors ${
                  peekMode
                    ? "bg-accent text-accent-fg ring-accent/50"
                    : "bg-surface/65 text-fg/80 ring-border/45 hover:bg-hover hover:text-fg"
                }`}
              >
                {peekMode ? (
                  <EyeSlash size={14} weight="bold" />
                ) : (
                  <Eye size={14} weight="regular" />
                )}
                <span>{t("settings.fon_btn", { defaultValue: "Фон" })}</span>
              </button>

              <button
                type="button"
                onClick={openFullSettings}
                className="inline-flex h-8 items-center gap-1.5 rounded-full bg-surface/65 px-3 text-xs font-semibold text-fg/85 ring-1 ring-border/45 transition-colors hover:bg-hover hover:text-fg"
              >
                <ArrowSquareOut size={13} weight="bold" />
                <span>{t("settings.vse_nastroyki_full", { defaultValue: "Все настройки" })}</span>
              </button>

              <button
                type="button"
                aria-label={t("common.zakryt", { defaultValue: "Закрыть" })}
                onClick={closeSettingsModal}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-surface/65 text-fg/75 ring-1 ring-border/45 transition-colors hover:bg-hover hover:text-fg"
              >
                <X size={15} weight="bold" />
              </button>
            </div>
          </div>

          {tabsBar}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {currentTab.content}
        </div>
      </div>
    </div>,
    document.body,
  );
}
