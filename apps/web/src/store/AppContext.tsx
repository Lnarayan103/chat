import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";
import type { Socket } from "socket.io-client";
import { ApiClientError, NarayanApiClient } from "@narayan-chat/api-client";
import type { SafetyNumber } from "@narayan-chat/crypto";
import {
  SOCKET_EVENTS,
  type BlockedUserDTO,
  type CallType,
  type ConversationDTO,
  type DeviceSecurityEventDTO,
  type EncryptedMessageDTO,
  type GroupDTO,
  type GroupDetailsDTO,
  type GroupEpochDTO,
  type GroupEventDTO,
  type GroupMessageDTO,
  type GroupWelcomeDTO,
  type LinkedDeviceSecurityDTO,
  type MessageReceiptDTO,
  type PrivacySettingsDTO,
  type PublicUserDTO,
  type TypingEventPayload,
  type UpdatePrivacySettingsInput
} from "@narayan-chat/shared";
import { WebCryptoManager } from "../services/cryptoManager";
import {
  clearSignalIndexedDb,
  getOrCreateWebDeviceId,
  purgeLegacyLocalStorageSession,
  type StoredWebSession
} from "../services/sessionStorage";
import { createChatSocket, emitSocketAck } from "../services/socketClient";

export type ActiveTab = "chats" | "groups" | "privacy" | "devices";

export interface IncomingCallInfo {
  callId: string;
  conversationId: string;
  fromUserId: string;
  callType: CallType;
}

export type SelectedThread =
  | { kind: "private"; id: string }
  | { kind: "group"; id: string }
  | null;

export interface UIMessageItem {
  id: string;
  clientMessageId: string;
  senderId: string;
  senderDeviceId: string;
  ciphertext: string;
  plaintext: string | null;
  protocolVersion: number;
  createdAt: string;
  expiresAt: string | null;
  status?: "sent" | "delivered" | "read";
  epoch?: number;
}

interface AppContextValue {
  session: StoredWebSession | null;
  api: NarayanApiClient | null;
  socket: Socket | null;
  incomingCall: IncomingCallInfo | null;
  clearIncomingCall: () => void;
  connected: boolean;
  e2eeNote: string | null;
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  selectedThread: SelectedThread;
  selectThread: (thread: SelectedThread) => void;
  conversations: ConversationDTO[];
  groups: GroupDTO[];
  groupDetails: Record<string, GroupDetailsDTO>;
  messagesByThread: Record<string, UIMessageItem[]>;
  typingByConv: Record<string, string | null>;
  privacySettings: PrivacySettingsDTO | null;
  blockedUsers: BlockedUserDTO[];
  linkedDevices: LinkedDeviceSecurityDTO[];
  securityEvents: DeviceSecurityEventDTO[];
  login: (username: string, password: string, deviceName: string) => Promise<void>;
  register: (params: {
    username: string;
    displayName: string;
    email?: string;
    password: string;
    deviceName: string;
  }) => Promise<void>;
  logout: (options?: { wipeLocalSignalDb?: boolean }) => Promise<void>;
  refreshLists: () => Promise<void>;
  refreshPrivacyAndSecurity: () => Promise<void>;
  startPrivateChat: (participantId: string) => Promise<ConversationDTO>;
  sendPrivateText: (conversationId: string, text: string) => Promise<void>;
  sendTyping: (conversationId: string, typing: boolean) => void;
  createGroup: (name: string, description?: string) => Promise<GroupDTO>;
  loadGroupDetails: (groupId: string) => Promise<GroupDetailsDTO | null>;
  addGroupMember: (groupId: string, targetUserId: string) => Promise<void>;
  removeGroupMember: (
    groupId: string,
    targetUserId: string,
    targetDeviceId: string,
    leafIndex: number
  ) => Promise<void>;
  sendGroupText: (groupId: string, text: string) => Promise<void>;
  computeSafetyNumber: (peerUserId: string) => Promise<SafetyNumber | null>;
  updatePrivacy: (patch: UpdatePrivacySettingsInput) => Promise<void>;
  blockUser: (userId: string, reason?: string) => Promise<void>;
  unblockUser: (userId: string) => Promise<void>;
  reportUser: (userId: string, reason: "spam" | "harassment" | "impersonation" | "malware" | "other", details?: string) => Promise<void>;
  revokeDevice: (deviceId: string) => Promise<void>;
  hasMlsState: (mlsGroupId: string) => boolean;
}

