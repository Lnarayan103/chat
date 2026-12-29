import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { Socket } from "socket.io-client";
import * as Crypto from "expo-crypto";
import { ApiClientError, NarayanApiClient } from "@narayan-chat/api-client";
import {
  SOCKET_EVENTS,
  type AuthSessionResponse,
  type BlockedUserDTO,
  type ConversationDTO,
  type DeviceSecurityEventDTO,
  type EncryptedMessageDTO,
  type GroupDTO,
  type GroupMessageDTO,
  type LinkedDeviceSecurityDTO,
  type PrivacySettingsDTO,
  type UpdatePrivacySettingsInput
} from "@narayan-chat/shared";
import {
  AndroidCryptoManager,
  type AndroidCryptoStatus
} from "../crypto/androidCryptoManager";
import { getAndroidKeystoreCapabilityReport } from "../crypto/androidSqlCipherVault";
import { createMobileSocket } from "../services/socket";
import {
  DEFAULT_SERVER_URL,
  clearSecureSession,
  getOrCreateAndroidDeviceId,
  loadSecureSession,
  loadServerUrl,
  saveSecureSession,
  saveServerUrl
} from "../storage/secureSession";

export interface MobileMessageItem {
  id: string;
  clientMessageId: string;
  senderId: string;
  senderDeviceId: string;
  ciphertext: string;
  plaintext: string | null;
  protocolVersion: number;
  epoch?: number;
  createdAt: string;
}

const INITIAL_CRYPTO_STATUS: AndroidCryptoStatus = {
  ready: false,
  signalReady: false,
  mlsReady: false,
  sqlCipherProvider: null,
  sqlCipherVersion: null,
  mlsProvider: null,
  keystore: getAndroidKeystoreCapabilityReport(),
  selfTest: null,
  errorCode: null,
  errorMessage: null,
  notes: []
};

