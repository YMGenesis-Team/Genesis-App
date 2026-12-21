import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowClockwise,
  Check,
  CircleNotch,
  Copy,
  Crown,
  Key,
  MusicNotes,
  Plus,
  SignOut,
  UsersThree,
  X,
} from "@phosphor-icons/react";
import { useTranslation } from "react-i18next";
import { useShallow } from "zustand/react/shallow";
import { useAppStore } from "../../store/appStore";
import { normalizeJamRoomCode } from "../../utils/jamClient";

function formatProExpiry(ms: number): string {
  const d = new Date(ms);
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${dd}.${mm}.${d.getFullYear()}`;
}

export function JamModal() {
  const { t } = useTranslation();
  const {
    jamModalOpen,
    jamStatus,
    jamError,
    jamRoomCode,
    jamRole,
    jamMembers,
    jamGuestCanControl,
    jamQueue,
    currentTrackId,
    genesisProToken,
    genesisProUser,
    genesisProSyncing,
    setJamModalOpen,
    createJamRoom,
    joinJamRoom,
    leaveJamRoom,
    addCurrentTrackToJamQueue,
    setJamGuestCanControl,
    refreshGenesisProStatus,
    syncGenesisProWithYandex,
    startGenesisProCheckout,
    redeemGenesisProKey,
    logoutGenesisPro,
  } = useAppStore(
    useShallow((s) => ({
      jamModalOpen: s.jamModalOpen,
      jamStatus: s.jamStatus,
      jamError: s.jamError,
      jamRoomCode: s.jamRoomCode,
      jamRole: s.jamRole,
      jamMembers: s.jamMembers,
      jamGuestCanControl: s.jamGuestCanControl,
      jamQueue: s.jamQueue,
      currentTrackId: s.currentTrack.id,
      genesisProToken: s.genesisProToken,
      genesisProUser: s.genesisProUser,
      genesisProSyncing: s.genesisProSyncing,
      setJamModalOpen: s.setJamModalOpen,
      createJamRoom: s.createJamRoom,
      joinJamRoom: s.joinJamRoom,
      leaveJamRoom: s.leaveJamRoom,
      addCurrentTrackToJamQueue: s.addCurrentTrackToJamQueue,
      setJamGuestCanControl: s.setJamGuestCanControl,
      refreshGenesisProStatus: s.refreshGenesisProStatus,
      syncGenesisProWithYandex: s.syncGenesisProWithYandex,
      startGenesisProCheckout: s.startGenesisProCheckout,
      redeemGenesisProKey: s.redeemGenesisProKey,
      logoutGenesisPro: s.logoutGenesisPro,
    })),
  );

  const [joinCode, setJoinCode] = useState("");
  const [buyOpen, setBuyOpen] = useState(false);
  const [buyerEmail, setBuyerEmail] = useState("");
  const [awaitingPayment, setAwaitingPayment] = useState(false);
  const [promoOpen, setPromoOpen] = useState(false);
  const [promoKey, setPromoKey] = useState("");
  const [promoBusy, setPromoBusy] = useState(false);
  const [promoOk, setPromoOk] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!jamModalOpen) return;
    if (genesisProToken) {
      void refreshGenesisProStatus();
    } else {
      void syncGenesisProWithYandex();
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setJamModalOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    jamModalOpen,
    genesisProToken,
    refreshGenesisProStatus,
    syncGenesisProWithYandex,
    setJamModalOpen,
  ]);

  useEffect(() => {
    if (genesisProUser?.email && !buyerEmail) {
      setBuyerEmail(genesisProUser.email);
    }
  }, [genesisProUser?.email, buyerEmail]);

  if (!jamModalOpen) return null;

  const isConnected = jamStatus === "connected" || jamStatus === "reconnecting";
  const isProActive = Boolean(
    genesisProToken && genesisProUser && genesisProUser.proUntilMs > Date.now(),
  );

  const handleCopyCode = async () => {
    if (!jamRoomCode) return;
    try {
      await navigator.clipboard.writeText(jamRoomCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleRedeem = async () => {
    if (!promoKey.trim()) return;
    setPromoBusy(true);
    setPromoOk(false);
    const res = await redeemGenesisProKey(promoKey);
    setPromoBusy(false);
    if (res.ok) {
      setPromoKey("");
      setPromoOk(true);
      window.setTimeout(() => {
        setPromoOk(false);
        setPromoOpen(false);
      }, 1500);
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t("jam.title", { defaultValue: "Jam-комната" })}
      onClick={() => setJamModalOpen(false)}
      className="fixed inset-0 z-[120] flex items-end justify-center bg-black/75 backdrop-blur-md sm:items-center sm:p-5"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ paddingBottom: "max(1.25rem, env(safe-area-inset-bottom))" }}
        className="flex max-h-[90vh] w-full flex-col overflow-hidden rounded-t-3xl bg-bg/98 text-fg shadow-2xl ring-1 ring-border/60 sm:max-w-md sm:rounded-3xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-border/50 px-5 py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent">
              <UsersThree size={19} weight="duotone" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate font-display text-base font-bold text-fg">
                {t("jam.title", { defaultValue: "Jam-комната" })}
              </h2>
              <p className="truncate text-xs text-muted">
                {isConnected
                  ? t("jam.status_connected", {
                      count: jamMembers.length,
                      defaultValue: `В сети · ${jamMembers.length} уч.`,
                    })
                  : jamStatus === "connecting"
                    ? t("jam.status_connecting", { defaultValue: "Подключение..." })
                    : t("jam.subtitle", {
                        defaultValue: "Синхронное прослушивание с друзьями",
                      })}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setJamModalOpen(false)}
            aria-label={t("jam.close", { defaultValue: "Закрыть" })}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-2 text-muted transition-colors hover:bg-hover hover:text-fg"
          >
            <X size={16} weight="bold" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-4 overflow-y-auto p-5">
          {jamError && (
            <div className="rounded-xl bg-danger/15 px-3.5 py-2.5 text-xs font-semibold text-danger ring-1 ring-danger/30">
              {jamError}
            </div>
          )}

          {!isConnected ? (
            <>
              {/* Genesis Pro host card */}
              <div className="space-y-3 rounded-2xl bg-surface/80 p-4 ring-1 ring-border/50">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Crown
                      size={17}
                      weight="fill"
                      className={isProActive ? "text-amber-400" : "text-accent"}
                    />
                    <span className="text-sm font-bold text-fg">
                      {isProActive
                        ? t("jam.pro_active", {
                            date: formatProExpiry(genesisProUser!.proUntilMs),
                            defaultValue: `Genesis Pro · до ${formatProExpiry(genesisProUser!.proUntilMs)}`,
                          })
                        : t("jam.pro_required_title", {
                            defaultValue: "Создание комнаты — Genesis Pro",
                          })}
                    </span>
                  </div>
                  {genesisProToken && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void refreshGenesisProStatus()}
                        title={t("jam.pro_refresh", { defaultValue: "Обновить статус" })}
                        className="flex h-7 w-7 items-center justify-center rounded-full bg-bg/60 text-muted hover:text-fg"
                      >
                        <ArrowClockwise size={13} weight="bold" />
                      </button>
                      <button
                        type="button"
                        onClick={logoutGenesisPro}
                        title={t("jam.pro_logout", { defaultValue: "Выйти" })}
                        className="flex h-7 w-7 items-center justify-center rounded-full bg-bg/60 text-muted hover:text-danger"
                      >
                        <SignOut size={13} weight="bold" />
                      </button>
                    </div>
                  )}
                </div>

                {isProActive ? (
                  <button
                    type="button"
                    disabled={jamStatus === "connecting"}
                    onClick={() => void createJamRoom()}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-accent-fg transition-opacity hover:opacity-90 disabled:opacity-50"
                  >
                    {jamStatus === "connecting" ? (
                      <CircleNotch size={16} weight="bold" className="animate-spin" />
                    ) : (
                      <Plus size={16} weight="bold" />
                    )}
                    <span>{t("jam.create_room", { defaultValue: "Создать комнату" })}</span>
                  </button>
                ) : (
                  <div className="space-y-2.5">
                    <p className="text-xs leading-relaxed text-muted">
                      {t("jam.pro_desc", {
                        defaultValue:
                          "Подписка привязывается к твоему аккаунту Яндекс Музыки — друзья заходят в комнату по коду бесплатно.",
                      })}
                    </p>

                    {!buyOpen ? (
                      <button
                        type="button"
                        disabled={genesisProSyncing}
                        onClick={() => setBuyOpen(true)}
                        className="flex w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-xs font-bold text-accent-fg transition-opacity hover:opacity-90 disabled:opacity-60"
                      >
                        {genesisProSyncing ? (
                          <CircleNotch size={15} weight="bold" className="animate-spin" />
                        ) : (
                          <Crown size={15} weight="fill" />
                        )}
                        <span>
                          {genesisProSyncing
                            ? t("jam.pro_syncing", {
                                defaultValue: "Синхронизация с аккаунтом Яндекса...",
                              })
                            : t("jam.pro_buy_btn", {
                                defaultValue: "Оформить Genesis Pro (СБП / карта)",
                              })}
                        </span>
                      </button>
                    ) : (
                      <div className="space-y-2 rounded-xl bg-bg/50 p-3 ring-1 ring-border/40">
                        <label className="block text-[11px] font-semibold text-muted">
                          {t("jam.pro_email_label", {
                            defaultValue: "Email для чека (Lava.top)",
                          })}
                        </label>
                        <input
                          type="email"
                          value={buyerEmail}
                          onChange={(e) => setBuyerEmail(e.target.value)}
                          placeholder={t("jam.pro_email_placeholder", {
                            defaultValue: "you@example.com",
                          })}
                          className="w-full rounded-xl bg-bg/80 px-3 py-2 text-xs text-fg ring-1 ring-border/50 outline-none focus:ring-accent"
                        />
                        <button
                          type="button"
                          disabled={genesisProSyncing || !buyerEmail.includes("@")}
                          onClick={async () => {
                            const res = await startGenesisProCheckout(buyerEmail);
                            if (res.ok) setAwaitingPayment(true);
                          }}
                          className="flex w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2 text-xs font-bold text-accent-fg transition-opacity hover:opacity-90 disabled:opacity-50"
                        >
                          {genesisProSyncing && (
                            <CircleNotch size={14} weight="bold" className="animate-spin" />
                          )}
                          <span>
                            {t("jam.pro_pay_continue", {
                              defaultValue: "Перейти к оплате",
                            })}
                          </span>
                        </button>
                        {awaitingPayment && (
                          <button
                            type="button"
                            onClick={() => void refreshGenesisProStatus()}
                            className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-surface-2 px-3 py-2 text-xs font-semibold text-fg ring-1 ring-border/50 hover:bg-hover"
                          >
                            <ArrowClockwise size={13} weight="bold" />
                            <span>
                              {t("jam.pro_check_payment", {
                                defaultValue: "Я оплатил — проверить статус",
                              })}
                            </span>
                          </button>
                        )}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => setPromoOpen((v) => !v)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted transition-colors hover:text-fg"
                    >
                      <Key size={13} weight="bold" />
                      <span>
                        {t("jam.pro_have_key", {
                          defaultValue: "Есть промокод или ключ?",
                        })}
                      </span>
                    </button>

                    {promoOpen && (
                      <div className="flex gap-2 pt-0.5">
                        <input
                          type="text"
                          value={promoKey}
                          onChange={(e) => setPromoKey(e.target.value.toUpperCase())}
                          placeholder="GEN-XXXX-XXXX"
                          className="min-w-0 flex-1 rounded-xl bg-bg/70 px-3 py-2 font-mono text-xs font-bold uppercase text-fg ring-1 ring-border/50 outline-none focus:ring-accent"
                        />
                        <button
                          type="button"
                          disabled={promoBusy || promoKey.trim().length < 6}
                          onClick={() => void handleRedeem()}
                          className="shrink-0 rounded-xl bg-surface-2 px-3.5 py-2 text-xs font-bold text-fg ring-1 ring-border/50 hover:bg-hover disabled:opacity-45"
                        >
                          {promoOk ? (
                            <Check size={14} weight="bold" className="text-emerald-400" />
                          ) : promoBusy ? (
                            <CircleNotch size={14} weight="bold" className="animate-spin" />
                          ) : (
                            t("jam.pro_activate", { defaultValue: "Активировать" })
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2">
                <div className="h-px flex-1 bg-border/50" />
                <span className="text-[11px] font-semibold uppercase tracking-wider text-fg/45">
                  {t("jam.free_for_friends", { defaultValue: "Бесплатно для друзей" })}
                </span>
                <div className="h-px flex-1 bg-border/50" />
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={joinCode}
                  onChange={(e) => setJoinCode(normalizeJamRoomCode(e.target.value))}
                  placeholder={t("jam.code_placeholder", { defaultValue: "КОД КОМНАТЫ" })}
                  className="min-w-0 flex-1 rounded-xl bg-surface px-3.5 py-2.5 font-mono text-sm font-bold uppercase tracking-widest text-fg ring-1 ring-border/50 outline-none focus:ring-accent"
                />
                <button
                  type="button"
                  disabled={joinCode.length < 4 || jamStatus === "connecting"}
                  onClick={() => joinJamRoom(joinCode)}
                  className="shrink-0 rounded-xl bg-surface-2 px-4 py-2.5 text-sm font-bold text-fg ring-1 ring-border/50 transition-colors hover:bg-hover disabled:opacity-45"
                >
                  {t("jam.join", { defaultValue: "Войти" })}
                </button>
              </div>
            </>
          ) : (
            <>
              {/* Room code card */}
              <div className="flex items-center justify-between gap-3 rounded-2xl bg-accent/12 p-4 ring-1 ring-accent/30">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-accent">
                    {t("jam.room_code", { defaultValue: "Код комнаты" })}
                  </div>
                  <div className="mt-0.5 font-mono text-2xl font-black tracking-[0.18em] text-fg">
                    {jamRoomCode}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyCode()}
                  className="inline-flex items-center gap-1.5 rounded-full bg-bg/70 px-3.5 py-2 text-xs font-bold text-fg ring-1 ring-border/50 transition-colors hover:bg-hover"
                >
                  {copied ? (
                    <Check size={14} weight="bold" className="text-emerald-400" />
                  ) : (
                    <Copy size={14} weight="bold" />
                  )}
                  <span>
                    {copied
                      ? t("jam.copied", { defaultValue: "Скопировано" })
                      : t("jam.copy", { defaultValue: "Копировать" })}
                  </span>
                </button>
              </div>

              {/* Host permissions toggle */}
              {jamRole === "host" && (
                <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl bg-surface/75 px-4 py-3 ring-1 ring-border/40">
                  <span className="text-xs font-semibold text-fg">
                    {t("jam.guest_control", {
                      defaultValue: "Гости могут управлять плеером",
                    })}
                  </span>
                  <input
                    type="checkbox"
                    checked={jamGuestCanControl}
                    onChange={(e) => setJamGuestCanControl(e.target.checked)}
                    className="h-4 w-4 accent-accent"
                  />
                </label>
              )}

              {/* Members */}
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-muted">
                  {t("jam.members", { defaultValue: "Участники" })} ({jamMembers.length})
                </div>
                <div className="space-y-1.5">
                  {jamMembers.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between rounded-xl bg-surface/70 px-3.5 py-2 text-xs"
                    >
                      <span className="truncate font-semibold text-fg">{m.name}</span>
                      {m.role === "host" && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-accent/18 px-2 py-0.5 text-[10px] font-bold text-accent">
                          <Crown size={11} weight="fill" />
                          Host
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Shared queue */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-muted">
                    {t("jam.shared_queue", { defaultValue: "Общая очередь" })} ({jamQueue.length})
                  </span>
                  <button
                    type="button"
                    disabled={!currentTrackId || currentTrackId === "idle"}
                    onClick={addCurrentTrackToJamQueue}
                    className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2.5 py-1 text-[11px] font-semibold text-fg hover:bg-hover disabled:opacity-40"
                  >
                    <Plus size={12} weight="bold" />
                    <span>{t("jam.add_current", { defaultValue: "Добавить текущий" })}</span>
                  </button>
                </div>
                {jamQueue.length === 0 ? (
                  <div className="rounded-xl bg-surface/45 px-3.5 py-3 text-center text-xs text-muted">
                    {t("jam.queue_empty", { defaultValue: "Очередь пока пуста" })}
                  </div>
                ) : (
                  <div className="max-h-36 space-y-1.5 overflow-y-auto pr-1 [scrollbar-width:thin]">
                    {jamQueue.map((tr, i) => (
                      <div
                        key={`${tr.id}-${i}`}
                        className="flex items-center gap-2.5 rounded-xl bg-surface/65 px-3 py-2 text-xs"
                      >
                        <MusicNotes size={14} className="shrink-0 text-accent" />
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-semibold text-fg">{tr.title}</div>
                          <div className="truncate text-[11px] text-muted">{tr.artist}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={leaveJamRoom}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-danger/15 px-4 py-2.5 text-xs font-bold text-danger ring-1 ring-danger/30 transition-colors hover:bg-danger/22"
              >
                <SignOut size={15} weight="bold" />
                <span>{t("jam.leave", { defaultValue: "Покинуть комнату" })}</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
