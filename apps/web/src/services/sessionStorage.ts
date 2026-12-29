import type { AuthSessionResponse, AuthTokenPair, DeviceDTO, PublicUserDTO } from "@narayan-chat/shared";

const SESSION_KEY = "narayan_chat_web_session_v1";
const DEVICE_ID_KEY = "narayan_chat_web_device_id_v1";

export interface StoredWebSession {
  user: PublicUserDTO;
  device: DeviceDTO;
  tokens: AuthTokenPair;
}

export function getOrCreateWebDeviceId(): string {
  try {
    const existing = window.localStorage.getItem(DEVICE_ID_KEY);
    if (existing && existing.length >= 4) {
      return existing;
    }
    const randomPart =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID().slice(0, 12)
        : Math.random().toString(36).slice(2, 14);
    const id = `web_${randomPart}`;
    window.localStorage.setItem(DEVICE_ID_KEY, id);
    return id;
  } catch {
    return `web_${Math.random().toString(36).slice(2, 14)}`;
  }
}

export function loadStoredSession(): StoredWebSession | null {
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredWebSession;
    if (!parsed?.user?.id || !parsed?.device?.deviceId || !parsed?.tokens?.accessToken) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveStoredSession(session: AuthSessionResponse): void {
  try {
    window.localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearStoredSession(): void {
  try {
    window.localStorage.removeItem(SESSION_KEY);
  } catch {
    // Ignore storage errors
  }
}
