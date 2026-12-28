import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useShallow } from "zustand/react/shallow";
import { SignIn, SignOut, User } from "../../../icons";
import { isTauriRuntime, tauriApi } from "../../../api/tauriApi";
import { useAppStore } from "../../../store/appStore";

export function AccountCard({
  compact = false,
  highlighted = false,
}: {
  compact?: boolean;
  highlighted?: boolean;
}) {
  const { t } = useTranslation();
  const [avatarLoadError, setAvatarLoadError] = useState(false);

  const {
    account,
    authChecking,
    setAuthModalOpen,
    setAccount,
    setLikedTracks,
    setPlaylists,
    setLikedPlaylists,
    setLibraryIds,
  } = useAppStore(
    useShallow((s) => ({
      account: s.account,
      authChecking: s.authChecking,
      setAuthModalOpen: s.setAuthModalOpen,
      setAccount: s.setAccount,
      setLikedTracks: s.setLikedTracks,
      setPlaylists: s.setPlaylists,
      setLikedPlaylists: s.setLikedPlaylists,
      setLibraryIds: s.setLibraryIds,
    })),
  );

  async function handleLogout() {
    if (!isTauriRuntime()) return;
    await tauriApi.authLogout();
    window.AndroidAuth?.clearCookies?.();
    setAccount(null);
    setLikedTracks([]);
    setPlaylists([]);
    setLikedPlaylists([]);
    setLibraryIds({
      dislikedTrackIds: [],
      likedArtistIds: [],
      dislikedArtistIds: [],
    });
  }

  if (compact) {
    return (
      <div
        id="setting-account"
        className={`rounded-2xl bg-surface/65 p-3 ring-1 ring-border/45 transition-colors ${
          highlighted ? "ring-2 ring-accent bg-accent/[0.08]" : ""
        }`}
      >
        {account ? (
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              {account.account.avatarUrl && !avatarLoadError ? (
                <img
                  src={account.account.avatarUrl}
                  alt={account.account.displayName || account.account.login}
                  onError={() => setAvatarLoadError(true)}
                  className="h-9 w-9 shrink-0 rounded-full object-cover ring-1 ring-border/60"
                />
              ) : (
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent/15 text-accent">
                  <User size={18} weight="duotone" />
                </div>
              )}
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="truncate text-xs font-bold text-fg">
                    {account.account.displayName || account.account.login}
                  </span>
                  {account.plus.hasPlus && (
                    <span className="shrink-0 rounded bg-accent/20 px-1 py-0.5 font-mono text-[10px] font-bold leading-none text-accent">
                      PLUS
                    </span>
                  )}
                </div>
                <div className="truncate text-[11px] text-fg/60">
                  @{account.account.login}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleLogout()}
              title={t("settings.vyyti")}
              aria-label={t("settings.vyyti")}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-fg/70 transition-colors hover:bg-danger/20 hover:text-danger focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <SignOut size={15} weight="bold" />
            </button>
          </div>
        ) : authChecking ? (
          <div className="flex items-center gap-2.5 py-1 text-xs text-fg/60">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-2 text-fg/50">
              <User size={16} weight="duotone" />
            </div>
            <span className="truncate">Проверка аккаунта…</span>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setAuthModalOpen(true)}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-accent px-3.5 py-2 text-xs font-bold text-accent-fg transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <SignIn size={15} weight="bold" />
            <span>{t("settings.voyti_v_yandeks_id")}</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      id="setting-account"
      className={`overflow-hidden rounded-2xl bg-surface/65 p-4 ring-1 ring-border/45 transition-colors ${
        highlighted ? "ring-2 ring-accent bg-accent/[0.08]" : ""
      }`}
    >
      {account ? (
        <div className="flex items-center justify-between gap-3.5">
          <div className="flex min-w-0 items-center gap-3.5">
            {account.account.avatarUrl && !avatarLoadError ? (
              <img
                src={account.account.avatarUrl}
                alt={account.account.displayName || account.account.login}
                onError={() => setAvatarLoadError(true)}
                className="h-12 w-12 shrink-0 rounded-full object-cover ring-1 ring-border/60"
              />
            ) : (
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-accent/15 text-accent">
                <User size={24} weight="duotone" />
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="truncate text-base font-bold text-fg">
                  {account.account.displayName || account.account.login}
                </span>
                {account.plus.hasPlus && (
                  <span className="shrink-0 rounded-md bg-accent/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-accent">
                    PLUS
                  </span>
                )}
              </div>
              <div className="truncate text-xs text-fg/65">
                @{account.account.login}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-full bg-surface-2 px-3.5 py-1.5 text-xs font-semibold text-fg/75 ring-1 ring-border/45 transition-colors hover:bg-danger/20 hover:text-danger focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <SignOut size={15} weight="bold" />
            <span>{t("settings.vyyti")}</span>
          </button>
        </div>
      ) : authChecking ? (
        <div className="flex items-center gap-3 py-1">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface-2 text-fg/50">
            <User size={22} weight="duotone" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-fg/80">
              Проверка аккаунта…
            </div>
            <div className="text-xs text-fg/55">
              Подключение к Яндекс ID
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent/15 text-accent">
              <User size={22} weight="duotone" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-fg">
                {t("settings.akkaunt_yandeks_id")}
              </div>
              <div className="text-xs leading-snug text-fg/68">
                {t("settings.voydi_v_yandeks_id_chtoby")}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setAuthModalOpen(true)}
            className="flex min-h-[40px] shrink-0 items-center justify-center gap-2 rounded-full bg-accent px-5 py-2 text-xs font-bold text-accent-fg transition-transform active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <SignIn size={15} weight="bold" />
            <span>{t("settings.voyti_v_yandeks_id")}</span>
          </button>
        </div>
      )}
    </div>
  );
}
