import { useEffect, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Check, Copy, Key, QrCode, SignIn, X } from "../../icons";
import {
  isTauriRuntime,
  tauriApi,
  type DeviceCodeResponse,
} from "../../api/tauriApi";
import { useAppStore } from "../../store/appStore";
import { useTranslation } from "react-i18next";

type AuthTab = "oauth" | "device" | "token";

declare global {
  interface Window {
    AndroidAuth?: {
      openOAuth: () => void;
      clearCookies?: () => void;
    };
    __genesisAndroidOAuthToken?: (token: string) => void;
  }
}

export function AuthModal() {
  const { t } = useTranslation();
  const { authModalOpen, bootstrap, setAuthModalOpen, setAccount } =
    useAppStore(
      useShallow((s) => ({
        authModalOpen: s.authModalOpen,
        bootstrap: s.bootstrap,
        setAuthModalOpen: s.setAuthModalOpen,
        setAccount: s.setAccount,
      })),
    );
  const isAndroid = bootstrap?.platform === "android";

  const [tab, setTab] = useState<AuthTab>("oauth");
  const [tokenInput, setTokenInput] = useState("");
  const [deviceData, setDeviceData] = useState<DeviceCodeResponse | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Listen for native Android in-app OAuth WebView callback
  useEffect(() => {
    window.__genesisAndroidOAuthToken = (token: string) => {
      setBusy(true);
      setError(null);
      void tauriApi
        .authLoginWithToken(token)
        .then((account) => {
          setAccount(account);
          setAuthModalOpen(false);
        })
        .catch((err) => setError(String(err)))
        .finally(() => setBusy(false));
    };
    return () => {
      delete window.__genesisAndroidOAuthToken;
    };
  }, [setAccount, setAuthModalOpen]);

  useEffect(() => {
    if (!deviceData || !authModalOpen || tab !== "device") return;
    let cancelled = false;
    let inFlight = false;
    const intervalMs = Math.max(3, deviceData.interval) * 1000;

    const timer = window.setInterval(async () => {
      if (cancelled || inFlight) return;
      inFlight = true;
      try {
        const res = await tauriApi.authPollDeviceFlow(deviceData.device_code);
        if (cancelled) return;
        if (res.status === "authorized") {
          setAccount(res.account);
          setDeviceData(null);
          setAuthModalOpen(false);
        } else if (res.status === "expired" || res.status === "denied") {
          setError(
            res.status === "expired"
              ? t("auth.kod_istyok_zaprosi_novyy")
              : t("auth.vkhod_otklonyon_polzovatelem"),
          );
          setDeviceData(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(String(err));
        }
      } finally {
        inFlight = false;
      }
    }, intervalMs);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [deviceData, authModalOpen, tab, setAccount, setAuthModalOpen]);

  if (!authModalOpen) return null;

  async function handleOAuthWindow() {
    if (!isTauriRuntime()) {
      setError(t("auth.vkhod_rabotaet_vnutri_prilozheniya_tauri"));
      return;
    }
    setError(null);

    // On Android, launch the native fullscreen OAuth WebView dialog first
    if (isAndroid && window.AndroidAuth?.openOAuth) {
      try {
        window.AndroidAuth.openOAuth();
        return;
      } catch {
        // Fallback to 1-tap Device Flow if bridge fails
        setTab("device");
        await handleStartDevice(true);
        return;
      }
    }

    if (isAndroid) {
      setTab("device");
      await handleStartDevice(true);
      return;
    }

    setBusy(true);
    try {
      await tauriApi.authOpenOAuthWindow();
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleStartDevice(autoOpenBrowser = false) {
    if (!isTauriRuntime()) {
      setError(t("auth.device_flow_rabotaet_vnutri_prilozheniya"));
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const data = await tauriApi.authStartDeviceFlow();
      setDeviceData(data);
      void navigator.clipboard?.writeText(data.user_code).then(() => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2500);
      });
      if (autoOpenBrowser) {
        void openUrl(data.verification_url);
      }
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleCopyAndOpen() {
    if (!deviceData) return;
    await navigator.clipboard?.writeText(deviceData.user_code).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2500);
    void openUrl(deviceData.verification_url);
  }

  async function handleTokenSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!isTauriRuntime()) {
      setError(t("auth.proverka_tokena_rabotaet_vnutri_prilozheni"));
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const account = await tauriApi.authLoginWithToken(tokenInput);
      setAccount(account);
      setTokenInput("");
      setAuthModalOpen(false);
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-bg/80 p-3 sm:items-center sm:p-4">
      <div className="animate-overlay-enter w-full max-w-md rounded-3xl border border-border-strong bg-surface-2 p-6 shadow-2xl">
        <div className="mb-5 flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-fg">
              {t("auth.vkhod_v_yandeks_muzyku")}
            </h2>
            <p className="text-xs text-muted">
              {t("auth.token_khranitsya_lokalno_i_zashchishchyonn")}
            </p>
          </div>
          <button
            aria-label={t("auth.zakryt")}
            onClick={() => setAuthModalOpen(false)}
            className="flex h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-hover hover:text-fg"
          >
            <X size={16} weight="bold" />
          </button>
        </div>

        {/* Mode tabs */}
        <div className="mb-5 grid grid-cols-3 gap-1 rounded-xl bg-surface-2 p-1 text-xs">
          {(
            [
              { id: "oauth", label: t("auth.yandeks_id"), icon: SignIn },
              { id: "device", label: t("auth.po_kodu"), icon: QrCode },
              { id: "token", label: t("auth.token"), icon: Key },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => {
                setTab(id);
                setError(null);
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 font-semibold transition-colors ${
                tab === id ? "bg-surface text-accent" : "text-muted"
              }`}
            >
              <Icon size={15} weight="bold" />
              {label}
            </button>
          ))}
        </div>

        {tab === "oauth" && (
          <div className="space-y-4">
            <p className="text-xs leading-relaxed text-muted">
              {t("auth.otkroetsya_ofitsialnaya_stranitsa_vkhoda_y")}
            </p>
            <button
              disabled={busy}
              onClick={() => void handleOAuthWindow()}
              className="w-full rounded-full bg-accent py-3 text-sm font-bold text-accent-fg transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {busy ? t("auth.otkryvaem_yandeks_id") : t("auth.voyti_cherez_yandeks_id")}
            </button>
          </div>
        )}

        {tab === "device" && (
          <div className="space-y-4">
            {!deviceData ? (
              <>
                <p className="text-xs leading-relaxed text-muted">
                  {t("auth.odnorazovyy_kod_skopiruetsya_avtomatichesk")}
                </p>
                <button
                  disabled={busy}
                  onClick={() => void handleStartDevice(false)}
                  className="w-full rounded-full bg-accent py-3 text-sm font-bold text-accent-fg transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  {busy ? t("auth.zaprashivaem_kod") : t("auth.poluchit_kod_vkhoda")}
                </button>
              </>
            ) : (
              <div className="space-y-3.5 rounded-2xl bg-surface-2 p-4 text-center">
                <div className="text-xs text-muted">
                  {copied
                    ? t("auth.kod_skopirovan_v_bufer_obmena")
                    : t("auth.vvedi_etot_kod_na_stranitse")}
                </div>
                <div className="font-mono text-2xl font-bold tracking-[0.25em] text-accent">
                  {deviceData.user_code}
                </div>
                <button
                  onClick={() => void handleCopyAndOpen()}
                  className="flex w-full items-center justify-center gap-2 rounded-full bg-accent py-2.5 text-xs font-bold text-accent-fg"
                >
                  {copied ? (
                    <Check size={15} weight="bold" />
                  ) : (
                    <Copy size={15} weight="bold" />
                  )}
                  {t("auth.skopirovat_i_otkryt")}{" "}{deviceData.verification_url.replace("https://", "")}
                </button>
                <div className="text-xs text-subtle">
                  {t("auth.ozhidaem_podtverzhdeniya")}
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "token" && (
          <form onSubmit={handleTokenSubmit} className="space-y-3">
            <p className="text-xs text-muted">
              {t("auth.zapasnoy_sposob_vstav_svoy_oauth")}
            </p>
            <input
              type="password"
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              placeholder="y0_AgAAAA..."
              className="w-full rounded-xl border border-border bg-surface-2 px-3.5 py-2.5 text-sm text-fg focus-within:border-accent"
            />
            <button
              type="submit"
              disabled={busy || !tokenInput.trim()}
              className="w-full rounded-full bg-accent py-3 text-sm font-bold text-accent-fg transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {busy ? t("auth.proveryaem_token") : t("auth.voyti_po_tokenu")}
            </button>
          </form>
        )}

        {error && (
          <div className="mt-4 rounded-xl bg-danger/10 px-3 py-2 text-xs text-danger">
            {error}
          </div>
        )}
      </div>
    </div>
  );
}
