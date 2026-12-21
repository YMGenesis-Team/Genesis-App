import { useEffect, useState } from "react";
import QRCode from "qrcode";
import {
  ArrowClockwise,
  ArrowDown,
  ArrowUp,
  Broadcast,
  Check,
  CircleNotch,
  Copy,
  Crown,
  Key,
  LinkSimple,
  Lock,
  MusicNotes,
  Pause,
  Play,
  Plus,
  Prohibit,
  QrCode,
  Shuffle,
  SignOut,
  SkipForward,
  SlidersHorizontal,
  Trash,
  UserPlus,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import { useShallow } from "zustand/react/shallow";
import { useAppStore } from "../../store/appStore";
import {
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

function UserAvatar({
  src,
  name,
  size = "md",
}: {
  src?: string | null;
  name: string;
  size?: "xs" | "sm" | "md";
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const sizeClass =
    size === "xs"
      ? "h-4 w-4 text-[9px]"
      : size === "sm"
        ? "h-7 w-7 text-[11px]"
        : "h-8 w-8 text-[12px]";

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-surface-2 font-bold text-fg ${sizeClass}`}
    >
      {src && !failed ? (
        <img
          src={src}
          alt=""
          className="h-full w-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : (
        (name.trim().slice(0, 1) || "?").toUpperCase()
      )}
    </span>
  );
}

const MODE_META: Record<JamRoomMode, { label: string; hint: string }> = {
  radio: {
    label: "Радио",
    hint: "Трансляция музыки хоста (хост и DJ могут добавлять треки в очередь)",
  },
  party: {
    label: "Вечеринка",
    hint: "Микс плейлистов и волн всех участников + общая очередь",
  },
  round_robin: {
    label: "По очереди",
    hint: "Только ручная очередь с честным чередованием по участникам",
  },
};

const VISIBILITY_META: Record<JamRoomVisibility, { label: string }> = {
  private: { label: "По коду" },
  friends: { label: "Друзья" },
  public: { label: "Открытая" },
};

function ToggleSwitch({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-hover/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
    >
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-medium text-fg">{label}</div>
        {description && <div className="text-[11px] text-muted">{description}</div>}
      </div>
      <span
        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-150 ${
          checked ? "bg-accent" : "bg-surface-2 ring-1 ring-border/70"
        }`}
      >
        <span
          className={`inline-block h-3.5 w-3.5 transform rounded-full bg-bg shadow-sm transition-transform duration-150 ${
            checked ? "translate-x-[18px]" : "translate-x-[3px]"
          }`}
        />
      </span>
    </button>
  );
}

export function JamDrawerContent({ onClose }: { onClose?: () => void }) {
  const {
    jamStatus,
    jamError,
    jamRoomCode,
    jamRole,
    jamLocalPaused,
    jamHostGraceUntilMs,
    jamMembers,
    jamSettings,
    jamQueue,
    jamContextQueue,
    jamPartyPools,
    jamPausedAtQueueEnd,
    jamPartyContribute,
    jamVoteSkipIds,
    jamClockRttMs,
    jamDriftMs,
    jamUnavailableTrackId,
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
    setJamPartyContribute,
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
    togglePlay,
  } = useAppStore(
    useShallow((s) => ({
      jamStatus: s.jamStatus,
      jamError: s.jamError,
      jamRoomCode: s.jamRoomCode,
      jamRole: s.jamRole,
      jamLocalPaused: s.jamLocalPaused,
      jamHostGraceUntilMs: s.jamHostGraceUntilMs,
      jamMembers: s.jamMembers,
      jamSettings: s.jamSettings,
      jamQueue: s.jamQueue,
      jamContextQueue: s.jamContextQueue,
      jamPartyPools: s.jamPartyPools,
      jamPausedAtQueueEnd: s.jamPausedAtQueueEnd,
      jamPartyContribute: s.jamPartyContribute,
      jamVoteSkipIds: s.jamVoteSkipIds,
      jamClockRttMs: s.jamClockRttMs,
      jamDriftMs: s.jamDriftMs,
      jamUnavailableTrackId: s.jamUnavailableTrackId,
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
      setJamPartyContribute: s.setJamPartyContribute,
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
      togglePlay: s.togglePlay,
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
  const [newMaxMembers, setNewMaxMembers] = useState(32);
  const [buyOpen, setBuyOpen] = useState(false);
  const [buyerEmail, setBuyerEmail] = useState("");
  const [awaitingPayment, setAwaitingPayment] = useState(false);
  const [promoOpen, setPromoOpen] = useState(false);
  const [promoKey, setPromoKey] = useState("");
  const [promoBusy, setPromoBusy] = useState(false);
  const [promoOk, setPromoOk] = useState(false);

  // Friends UI
  const [friendQuery, setFriendQuery] = useState("");
  const [friendFeedback, setFriendFeedback] = useState<{
    kind: "ok" | "error";
    text: string;
  } | null>(null);
  const [copiedFriendCode, setCopiedFriendCode] = useState(false);
  const [memberActionBusyId, setMemberActionBusyId] = useState<string | null>(null);

  // Connected UI
  const [activeTab, setActiveTab] = useState<"queue" | "members" | "settings">("queue");
  const [peopleSubTab, setPeopleSubTab] = useState<"room" | "friends">("room");
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [graceSecLeft, setGraceSecLeft] = useState(0);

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
    if (!qrOpen || !jamRoomCode) {
      setQrDataUrl(null);
      return;
    }
    let cancelled = false;
    const inviteUrl = buildJamInviteUrl(jamRoomCode);
    void QRCode.toDataURL(inviteUrl, {
      width: 200,
      margin: 2,
      color: { dark: "#111111", light: "#ffffff" },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [qrOpen, jamRoomCode]);

  const isConnected = jamStatus === "connected" || jamStatus === "reconnecting";
  const isProActive = Boolean(
    genesisProToken && genesisProUser && genesisProUser.proUntilMs > Date.now(),
  );
  const myClientId = jamClient.getClientId();
  const isHost = jamRole === "host";
  const isDj = jamRole === "dj";
  const isStaff = isHost || isDj;
  const mode: JamRoomMode = jamSettings?.mode ?? "party";
  const canControl = isStaff || (mode !== "radio" && Boolean(jamSettings?.guestCanControl));
  const canAddQueue = isStaff || (mode !== "radio" && (jamSettings?.guestCanAddQueue ?? true));
  const hasVotedSkip = Boolean(myClientId && jamVoteSkipIds.includes(myClientId));
  const skipNeeded = Math.floor(Math.max(1, jamMembers.length) / 2) + 1;
  const friendUserIds = new Set(jamFriends.map((f) => f.userId));
  const incomingUserIds = new Set(jamIncomingRequests.map((r) => r.userId));
  const outgoingUserIds = new Set(jamOutgoingRequests.map((r) => r.userId));
  const friendsInRooms = jamFriends.filter((f) => Boolean(f.activeRoom));
  const friendsOffline = jamFriends.filter((f) => !f.activeRoom);
  const memberAvatarMap = new Map<string, string | null>();
  for (const m of jamMembers) {
    memberAvatarMap.set(m.id, m.avatarUrl ?? null);
  }

  useEffect(() => {
    if (!isHost && activeTab === "settings") {
      setActiveTab("queue");
    }
  }, [isHost, activeTab]);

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
    setFriendFeedback(null);
    const res = await sendJamFriendRequest({ query: query.trim() });
    if (res.ok) {
      setFriendQuery("");
      setFriendFeedback({
        kind: "ok",
        text: res.alreadyFriends
          ? "Этот пользователь уже у вас в друзьях"
          : res.status === "accepted"
            ? "Взаимная заявка принята — теперь вы друзья"
            : "Заявка в друзья отправлена",
      });
    } else {
      setFriendFeedback({ kind: "error", text: res.error || "Не удалось отправить заявку" });
    }
  };

  const handleMemberFriendRequest = async (userId: string) => {
    setMemberActionBusyId(userId);
    setFriendFeedback(null);
    const res = await sendJamFriendRequest({ targetUserId: userId });
    setMemberActionBusyId(null);
    if (res.ok) {
      setFriendFeedback({
        kind: "ok",
        text: res.status === "accepted" ? "Добавлен в друзья" : "Заявка отправлена",
      });
    } else {
      setFriendFeedback({ kind: "error", text: res.error || "Ошибка отправки заявки" });
    }
  };

  const renderFriendsPanel = () => (
    <div className="space-y-4">
      {jamFriendCode && (
        <div className="space-y-1.5 rounded-2xl bg-surface px-3.5 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-muted">Твой код друга</div>
              <div className="font-mono text-[13px] font-bold tracking-wider text-fg">
                {jamFriendCode}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleCopy(jamFriendCode, "friend")}
              className="inline-flex items-center gap-1.5 rounded-lg bg-surface-2 px-2.5 py-1.5 text-[11px] font-semibold text-fg hover:bg-hover"
            >
              {copiedFriendCode ? (
                <Check size={12} className="text-emerald-400" />
              ) : (
                <Copy size={12} />
              )}
              <span>{copiedFriendCode ? "Скопировано" : "Копировать"}</span>
            </button>
          </div>
          <p className="text-[11px] leading-snug text-subtle">
            Передай этот код другу — после добавления вы сможете видеть комнаты друг друга с
            доступом «Друзья» и быстро входить в них.
          </p>
        </div>
      )}

      <div className="space-y-1.5">
        <div className="relative flex items-center rounded-xl bg-surface focus-within:ring-2 focus-within:ring-accent/60">
          <input
            type="text"
            value={friendQuery}
            onChange={(e) => {
              setFriendQuery(e.target.value);
              if (friendFeedback) setFriendFeedback(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") void handleAddFriend(friendQuery);
            }}
            placeholder="Код GEN-XXXXXX или ник"
            className="min-w-0 flex-1 bg-transparent py-2.5 pl-3.5 pr-2 text-[12px] text-fg placeholder:text-subtle outline-none"
          />
          <button
            type="button"
            disabled={!friendQuery.trim()}
            onClick={() => void handleAddFriend(friendQuery)}
            aria-label="Добавить друга"
            className="mr-1.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-fg disabled:opacity-35"
          >
            <UserPlus size={14} weight="bold" />
          </button>
        </div>
        {friendFeedback && (
          <div
            className={`px-1 text-[12px] font-medium ${
              friendFeedback.kind === "error" ? "text-danger" : "text-emerald-400"
            }`}
          >
            {friendFeedback.text}
          </div>
        )}
      </div>

      {jamIncomingRequests.length > 0 && (
        <section className="space-y-1.5">
          <h3 className="px-1 text-[12px] font-semibold text-muted tabular-nums">
            Входящие заявки ({jamIncomingRequests.length})
          </h3>
          {jamIncomingRequests.map((req) => (
            <div
              key={req.userId}
              className="flex items-center gap-2.5 rounded-xl bg-surface px-3 py-2"
            >
              <UserAvatar src={req.avatarUrl} name={req.displayName} size="sm" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-medium text-fg">{req.displayName}</div>
                {req.friendCode && (
                  <div className="truncate font-mono text-[10px] text-subtle">
                    {req.friendCode}
                  </div>
                )}
              </div>
              <div className="flex shrink-0 gap-1">
                <button
                  type="button"
                  onClick={() => void respondJamFriendRequest(req.userId, "accept")}
                  className="rounded-lg bg-accent px-2.5 py-1 text-[11px] font-semibold text-accent-fg"
                >
                  Принять
                </button>
                <button
                  type="button"
                  onClick={() => void respondJamFriendRequest(req.userId, "decline")}
                  aria-label="Отклонить"
                  title="Отклонить"
                  className="rounded-lg bg-surface-2 p-1.5 text-muted hover:text-fg"
                >
                  <X size={12} weight="bold" />
                </button>
              </div>
            </div>
          ))}
        </section>
      )}

      <section className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h3 className="text-[12px] font-semibold text-muted tabular-nums">
            Друзья ({jamFriends.length})
          </h3>
          <button
            type="button"
            onClick={() => void loadJamFriends()}
            aria-label="Обновить друзей"
            className="rounded-lg p-1 text-muted hover:bg-hover hover:text-fg"
          >
            <ArrowClockwise size={13} className={jamFriendsLoading ? "animate-spin" : ""} />
          </button>
        </div>

        {jamFriends.length === 0 ? (
          <div className="rounded-xl bg-surface/50 px-3 py-5 text-center text-[12px] text-subtle">
            Список друзей пока пуст — добавь друга по коду или из списка участников комнаты
          </div>
        ) : (
          <div className="space-y-3">
            {friendsInRooms.length > 0 && (
              <div className="space-y-1">
                <div className="px-1 text-[11px] font-semibold text-emerald-400">
                  Сейчас в комнате ({friendsInRooms.length})
                </div>
                {friendsInRooms.map((f) => {
                  const r = f.activeRoom!;
                  const isCurrentRoom = Boolean(isConnected && jamRoomCode === r.roomCode);
                  return (
                    <div
                      key={f.userId}
                      className="flex items-center justify-between gap-2.5 rounded-xl bg-surface/70 px-2.5 py-2 transition-colors hover:bg-hover"
                    >
                      <UserAvatar src={f.avatarUrl} name={f.displayName} size="md" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[13px] font-medium text-fg">
                          {f.displayName}
                        </div>
                        <div className="flex items-center gap-1 truncate text-[11px] text-muted">
                          {r.hasPin && <Lock size={10} className="shrink-0" />}
                          <span className="truncate">
                            {r.title} · {MODE_META[r.mode].label} ({r.memberCount}/{r.maxMembers})
                          </span>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {isCurrentRoom ? (
                          <span className="rounded-lg bg-emerald-500/15 px-2 py-1 text-[11px] font-semibold text-emerald-300">
                            Вы здесь
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => joinJamRoom(r.roomCode)}
                            className="rounded-lg bg-accent px-2.5 py-1 text-[11px] font-semibold text-accent-fg transition-opacity hover:opacity-90"
                          >
                            Войти
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void removeJamFriend(f.userId)}
                          title="Удалить из друзей"
                          className="rounded-lg p-1.5 text-muted hover:text-danger"
                        >
                          <Trash size={13} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {friendsOffline.length > 0 && (
              <div className="space-y-1">
                <div className="px-1 text-[11px] font-semibold text-subtle">
                  Не в комнате ({friendsOffline.length})
                </div>
                {friendsOffline.map((f) => (
                  <div
                    key={f.userId}
                    className="flex items-center justify-between gap-2.5 rounded-xl px-2.5 py-2 transition-colors hover:bg-hover"
                  >
                    <UserAvatar src={f.avatarUrl} name={f.displayName} size="md" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-medium text-fg">
                        {f.displayName}
                      </div>
                      <div className="truncate text-[11px] text-muted">
                        {f.friendCode || "Не в комнате"}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void removeJamFriend(f.userId)}
                      title="Удалить из друзей"
                      className="rounded-lg p-1.5 text-muted hover:text-danger"
                    >
                      <Trash size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {jamOutgoingRequests.length > 0 && (
        <section className="space-y-1.5">
          <h3 className="px-1 text-[11px] font-semibold text-subtle tabular-nums">
            Исходящие заявки ({jamOutgoingRequests.length})
          </h3>
          {jamOutgoingRequests.map((req) => (
            <div
              key={req.userId}
              className="flex items-center justify-between gap-2 rounded-xl bg-surface/60 px-2.5 py-2"
            >
              <div className="flex min-w-0 items-center gap-2">
                <UserAvatar src={req.avatarUrl} name={req.displayName} size="sm" />
                <div className="min-w-0">
                  <div className="truncate text-[12px] font-medium text-fg">
                    {req.displayName}
                  </div>
                  <div className="text-[10px] text-subtle">Ожидает ответа</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void removeJamFriend(req.userId)}
                className="shrink-0 rounded-lg bg-surface-2 px-2.5 py-1 text-[11px] font-medium text-muted transition-colors hover:bg-hover hover:text-danger"
              >
                Отменить
              </button>
            </div>
          ))}
        </section>
      )}
    </div>
  );

  return (
    <div className="flex h-full min-h-0 flex-col text-fg">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 border-b border-border/40 pb-3.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="truncate font-display text-[15px] font-bold tracking-tight text-fg">
              {isConnected ? jamSettings?.title || `Jam ${jamRoomCode}` : "Jam-комнаты"}
            </h2>
            {isConnected && (
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${
                  jamStatus === "connected" ? "bg-emerald-400" : "bg-amber-400 animate-pulse"
                }`}
              />
            )}
          </div>
          <p
            className="mt-0.5 truncate text-[12px] text-muted tabular-nums"
            title={
              isConnected && jamClockRttMs > 0
                ? `RTT ${jamClockRttMs} мс · рассинхрон ${jamDriftMs} мс`
                : undefined
            }
          >
            {isConnected
              ? `${MODE_META[mode].label} · ${jamMembers.length}/${jamSettings?.maxMembers ?? 32}`
              : jamStatus === "connecting"
                ? "Подключение к комнате..."
                : "Совместное прослушивание"}
          </p>
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть панель Jam"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-hover hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
          >
            <X size={15} weight="bold" />
          </button>
        )}
      </div>

      {/* Error banner */}
      {jamError && (
        <div className="mt-3 rounded-xl bg-danger/12 px-3 py-2 text-[12px] font-medium text-danger">
          {jamError}
        </div>
      )}

      {/* PIN prompt */}
      {jamPendingPinCode && (
        <div className="mt-3 space-y-2 rounded-2xl bg-surface p-3">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-semibold text-fg">
              PIN-код для <span className="font-mono">{jamPendingPinCode}</span>
            </span>
            <button
              type="button"
              onClick={clearJamPendingPin}
              aria-label="Отмена"
              className="rounded-full p-1 text-muted hover:text-fg"
            >
              <X size={13} weight="bold" />
            </button>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value.slice(0, 8))}
              onKeyDown={(e) => {
                if (e.key === "Enter" && pinInput.trim()) {
                  joinJamRoom(jamPendingPinCode, pinInput.trim());
                }
              }}
              placeholder="Введите PIN"
              className="min-w-0 flex-1 rounded-xl bg-bg px-3 py-2 font-mono text-[12px] text-fg outline-none focus:ring-2 focus:ring-accent/60"
            />
            <button
              type="button"
              disabled={!pinInput.trim()}
              onClick={() => joinJamRoom(jamPendingPinCode, pinInput.trim())}
              className="rounded-xl bg-accent px-4 py-2 text-[12px] font-semibold text-accent-fg transition-opacity hover:opacity-90 disabled:opacity-40"
            >
              Войти
            </button>
          </div>
        </div>
      )}

      {/* Host grace banner */}
      {isConnected && graceSecLeft > 0 && (
        <div className="mt-3 rounded-xl bg-amber-500/12 px-3 py-2 text-[12px] font-medium text-amber-300 tabular-nums">
          Хост переподключается · передача прав через {graceSecLeft} с
        </div>
      )}

      {/* Content */}
      <div className="mt-3.5 flex min-h-0 flex-1 flex-col overflow-hidden">
        {!isConnected ? (
          <>
            {/* Segmented tabs */}
            <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-surface p-1">
              <button
                type="button"
                onClick={() => setIdleTab("rooms")}
                className={`rounded-lg py-1.5 text-[12px] font-semibold transition-colors ${
                  idleTab === "rooms" ? "bg-surface-2 text-fg shadow-sm" : "text-muted hover:text-fg"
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
                className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-[12px] font-semibold transition-colors ${
                  idleTab === "friends"
                    ? "bg-surface-2 text-fg shadow-sm"
                    : "text-muted hover:text-fg"
                }`}
              >
                <span>Друзья</span>
                {jamIncomingRequests.length > 0 && (
                  <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold text-white tabular-nums">
                    {jamIncomingRequests.length}
                  </span>
                )}
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto pr-0.5 [scrollbar-width:thin]">
              {idleTab === "rooms" ? (
                <>
                  {/* Unified join input */}
                  <div className="relative flex items-center rounded-xl bg-surface transition-shadow focus-within:ring-2 focus-within:ring-accent/60">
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
                      className="min-w-0 flex-1 bg-transparent py-2.5 pl-3.5 pr-2 text-[13px] font-medium text-fg placeholder:text-subtle outline-none"
                    />
                    <button
                      type="button"
                      disabled={joinInput.trim().length < 4 || jamStatus === "connecting"}
                      onClick={() => joinJamRoom(joinInput)}
                      className="mr-1.5 shrink-0 rounded-lg bg-surface-2 px-3 py-1.5 text-[12px] font-semibold text-fg transition-colors hover:bg-hover disabled:opacity-35"
                    >
                      Войти
                    </button>
                  </div>

                  {/* Create room section */}
                  <div className="space-y-3 rounded-2xl bg-surface p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <Crown
                          size={15}
                          weight="fill"
                          className={isProActive ? "text-amber-400" : "text-accent"}
                        />
                        <span className="truncate text-[13px] font-semibold text-fg">
                          {isProActive ? "Новая комната" : "Создание — Genesis Pro"}
                        </span>
                      </div>
                      {isProActive ? (
                        <button
                          type="button"
                          onClick={() => setCreateExpanded((v) => !v)}
                          aria-label="Параметры комнаты"
                          className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition-colors ${
                            createExpanded
                              ? "bg-surface-2 text-accent"
                              : "text-muted hover:bg-hover hover:text-fg"
                          }`}
                        >
                          <SlidersHorizontal size={13} weight="bold" />
                          <span>Параметры</span>
                        </button>
                      ) : (
                        genesisProToken && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => void refreshGenesisProStatus()}
                              title="Обновить статус"
                              className="rounded-lg p-1 text-muted hover:bg-hover hover:text-fg"
                            >
                              <ArrowClockwise size={13} weight="bold" />
                            </button>
                            <button
                              type="button"
                              onClick={logoutGenesisPro}
                              title="Выйти"
                              className="rounded-lg p-1 text-muted hover:bg-hover hover:text-danger"
                            >
                              <SignOut size={13} weight="bold" />
                            </button>
                          </div>
                        )
                      )}
                    </div>

                    {isProActive ? (
                      <>
                        {createExpanded && (
                          <div className="space-y-3 border-t border-border/40 pt-3">
                            <input
                              type="text"
                              value={newTitle}
                              onChange={(e) => setNewTitle(e.target.value.slice(0, 60))}
                              placeholder="Название комнаты"
                              className="w-full rounded-xl bg-bg px-3 py-2 text-[12px] text-fg placeholder:text-subtle outline-none focus:ring-2 focus:ring-accent/60"
                            />

                            <div className="space-y-1.5">
                              <div className="text-[11px] font-medium text-muted">Очередь</div>
                              <div className="grid grid-cols-3 gap-1 rounded-xl bg-bg p-1">
                                {(["radio", "party", "round_robin"] as JamRoomMode[]).map((m) => (
                                  <button
                                    key={m}
                                    type="button"
                                    onClick={() => setNewMode(m)}
                                    className={`rounded-lg py-1.5 text-[11px] font-semibold transition-colors ${
                                      newMode === m
                                        ? "bg-surface-2 text-fg"
                                        : "text-muted hover:text-fg"
                                    }`}
                                  >
                                    {MODE_META[m].label}
                                  </button>
                                ))}
                              </div>
                              <p className="text-[11px] text-subtle">{MODE_META[newMode].hint}</p>
                            </div>

                            <div className="space-y-1.5">
                              <div className="text-[11px] font-medium text-muted">Доступ</div>
                              <div className="grid grid-cols-3 gap-1 rounded-xl bg-bg p-1">
                                {(["private", "friends", "public"] as JamRoomVisibility[]).map(
                                  (v) => (
                                    <button
                                      key={v}
                                      type="button"
                                      onClick={() => setNewVisibility(v)}
                                      className={`rounded-lg py-1.5 text-[11px] font-semibold transition-colors ${
                                        newVisibility === v
                                          ? "bg-surface-2 text-fg"
                                          : "text-muted hover:text-fg"
                                      }`}
                                    >
                                      {VISIBILITY_META[v].label}
                                    </button>
                                  ),
                                )}
                              </div>
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                              <label className="space-y-1">
                                <span className="block text-[11px] font-medium text-muted">
                                  PIN (необяз.)
                                </span>
                                <input
                                  type="text"
                                  value={newPin}
                                  onChange={(e) => setNewPin(e.target.value.slice(0, 8))}
                                  placeholder="—"
                                  className="w-full rounded-xl bg-bg px-3 py-1.5 font-mono text-[12px] text-fg outline-none focus:ring-2 focus:ring-accent/60"
                                />
                              </label>
                              <label className="space-y-1">
                                <span className="block text-[11px] font-medium text-muted">
                                  Мест (2–32)
                                </span>
                                <input
                                  type="number"
                                  min={2}
                                  max={32}
                                  value={newMaxMembers}
                                  onChange={(e) =>
                                    setNewMaxMembers(
                                      Math.max(2, Math.min(32, Number(e.target.value) || 32)),
                                    )
                                  }
                                  className="w-full rounded-xl bg-bg px-3 py-1.5 text-[12px] tabular-nums text-fg outline-none focus:ring-2 focus:ring-accent/60"
                                />
                              </label>
                            </div>
                          </div>
                        )}

                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] text-subtle tabular-nums">
                            Pro активна до {formatProExpiry(genesisProUser!.proUntilMs)}
                          </span>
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
                            className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-[12px] font-bold text-accent-fg transition-opacity hover:opacity-90 disabled:opacity-45"
                          >
                            {jamStatus === "connecting" ? (
                              <CircleNotch size={14} weight="bold" className="animate-spin" />
                            ) : (
                              <Plus size={14} weight="bold" />
                            )}
                            <span>Создать</span>
                          </button>
                        </div>
                      </>
                    ) : (
                      <div className="space-y-2.5">
                        <p className="text-[12px] leading-relaxed text-muted">
                          Вход в любые комнаты бесплатный для всех. Подписка нужна только хосту для
                          создания комнаты.
                        </p>
                        {!buyOpen ? (
                          <button
                            type="button"
                            disabled={genesisProSyncing}
                            onClick={() => setBuyOpen(true)}
                            className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-accent px-3 py-2 text-[12px] font-bold text-accent-fg transition-opacity hover:opacity-90 disabled:opacity-60"
                          >
                            {genesisProSyncing ? (
                              <CircleNotch size={14} weight="bold" className="animate-spin" />
                            ) : (
                              <Crown size={14} weight="fill" />
                            )}
                            <span>Оформить Genesis Pro</span>
                          </button>
                        ) : (
                          <div className="space-y-2 border-t border-border/40 pt-2.5">
                            <input
                              type="email"
                              value={buyerEmail}
                              onChange={(e) => setBuyerEmail(e.target.value)}
                              placeholder="Email для чека (Lava.top)"
                              className="w-full rounded-xl bg-bg px-3 py-2 text-[12px] text-fg outline-none focus:ring-2 focus:ring-accent/60"
                            />
                            <button
                              type="button"
                              disabled={genesisProSyncing || !buyerEmail.includes("@")}
                              onClick={async () => {
                                const res = await startGenesisProCheckout(buyerEmail);
                                if (res.ok) setAwaitingPayment(true);
                              }}
                              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-accent px-3 py-2 text-[12px] font-bold text-accent-fg disabled:opacity-50"
                            >
                              Перейти к оплате
                            </button>
                            {awaitingPayment && (
                              <button
                                type="button"
                                onClick={() => void refreshGenesisProStatus()}
                                className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-surface-2 px-3 py-1.5 text-[12px] font-medium text-fg"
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
                          className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted transition-colors hover:text-fg"
                        >
                          <Key size={12} weight="bold" />
                          <span>Активировать промокод</span>
                        </button>
                        {promoOpen && (
                          <div className="flex gap-1.5">
                            <input
                              type="text"
                              value={promoKey}
                              onChange={(e) => setPromoKey(e.target.value.toUpperCase())}
                              placeholder="GEN-XXXX-XXXX"
                              className="min-w-0 flex-1 rounded-xl bg-bg px-3 py-1.5 font-mono text-[11px] uppercase text-fg outline-none focus:ring-2 focus:ring-accent/60"
                            />
                            <button
                              type="button"
                              disabled={promoBusy || promoKey.trim().length < 6}
                              onClick={() => void handleRedeem()}
                              className="rounded-xl bg-surface-2 px-3 py-1.5 text-[11px] font-bold text-fg disabled:opacity-40"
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
                  {friendsInRooms.length > 0 && (
                    <section className="space-y-2">
                      <h3 className="px-1 text-[12px] font-semibold text-muted">
                        Комнаты друзей
                      </h3>
                      <div className="space-y-1">
                        {friendsInRooms.map((f) => {
                          const r = f.activeRoom!;
                          return (
                            <button
                              key={r.roomCode}
                              type="button"
                              onClick={() => joinJamRoom(r.roomCode)}
                              className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-hover"
                            >
                              <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-accent/15 text-accent">
                                {r.currentTrack?.coverUrl ? (
                                  <img
                                    src={r.currentTrack.coverUrl}
                                    alt=""
                                    className="h-full w-full object-cover"
                                  />
                                ) : (
                                  <Broadcast size={16} weight="duotone" />
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="truncate text-[13px] font-semibold text-fg">
                                  {r.title}
                                </div>
                                <div className="truncate text-[11px] text-muted">
                                  {f.displayName} · {MODE_META[r.mode].label}
                                </div>
                              </div>
                              <div className="flex shrink-0 items-center gap-1.5 text-[11px] font-medium tabular-nums text-muted">
                                {r.hasPin && <Lock size={12} />}
                                <span>
                                  {r.memberCount}/{r.maxMembers}
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  )}

                  {/* Public rooms */}
                  <section className="space-y-2">
                    <div className="flex items-center justify-between px-1">
                      <h3 className="text-[12px] font-semibold text-muted">Открытые комнаты</h3>
                      <button
                        type="button"
                        onClick={() => void loadPublicJamRooms()}
                        aria-label="Обновить список"
                        className="rounded-lg p-1 text-muted transition-colors hover:bg-hover hover:text-fg"
                      >
                        <ArrowClockwise
                          size={13}
                          weight="bold"
                          className={jamPublicRoomsLoading ? "animate-spin" : ""}
                        />
                      </button>
                    </div>

                    {jamPublicRooms.length === 0 ? (
                      <div className="rounded-xl bg-surface/50 px-3 py-5 text-center text-[12px] text-subtle">
                        Сейчас нет открытых комнат
                      </div>
                    ) : (
                      <div className="space-y-1">
                        {jamPublicRooms.map((r) => (
                          <button
                            key={r.roomCode}
                            type="button"
                            onClick={() => joinJamRoom(r.roomCode)}
                            className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-hover"
                          >
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-surface-2 text-accent">
                              {r.currentTrack?.coverUrl ? (
                                <img
                                  src={r.currentTrack.coverUrl}
                                  alt=""
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <MusicNotes size={16} weight="duotone" />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-[13px] font-semibold text-fg">
                                {r.title}
                              </div>
                              <div className="truncate text-[11px] text-muted">
                                {r.currentTrack
                                  ? `${r.currentTrack.title} — ${r.currentTrack.artist}`
                                  : `${r.hostName} · ${MODE_META[r.mode].label}`}
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5 text-[11px] font-medium tabular-nums text-muted">
                              {r.hasPin && <Lock size={12} />}
                              <span>
                                {r.memberCount}/{r.maxMembers}
                              </span>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </section>
                </>
              ) : (
                /* Friends tab */
                renderFriendsPanel()
              )}
            </div>
          </>
        ) : (
          /* CONNECTED VIEW */
          <>
            {/* Room code bar */}
            <div className="mb-3.5 space-y-2.5 rounded-2xl bg-surface px-3.5 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] font-medium text-muted">Код приглашения</div>
                  <div className="font-mono text-lg font-extrabold tracking-[0.14em] text-fg tabular-nums">
                    {jamRoomCode}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setQrOpen((v) => !v)}
                    title="Показать QR-код приглашения"
                    aria-pressed={qrOpen}
                    className={`inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
                      qrOpen
                        ? "bg-accent text-accent-fg"
                        : "bg-surface-2 text-fg hover:bg-hover"
                    }`}
                  >
                    <QrCode size={15} weight="bold" />
                  </button>
                  <button
                    type="button"
                    onClick={() => jamRoomCode && void handleCopy(jamRoomCode, "code")}
                    title="Скопировать код"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-surface-2 text-fg transition-colors hover:bg-hover"
                  >
                    {copiedCode ? (
                      <Check size={14} className="text-emerald-400" />
                    ) : (
                      <Copy size={14} />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      jamRoomCode && void handleCopy(buildJamInviteUrl(jamRoomCode), "link")
                    }
                    title="Скопировать ссылку-приглашение"
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-accent px-3 text-[12px] font-semibold text-accent-fg transition-opacity hover:opacity-90"
                  >
                    {copiedLink ? (
                      <Check size={13} weight="bold" />
                    ) : (
                      <LinkSimple size={13} weight="bold" />
                    )}
                    <span>{copiedLink ? "Готово" : "Ссылка"}</span>
                  </button>
                </div>
              </div>

              {qrOpen && qrDataUrl && (
                <div className="flex flex-col items-center gap-2 border-t border-border/40 pt-3 pb-1">
                  <img
                    src={qrDataUrl}
                    alt={`QR-код комнаты ${jamRoomCode}`}
                    className="h-40 w-40 rounded-xl bg-white p-1.5 shadow-md"
                  />
                  <p className="text-center text-[11px] text-muted">
                    Отсканируй камерой телефона, чтобы войти в Jam
                  </p>
                </div>
              )}
            </div>

            {/* Connected tabs with readable labels */}
            <div
              className={`mb-3 grid gap-1 rounded-xl bg-surface p-1 ${
                isHost ? "grid-cols-3" : "grid-cols-2"
              }`}
            >
              <button
                type="button"
                onClick={() => setActiveTab("queue")}
                className={`rounded-lg py-1.5 text-[12px] font-semibold transition-colors ${
                  activeTab === "queue"
                    ? "bg-surface-2 text-fg shadow-sm"
                    : "text-muted hover:text-fg"
                }`}
              >
                Очередь
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab("members");
                  void loadJamFriends();
                }}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-[12px] font-semibold tabular-nums transition-colors ${
                  activeTab === "members"
                    ? "bg-surface-2 text-fg shadow-sm"
                    : "text-muted hover:text-fg"
                }`}
              >
                <span>Люди ({jamMembers.length})</span>
                {jamIncomingRequests.length > 0 && (
                  <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold text-white tabular-nums">
                    {jamIncomingRequests.length}
                  </span>
                )}
              </button>
              {isHost && (
                <button
                  type="button"
                  onClick={() => setActiveTab("settings")}
                  className={`rounded-lg py-1.5 text-[12px] font-semibold transition-colors ${
                    activeTab === "settings"
                      ? "bg-surface-2 text-fg shadow-sm"
                      : "text-muted hover:text-fg"
                  }`}
                >
                  Настройки
                </button>
              )}
            </div>

            {/* Active tab body */}
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              {activeTab === "queue" && (
                <div className="flex min-h-0 flex-1 flex-col gap-2.5">
                  {jamLocalPaused && !canControl && (
                    <div className="flex items-center justify-between gap-2 rounded-xl bg-accent/12 px-3 py-2 text-[11px] font-medium text-accent">
                      <div className="flex min-w-0 items-center gap-2">
                        <Pause size={13} weight="fill" className="shrink-0" />
                        <span className="truncate">Локальная пауза · эфир идёт дальше</span>
                      </div>
                      <button
                        type="button"
                        onClick={togglePlay}
                        className="shrink-0 rounded-lg bg-accent px-2.5 py-1 text-[11px] font-semibold text-accent-fg transition-opacity hover:opacity-90"
                      >
                        К эфиру
                      </button>
                    </div>
                  )}

                  {jamUnavailableTrackId && jamUnavailableTrackId === currentTrackId && (
                    <div className="flex items-center gap-2 rounded-xl bg-amber-500/12 px-3 py-2 text-[11px] font-medium text-amber-300">
                      <WarningCircle size={14} weight="fill" className="shrink-0" />
                      <span>Трек недоступен в вашем регионе · ожидаем следующий трек</span>
                    </div>
                  )}

                  <div className="flex items-center gap-2">
                    {canAddQueue && (
                      <button
                        type="button"
                        disabled={!currentTrackId || currentTrackId === "idle"}
                        onClick={addCurrentTrackToJamQueue}
                        className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-surface px-3 py-2 text-[12px] font-semibold text-fg transition-colors hover:bg-hover disabled:opacity-40"
                      >
                        <Plus size={13} weight="bold" />
                        <span>Текущий трек</span>
                      </button>
                    )}
                    {(jamSettings?.allowVoteSkip ?? true) && (
                      <button
                        type="button"
                        onClick={voteSkipJamTrack}
                        className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-[12px] font-semibold tabular-nums transition-colors ${
                          hasVotedSkip
                            ? "bg-accent text-accent-fg"
                            : "bg-surface text-fg hover:bg-hover"
                        }`}
                      >
                        <SkipForward size={13} weight="fill" />
                        <span>
                          {jamVoteSkipIds.length}/{skipNeeded}
                        </span>
                      </button>
                    )}
                  </div>

                  {mode === "party" && (
                    <div className="rounded-xl bg-surface/80 px-1 py-0.5">
                      <ToggleSwitch
                        label="Мой вклад в микс"
                        description={
                          jamPartyContribute
                            ? "Ваша волна или плейлист участвует в общем миксе"
                            : "Ваши треки отключены от авто-микса"
                        }
                        checked={jamPartyContribute}
                        onChange={setJamPartyContribute}
                      />
                    </div>
                  )}

                  {mode === "round_robin" && (
                    <div className="flex items-center gap-1.5 px-1 text-[11px] font-medium text-accent">
                      <Shuffle size={13} weight="bold" />
                      <span>Только ручная очередь · чередование по участникам</span>
                    </div>
                  )}

                  {mode === "round_robin" && jamQueue.length === 0 && jamPausedAtQueueEnd && (
                    <div className="flex items-center gap-2 rounded-xl bg-accent/12 px-3 py-2 text-[12px] font-medium text-accent">
                      <MusicNotes size={15} weight="fill" className="shrink-0" />
                      <span>Очередь закончилась · добавьте треки в очередь</span>
                    </div>
                  )}

                  <div className="flex-1 space-y-0.5 overflow-y-auto pr-0.5 [scrollbar-width:thin]">
                    {jamQueue.length === 0 ? (
                      <div className="flex flex-col items-center justify-center gap-1.5 py-8 text-center">
                        <MusicNotes size={24} weight="duotone" className="text-subtle" />
                        <p className="text-[12px] font-medium text-muted">
                          {mode === "round_robin"
                            ? "Добавьте треки в очередь"
                            : "Ручная очередь пуста"}
                        </p>
                        <p className="max-w-[26ch] text-[11px] text-subtle">
                          {mode === "radio" && !canAddQueue
                            ? "Сейчас играет трансляция хоста"
                            : "Добавляй треки через меню «•••» в любом списке"}
                        </p>
                      </div>
                    ) : (
                      jamQueue.map((item, i) => {
                        const canRemove = isStaff || canControl || item.addedById === myClientId;
                        return (
                          <div
                            key={item.uid}
                            className="group flex items-center gap-2.5 rounded-xl px-2 py-2 transition-colors hover:bg-hover"
                          >
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-surface-2 text-accent">
                              {item.track.coverUrl ? (
                                <img
                                  src={item.track.coverUrl}
                                  alt=""
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <MusicNotes size={15} weight="duotone" />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-[13px] font-medium text-fg">
                                {item.track.title}
                              </div>
                              <div className="flex items-center gap-1 truncate text-[11px] text-muted">
                                <span className="truncate">{item.track.artist}</span>
                                {item.addedByName && (
                                  <>
                                    <span className="shrink-0">·</span>
                                    <UserAvatar
                                      src={
                                        item.addedByAvatarUrl ??
                                        memberAvatarMap.get(item.addedById) ??
                                        null
                                      }
                                      name={item.addedByName}
                                      size="xs"
                                    />
                                    <span className="truncate">{item.addedByName}</span>
                                  </>
                                )}
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-0.5 opacity-80 transition-opacity group-hover:opacity-100">
                              {canControl && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => playJamQueueItemNow(item.uid)}
                                    title="Включить сейчас"
                                    className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-accent"
                                  >
                                    <Play size={12} weight="fill" />
                                  </button>
                                  {i > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => reorderJamQueueItem(item.uid, i - 1)}
                                      title="Выше"
                                      className="rounded-lg p-1 text-muted hover:bg-surface-2 hover:text-fg"
                                    >
                                      <ArrowUp size={12} weight="bold" />
                                    </button>
                                  )}
                                  {i < jamQueue.length - 1 && (
                                    <button
                                      type="button"
                                      onClick={() => reorderJamQueueItem(item.uid, i + 1)}
                                      title="Ниже"
                                      className="rounded-lg p-1 text-muted hover:bg-surface-2 hover:text-fg"
                                    >
                                      <ArrowDown size={12} weight="bold" />
                                    </button>
                                  )}
                                </>
                              )}
                              {canRemove && (
                                <button
                                  type="button"
                                  onClick={() => removeJamQueueItem(item.uid)}
                                  title="Убрать"
                                  className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-danger"
                                >
                                  <Trash size={12} />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}

                    {mode !== "round_robin" && jamContextQueue.length > 0 && (
                      <div className="mt-3 border-t border-border/35 pt-3">
                        <div className="mb-1.5 flex items-center justify-between gap-2 px-2 text-[11px] font-semibold text-muted">
                          <span>
                            {mode === "party"
                              ? `Далее в миксе вечеринки (${jamContextQueue.length})`
                              : `Далее из контекста хоста (${jamContextQueue.length})`}
                          </span>
                          {mode === "party" && jamPartyPools.length > 0 && (
                            <span className="text-[10px] font-medium text-subtle tabular-nums">
                              участников: {jamPartyPools.filter((p) => p.enabled && p.count > 0).length}
                            </span>
                          )}
                        </div>
                        <div className="space-y-0.5 opacity-85">
                          {jamContextQueue.slice(0, 15).map((tr, idx) => {
                            const sourceLabel = tr.sourceName
                              ? tr.sourceKind === "wave"
                                ? `из волны ${tr.sourceName}`
                                : `из плейлиста ${tr.sourceName}`
                              : null;
                            return (
                              <div
                                key={`ctx-${tr.id}-${idx}`}
                                className="flex items-center gap-2.5 rounded-xl px-2 py-1.5"
                              >
                                <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-surface-2 text-subtle">
                                  {tr.coverUrl ? (
                                    <img
                                      src={tr.coverUrl}
                                      alt=""
                                      className="h-full w-full object-cover"
                                    />
                                  ) : (
                                    <MusicNotes size={13} weight="duotone" />
                                  )}
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="truncate text-[12px] font-medium text-fg">
                                    {tr.title}
                                  </div>
                                  <div className="flex items-center gap-1 truncate text-[11px] text-muted">
                                    <span className="truncate">{tr.artist}</span>
                                    {sourceLabel && (
                                      <>
                                        <span className="shrink-0">·</span>
                                        {tr.sourceName && (
                                          <UserAvatar
                                            src={
                                              tr.sourceClientId
                                                ? memberAvatarMap.get(tr.sourceClientId) ?? null
                                                : null
                                            }
                                            name={tr.sourceName}
                                            size="xs"
                                          />
                                        )}
                                        <span className="truncate">{sourceLabel}</span>
                                      </>
                                    )}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {activeTab === "members" && (
                <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden">
                  <div className="grid grid-cols-2 gap-1 rounded-xl bg-surface p-1">
                    <button
                      type="button"
                      onClick={() => setPeopleSubTab("room")}
                      className={`rounded-lg py-1 text-[11px] font-semibold tabular-nums transition-colors ${
                        peopleSubTab === "room"
                          ? "bg-surface-2 text-fg shadow-sm"
                          : "text-muted hover:text-fg"
                      }`}
                    >
                      В комнате ({jamMembers.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPeopleSubTab("friends");
                        void loadJamFriends();
                      }}
                      className={`flex items-center justify-center gap-1.5 rounded-lg py-1 text-[11px] font-semibold tabular-nums transition-colors ${
                        peopleSubTab === "friends"
                          ? "bg-surface-2 text-fg shadow-sm"
                          : "text-muted hover:text-fg"
                      }`}
                    >
                      <span>Друзья ({jamFriends.length})</span>
                      {jamIncomingRequests.length > 0 && (
                        <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold text-white tabular-nums">
                          {jamIncomingRequests.length}
                        </span>
                      )}
                    </button>
                  </div>

                  {peopleSubTab === "room" ? (
                    <div className="flex-1 space-y-1 overflow-y-auto pr-0.5 [scrollbar-width:thin]">
                      {friendFeedback && (
                        <div
                          className={`mb-1 px-2 text-[11px] font-medium ${
                            friendFeedback.kind === "error" ? "text-danger" : "text-emerald-400"
                          }`}
                        >
                          {friendFeedback.text}
                        </div>
                      )}
                      {jamMembers.map((m) => {
                        const isSelf = m.id === myClientId;
                        const uid = m.userId ?? null;
                        const isFriend = Boolean(uid && friendUserIds.has(uid));
                        const isIncoming = Boolean(uid && incomingUserIds.has(uid));
                        const isOutgoing = Boolean(uid && outgoingUserIds.has(uid));
                        const isBusy = Boolean(uid && memberActionBusyId === uid);
                        return (
                          <div
                            key={m.id}
                            className="space-y-2 rounded-xl px-2.5 py-2.5 transition-colors hover:bg-hover/70"
                          >
                            <div className="flex items-center gap-2.5">
                              <UserAvatar src={m.avatarUrl} name={m.name} size="md" />
                              <div className="min-w-0 flex-1">
                                <div className="truncate text-[13px] font-medium text-fg">
                                  {m.name}
                                  {isSelf ? " (вы)" : ""}
                                </div>
                              </div>
                              <div className="flex shrink-0 items-center gap-1.5">
                                {m.role === "host" && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-accent/18 px-2 py-0.5 text-[10px] font-bold text-accent">
                                    <Crown size={10} weight="fill" />
                                    Host
                                  </span>
                                )}
                                {m.role === "dj" && (
                                  <span className="rounded-full bg-emerald-500/18 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                                    DJ
                                  </span>
                                )}
                                {!isSelf && uid && (
                                  <>
                                    {isFriend ? (
                                      <span className="rounded-lg bg-emerald-500/12 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                                        Друг
                                      </span>
                                    ) : isIncoming ? (
                                      <button
                                        type="button"
                                        onClick={() => void respondJamFriendRequest(uid, "accept")}
                                        className="rounded-lg bg-accent px-2 py-1 text-[10px] font-semibold text-accent-fg transition-opacity hover:opacity-90"
                                      >
                                        Принять
                                      </button>
                                    ) : isOutgoing ? (
                                      <span className="rounded-lg bg-surface-2 px-2 py-0.5 text-[10px] font-medium text-muted">
                                        Заявка отправлена
                                      </span>
                                    ) : (
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => void handleMemberFriendRequest(uid)}
                                        className="inline-flex items-center gap-1 rounded-lg bg-surface-2 px-2 py-1 text-[10px] font-semibold text-fg transition-colors hover:bg-hover hover:text-accent disabled:opacity-50"
                                      >
                                        <UserPlus size={11} weight="bold" />
                                        <span>В друзья</span>
                                      </button>
                                    )}
                                  </>
                                )}
                              </div>
                            </div>

                            {isHost && !isSelf && (
                              <div className="flex flex-wrap gap-1.5 pl-10">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setJamMemberRole(m.id, m.role === "dj" ? "guest" : "dj")
                                  }
                                  className="rounded-lg bg-surface px-2.5 py-1 text-[11px] font-medium text-fg hover:bg-surface-2"
                                >
                                  {m.role === "dj" ? "Снять DJ" : "Сделать DJ"}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => transferJamHost(m.id)}
                                  className="rounded-lg bg-surface px-2.5 py-1 text-[11px] font-medium text-fg hover:bg-surface-2"
                                >
                                  Передать хоста
                                </button>
                                <button
                                  type="button"
                                  onClick={() => kickJamMember(m.id)}
                                  className="rounded-lg bg-amber-500/12 px-2.5 py-1 text-[11px] font-medium text-amber-300 hover:bg-amber-500/20"
                                >
                                  Кик
                                </button>
                                <button
                                  type="button"
                                  onClick={() => banJamMember(m.id)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-danger/12 px-2.5 py-1 text-[11px] font-medium text-danger hover:bg-danger/20"
                                >
                                  <Prohibit size={11} />
                                  Бан
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="flex-1 overflow-y-auto pr-0.5 [scrollbar-width:thin]">
                      {renderFriendsPanel()}
                    </div>
                  )}
                </div>
              )}

              {activeTab === "settings" && isHost && jamSettings && (
                <div className="flex-1 space-y-4 overflow-y-auto pr-0.5 [scrollbar-width:thin]">
                  <div className="space-y-1.5">
                    <label className="block px-1 text-[11px] font-semibold text-muted">
                      Название комнаты
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value.slice(0, 60))}
                        className="min-w-0 flex-1 rounded-xl bg-surface px-3 py-2 text-[12px] text-fg outline-none focus:ring-2 focus:ring-accent/60"
                      />
                      <button
                        type="button"
                        onClick={() => updateJamRoomSettings({ title: editTitle.trim() })}
                        className="rounded-xl bg-surface-2 px-3 py-2 text-[12px] font-semibold text-fg hover:bg-hover"
                      >
                        Ок
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="px-1 text-[11px] font-semibold text-muted">
                      Режим очереди
                    </div>
                    <div className="grid grid-cols-3 gap-1 rounded-xl bg-surface p-1">
                      {(["radio", "party", "round_robin"] as JamRoomMode[]).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => updateJamRoomSettings({ mode: m })}
                          className={`rounded-lg py-1.5 text-[11px] font-semibold transition-colors ${
                            jamSettings.mode === m
                              ? "bg-surface-2 text-fg"
                              : "text-muted hover:text-fg"
                          }`}
                        >
                          {MODE_META[m].label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="px-1 text-[11px] font-semibold text-muted">Видимость</div>
                    <div className="grid grid-cols-3 gap-1 rounded-xl bg-surface p-1">
                      {(["private", "friends", "public"] as JamRoomVisibility[]).map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => updateJamRoomSettings({ visibility: v })}
                          className={`rounded-lg py-1.5 text-[11px] font-semibold transition-colors ${
                            jamSettings.visibility === v
                              ? "bg-surface-2 text-fg"
                              : "text-muted hover:text-fg"
                          }`}
                        >
                          {VISIBILITY_META[v].label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block px-1 text-[11px] font-semibold text-muted">
                      PIN-код {jamSettings.hasPin ? "(активен)" : "(не задан)"}
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={editPin}
                        onChange={(e) => setEditPin(e.target.value.slice(0, 8))}
                        placeholder="Новый или пусто для сброса"
                        className="min-w-0 flex-1 rounded-xl bg-surface px-3 py-2 font-mono text-[12px] text-fg placeholder:font-sans placeholder:text-subtle outline-none focus:ring-2 focus:ring-accent/60"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          updateJamRoomSettings({ pin: editPin.trim() || null });
                          setEditPin("");
                        }}
                        className="rounded-xl bg-surface-2 px-3 py-2 text-[12px] font-semibold text-fg hover:bg-hover"
                      >
                        Задать
                      </button>
                    </div>
                  </div>

                  <div className="space-y-0.5 border-t border-border/40 pt-2">
                    <ToggleSwitch
                      label="Закрыть вход в комнату"
                      description="Новые участники не смогут подключиться"
                      checked={jamSettings.locked}
                      onChange={(v) => updateJamRoomSettings({ locked: v })}
                    />
                    <ToggleSwitch
                      label="Гости управляют плеером"
                      description="Пауза, перемотка и переключение треков"
                      checked={jamSettings.guestCanControl}
                      onChange={(v) => updateJamRoomSettings({ guestCanControl: v })}
                    />
                    <ToggleSwitch
                      label="Гости добавляют в очередь"
                      checked={jamSettings.guestCanAddQueue}
                      onChange={(v) => updateJamRoomSettings({ guestCanAddQueue: v })}
                    />
                    <ToggleSwitch
                      label="Голосование за пропуск"
                      description="Порог — более 50% участников"
                      checked={jamSettings.allowVoteSkip}
                      onChange={(v) => updateJamRoomSettings({ allowVoteSkip: v })}
                    />
                  </div>

                  <button
                    type="button"
                    onClick={closeJamRoom}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-danger/12 px-3 py-2.5 text-[12px] font-semibold text-danger transition-colors hover:bg-danger/20"
                  >
                    <Trash size={14} weight="bold" />
                    <span>Закрыть комнату для всех</span>
                  </button>
                </div>
              )}
            </div>

            {/* Footer leave / end Jam button */}
            <div className="mt-3 flex gap-2 border-t border-border/40 pt-3">
              {isHost ? (
                <>
                  <button
                    type="button"
                    onClick={closeJamRoom}
                    className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-danger/14 px-3 py-2 text-[12px] font-semibold text-danger transition-colors hover:bg-danger/22"
                  >
                    <Trash size={14} weight="bold" />
                    <span>Завершить Jam</span>
                  </button>
                  <button
                    type="button"
                    onClick={leaveJamRoom}
                    title="Временно выйти (60 с на возврат)"
                    className="inline-flex items-center justify-center rounded-xl bg-surface px-3 py-2 text-[12px] font-semibold text-muted transition-colors hover:bg-hover hover:text-fg"
                  >
                    <SignOut size={14} weight="bold" />
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={leaveJamRoom}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-surface px-3 py-2 text-[12px] font-semibold text-muted transition-colors hover:bg-hover hover:text-danger"
                >
                  <SignOut size={14} weight="bold" />
                  <span>Покинуть комнату</span>
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