interface MobileContextValue {
  booting: boolean;
  serverUrl: string;
  session: AuthSessionResponse | null;
  api: NarayanApiClient | null;
  connected: boolean;
  cryptoStatus: AndroidCryptoStatus;
  conversations: ConversationDTO[];
  groups: GroupDTO[];
  messagesByThread: Record<string, MobileMessageItem[]>;
  privacySettings: PrivacySettingsDTO | null;
  blockedUsers: BlockedUserDTO[];
  linkedDevices: LinkedDeviceSecurityDTO[];
  securityEvents: DeviceSecurityEventDTO[];
  typingByConv: Record<string, boolean>;
  setServerUrl: (url: string) => Promise<void>;
  login: (username: string, password: string, deviceName: string, urlOverride?: string) => Promise<void>;
  register: (params: {
    username: string;
    displayName: string;
    password: string;
    deviceName: string;
    email?: string;
    urlOverride?: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
  refreshAll: () => Promise<void>;
  loadThreadMessages: (kind: "private" | "group", id: string) => Promise<void>;
  sendPrivateText: (conversationId: string, peerUserId: string, text: string) => Promise<void>;
  sendGroupText: (groupId: string, mlsGroupId: string, text: string) => Promise<void>;
  resetCorruptedStores: () => Promise<void>;
  startPrivateChat: (participantId: string) => Promise<ConversationDTO>;
  updatePrivacy: (patch: UpdatePrivacySettingsInput) => Promise<void>;
  unblockUser: (userId: string) => Promise<void>;
  revokeDevice: (deviceId: string) => Promise<void>;
}

const MobileContext = createContext<MobileContextValue | null>(null);

export function MobileProvider({ children }: { children: React.ReactNode }) {
  const [booting, setBooting] = useState(true);
  const [serverUrl, setServerUrlState] = useState(DEFAULT_SERVER_URL);
  const [session, setSession] = useState<AuthSessionResponse | null>(null);
  const [connected, setConnected] = useState(false);
  const [cryptoStatus, setCryptoStatus] = useState<AndroidCryptoStatus>(INITIAL_CRYPTO_STATUS);

  const [conversations, setConversations] = useState<ConversationDTO[]>([]);
  const [groups, setGroups] = useState<GroupDTO[]>([]);
  const [messagesByThread, setMessagesByThread] = useState<Record<string, MobileMessageItem[]>>({});
  const [privacySettings, setPrivacySettings] = useState<PrivacySettingsDTO | null>(null);
  const [blockedUsers, setBlockedUsers] = useState<BlockedUserDTO[]>([]);
  const [linkedDevices, setLinkedDevices] = useState<LinkedDeviceSecurityDTO[]>([]);
  const [securityEvents, setSecurityEvents] = useState<DeviceSecurityEventDTO[]>([]);
  const [typingByConv, setTypingByConv] = useState<Record<string, boolean>>({});

  const socketRef = useRef<Socket | null>(null);
  const cryptoRef = useRef<AndroidCryptoManager | null>(null);
  const groupsRef = useRef<GroupDTO[]>([]);

  useEffect(() => {
    groupsRef.current = groups;
  }, [groups]);

  // Restore server URL & SecureStore session on app launch
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [url, saved] = await Promise.all([loadServerUrl(), loadSecureSession()]);
        if (!active) return;
        setServerUrlState(url);
        if (saved) setSession(saved);
      } finally {
        if (active) setBooting(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const api = useMemo(() => {
    if (!session) return null;
    return new NarayanApiClient({
      baseUrl: `${serverUrl}/api/v1`,
      getAccessToken: () => session.tokens.accessToken
    });
  }, [session, serverUrl]);

  const upsertPrivateMessage = useCallback(
    (msg: EncryptedMessageDTO, plaintext: string | null) => {
      if (plaintext !== null) {
        void cryptoRef.current?.cachePlaintext(msg.id, plaintext);
        void cryptoRef.current?.cachePlaintext(msg.clientMessageId, plaintext);
      }
      const resolved =
        plaintext ??
        cryptoRef.current?.getCachedPlaintext(msg.id) ??
        cryptoRef.current?.getCachedPlaintext(msg.clientMessageId) ??
        null;

      const item: MobileMessageItem = {
        id: msg.id,
        clientMessageId: msg.clientMessageId,
        senderId: msg.senderId,
        senderDeviceId: msg.senderDeviceId,
        ciphertext: msg.ciphertext,
        plaintext: resolved,
        protocolVersion: msg.protocolVersion,
        createdAt: msg.createdAt
      };
      setMessagesByThread((prev) => {
        const list = prev[msg.conversationId] ?? [];
        const existingIdx = list.findIndex(
          (m) => m.id === msg.id || m.clientMessageId === msg.clientMessageId
        );
        if (existingIdx >= 0) {
          const next = [...list];
          next[existingIdx] = {
            ...next[existingIdx]!,
            ...item,
            plaintext: item.plaintext ?? next[existingIdx]!.plaintext
          };
          return { ...prev, [msg.conversationId]: next };
        }
        return { ...prev, [msg.conversationId]: [...list, item] };
      });
    },
    []
  );

  const upsertGroupMessage = useCallback((msg: GroupMessageDTO, plaintext: string | null) => {
    if (plaintext !== null) {
      void cryptoRef.current?.cachePlaintext(msg.id, plaintext);
      void cryptoRef.current?.cachePlaintext(msg.clientMessageId, plaintext);
    }
    const resolved =
      plaintext ??
      cryptoRef.current?.getCachedPlaintext(msg.id) ??
      cryptoRef.current?.getCachedPlaintext(msg.clientMessageId) ??
      null;

    const item: MobileMessageItem = {
      id: msg.id,
      clientMessageId: msg.clientMessageId,
      senderId: msg.senderId,
      senderDeviceId: msg.senderDeviceId,
      ciphertext: msg.ciphertext,
      plaintext: resolved,
      protocolVersion: msg.protocolVersion,
      epoch: msg.epoch,
      createdAt: msg.createdAt
    };
    setMessagesByThread((prev) => {
      const list = prev[msg.groupId] ?? [];
      const existingIdx = list.findIndex(
        (m) => m.id === msg.id || m.clientMessageId === msg.clientMessageId
      );
      if (existingIdx >= 0) {
        const next = [...list];
        next[existingIdx] = {
          ...next[existingIdx]!,
          ...item,
          plaintext: item.plaintext ?? next[existingIdx]!.plaintext
        };
        return { ...prev, [msg.groupId]: next };
      }
      return { ...prev, [msg.groupId]: [...list, item] };
    });
  }, []);

  const forceClear = useCallback(async () => {
    socketRef.current?.disconnect();
    socketRef.current = null;
    await cryptoRef.current?.close();
    cryptoRef.current = null;
    setCryptoStatus(INITIAL_CRYPTO_STATUS);
    await clearSecureSession();
    setSession(null);
    setConnected(false);
    setConversations([]);
    setGroups([]);
    setMessagesByThread({});
    setPrivacySettings(null);
    setBlockedUsers([]);
    setLinkedDevices([]);
    setSecurityEvents([]);
    setTypingByConv({});
  }, []);

  const syncPendingMlsState = useCallback(
    async (clientApi: NarayanApiClient, mgr: AndroidCryptoManager, activeGroups: GroupDTO[]) => {
      try {
        const { welcomes } = await clientApi.listGroupWelcomes();
        for (const w of welcomes) {
          await mgr.joinFromWelcome(w);
        }
      } catch {
        // Non-fatal sync failure
      }
      for (const g of activeGroups) {
        if (!mgr.hasMlsGroup(g.mlsGroupId)) continue;
        try {
          const { epochs } = await clientApi.getGroupEpochs(g.id, -1);
          for (const ep of epochs) {
            if (ep.commitMessage) {
              await mgr.applyGroupCommit(g.mlsGroupId, ep);
            }
          }
        } catch {
          // Skip groups we can no longer query
        }
      }
    },
    []
  );

  const refreshAll = useCallback(async () => {
    if (!api) return;
    const [convRes, grpRes, pRes, bRes, dRes, eRes] = await Promise.all([
      api.listConversations(),
      api.listGroups(),
      api.getPrivacySettings(),
      api.listBlockedUsers(),
      api.listLinkedDevicesSecurity(),
      api.listSecurityEvents({ limit: 30 })
    ]);
    setConversations(convRes.conversations);
    setGroups(grpRes.groups);
    setPrivacySettings(pRes.settings);
    setBlockedUsers(bRes.blocked);
    setLinkedDevices(dRes.devices);
    setSecurityEvents(eRes.events);
    if (cryptoRef.current && cryptoStatus.ready) {
      await syncPendingMlsState(api, cryptoRef.current, grpRes.groups);
    }
  }, [api, cryptoStatus.ready, syncPendingMlsState]);

  const initCrypto = useCallback(
    async (activeSession: AuthSessionResponse, clientApi: NarayanApiClient) => {
      await cryptoRef.current?.close();
      const mgr = new AndroidCryptoManager({
        userId: activeSession.user.id,
        deviceId: activeSession.device.deviceId,
        api: clientApi
      });
      cryptoRef.current = mgr;
      const status = await mgr.init();
      setCryptoStatus(status);
      if (status.ready) {
        await syncPendingMlsState(clientApi, mgr, groupsRef.current);
      }
    },
    [syncPendingMlsState]
  );

  // Verify token (with refresh fallback), initialize SQLCipher E2EE, and connect Socket.IO
  useEffect(() => {
    if (!session || !api) return;
    let cancelled = false;

    void (async () => {
      try {
        await api.me();
        if (cancelled) return;
        await initCrypto(session, api);
        if (!cancelled) await refreshAll();
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiClientError && err.status === 401) {
          try {
            const anon = new NarayanApiClient({ baseUrl: `${serverUrl}/api/v1` });
            const rotated = await anon.refresh({ refreshToken: session.tokens.refreshToken });
            await saveSecureSession(rotated);
            if (!cancelled) setSession(rotated);
          } catch {
            if (!cancelled) await forceClear();
          }
        }
      }
    })();

    const socket = createMobileSocket(serverUrl, session.tokens.accessToken);
    socketRef.current = socket;

    socket.on("connect", () => setConnected(true));
    socket.on("disconnect", () => setConnected(false));
    socket.on("connect_error", (err) => {
      setConnected(false);
      if (err.message.includes("DEVICE_REVOKED") || err.message.includes("SESSION_REVOKED")) {
        void forceClear();
      }
    });

    socket.on(SOCKET_EVENTS.MESSAGE_NEW, (msg: EncryptedMessageDTO) => {
      void (async () => {
        const plain =
          msg.senderId === session.user.id
            ? null
            : (await cryptoRef.current?.decryptPrivateMessage(msg)) ?? null;
        upsertPrivateMessage(msg, plain);
        void refreshAll();
      })();
    });

    socket.on(SOCKET_EVENTS.GROUP_MESSAGE_NEW, (msg: GroupMessageDTO) => {
      void (async () => {
        const group = groupsRef.current.find((g) => g.id === msg.groupId);
        const plain =
          group && cryptoRef.current
            ? await cryptoRef.current.decryptGroupMessage(group.mlsGroupId, msg)
            : null;
        upsertGroupMessage(msg, plain);
        void refreshAll();
      })();
    });

    socket.on(SOCKET_EVENTS.GROUP_EVENT_NEW, () => void refreshAll());
    socket.on(SOCKET_EVENTS.TYPING_START, (p: { conversationId: string; userId: string }) => {
      if (p.userId !== session.user.id) {
        setTypingByConv((prev) => ({ ...prev, [p.conversationId]: true }));
      }
    });
    socket.on(SOCKET_EVENTS.TYPING_STOP, (p: { conversationId: string }) => {
      setTypingByConv((prev) => ({ ...prev, [p.conversationId]: false }));
    });
    socket.on(SOCKET_EVENTS.PRIVACY_SETTINGS_UPDATED, (settings: PrivacySettingsDTO) => {
      setPrivacySettings(settings);
    });
    socket.on(SOCKET_EVENTS.SECURITY_EVENT_NEW, (event: DeviceSecurityEventDTO) => {
      setSecurityEvents((prev) => [event, ...prev.filter((e) => e.id !== event.id)].slice(0, 40));
      void refreshAll();
    });

    return () => {
      cancelled = true;
      socket.disconnect();
      socketRef.current = null;
    };
  }, [session, api, serverUrl, refreshAll, forceClear, initCrypto, upsertPrivateMessage, upsertGroupMessage]);

  const loadThreadMessages = useCallback(
    async (kind: "private" | "group", id: string) => {
      if (!api) return;
      const mgr = cryptoRef.current;
      if (kind === "private") {
        const res = await api.listMessages(id, { limit: 50 });
        const ordered = [...res.messages].reverse();
        const items: MobileMessageItem[] = [];
        for (const msg of ordered) {
          let plain =
            mgr?.getCachedPlaintext(msg.id) ?? mgr?.getCachedPlaintext(msg.clientMessageId) ?? null;
          if (!plain && msg.senderId !== session?.user.id && mgr && cryptoStatus.ready) {
            plain = await mgr.decryptPrivateMessage(msg);
          }
          items.push({
            id: msg.id,
            clientMessageId: msg.clientMessageId,
            senderId: msg.senderId,
            senderDeviceId: msg.senderDeviceId,
            ciphertext: msg.ciphertext,
            plaintext: plain,
            protocolVersion: msg.protocolVersion,
            createdAt: msg.createdAt
          });
        }
        setMessagesByThread((prev) => ({ ...prev, [id]: items }));
        return;
      }

      const group = groupsRef.current.find((g) => g.id === id);
      if (group && mgr && cryptoStatus.ready) {
        await syncPendingMlsState(api, mgr, [group]);
      }
      const res = await api.listGroupMessages(id, { limit: 50 });
      const ordered = [...res.messages].reverse();
      const items: MobileMessageItem[] = [];
      for (const msg of ordered) {
        let plain =
          mgr?.getCachedPlaintext(msg.id) ?? mgr?.getCachedPlaintext(msg.clientMessageId) ?? null;
        if (!plain && group && mgr && cryptoStatus.ready) {
          plain = await mgr.decryptGroupMessage(group.mlsGroupId, msg);
        }
        items.push({
          id: msg.id,
          clientMessageId: msg.clientMessageId,
          senderId: msg.senderId,
          senderDeviceId: msg.senderDeviceId,
          ciphertext: msg.ciphertext,
          plaintext: plain,
          protocolVersion: msg.protocolVersion,
          epoch: msg.epoch,
          createdAt: msg.createdAt
        });
      }
      setMessagesByThread((prev) => ({ ...prev, [id]: items }));
    },
    [api, session?.user.id, cryptoStatus.ready, syncPendingMlsState]
  );

  const sendPrivateText = useCallback(
    async (conversationId: string, peerUserId: string, text: string) => {
      if (!api || !cryptoRef.current || !cryptoStatus.ready) {
        throw new Error(
          cryptoStatus.errorMessage ?? "Persistent SQLCipher E2EE store is not ready"
        );
      }
      const trimmed = text.trim();
      if (!trimmed) return;
      const clientMessageId = `msg_${Crypto.randomUUID().replace(/-/g, "")}`;
      const encrypted = await cryptoRef.current.encryptPrivateMessage(peerUserId, trimmed);
      await cryptoRef.current.cachePlaintext(clientMessageId, trimmed);
      const { message } = await api.sendMessage({
        conversationId,
        clientMessageId,
        type: "text",
        ciphertext: encrypted.ciphertext,
        protocolVersion: encrypted.protocolVersion
      });
      await cryptoRef.current.cachePlaintext(message.id, trimmed);
      upsertPrivateMessage(message, trimmed);
    },
    [api, cryptoStatus.ready, cryptoStatus.errorMessage, upsertPrivateMessage]
  );

  const sendGroupText = useCallback(
    async (groupId: string, mlsGroupId: string, text: string) => {
      if (!api || !cryptoRef.current || !cryptoStatus.ready) {
        throw new Error(
          cryptoStatus.errorMessage ?? "Persistent SQLCipher E2EE store is not ready"
        );
      }
      const trimmed = text.trim();
      if (!trimmed) return;
      const clientMessageId = `gmsg_${Crypto.randomUUID().replace(/-/g, "")}`;
      const encrypted = await cryptoRef.current.encryptGroupMessage(mlsGroupId, trimmed);
      await cryptoRef.current.cachePlaintext(clientMessageId, trimmed);
      const { message } = await api.sendGroupMessage(groupId, {
        clientMessageId,
        type: "text",
        epoch: encrypted.epoch,
        ciphertext: encrypted.ciphertext
      });
      await cryptoRef.current.cachePlaintext(message.id, trimmed);
      upsertGroupMessage(message, trimmed);
    },
    [api, cryptoStatus.ready, cryptoStatus.errorMessage, upsertGroupMessage]
  );

  const resetCorruptedStores = useCallback(async () => {
    if (!session || !api || !cryptoRef.current) return;
    await cryptoRef.current.resetCorruptedLocalStores();
    await initCrypto(session, api);
  }, [session, api, initCrypto]);

  const setServerUrl = useCallback(async (url: string) => {
    const normalized = await saveServerUrl(url);
    setServerUrlState(normalized);
  }, []);

  const login = useCallback(
    async (username: string, password: string, deviceName: string, urlOverride?: string) => {
      const targetUrl = urlOverride ? await saveServerUrl(urlOverride) : serverUrl;
      if (urlOverride) setServerUrlState(targetUrl);
      const anon = new NarayanApiClient({ baseUrl: `${targetUrl}/api/v1` });
      const deviceId = await getOrCreateAndroidDeviceId();
      const res = await anon.login({
        username: username.trim().toLowerCase(),
        password,
        device: { deviceId, deviceName: deviceName.trim() || "Android Phone" }
      });
      await saveSecureSession(res);
      setSession(res);
    },
    [serverUrl]
  );

  const register = useCallback(
    async (params: {
      username: string;
      displayName: string;
      password: string;
      deviceName: string;
      email?: string;
      urlOverride?: string;
    }) => {
      const targetUrl = params.urlOverride ? await saveServerUrl(params.urlOverride) : serverUrl;
      if (params.urlOverride) setServerUrlState(targetUrl);
      const anon = new NarayanApiClient({ baseUrl: `${targetUrl}/api/v1` });
      const deviceId = await getOrCreateAndroidDeviceId();
      const res = await anon.register({
        username: params.username.trim().toLowerCase(),
        displayName: params.displayName.trim(),
        ...(params.email?.trim() ? { email: params.email.trim().toLowerCase() } : {}),
        password: params.password,
        device: { deviceId, deviceName: params.deviceName.trim() || "Android Phone" }
      });
      await saveSecureSession(res);
      setSession(res);
    },
    [serverUrl]
  );

  const logout = useCallback(async () => {
    try {
      await api?.logout({ refreshToken: session?.tokens.refreshToken });
    } catch {
      // Clear local SecureStore regardless
    }
    await forceClear();
  }, [api, session?.tokens.refreshToken, forceClear]);

  const startPrivateChat = useCallback(
    async (participantId: string) => {
      if (!api) throw new Error("Not authenticated");
      const { conversation } = await api.createPrivateConversation({ participantId });
      await refreshAll();
      return conversation;
    },
    [api, refreshAll]
  );

  const updatePrivacy = useCallback(
    async (patch: UpdatePrivacySettingsInput) => {
      if (!api) return;
      const { settings } = await api.updatePrivacySettings(patch);
      setPrivacySettings(settings);
    },
    [api]
  );

  const unblockUser = useCallback(
    async (userId: string) => {
      if (!api) return;
      await api.unblockUser(userId);
      await refreshAll();
    },
    [api, refreshAll]
  );

  const revokeDevice = useCallback(
    async (deviceId: string) => {
      if (!api) return;
      await api.revokeLinkedDeviceSecurity(deviceId);
      if (deviceId === session?.device.deviceId) {
        await forceClear();
        return;
      }
      await refreshAll();
    },
    [api, session?.device.deviceId, forceClear, refreshAll]
  );

  const value: MobileContextValue = {
    booting,
    serverUrl,
    session,
    api,
    connected,
    cryptoStatus,
    conversations,
    groups,
    messagesByThread,
    privacySettings,
    blockedUsers,
    linkedDevices,
    securityEvents,
    typingByConv,
    setServerUrl,
    login,
    register,
    logout,
    refreshAll,
    loadThreadMessages,
    sendPrivateText,
    sendGroupText,
    resetCorruptedStores,
    startPrivateChat,
    updatePrivacy,
    unblockUser,
    revokeDevice
  };

  return <MobileContext.Provider value={value}>{children}</MobileContext.Provider>;
}

export function useMobile(): MobileContextValue {
  const ctx = useContext(MobileContext);
  if (!ctx) throw new Error("useMobile must be used inside MobileProvider");
  return ctx;
}
