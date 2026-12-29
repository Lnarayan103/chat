import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { Socket } from "socket.io-client";
import { ApiClientError, NarayanApiClient } from "@narayan-chat/api-client";
import {
  SOCKET_EVENTS,
  type AuthSessionResponse,
  type BlockedUserDTO,
  type ConversationDTO,
  type DeviceSecurityEventDTO,
  type GroupDTO,
  type LinkedDeviceSecurityDTO,
  type PrivacySettingsDTO,
  type UpdatePrivacySettingsInput
} from "@narayan-chat/shared";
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

interface MobileContextValue {
  booting: boolean;
  serverUrl: string;
  session: AuthSessionResponse | null;
  api: NarayanApiClient | null;
  connected: boolean;
  conversations: ConversationDTO[];
  groups: GroupDTO[];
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

  const [conversations, setConversations] = useState<ConversationDTO[]>([]);
  const [groups, setGroups] = useState<GroupDTO[]>([]);
  const [privacySettings, setPrivacySettings] = useState<PrivacySettingsDTO | null>(null);
  const [blockedUsers, setBlockedUsers] = useState<BlockedUserDTO[]>([]);
  const [linkedDevices, setLinkedDevices] = useState<LinkedDeviceSecurityDTO[]>([]);
  const [securityEvents, setSecurityEvents] = useState<DeviceSecurityEventDTO[]>([]);
  const [typingByConv, setTypingByConv] = useState<Record<string, boolean>>({});

  const socketRef = useRef<Socket | null>(null);

  // Restore server URL & hardware-backed SecureStore session on app launch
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

  const forceClear = useCallback(async () => {
    socketRef.current?.disconnect();
    socketRef.current = null;
    await clearSecureSession();
    setSession(null);
    setConnected(false);
    setConversations([]);
    setGroups([]);
    setPrivacySettings(null);
    setBlockedUsers([]);
    setLinkedDevices([]);
    setSecurityEvents([]);
    setTypingByConv({});
  }, []);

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
  }, [api]);

  // Verify token (with refresh fallback) & connect Socket.IO
  useEffect(() => {
    if (!session || !api) return;
    let cancelled = false;

    void (async () => {
      try {
        await api.me();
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

    socket.on(SOCKET_EVENTS.MESSAGE_NEW, () => void refreshAll());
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
  }, [session, api, serverUrl, refreshAll, forceClear]);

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
    conversations,
    groups,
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
