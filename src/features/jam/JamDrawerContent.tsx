import { useEffect, useRef, useState } from "react";
import {
  ArrowClockwise,
  ArrowDown,
  ArrowUp,
  Broadcast,
  ChatCircle,
  Check,
  CircleNotch,
  Copy,
  Crown,
  GearSix,
  Globe,
  Key,
  LinkSimple,
  Lock,
  LockOpen,
  MusicNotes,
  PaperPlaneTilt,
  Play,
  Plus,
  Prohibit,
  Queue,
  Shuffle,
  SignOut,
  SkipForward,
  Trash,
  UserPlus,
  UsersThree,
  X,
} from "@phosphor-icons/react";
import { useShallow } from "zustand/react/shallow";
import { useAppStore } from "../../store/appStore";
import {
  JAM_QUICK_REACTIONS,
  buildJamInviteUrl,
  jamClient,
  type JamRoomMode,
  type JamRoomVisibility,
} from "../../utils/jamClient";

function formatProExpiry(ms: number): string {
  const d = new Date(ms);
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${dd}.${mm}.${d.getFullYear()}`;
}

const MODE_META: Record<JamRoomMode, { label: string; desc: string }> = {
  radio: { label: "Радио", desc: "Играет музыка хоста и DJ" },
  party: { label: "Вечеринка", desc: "Общая очередь для всех" },
  round_robin: { label: "По очереди", desc: "Треки чередуются по кругу" },
};

const VISIBILITY_META: Record<JamRoomVisibility, { label: string }> = {
  private: { label: "По коду" },
  friends: { label: "Друзья" },
  public: { label: "Публичная" },
};

export function JamDrawerContent({ onClose }: { onClose?: () => void }) {
  const {
    jamStatus,
    jamError,
    jamRoomCode,
    jamRole,
    jamHostGraceUntilMs,
    jamMembers,
    jamSettings,
    jamQueue,
    jamVoteSkipIds,
    jamChat,
    jamPublicRooms,
    jamPublicRoomsLoading,
    jamFriendCode,
    jamFriends,
    jamIncomingRequests,
    jamOutgoingRequests,
    jamFriendsLoading,
    jamPendingPinCode,
    currentTrackId,
    genesisProToken,
    genesisProUser,
    genesisProSyncing,
    createJamRoom,
    joinJamRoom,
    clearJamPendingPin,
    leaveJamRoom,
    closeJamRoom,
    addCurrentTrackToJamQueue,
    removeJamQueueItem,
    reorderJamQueueItem,
    playJamQueueItemNow,
    voteSkipJamTrack,
    sendJamChatMessage,
    sendJamReaction,
    updateJamRoomSettings,
    setJamMemberRole,
    kickJamMember,
    banJamMember,
    transferJamHost,
    loadPublicJamRooms,
    loadJamFriends,
    sendJamFriendRequest,
    respondJamFriendRequest,
    removeJamFriend,
    refreshGenesisProStatus,
    syncGenesisProWithYandex,
    startGenesisProCheckout,
    redeemGenesisProKey,
    logoutGenesisPro,
  } = useAppStore(
    useShallow((s) => ({
      jamStatus: s.jamStatus,
      jamError: s.jamError,
      jamRoomCode: s.jamRoomCode,
      jamRole: s.jamRole,
      jamHostGraceUntilMs: s.jamHostGraceUntilMs,
      jamMembers: s.jamMembers,
      jamSettings: s.jamSettings,
      jamQueue: s.jamQueue,
      jamVoteSkipIds: s.jamVoteSkipIds,
      jamChat: s.jamChat,
      jamPublicRooms: s.jamPublicRooms,
      jamPublicRoomsLoading: s.jamPublicRoomsLoading,
      jamFriendCode: s.jamFriendCode,
      jamFriends: s.jamFriends,
      jamIncomingRequests: s.jamIncomingRequests,
      jamOutgoingRequests: s.jamOutgoingRequests,
      jamFriendsLoading: s.jamFriendsLoading,
      jamPendingPinCode: s.jamPendingPinCode,
      currentTrackId: s.currentTrack.id,
      genesisProToken: s.genesisProToken,
      genesisProUser: s.genesisProUser,
      genesisProSyncing: s.genesisProSyncing,
      createJamRoom: s.createJamRoom,
      joinJamRoom: s.joinJamRoom,
      clearJamPendingPin: s.clearJamPendingPin,
      leaveJamRoom: s.leaveJamRoom,
      closeJamRoom: s.closeJamRoom,
      addCurrentTrackToJamQueue: s.addCurrentTrackToJamQueue,
      removeJamQueueItem: s.removeJamQueueItem,
      reorderJamQueueItem: s.reorderJamQueueItem,
      playJamQueueItemNow: s.playJamQueueItemNow,
      voteSkipJamTrack: s.voteSkipJamTrack,
      sendJamChatMessage: s.sendJamChatMessage,
      sendJamReaction: s.sendJamReaction,
      updateJamRoomSettings: s.updateJamRoomSettings,
      setJamMemberRole: s.setJamMemberRole,
      kickJamMember: s.kickJamMember,
      banJamMember: s.banJamMember,
      transferJamHost: s.transferJamHost,
      loadPublicJamRooms: s.loadPublicJamRooms,
      loadJamFriends: s.loadJamFriends,
      sendJamFriendRequest: s.sendJamFriendRequest,
      respondJamFriendRequest: s.respondJamFriendRequest,
      removeJamFriend: s.removeJamFriend,
      refreshGenesisProStatus: s.refreshGenesisProStatus,
      syncGenesisProWithYandex: s.syncGenesisProWithYandex,
      startGenesisProCheckout: s.startGenesisProCheckout,
      redeemGenesisProKey: s.redeemGenesisProKey,
      logoutGenesisPro: s.logoutGenesisPro,
    })),
  );

  // Disconnected state UI
  const [idleTab, setIdleTab] = useState<"rooms" | "friends">("rooms");
  const [joinInput, setJoinInput] = useState("");
  const [pinInput, setPinInput] = useState("");
  const [createExpanded, setCreateExpanded] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newMode, setNewMode] = useState<JamRoomMode>("party");
  const [newVisibility, setNewVisibility] = useState<JamRoomVisibility>("friends");
  const [newPin, setNewPin] = useState("");
  const [newMaxMembers, setNewMaxMembers] = useState(20);
  const [buyOpen, setBuyOpen] = useState(false);
  const [buyerEmail, setBuyerEmail] = useState("");
  const [awaitingPayment, setAwaitingPayment] = useState(false);
  const [promoOpen, setPromoOpen] = useState(false);
  const [promoKey, setPromoKey] = useState("");
  const [promoBusy, setPromoBusy] = useState(false);
  const [promoOk, setPromoOk] = useState(false);

  // Friends UI
  const [friendQuery, setFriendQuery] = useState("");
  const [friendMsg, setFriendMsg] = useState<string | null>(null);
  const [copiedFriendCode, setCopiedFriendCode] = useState(false);

  // Connected UI
  const [activeTab, setActiveTab] = useState<"queue" | "chat" | "members" | "settings">("queue");
  const [chatInput, setChatInput] = useState("");
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [graceSecLeft, setGraceSecLeft] = useState(0);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Settings draft
  const [editTitle, setEditTitle] = useState("");
  const [editPin, setEditPin] = useState("");

  useEffect(() => {
    if (genesisProToken) {
      void refreshGenesisProStatus();
    } else {
      void syncGenesisProWithYandex();
    }
    void loadPublicJamRooms();
    void loadJamFriends();
  }, [
    genesisProToken,
    refreshGenesisProStatus,
    syncGenesisProWithYandex,
    loadPublicJamRooms,
    loadJamFriends,
  ]);

  useEffect(() => {
    if (genesisProUser?.email && !buyerEmail) {
      setBuyerEmail(genesisProUser.email);
    }
  }, [genesisProUser?.email, buyerEmail]);

  useEffect(() => {
    if (jamSettings?.title) {
      setEditTitle(jamSettings.title);
    }
  }, [jamSettings?.title]);

  useEffect(() => {
    if (!jamHostGraceUntilMs) {
      setGraceSecLeft(0);
      return;
    }
    const tick = () => {
      setGraceSecLeft(Math.max(0, Math.ceil((jamHostGraceUntilMs - Date.now()) / 1000)));
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [jamHostGraceUntilMs]);

  useEffect(() => {
    if (activeTab === "chat") {
      chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [jamChat.length, activeTab]);

  const isConnected = jamStatus === "connected" || jamStatus === "reconnecting";
  const isProActive = Boolean(
    genesisProToken && genesisProUser && genesisProUser.proUntilMs > Date.now(),
  );
  const myClientId = jamClient.getClientId();
  const isHost = jamRole === "host";
  const isDj = jamRole === "dj";
  const isStaff = isHost || isDj;
  const mode: JamRoomMode = jamSettings?.mode ?? "party";
  const canAddQueue = isStaff || (mode !== "radio" && (jamSettings?.guestCanAddQueue ?? true));
  const hasVotedSkip = Boolean(myClientId && jamVoteSkipIds.includes(myClientId));
  const skipNeeded = Math.floor(Math.max(1, jamMembers.length) / 2) + 1;
  const friendUserIds = new Set(jamFriends.map((f) => f.userId));
  const onlineFriendsWithRooms = jamFriends.filter((f) => f.activeRoom);

  const handleCopy = async (text: string, which: "code" | "link" | "friend") => {
    try {
      await navigator.clipboard.writeText(text);
      if (which === "code") {
        setCopiedCode(true);
        window.setTimeout(() => setCopiedCode(false), 1600);
      } else if (which === "link") {
        setCopiedLink(true);
        window.setTimeout(() => setCopiedLink(false), 1600);
      } else {
        setCopiedFriendCode(true);
        window.setTimeout(() => setCopiedFriendCode(false), 1600);
      }
    } catch {
      // ignore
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

  const handleAddFriend = async (query: string) => {
    if (!query.trim()) return;
    setFriendMsg(null);
    const res = await sendJamFriendRequest({ query: query.trim() });
    if (res.ok) {
      setFriendQuery("");
      setFriendMsg(res.status === "accepted" ? "Добавлен в друзья!" : "Заявка отправлена");
    } else {
      setFriendMsg(res.error || "Ошибка");
    }
  };

  const handleChatSend = () => {
    if (!chatInput.trim()) return;
    sendJamChatMessage(chatInput);
    setChatInput("");
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-border/50 pb-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent">
            <UsersThree size={17} weight="duotone" />
          </div>
          <div className="min-w-0">
            <div className="truncate font-display text-sm font-bold text-fg">
              {isConnected ? jamSettings?.title || `Jam · ${jamRoomCode}` : "Jam-комнаты"}
            </div>
            <div className="flex items-center gap-1.5 truncate text-[11px] text-muted">
              {isConnected ? (
                <>
                  <span
                    className={`inline-block h-1.5 w-1.5 rounded-full ${
                      jamStatus === "connected" ? "bg-emerald-400" : "bg-amber-400 animate-pulse"
                    }`}
                  />
                  <span>
                    {MODE_META[mode].label} · {jamMembers.length}/{jamSettings?.maxMembers ?? 20}
                  </span>
                </>
              ) : jamStatus === "connecting" ? (
                "Подключение..."
              ) : (
                "Совместное прослушивание"
              )}
            </div>
          </div>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface-2 text-muted hover:bg-hover hover:text-fg"
          >
            <X size={14} weight="bold" />
          </button>
        )}
      </div>

      {/* Error banner */}
      {jamError && (
        <div className="mt-3 rounded-xl bg-danger/15 px-3 py-2 text-xs font-semibold text-danger ring-1 ring-danger/30">
          {jamError}
        </div>
      )}

      {/* PIN prompt if required */}
      {jamPendingPinCode && (
        <div className="mt-3 space-y-2 rounded-2xl bg-surface/90 p-3 ring-1 ring-accent/40">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-fg">
              PIN-код для {jamPendingPinCode}
            </span>
            <button
              type="button"
              onClick={clearJamPendingPin}
              className="text-muted hover:text-fg"
            >
              <X size={13} weight="bold" />
            </button>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value.slice(0, 8))}
              placeholder="Введите PIN"
              className="min-w-0 flex-1 rounded-xl bg-bg/80 px-3 py-1.5 font-mono text-xs text-fg ring-1 ring-border/50 outline-none focus:ring-accent"
            />
            <button
              type="button"
              disabled={!pinInput.trim()}
              onClick={() => joinJamRoom(jamPendingPinCode, pinInput.trim())}
              className="rounded-xl bg-accent px-3 py-1.5 text-xs font-bold text-accent-fg disabled:opacity-45"
            >
              Войти
            </button>
          </div>
        </div>
      )}

      {/* Host grace banner */}
      {isConnected && graceSecLeft > 0 && (
        <div className="mt-3 rounded-xl bg-amber-500/15 px-3 py-2 text-[11px] font-semibold text-amber-300 ring-1 ring-amber-400/30">
          Хост переподключается… передача прав через {graceSecLeft} с
        </div>
      )}

      {/* Body */}
      <div className="mt-3 flex min-h-0 flex-1 flex-col overflow-hidden">
        {!isConnected ? (
          <>
            {/* Disconnected tabs */}
            <div className="mb-3 grid grid-cols-2 gap-1 rounded-xl bg-surface/80 p-1 ring-1 ring-border/40">
              <button
                type="button"
                onClick={() => setIdleTab("rooms")}
                className={`rounded-lg py-1.5 text-xs font-bold transition-colors ${
                  idleTab === "rooms" ? "bg-accent text-accent-fg" : "text-muted hover:text-fg"
                }`}
              >
                Комнаты
              </button>
              <button
                type="button"
                onClick={() => {
                  setIdleTab("friends");
                  void loadJamFriends();
                }}
                className={`flex items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-bold transition-colors ${
                  idleTab === "friends" ? "bg-accent text-accent-fg" : "text-muted hover:text-fg"
                }`}
              >
                <span>Друзья</span>
                {jamIncomingRequests.length > 0 && (
                  <span className="rounded-full bg-danger px-1.5 text-[10px] font-black text-white">
                    {jamIncomingRequests.length}
                  </span>
                )}
              </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto pr-0.5 [scrollbar-width:thin]">
              {idleTab === "rooms" ? (
                <>
                  {/* Join by code or invite link */}
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={joinInput}
                      onChange={(e) => setJoinInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && joinInput.trim()) {
                          joinJamRoom(joinInput);
                        }
                      }}
                      placeholder="Код или ссылка-приглашение"
                      className="min-w-0 flex-1 rounded-xl bg-surface px-3 py-2 text-xs font-semibold text-fg ring-1 ring-border/50 outline-none focus:ring-accent"
                    />
                    <button
                      type="button"
                      disabled={joinInput.trim().length < 4 || jamStatus === "connecting"}
                      onClick={() => joinJamRoom(joinInput)}
                      className="shrink-0 rounded-xl bg-surface-2 px-3.5 py-2 text-xs font-bold text-fg ring-1 ring-border/50 hover:bg-hover disabled:opacity-45"
                    >
                      Войти
                    </button>
                  </div>

                  {/* Create room card (Pro) */}
                  <div className="space-y-2.5 rounded-2xl bg-surface/80 p-3.5 ring-1 ring-border/50">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <Crown
                          size={15}
                          weight="fill"
                          className={isProActive ? "text-amber-400" : "text-accent"}
                        />
                        <span className="truncate text-xs font-bold text-fg">
                          {isProActive
                            ? `Genesis Pro · до ${formatProExpiry(genesisProUser!.proUntilMs)}`
                            : "Создать комнату — Genesis Pro"}
                        </span>
                      </div>
                      {genesisProToken && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void refreshGenesisProStatus()}
                            title="Обновить статус"
                            className="flex h-6 w-6 items-center justify-center rounded-full bg-bg/60 text-muted hover:text-fg"
                          >
                            <ArrowClockwise size={12} weight="bold" />
                          </button>
                          <button
                            type="button"
                            onClick={logoutGenesisPro}
                            title="Выйти"
                            className="flex h-6 w-6 items-center justify-center rounded-full bg-bg/60 text-muted hover:text-danger"
                          >
                            <SignOut size={12} weight="bold" />
                          </button>
                        </div>
                      )}
                    </div>

                    {isProActive ? (
                      <>
                        {createExpanded && (
                          <div className="space-y-2.5 border-t border-border/40 pt-2.5">
                            <input
                              type="text"
                              value={newTitle}
                              onChange={(e) => setNewTitle(e.target.value.slice(0, 60))}
                              placeholder="Название комнаты (необязательно)"
                              className="w-full rounded-xl bg-bg/70 px-3 py-1.5 text-xs text-fg ring-1 ring-border/40 outline-none focus:ring-accent"
                            />
                            <div className="grid grid-cols-3 gap-1">
                              {(["radio", "party", "round_robin"] as JamRoomMode[]).map((m) => (
                                <button
                                  key={m}
                                  type="button"
                                  onClick={() => setNewMode(m)}
                                  className={`rounded-lg px-2 py-1.5 text-[11px] font-bold transition-colors ${
                                    newMode === m
                                      ? "bg-accent text-accent-fg"
                                      : "bg-bg/60 text-muted hover:text-fg"
                                  }`}
                                >
                                  {MODE_META[m].label}
                                </button>
                              ))}
                            </div>
                            <p className="text-[10px] text-muted">{MODE_META[newMode].desc}</p>
                            <div className="grid grid-cols-3 gap-1">
                              {(["private", "friends", "public"] as JamRoomVisibility[]).map(
                                (v) => (
                                  <button
                                    key={v}
                                    type="button"
                                    onClick={() => setNewVisibility(v)}
                                    className={`rounded-lg px-2 py-1.5 text-[11px] font-bold transition-colors ${
                                      newVisibility === v
                                        ? "bg-surface-2 text-fg ring-1 ring-accent/60"
                                        : "bg-bg/60 text-muted hover:text-fg"
                                    }`}
                                  >
                                    {VISIBILITY_META[v].label}
                                  </button>
                                ),
                              )}
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                              <input
                                type="text"
                                value={newPin}
                                onChange={(e) => setNewPin(e.target.value.slice(0, 8))}
                                placeholder="PIN (необяз.)"
                                className="rounded-xl bg-bg/70 px-2.5 py-1.5 font-mono text-xs text-fg ring-1 ring-border/40 outline-none focus:ring-accent"
                              />
                              <input
                                type="number"
                                min={2}
                                max={50}
                                value={newMaxMembers}
                                onChange={(e) =>
                                  setNewMaxMembers(
                                    Math.max(2, Math.min(50, Number(e.target.value) || 20)),
                                  )
                                }
                                placeholder="Лимит"
                                className="rounded-xl bg-bg/70 px-2.5 py-1.5 text-xs text-fg ring-1 ring-border/40 outline-none focus:ring-accent"
                              />
                            </div>
                          </div>
                        )}
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={jamStatus === "connecting"}
                            onClick={() =>
                              void createJamRoom({
                                title: newTitle.trim() || undefined,
                                mode: newMode,
                                visibility: newVisibility,
                                pin: newPin.trim() || null,
                                maxMembers: newMaxMembers,
                              })
                            }
                            className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-accent px-3 py-2 text-xs font-bold text-accent-fg hover:opacity-90 disabled:opacity-50"
                          >
                            {jamStatus === "connecting" ? (
                              <CircleNotch size={14} weight="bold" className="animate-spin" />
                            ) : (
                              <Plus size={14} weight="bold" />
                            )}
                            <span>Создать</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setCreateExpanded((v) => !v)}
                            title="Параметры комнаты"
                            className={`flex h-8 w-8 items-center justify-center rounded-xl ring-1 ring-border/50 ${
                              createExpanded
                                ? "bg-surface-2 text-accent"
                                : "bg-bg/60 text-muted hover:text-fg"
                            }`}
                          >
                            <GearSix size={15} weight="bold" />
                          </button>
                        </div>
                      </>
                    ) : (
                      <div className="space-y-2">
                        <p className="text-[11px] leading-relaxed text-muted">
                          Друзья заходят в любые комнаты бесплатно. Подписка нужна только для
                          создания комнаты.
                        </p>
                        {!buyOpen ? (
                          <button
                            type="button"
                            disabled={genesisProSyncing}
                            onClick={() => setBuyOpen(true)}
                            className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-accent px-3 py-2 text-xs font-bold text-accent-fg hover:opacity-90 disabled:opacity-60"
                          >
                            {genesisProSyncing ? (
                              <CircleNotch size={14} weight="bold" className="animate-spin" />
                            ) : (
                              <Crown size={14} weight="fill" />
                            )}
                            <span>Оформить Genesis Pro</span>
                          </button>
                        ) : (
                          <div className="space-y-2 rounded-xl bg-bg/50 p-2.5 ring-1 ring-border/40">
                            <input
                              type="email"
                              value={buyerEmail}
                              onChange={(e) => setBuyerEmail(e.target.value)}
                              placeholder="Email для чека (Lava.top)"
                              className="w-full rounded-lg bg-bg/80 px-2.5 py-1.5 text-xs text-fg ring-1 ring-border/50 outline-none focus:ring-accent"
                            />
                            <button
                              type="button"
                              disabled={genesisProSyncing || !buyerEmail.includes("@")}
                              onClick={async () => {
                                const res = await startGenesisProCheckout(buyerEmail);
                                if (res.ok) setAwaitingPayment(true);
                              }}
                              className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-bold text-accent-fg disabled:opacity-50"
                            >
                              Перейти к оплате
                            </button>
                            {awaitingPayment && (
                              <button
                                type="button"
                                onClick={() => void refreshGenesisProStatus()}
                                className="flex w-full items-center justify-center gap-1 rounded-lg bg-surface-2 px-3 py-1.5 text-[11px] font-semibold text-fg"
                              >
                                <ArrowClockwise size={12} weight="bold" />
                                <span>Проверить оплату</span>
                              </button>
                            )}
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => setPromoOpen((v) => !v)}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted hover:text-fg"
                        >
                          <Key size={12} weight="bold" />
                          <span>Есть промокод?</span>
                        </button>
                        {promoOpen && (
                          <div className="flex gap-1.5">
                            <input
                              type="text"
                              value={promoKey}
                              onChange={(e) => setPromoKey(e.target.value.toUpperCase())}
                              placeholder="GEN-XXXX-XXXX"
                              className="min-w-0 flex-1 rounded-lg bg-bg/70 px-2.5 py-1.5 font-mono text-[11px] uppercase text-fg ring-1 ring-border/50 outline-none"
                            />
                            <button
                              type="button"
                              disabled={promoBusy || promoKey.trim().length < 6}
                              onClick={() => void handleRedeem()}
                              className="rounded-lg bg-surface-2 px-3 py-1.5 text-[11px] font-bold text-fg ring-1 ring-border/50 disabled:opacity-45"
                            >
                              {promoOk ? (
                                <Check size={13} weight="bold" className="text-emerald-400" />
                              ) : promoBusy ? (
                                <CircleNotch size={13} className="animate-spin" />
                              ) : (
                                "ОК"
                              )}
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Friends' active rooms */}
                  {onlineFriendsWithRooms.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-muted">
                        Комнаты друзей
                      </div>
                      {onlineFriendsWithRooms.map((f) => {
                        const r = f.activeRoom!;
                        return (
                          <button
                            key={r.roomCode}
                            type="button"
                            onClick={() => joinJamRoom(r.roomCode)}
                            className="flex w-full items-center gap-2.5 rounded-xl bg-accent/10 p-2.5 text-left ring-1 ring-accent/25 hover:bg-accent/18"
                          >
                            <Broadcast size={16} weight="duotone" className="shrink-0 text-accent" />
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-xs font-bold text-fg">{r.title}</div>
                              <div className="truncate text-[10px] text-muted">
                                {f.displayName} · {MODE_META[r.mode].label} · {r.memberCount}/
                                {r.maxMembers}
                              </div>
                            </div>
                            {r.hasPin && <Lock size={12} className="shrink-0 text-muted" />}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Public rooms directory */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-muted">
                        <Globe size={12} weight="bold" />
                        Открытые комнаты
                      </span>
                      <button
                        type="button"
                        onClick={() => void loadPublicJamRooms()}
                        className="text-muted hover:text-fg"
                        title="Обновить список"
                      >
                        <ArrowClockwise
                          size={12}
                          weight="bold"
                          className={jamPublicRoomsLoading ? "animate-spin" : ""}
                        />
                      </button>
                    </div>
                    {jamPublicRooms.length === 0 ? (
                      <div className="rounded-xl bg-surface/50 px-3 py-3 text-center text-[11px] text-muted">
                        Сейчас нет открытых комнат
                      </div>
                    ) : (
                      jamPublicRooms.map((r) => (
                        <button
                          key={r.roomCode}
                          type="button"
                          onClick={() => joinJamRoom(r.roomCode)}
                          className="flex w-full items-center gap-2.5 rounded-xl bg-surface/75 p-2.5 text-left ring-1 ring-border/40 hover:bg-hover"
                        >
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-surface-2">
                            {r.currentTrack?.coverUrl ? (
                              <img
                                src={r.currentTrack.coverUrl}
                                alt=""
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <MusicNotes size={14} className="text-accent" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-xs font-bold text-fg">{r.title}</div>
                            <div className="truncate text-[10px] text-muted">
                              {r.currentTrack
                                ? `${r.currentTrack.title} — ${r.currentTrack.artist}`
                                : `${r.hostName} · ${MODE_META[r.mode].label}`}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1 text-[10px] font-bold text-muted">
                            {r.hasPin && <Lock size={11} />}
                            <span>
                              {r.memberCount}/{r.maxMembers}
                            </span>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </>
              ) : (
                /* Friends tab */
                <div className="space-y-3">
                  {jamFriendCode && (
                    <div className="flex items-center justify-between rounded-xl bg-accent/10 px-3 py-2 ring-1 ring-accent/25">
                      <div>
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-accent">
                          Твой код друга
                        </div>
                        <div className="font-mono text-xs font-black tracking-wider text-fg">
                          {jamFriendCode}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleCopy(jamFriendCode, "friend")}
                        className="inline-flex items-center gap-1 rounded-full bg-bg/70 px-2.5 py-1 text-[11px] font-bold text-fg"
                      >
                        {copiedFriendCode ? (
                          <Check size={12} className="text-emerald-400" />
                        ) : (
                          <Copy size={12} />
                        )}
                        <span>{copiedFriendCode ? "Ок" : "Копия"}</span>
                      </button>
                    </div>
                  )}

                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={friendQuery}
                      onChange={(e) => setFriendQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") void handleAddFriend(friendQuery);
                      }}
                      placeholder="Код GEN-XXXXXX или ник"
                      className="min-w-0 flex-1 rounded-xl bg-surface px-3 py-2 text-xs text-fg ring-1 ring-border/50 outline-none focus:ring-accent"
                    />
                    <button
                      type="button"
                      disabled={!friendQuery.trim()}
                      onClick={() => void handleAddFriend(friendQuery)}
                      className="shrink-0 rounded-xl bg-accent px-3 py-2 text-xs font-bold text-accent-fg disabled:opacity-45"
                    >
                      <UserPlus size={14} weight="bold" />
                    </button>
                  </div>
                  {friendMsg && (
                    <div className="text-[11px] font-semibold text-accent">{friendMsg}</div>
                  )}

                  {jamIncomingRequests.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-muted">
                        Входящие заявки
                      </div>
                      {jamIncomingRequests.map((req) => (
                        <div
                          key={req.userId}
                          className="flex items-center justify-between gap-2 rounded-xl bg-surface/80 px-3 py-2 text-xs"
                        >
                          <span className="truncate font-semibold text-fg">{req.displayName}</span>
                          <div className="flex gap-1">
                            <button
                              type="button"
                              onClick={() => void respondJamFriendRequest(req.userId, "accept")}
                              className="rounded-lg bg-emerald-500/20 px-2 py-1 text-[10px] font-bold text-emerald-300"
                            >
                              Принять
                            </button>
                            <button
                              type="button"
                              onClick={() => void respondJamFriendRequest(req.userId, "decline")}
                              className="rounded-lg bg-surface-2 px-2 py-1 text-[10px] font-bold text-muted"
                            >
                              <X size={11} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-muted">
                        Друзья ({jamFriends.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => void loadJamFriends()}
                        className="text-muted hover:text-fg"
                      >
                        <ArrowClockwise
                          size={12}
                          className={jamFriendsLoading ? "animate-spin" : ""}
                        />
                      </button>
                    </div>
                    {jamFriends.length === 0 ? (
                      <div className="rounded-xl bg-surface/50 px-3 py-3 text-center text-[11px] text-muted">
                        Список друзей пока пуст
                      </div>
                    ) : (
                      jamFriends.map((f) => (
                        <div
                          key={f.userId}
                          className="flex items-center justify-between gap-2 rounded-xl bg-surface/75 px-3 py-2 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="truncate font-semibold text-fg">{f.displayName}</div>
                            {f.activeRoom ? (
                              <div className="truncate text-[10px] text-emerald-400">
                                В комнате: {f.activeRoom.title}
                              </div>
                            ) : (
                              <div className="truncate text-[10px] text-muted">
                                {f.friendCode || "Не в сети"}
                              </div>
                            )}
                          </div>
                          <div className="flex items-center gap-1">
                            {f.activeRoom && (
                              <button
                                type="button"
                                onClick={() => joinJamRoom(f.activeRoom!.roomCode)}
                                className="rounded-lg bg-accent px-2 py-1 text-[10px] font-bold text-accent-fg"
                              >
                                Войти
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void removeJamFriend(f.userId)}
                              title="Удалить из друзей"
                              className="rounded-lg p-1 text-muted hover:text-danger"
                            >
                              <Trash size={12} />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  {jamOutgoingRequests.length > 0 && (
                    <div className="space-y-1">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-muted">
                        Исходящие ({jamOutgoingRequests.length})
                      </div>
                      {jamOutgoingRequests.map((req) => (
                        <div
                          key={req.userId}
                          className="truncate rounded-xl bg-surface/50 px-3 py-1.5 text-[11px] text-muted"
                        >
                          {req.displayName} · ожидает
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </>
        ) : (
          /* CONNECTED VIEW */
          <>
            {/* Room code + invite actions */}
            <div className="mb-2.5 flex items-center justify-between gap-2 rounded-2xl bg-accent/12 px-3.5 py-2.5 ring-1 ring-accent/30">
              <div className="min-w-0">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-accent">
                  Код комнаты
                </div>
                <div className="font-mono text-lg font-black tracking-[0.14em] text-fg">
                  {jamRoomCode}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => jamRoomCode && void handleCopy(jamRoomCode, "code")}
                  title="Скопировать код"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-bg/70 text-fg ring-1 ring-border/50 hover:bg-hover"
                >
                  {copiedCode ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    jamRoomCode && void handleCopy(buildJamInviteUrl(jamRoomCode), "link")
                  }
                  title="Скопировать ссылку-приглашение"
                  className="inline-flex h-8 items-center gap-1 rounded-full bg-bg/70 px-2.5 text-[11px] font-bold text-fg ring-1 ring-border/50 hover:bg-hover"
                >
                  {copiedLink ? (
                    <Check size={12} className="text-emerald-400" />
                  ) : (
                    <LinkSimple size={12} weight="bold" />
                  )}
                  <span>{copiedLink ? "Ок" : "Ссылка"}</span>
                </button>
              </div>
            </div>

            {/* Connected tabs */}
            <div
              className={`mb-2.5 grid gap-1 rounded-xl bg-surface/80 p-1 ring-1 ring-border/40 ${
                isHost ? "grid-cols-4" : "grid-cols-3"
              }`}
            >
              <button
                type="button"
                onClick={() => setActiveTab("queue")}
                title="Очередь"
                className={`flex items-center justify-center rounded-lg py-1.5 text-[11px] font-bold ${
                  activeTab === "queue" ? "bg-accent text-accent-fg" : "text-muted hover:text-fg"
                }`}
              >
                <Queue size={14} weight="bold" />
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("chat")}
                title="Чат"
                className={`flex items-center justify-center rounded-lg py-1.5 text-[11px] font-bold ${
                  activeTab === "chat" ? "bg-accent text-accent-fg" : "text-muted hover:text-fg"
                }`}
              >
                <ChatCircle size={14} weight="bold" />
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("members")}
                title="Участники"
                className={`flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-bold ${
                  activeTab === "members" ? "bg-accent text-accent-fg" : "text-muted hover:text-fg"
                }`}
              >
                <UsersThree size={14} weight="bold" />
                <span>{jamMembers.length}</span>
              </button>
              {isHost && (
                <button
                  type="button"
                  onClick={() => setActiveTab("settings")}
                  title="Настройки"
                  className={`flex items-center justify-center rounded-lg py-1.5 text-[11px] font-bold ${
                    activeTab === "settings"
                      ? "bg-accent text-accent-fg"
                      : "text-muted hover:text-fg"
                  }`}
                >
                  <GearSix size={14} weight="bold" />
                </button>
              )}
            </div>

            {/* Active tab content */}
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              {activeTab === "queue" && (
                <div className="flex min-h-0 flex-1 flex-col gap-2">
                  <div className="flex items-center gap-1.5">
                    {canAddQueue && (
                      <button
                        type="button"
                        disabled={!currentTrackId || currentTrackId === "idle"}
                        onClick={addCurrentTrackToJamQueue}
                        className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-surface-2 px-2.5 py-1.5 text-[11px] font-bold text-fg ring-1 ring-border/40 hover:bg-hover disabled:opacity-40"
                      >
                        <Plus size={12} weight="bold" />
                        <span>Текущий трек</span>
                      </button>
                    )}
                    {(jamSettings?.allowVoteSkip ?? true) && (
                      <button
                        type="button"
                        onClick={voteSkipJamTrack}
                        className={`flex items-center justify-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-bold ring-1 ${
                          hasVotedSkip
                            ? "bg-accent/20 text-accent ring-accent/40"
                            : "bg-surface-2 text-fg ring-border/40 hover:bg-hover"
                        }`}
                      >
                        <SkipForward size={12} weight="fill" />
                        <span>
                          Скип {jamVoteSkipIds.length}/{skipNeeded}
                        </span>
                      </button>
                    )}
                  </div>

                  {mode === "round_robin" && (
                    <div className="flex items-center gap-1.5 rounded-lg bg-accent/10 px-2.5 py-1 text-[10px] font-semibold text-accent">
                      <Shuffle size={12} weight="bold" />
                      <span>Очередь чередуется по участникам автоматически</span>
                    </div>
                  )}

                  <div className="flex-1 space-y-1.5 overflow-y-auto pr-0.5 [scrollbar-width:thin]">
                    {jamQueue.length === 0 ? (
                      <div className="rounded-xl bg-surface/45 px-3 py-5 text-center text-[11px] text-muted">
                        Очередь Jam пуста. Добавь треки из любого списка через меню «•••»
                      </div>
                    ) : (
                      jamQueue.map((item, i) => {
                        const canRemove = isStaff || item.addedById === myClientId;
                        return (
                          <div
                            key={item.uid}
                            className="flex items-center gap-2 rounded-xl bg-surface/70 px-2.5 py-2 text-xs"
                          >
                            <MusicNotes size={13} className="shrink-0 text-accent" />
                            <div className="min-w-0 flex-1">
                              <div className="truncate font-semibold text-fg">
                                {item.track.title}
                              </div>
                              <div className="truncate text-[10px] text-muted">
                                {item.track.artist}
                                {item.addedByName ? ` · ${item.addedByName}` : ""}
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-0.5">
                              {isStaff && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => playJamQueueItemNow(item.uid)}
                                    title="Включить сейчас"
                                    className="rounded p-1 text-muted hover:text-accent"
                                  >
                                    <Play size={12} weight="fill" />
                                  </button>
                                  {i > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => reorderJamQueueItem(item.uid, i - 1)}
                                      className="rounded p-1 text-muted hover:text-fg"
                                    >
                                      <ArrowUp size={11} weight="bold" />
                                    </button>
                                  )}
                                  {i < jamQueue.length - 1 && (
                                    <button
                                      type="button"
                                      onClick={() => reorderJamQueueItem(item.uid, i + 1)}
                                      className="rounded p-1 text-muted hover:text-fg"
                                    >
                                      <ArrowDown size={11} weight="bold" />
                                    </button>
                                  )}
                                </>
                              )}
                              {canRemove && (
                                <button
                                  type="button"
                                  onClick={() => removeJamQueueItem(item.uid)}
                                  title="Убрать"
                                  className="rounded p-1 text-muted hover:text-danger"
                                >
                                  <Trash size={12} />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              {activeTab === "chat" && (
                <div className="flex min-h-0 flex-1 flex-col gap-2">
                  <div className="flex-1 space-y-1.5 overflow-y-auto pr-0.5 [scrollbar-width:thin]">
                    {jamChat.length === 0 ? (
                      <div className="py-6 text-center text-[11px] text-muted">
                        Напиши первое сообщение комнате
                      </div>
                    ) : (
                      jamChat.map((m) => (
                        <div key={m.id} className="rounded-xl bg-surface/75 px-3 py-1.5 text-xs">
                          <div className="text-[10px] font-bold text-accent">{m.senderName}</div>
                          <div className="break-words text-fg">{m.text}</div>
                        </div>
                      ))
                    )}
                    <div ref={chatEndRef} />
                  </div>

                  {(jamSettings?.allowReactions ?? true) && (
                    <div className="flex items-center justify-between gap-1 rounded-xl bg-surface/60 px-2 py-1">
                      {JAM_QUICK_REACTIONS.map((emoji) => (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => sendJamReaction(emoji)}
                          className="rounded-lg px-1.5 py-0.5 text-base transition-transform hover:scale-125 active:scale-95"
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                  )}

                  {(jamSettings?.allowChat ?? true) ? (
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={chatInput}
                        onChange={(e) => setChatInput(e.target.value.slice(0, 300))}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") handleChatSend();
                        }}
                        placeholder="Сообщение..."
                        className="min-w-0 flex-1 rounded-xl bg-surface px-3 py-2 text-xs text-fg ring-1 ring-border/50 outline-none focus:ring-accent"
                      />
                      <button
                        type="button"
                        disabled={!chatInput.trim()}
                        onClick={handleChatSend}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-fg disabled:opacity-40"
                      >
                        <PaperPlaneTilt size={14} weight="fill" />
                      </button>
                    </div>
                  ) : (
                    <div className="rounded-xl bg-surface/40 px-3 py-2 text-center text-[11px] text-muted">
                      Чат отключён хостом
                    </div>
                  )}
                </div>
              )}

              {activeTab === "members" && (
                <div className="flex-1 space-y-1.5 overflow-y-auto pr-0.5 [scrollbar-width:thin]">
                  {jamMembers.map((m) => {
                    const isSelf = m.id === myClientId;
                    const canAddAsFriend =
                      !isSelf && Boolean(m.userId) && !friendUserIds.has(m.userId!);
                    return (
                      <div
                        key={m.id}
                        className="space-y-1.5 rounded-xl bg-surface/75 px-3 py-2 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-semibold text-fg">
                            {m.name}
                            {isSelf ? " (ты)" : ""}
                          </span>
                          <div className="flex shrink-0 items-center gap-1">
                            {m.role === "host" && (
                              <span className="inline-flex items-center gap-0.5 rounded-full bg-accent/20 px-2 py-0.5 text-[10px] font-bold text-accent">
                                <Crown size={10} weight="fill" />
                                Host
                              </span>
                            )}
                            {m.role === "dj" && (
                              <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                                DJ
                              </span>
                            )}
                            {canAddAsFriend && (
                              <button
                                type="button"
                                onClick={() => void sendJamFriendRequest({ targetUserId: m.userId! })}
                                title="Добавить в друзья"
                                className="rounded-full bg-surface-2 p-1 text-muted hover:text-accent"
                              >
                                <UserPlus size={12} weight="bold" />
                              </button>
                            )}
                          </div>
                        </div>

                        {isHost && !isSelf && (
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            <button
                              type="button"
                              onClick={() =>
                                setJamMemberRole(m.id, m.role === "dj" ? "guest" : "dj")
                              }
                              className="rounded-lg bg-surface-2 px-2 py-0.5 text-[10px] font-bold text-fg hover:bg-hover"
                            >
                              {m.role === "dj" ? "Снять DJ" : "Сделать DJ"}
                            </button>
                            <button
                              type="button"
                              onClick={() => transferJamHost(m.id)}
                              className="rounded-lg bg-surface-2 px-2 py-0.5 text-[10px] font-bold text-fg hover:bg-hover"
                            >
                              Передать хоста
                            </button>
                            <button
                              type="button"
                              onClick={() => kickJamMember(m.id)}
                              className="rounded-lg bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-300"
                            >
                              Кик
                            </button>
                            <button
                              type="button"
                              onClick={() => banJamMember(m.id)}
                              className="inline-flex items-center gap-0.5 rounded-lg bg-danger/15 px-2 py-0.5 text-[10px] font-bold text-danger"
                            >
                              <Prohibit size={10} />
                              Бан
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {activeTab === "settings" && isHost && jamSettings && (
                <div className="flex-1 space-y-2.5 overflow-y-auto pr-0.5 text-xs [scrollbar-width:thin]">
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-muted">
                      Название
                    </label>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value.slice(0, 60))}
                        className="min-w-0 flex-1 rounded-xl bg-surface px-2.5 py-1.5 text-xs text-fg ring-1 ring-border/50 outline-none focus:ring-accent"
                      />
                      <button
                        type="button"
                        onClick={() => updateJamRoomSettings({ title: editTitle.trim() })}
                        className="rounded-xl bg-surface-2 px-2.5 py-1.5 text-[11px] font-bold text-fg ring-1 ring-border/40"
                      >
                        Ок
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-muted">
                      Режим (на лету)
                    </label>
                    <div className="grid grid-cols-3 gap-1">
                      {(["radio", "party", "round_robin"] as JamRoomMode[]).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => updateJamRoomSettings({ mode: m })}
                          className={`rounded-lg py-1.5 text-[11px] font-bold ${
                            jamSettings.mode === m
                              ? "bg-accent text-accent-fg"
                              : "bg-surface text-muted hover:text-fg"
                          }`}
                        >
                          {MODE_META[m].label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-muted">
                      Видимость
                    </label>
                    <div className="grid grid-cols-3 gap-1">
                      {(["private", "friends", "public"] as JamRoomVisibility[]).map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => updateJamRoomSettings({ visibility: v })}
                          className={`rounded-lg py-1.5 text-[11px] font-bold ${
                            jamSettings.visibility === v
                              ? "bg-surface-2 text-fg ring-1 ring-accent/60"
                              : "bg-surface text-muted hover:text-fg"
                          }`}
                        >
                          {VISIBILITY_META[v].label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-muted">
                      PIN-код ({jamSettings.hasPin ? "установлен" : "нет"})
                    </label>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={editPin}
                        onChange={(e) => setEditPin(e.target.value.slice(0, 8))}
                        placeholder="Новый PIN"
                        className="min-w-0 flex-1 rounded-xl bg-surface px-2.5 py-1.5 font-mono text-xs text-fg ring-1 ring-border/50 outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          updateJamRoomSettings({ pin: editPin.trim() || null });
                          setEditPin("");
                        }}
                        className="rounded-xl bg-surface-2 px-2.5 py-1.5 text-[11px] font-bold text-fg ring-1 ring-border/40"
                      >
                        Задать
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5 rounded-xl bg-surface/65 p-2.5">
                    {[
                      {
                        label: "Закрыть вход в комнату",
                        checked: jamSettings.locked,
                        onChange: (v: boolean) => updateJamRoomSettings({ locked: v }),
                        icon: jamSettings.locked ? Lock : LockOpen,
                      },
                      {
                        label: "Гости управляют плеером",
                        checked: jamSettings.guestCanControl,
                        onChange: (v: boolean) => updateJamRoomSettings({ guestCanControl: v }),
                      },
                      {
                        label: "Гости добавляют в очередь",
                        checked: jamSettings.guestCanAddQueue,
                        onChange: (v: boolean) => updateJamRoomSettings({ guestCanAddQueue: v }),
                      },
                      {
                        label: "Голосование за пропуск",
                        checked: jamSettings.allowVoteSkip,
                        onChange: (v: boolean) => updateJamRoomSettings({ allowVoteSkip: v }),
                      },
                      {
                        label: "Чат комнаты",
                        checked: jamSettings.allowChat,
                        onChange: (v: boolean) => updateJamRoomSettings({ allowChat: v }),
                      },
                      {
                        label: "Реакции",
                        checked: jamSettings.allowReactions,
                        onChange: (v: boolean) => updateJamRoomSettings({ allowReactions: v }),
                      },
                    ].map((row) => (
                      <label
                        key={row.label}
                        className="flex cursor-pointer items-center justify-between gap-2 text-[11px] font-semibold text-fg"
                      >
                        <span>{row.label}</span>
                        <input
                          type="checkbox"
                          checked={row.checked}
                          onChange={(e) => row.onChange(e.target.checked)}
                          className="h-3.5 w-3.5 accent-accent"
                        />
                      </label>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={closeJamRoom}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-danger/20 px-3 py-2 text-xs font-bold text-danger ring-1 ring-danger/35 hover:bg-danger/28"
                  >
                    <Trash size={13} weight="bold" />
                    <span>Закрыть комнату для всех</span>
                  </button>
                </div>
              )}
            </div>

            {/* Leave button */}
            <button
              type="button"
              onClick={leaveJamRoom}
              className="mt-2.5 flex w-full shrink-0 items-center justify-center gap-1.5 rounded-xl bg-surface-2 px-3 py-2 text-xs font-bold text-muted ring-1 ring-border/40 hover:bg-hover hover:text-danger"
            >
              <SignOut size={14} weight="bold" />
              <span>Покинуть комнату</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
}