const AppContext = createContext<AppContextValue | null>(null);

const WEB_COOKIE_CLIENT_CONFIG = {
  credentials: "include" as RequestCredentials,
  defaultHeaders: { "X-Client-Transport": "web-cookie" }
};

function makeClientMsgId(prefix = "web"): string {
  const rand =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${rand}`;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  // Phase 12: access token lives strictly in RAM; refresh token lives in HttpOnly cookie.
  const [session, setSession] = useState<StoredWebSession | null>(null);
  const [incomingCall, setIncomingCall] = useState<IncomingCallInfo | null>(null);
  const [connected, setConnected] = useState(false);
  const [e2eeNote, setE2eeNote] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>("chats");
  const [selectedThread, setSelectedThread] = useState<SelectedThread>(null);

  const [conversations, setConversations] = useState<ConversationDTO[]>([]);
  const [groups, setGroups] = useState<GroupDTO[]>([]);
  const [groupDetails, setGroupDetails] = useState<Record<string, GroupDetailsDTO>>({});
  const [messagesByThread, setMessagesByThread] = useState<Record<string, UIMessageItem[]>>({});
  const [typingByConv, setTypingByConv] = useState<Record<string, string | null>>({});

  const [privacySettings, setPrivacySettings] = useState<PrivacySettingsDTO | null>(null);
  const [blockedUsers, setBlockedUsers] = useState<BlockedUserDTO[]>([]);
  const [linkedDevices, setLinkedDevices] = useState<LinkedDeviceSecurityDTO[]>([]);
  const [securityEvents, setSecurityEvents] = useState<DeviceSecurityEventDTO[]>([]);

  const socketRef = useRef<Socket | null>(null);
  const cryptoRef = useRef<WebCryptoManager | null>(null);
  const plaintextCacheRef = useRef<Map<string, string>>(new Map());
  const selectedThreadRef = useRef<SelectedThread>(null);
  const groupsRef = useRef<GroupDTO[]>([]);
  const conversationsRef = useRef<ConversationDTO[]>([]);

  useEffect(() => {
    selectedThreadRef.current = selectedThread;
  }, [selectedThread]);

  useEffect(() => {
    groupsRef.current = groups;
  }, [groups]);

  useEffect(() => {
    conversationsRef.current = conversations;
  }, [conversations]);

  const api = useMemo(() => {
    if (!session) return null;
    return new NarayanApiClient({
      baseUrl: `${window.location.origin}/api/v1`,
      getAccessToken: () => session.tokens.accessToken,
      ...WEB_COOKIE_CLIENT_CONFIG
    });
  }, [session]);

  // Silent session restore on page reload via HttpOnly; SameSite=Strict refresh cookie
  useEffect(() => {
    purgeLegacyLocalStorageSession();
    let cancelled = false;
    const anon = new NarayanApiClient({
      baseUrl: `${window.location.origin}/api/v1`,
      ...WEB_COOKIE_CLIENT_CONFIG
    });
    void anon
      .refresh({})
      .then((res) => {
        if (!cancelled) setSession(res);
      })
      .catch(() => {
        // Not signed in or cookie expired — user sees AuthPage
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const clearIncomingCall = useCallback(() => setIncomingCall(null), []);

  const forceClearSession = useCallback(() => {
    socketRef.current?.disconnect();
    socketRef.current = null;
    cryptoRef.current = null;
    plaintextCacheRef.current.clear();
    purgeLegacyLocalStorageSession();
    setIncomingCall(null);
    setSession(null);
    setConnected(false);
    setConversations([]);
    setGroups([]);
    setGroupDetails({});
    setMessagesByThread({});
    setTypingByConv({});
    setPrivacySettings(null);
    setBlockedUsers([]);
    setLinkedDevices([]);
    setSecurityEvents([]);
    setSelectedThread(null);
    setE2eeNote(null);
  }, []);

  const refreshLists = useCallback(async () => {
    if (!api) return;
    const [convRes, groupRes] = await Promise.all([api.listConversations(), api.listGroups()]);
    setConversations(convRes.conversations);
    setGroups(groupRes.groups);
  }, [api]);

  const refreshPrivacyAndSecurity = useCallback(async () => {
    if (!api) return;
    const [pRes, bRes, dRes, eRes] = await Promise.all([
      api.getPrivacySettings(),
      api.listBlockedUsers(),
      api.listLinkedDevicesSecurity(),
      api.listSecurityEvents({ limit: 30 })
    ]);
    setPrivacySettings(pRes.settings);
    setBlockedUsers(bRes.blocked);
    setLinkedDevices(dRes.devices);
    setSecurityEvents(eRes.events);
  }, [api]);

  const upsertPrivateMessage = useCallback(
    (msg: EncryptedMessageDTO, plaintext: string | null) => {
      if (plaintext !== null) {
        plaintextCacheRef.current.set(msg.clientMessageId, plaintext);
        plaintextCacheRef.current.set(msg.id, plaintext);
        void cryptoRef.current?.cachePlaintext(msg.clientMessageId, plaintext);
        void cryptoRef.current?.cachePlaintext(msg.id, plaintext);
      }
      const resolvedPlain =
        plaintext ??
        plaintextCacheRef.current.get(msg.id) ??
        plaintextCacheRef.current.get(msg.clientMessageId) ??
        cryptoRef.current?.getCachedPlaintext(msg.id) ??
        cryptoRef.current?.getCachedPlaintext(msg.clientMessageId) ??
        null;

      const item: UIMessageItem = {
        id: msg.id,
        clientMessageId: msg.clientMessageId,
        senderId: msg.senderId,
        senderDeviceId: msg.senderDeviceId,
        ciphertext: msg.ciphertext,
        plaintext: resolvedPlain,
        protocolVersion: msg.protocolVersion,
        createdAt: msg.createdAt,
        expiresAt: msg.expiresAt,
        status: "sent"
      };

      setMessagesByThread((prev) => {
        const list = prev[msg.conversationId] ?? [];
        if (list.some((m) => m.id === msg.id || m.clientMessageId === msg.clientMessageId)) {
          return {
            ...prev,
            [msg.conversationId]: list.map((m) =>
              m.id === msg.id || m.clientMessageId === msg.clientMessageId
                ? { ...m, ...item, plaintext: item.plaintext ?? m.plaintext, status: m.status ?? "sent" }
                : m
            )
          };
        }
        return {
          ...prev,
          [msg.conversationId]: [...list, item]
        };
      });
    },
    []
  );

  const upsertGroupMessage = useCallback(
    (msg: GroupMessageDTO, plaintext: string | null) => {
      if (plaintext !== null) {
        plaintextCacheRef.current.set(msg.clientMessageId, plaintext);
        plaintextCacheRef.current.set(msg.id, plaintext);
        void cryptoRef.current?.cachePlaintext(msg.clientMessageId, plaintext);
        void cryptoRef.current?.cachePlaintext(msg.id, plaintext);
      }
      const resolvedPlain =
        plaintext ??
        plaintextCacheRef.current.get(msg.id) ??
        plaintextCacheRef.current.get(msg.clientMessageId) ??
        cryptoRef.current?.getCachedPlaintext(msg.id) ??
        cryptoRef.current?.getCachedPlaintext(msg.clientMessageId) ??
        null;

      const item: UIMessageItem = {
        id: msg.id,
        clientMessageId: msg.clientMessageId,
        senderId: msg.senderId,
        senderDeviceId: msg.senderDeviceId,
        ciphertext: msg.ciphertext,
        plaintext: resolvedPlain,
        protocolVersion: msg.protocolVersion,
        createdAt: msg.createdAt,
        expiresAt: null,
        epoch: msg.epoch
      };

      setMessagesByThread((prev) => {
        const list = prev[msg.groupId] ?? [];
        if (list.some((m) => m.id === msg.id || m.clientMessageId === msg.clientMessageId)) {
          return {
            ...prev,
            [msg.groupId]: list.map((m) =>
              m.id === msg.id || m.clientMessageId === msg.clientMessageId
                ? { ...m, ...item, plaintext: item.plaintext ?? m.plaintext }
                : m
            )
          };
        }
        return {
          ...prev,
          [msg.groupId]: [...list, item]
        };
      });
    },
    []
  );

  // Initialize API, Crypto (Signal + MLS), and Socket.IO when session becomes active
  useEffect(() => {
    if (!session || !api) return;
    let cancelled = false;

    const mgr = new WebCryptoManager({
      userId: session.user.id,
      deviceId: session.device.deviceId,
      api
    });
    cryptoRef.current = mgr;

    void (async () => {
      try {
        // Validate token & boot crypto
        await api.me();
        const cryptoInit = await mgr.init();
        if (cancelled) return;
        setE2eeNote(cryptoInit.keysNote);

        // Drain any pending MLS welcomes for this device
        try {
          const { welcomes } = await api.listGroupWelcomes();
          for (const w of welcomes) {
            await mgr.joinFromWelcome(w);
          }
        } catch {
          // Non-fatal
        }

        await Promise.all([refreshLists(), refreshPrivacyAndSecurity()]);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiClientError && err.status === 401) {
          forceClearSession();
        }
      }
    })();

    const socket = createChatSocket(session.tokens.accessToken);
    socketRef.current = socket;

    socket.on("connect", () => {
      setConnected(true);
    });

    socket.on("disconnect", () => {
      setConnected(false);
    });

    socket.on("connect_error", (err) => {
      setConnected(false);
      if (err.message.includes("DEVICE_REVOKED") || err.message.includes("SESSION_REVOKED")) {
        forceClearSession();
      }
    });

    socket.on(
      SOCKET_EVENTS.CALL_INVITE,
      (payload: { callId: string; conversationId: string; fromUserId: string; type?: CallType; call?: { type?: CallType } }) => {
        if (payload.fromUserId === session.user.id) return;
        setIncomingCall({
          callId: payload.callId,
          conversationId: payload.conversationId,
          fromUserId: payload.fromUserId,
          callType: payload.type ?? payload.call?.type ?? "audio"
        });
      }
    );

    socket.on(SOCKET_EVENTS.MESSAGE_NEW, (msg: EncryptedMessageDTO) => {
      void (async () => {
        try {
          const plain =
            msg.senderId === session.user.id
              ? plaintextCacheRef.current.get(msg.clientMessageId) ?? null
              : await mgr.decryptPrivateMessage(msg);
          upsertPrivateMessage(msg, plain);
          void refreshLists().catch(() => undefined);

          if (msg.senderId !== session.user.id) {
            const active = selectedThreadRef.current;
            const isOpen = active?.kind === "private" && active.id === msg.conversationId;
            socket.emit(SOCKET_EVENTS.MESSAGE_DELIVERED, { messageId: msg.id });
            if (isOpen) {
              socket.emit(SOCKET_EVENTS.MESSAGE_READ, { messageId: msg.id });
            }
          }
        } catch (err) {
          console.error("Failed to handle incoming private message:", err);
        }
      })();
    });

    const handleReceipt = (receipt: MessageReceiptDTO) => {
      setMessagesByThread((prev) => {
        const list = prev[receipt.conversationId];
        if (!list) return prev;
        return {
          ...prev,
          [receipt.conversationId]: list.map((m) =>
            m.id === receipt.messageId
              ? {
                  ...m,
                  status: m.status === "read" ? "read" : receipt.status
                }
              : m
          )
        };
      });
    };

    socket.on(SOCKET_EVENTS.MESSAGE_DELIVERED, handleReceipt);
    socket.on(SOCKET_EVENTS.MESSAGE_READ, handleReceipt);

    socket.on(SOCKET_EVENTS.TYPING_START, (payload: TypingEventPayload) => {
      if (payload.userId === session.user.id) return;
      setTypingByConv((prev) => ({ ...prev, [payload.conversationId]: payload.userId }));
    });

    socket.on(SOCKET_EVENTS.TYPING_STOP, (payload: TypingEventPayload) => {
      setTypingByConv((prev) => ({ ...prev, [payload.conversationId]: null }));
    });

    socket.on(SOCKET_EVENTS.GROUP_WELCOME_NEW, (welcome: GroupWelcomeDTO) => {
      void (async () => {
        try {
          await mgr.joinFromWelcome(welcome);
          await refreshLists();
        } catch (err) {
          console.error("Failed to process group welcome:", err);
        }
      })();
    });

    socket.on(SOCKET_EVENTS.GROUP_COMMIT_NEW, (epoch: GroupEpochDTO) => {
      void (async () => {
        try {
          const grp = groupsRef.current.find((g) => g.id === epoch.groupId);
          if (grp) {
            await mgr.applyGroupCommit(grp.mlsGroupId, epoch);
          }
          await refreshLists();
        } catch (err) {
          console.error("Failed to process group commit:", err);
        }
      })();
    });

    socket.on(SOCKET_EVENTS.GROUP_MESSAGE_NEW, (msg: GroupMessageDTO) => {
      void (async () => {
        try {
          const grp = groupsRef.current.find((g) => g.id === msg.groupId);
          const plain =
            msg.senderId === session.user.id && msg.senderDeviceId === session.device.deviceId
              ? plaintextCacheRef.current.get(msg.clientMessageId) ?? null
              : grp
                ? await mgr.decryptGroupMessage(grp.mlsGroupId, msg)
                : null;
          upsertGroupMessage(msg, plain);
        } catch (err) {
          console.error("Failed to handle incoming group message:", err);
        }
      })();
    });

    socket.on(SOCKET_EVENTS.GROUP_EVENT_NEW, (_event: GroupEventDTO) => {
      void refreshLists().catch(() => undefined);
    });

    socket.on(SOCKET_EVENTS.PRIVACY_SETTINGS_UPDATED, (settings: PrivacySettingsDTO) => {
      setPrivacySettings(settings);
    });

    socket.on(SOCKET_EVENTS.SECURITY_EVENT_NEW, (event: DeviceSecurityEventDTO) => {
      setSecurityEvents((prev) => [event, ...prev.filter((e) => e.id !== event.id)].slice(0, 50));
      if (event.eventType === "device_unknown_alert" || event.eventType === "device_revoked" || event.eventType === "remote_logout") {
        void refreshPrivacyAndSecurity().catch(() => undefined);
      }
    });

    socket.on(SOCKET_EVENTS.SIGNAL_SESSION_RESET, (payload: { userId: string }) => {
      void mgr.resetPeerSession(payload.userId).catch(() => undefined);
    });

    return () => {
      cancelled = true;
      socket.disconnect();
      socketRef.current = null;
    };
  }, [
    session,
    api,
    forceClearSession,
    refreshLists,
    refreshPrivacyAndSecurity,
    upsertPrivateMessage,
    upsertGroupMessage
  ]);

  const loadThreadMessages = useCallback(
    async (thread: SelectedThread) => {
      if (!thread || !api) return;
      const mgr = cryptoRef.current;

      if (thread.kind === "private") {
        const res = await api.listMessages(thread.id, { limit: 50 });
        const ordered = [...res.messages].reverse();
        const items: UIMessageItem[] = [];
        for (const msg of ordered) {
          let plain =
            plaintextCacheRef.current.get(msg.id) ??
            plaintextCacheRef.current.get(msg.clientMessageId) ??
            mgr?.getCachedPlaintext(msg.id) ??
            mgr?.getCachedPlaintext(msg.clientMessageId) ??
            null;
          if (!plain && mgr && msg.senderId !== session?.user.id) {
            plain = await mgr.decryptPrivateMessage(msg);
            if (plain) {
              plaintextCacheRef.current.set(msg.id, plain);
              plaintextCacheRef.current.set(msg.clientMessageId, plain);
            }
          }
          items.push({
            id: msg.id,
            clientMessageId: msg.clientMessageId,
            senderId: msg.senderId,
            senderDeviceId: msg.senderDeviceId,
            ciphertext: msg.ciphertext,
            plaintext: plain,
            protocolVersion: msg.protocolVersion,
            createdAt: msg.createdAt,
            expiresAt: msg.expiresAt
          });
        }
        setMessagesByThread((prev) => ({ ...prev, [thread.id]: items }));
      } else {
        const grp = groupsRef.current.find((g) => g.id === thread.id);
        const [details, res] = await Promise.all([
          api.getGroup(thread.id),
          api.listGroupMessages(thread.id, { limit: 50 })
        ]);
        setGroupDetails((prev) => ({ ...prev, [thread.id]: details }));

        const ordered = [...res.messages].reverse();
        const items: UIMessageItem[] = [];
        for (const msg of ordered) {
          let plain =
            plaintextCacheRef.current.get(msg.id) ??
            plaintextCacheRef.current.get(msg.clientMessageId) ??
            mgr?.getCachedPlaintext(msg.id) ??
            mgr?.getCachedPlaintext(msg.clientMessageId) ??
            null;
          if (!plain && mgr && grp && msg.senderId !== session?.user.id) {
            plain = await mgr.decryptGroupMessage(grp.mlsGroupId, msg);
            if (plain) {
              plaintextCacheRef.current.set(msg.id, plain);
              plaintextCacheRef.current.set(msg.clientMessageId, plain);
            }
          }
          items.push({
            id: msg.id,
            clientMessageId: msg.clientMessageId,
            senderId: msg.senderId,
            senderDeviceId: msg.senderDeviceId,
            ciphertext: msg.ciphertext,
            plaintext: plain,
            protocolVersion: msg.protocolVersion,
            createdAt: msg.createdAt,
            expiresAt: null,
            epoch: msg.epoch
          });
        }
        setMessagesByThread((prev) => ({ ...prev, [thread.id]: items }));
      }
    },
    [api, session?.user.id]
  );

  const selectThread = useCallback(
    (thread: SelectedThread) => {
      setSelectedThread(thread);
      if (thread) {
        void loadThreadMessages(thread).catch((err) => {
          if (err instanceof ApiClientError && err.status === 401) {
            forceClearSession();
            return;
          }
          setE2eeNote(err instanceof Error ? err.message : "Failed to load messages.");
        });
      }
    },
    [loadThreadMessages, forceClearSession]
  );

  const login = useCallback(async (username: string, password: string, deviceName: string) => {
    const anon = new NarayanApiClient({
      baseUrl: `${window.location.origin}/api/v1`,
      ...WEB_COOKIE_CLIENT_CONFIG
    });
    const deviceId = getOrCreateWebDeviceId();
    const res = await anon.login({
      username: username.trim().toLowerCase(),
      password,
      device: { deviceId, deviceName: deviceName.trim() || "Web Browser" }
    });
    setSession(res);
    setActiveTab("chats");
  }, []);

  const register = useCallback(
    async (params: {
      username: string;
      displayName: string;
      email?: string;
      password: string;
      deviceName: string;
    }) => {
      const anon = new NarayanApiClient({
        baseUrl: `${window.location.origin}/api/v1`,
        ...WEB_COOKIE_CLIENT_CONFIG
      });
      const deviceId = getOrCreateWebDeviceId();
      const res = await anon.register({
        username: params.username.trim().toLowerCase(),
        displayName: params.displayName.trim(),
        ...(params.email?.trim() ? { email: params.email.trim().toLowerCase() } : {}),
        password: params.password,
        device: { deviceId, deviceName: params.deviceName.trim() || "Web Browser" }
      });
      setSession(res);
      setActiveTab("chats");
    },
    []
  );

  const logout = useCallback(
    async (options?: { wipeLocalSignalDb?: boolean }) => {
      try {
        await api?.logout({});
      } catch {
        // Clear local state regardless
      }
      if (options?.wipeLocalSignalDb) {
        await clearSignalIndexedDb();
      }
      forceClearSession();
    },
    [api, forceClearSession]
  );

  const startPrivateChat = useCallback(
    async (participantId: string) => {
      if (!api) throw new Error("Not authenticated");
      const { conversation } = await api.createPrivateConversation({ participantId });
      await refreshLists();
      setActiveTab("chats");
      selectThread({ kind: "private", id: conversation.id });
      return conversation;
    },
    [api, refreshLists, selectThread]
  );

  const sendPrivateText = useCallback(
    async (conversationId: string, text: string) => {
      const mgr = cryptoRef.current;
      const socket = socketRef.current;
      if (!mgr || !api || !session) throw new Error("Client not ready");

      const conv = conversationsRef.current.find((c) => c.id === conversationId);
      const peerId = conv?.participants.find((p) => p !== session.user.id);
      if (!peerId) throw new Error("Could not resolve recipient");

      const env = await mgr.encryptPrivateMessage(peerId, text);
      const clientMessageId = makeClientMsgId("web-sig");
      plaintextCacheRef.current.set(clientMessageId, text);

      if (socket?.connected) {
        const ack = await emitSocketAck<{ message: EncryptedMessageDTO; duplicate: boolean }>(
          socket,
          SOCKET_EVENTS.MESSAGE_SEND,
          {
            conversationId,
            clientMessageId,
            type: "text",
            ciphertext: env.ciphertext,
            protocolVersion: env.protocolVersion
          }
        );
        if (!ack.ok) {
          throw new Error(ack.error.message);
        }
        upsertPrivateMessage(ack.data.message, text);
      } else {
        const res = await api.sendMessage({
          conversationId,
          clientMessageId,
          type: "text",
          ciphertext: env.ciphertext,
          protocolVersion: env.protocolVersion
        });
        upsertPrivateMessage(res.message, text);
      }
      void refreshLists();
    },
    [api, session, upsertPrivateMessage, refreshLists]
  );

  const sendTyping = useCallback((conversationId: string, typing: boolean) => {
    const socket = socketRef.current;
    if (!socket?.connected) return;
    socket.emit(typing ? SOCKET_EVENTS.TYPING_START : SOCKET_EVENTS.TYPING_STOP, {
      conversationId
    });
  }, []);

  const createGroup = useCallback(
    async (name: string, description = "") => {
      const mgr = cryptoRef.current;
      if (!mgr) throw new Error("MLS client not ready");
      const group = await mgr.createMlsGroup(name, description);
      await refreshLists();
      setActiveTab("groups");
      selectThread({ kind: "group", id: group.id });
      return group;
    },
    [refreshLists, selectThread]
  );

  const loadGroupDetails = useCallback(
    async (groupId: string) => {
      if (!api) return null;
      const details = await api.getGroup(groupId);
      setGroupDetails((prev) => ({ ...prev, [groupId]: details }));
      return details;
    },
    [api]
  );

  const addGroupMember = useCallback(
    async (groupId: string, targetUserId: string) => {
      const mgr = cryptoRef.current;
      const grp = groupsRef.current.find((g) => g.id === groupId);
      if (!mgr || !grp) throw new Error("Group not found");
      await mgr.addMemberToGroup(groupId, grp.mlsGroupId, targetUserId);
      await Promise.all([refreshLists(), loadGroupDetails(groupId)]);
    },
    [refreshLists, loadGroupDetails]
  );

  const removeGroupMember = useCallback(
    async (groupId: string, targetUserId: string, targetDeviceId: string, leafIndex: number) => {
      const mgr = cryptoRef.current;
      const grp = groupsRef.current.find((g) => g.id === groupId);
      if (!mgr || !grp) throw new Error("Group not found");
      await mgr.removeMemberFromGroup(groupId, grp.mlsGroupId, targetUserId, targetDeviceId, leafIndex);
      await Promise.all([refreshLists(), loadGroupDetails(groupId)]);
    },
    [refreshLists, loadGroupDetails]
  );

  const sendGroupText = useCallback(
    async (groupId: string, text: string) => {
      const mgr = cryptoRef.current;
      const socket = socketRef.current;
      const grp = groupsRef.current.find((g) => g.id === groupId);
      if (!mgr || !api || !grp) throw new Error("Group not ready");

      const encrypted = await mgr.encryptGroupMessage(grp.mlsGroupId, text);
      const clientMessageId = makeClientMsgId("web-mls");
      plaintextCacheRef.current.set(clientMessageId, text);

      if (socket?.connected) {
        const ack = await emitSocketAck<{ message: GroupMessageDTO; duplicate: boolean }>(
          socket,
          SOCKET_EVENTS.GROUP_MESSAGE_SEND,
          {
            groupId,
            clientMessageId,
            epoch: encrypted.epoch,
            type: "text",
            ciphertext: encrypted.ciphertext
          }
        );
        if (!ack.ok) {
          throw new Error(ack.error.message);
        }
        upsertGroupMessage(ack.data.message, text);
      } else {
        const res = await api.sendGroupMessage(groupId, {
          clientMessageId,
          epoch: encrypted.epoch,
          type: "text",
          ciphertext: encrypted.ciphertext
        });
        upsertGroupMessage(res.message, text);
      }
    },
    [api, upsertGroupMessage]
  );

  const computeSafetyNumber = useCallback(async (peerUserId: string) => {
    return (await cryptoRef.current?.computeSafetyNumber(peerUserId)) ?? null;
  }, []);

  const updatePrivacy = useCallback(
    async (patch: UpdatePrivacySettingsInput) => {
      if (!api) return;
      const res = await api.updatePrivacySettings(patch);
      setPrivacySettings(res.settings);
    },
    [api]
  );

  const blockUser = useCallback(
    async (userId: string, reason?: string) => {
      if (!api) return;
      await api.blockUser(userId, reason ? { reason } : {});
      await refreshPrivacyAndSecurity();
    },
    [api, refreshPrivacyAndSecurity]
  );

  const unblockUser = useCallback(
    async (userId: string) => {
      if (!api) return;
      await api.unblockUser(userId);
      await refreshPrivacyAndSecurity();
    },
    [api, refreshPrivacyAndSecurity]
  );

  const reportUser = useCallback(
    async (
      userId: string,
      reason: "spam" | "harassment" | "impersonation" | "malware" | "other",
      details?: string
    ) => {
      if (!api) return;
      await api.reportUser(userId, { reason, ...(details ? { details } : {}) });
    },
    [api]
  );

  const revokeDevice = useCallback(
    async (deviceId: string) => {
      if (!api) return;
      await api.revokeLinkedDeviceSecurity(deviceId);
      if (deviceId === session?.device.deviceId) {
        forceClearSession();
        return;
      }
      await refreshPrivacyAndSecurity();
    },
    [api, session?.device.deviceId, forceClearSession, refreshPrivacyAndSecurity]
  );

  const hasMlsState = useCallback((mlsGroupId: string) => {
    return Boolean(cryptoRef.current?.hasMlsGroup(mlsGroupId));
  }, []);

  const value: AppContextValue = {
    session,
    api,
    socket: socketRef.current,
    incomingCall,
    clearIncomingCall,
    connected,
    e2eeNote,
    activeTab,
    setActiveTab,
    selectedThread,
    selectThread,
    conversations,
    groups,
    groupDetails,
    messagesByThread,
    typingByConv,
    privacySettings,
    blockedUsers,
    linkedDevices,
    securityEvents,
    login,
    register,
    logout,
    refreshLists,
    refreshPrivacyAndSecurity,
    startPrivateChat,
    sendPrivateText,
    sendTyping,
    createGroup,
    loadGroupDetails,
    addGroupMember,
    removeGroupMember,
    sendGroupText,
    computeSafetyNumber,
    updatePrivacy,
    blockUser,
    unblockUser,
    reportUser,
    revokeDevice,
    hasMlsState
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
