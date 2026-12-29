import type { AuthTokenPair, DeviceDTO, PublicUserDTO } from "@narayan-chat/shared";

const DEVICE_ID_KEY = "narayan_chat_web_device_id_v1";
const LEGACY_SESSION_KEY = "narayan_chat_web_session_v1";

export interface StoredWebSession {
  user: PublicUserDTO;
  device: DeviceDTO;
  tokens: AuthTokenPair;
}

/**
 * Phase 12 Security Upgrade:
 * - Access tokens live strictly in React memory (never persisted to localStorage).
 * - Rotating refresh tokens live exclusively in an `HttpOnly; SameSite=Strict` cookie
 *   (`nc_refresh`, Path=/api/v1/auth) managed by the server (`X-Client-Transport: web-cookie`).
 * - Only the random device identifier is kept in localStorage so reloads reuse the same device.
 */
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

/**
 * Removes any legacy Phase 11A-11D token blob that may have been left in localStorage.
 */
export function purgeLegacyLocalStorageSession(): void {
  try {
    window.localStorage.removeItem(LEGACY_SESSION_KEY);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Wipes the Signal SDK's shared single-origin IndexedDB (`signal-protocol-storage`)
 * so switching accounts on the same browser never mixes Signal identity/session state.
 */
export async function clearSignalIndexedDb(): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  await new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase("signal-protocol-storage");
    req.onsuccess = () => resolve();
    req.onerror = () => resolve();
    req.onblocked = () => resolve();
  });
}
