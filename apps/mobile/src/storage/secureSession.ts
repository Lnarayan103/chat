import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import type { AuthSessionResponse } from "@narayan-chat/shared";

const SESSION_KEY = "narayan_chat_mobile_session_v1";
const DEVICE_ID_KEY = "narayan_chat_mobile_device_id_v1";
const SERVER_URL_KEY = "narayan_chat_mobile_server_url_v1";

export const DEFAULT_SERVER_URL = "http://10.0.2.2:5000";

const SECURE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY
};

export async function getOrCreateAndroidDeviceId(): Promise<string> {
  const existing = await SecureStore.getItemAsync(DEVICE_ID_KEY, SECURE_OPTIONS);
  if (existing && existing.length >= 4) {
    return existing;
  }
  const randomUuid = Crypto.randomUUID().replace(/-/g, "").slice(0, 12);
  const deviceId = `android_${randomUuid}`;
  await SecureStore.setItemAsync(DEVICE_ID_KEY, deviceId, SECURE_OPTIONS);
  return deviceId;
}

export async function loadServerUrl(): Promise<string> {
  const stored = await SecureStore.getItemAsync(SERVER_URL_KEY, SECURE_OPTIONS);
  return stored && stored.startsWith("http") ? stored.replace(/\/+$/, "") : DEFAULT_SERVER_URL;
}

export async function saveServerUrl(url: string): Promise<string> {
  const normalized = url.trim().replace(/\/+$/, "");
  await SecureStore.setItemAsync(SERVER_URL_KEY, normalized, SECURE_OPTIONS);
  return normalized;
}

export async function loadSecureSession(): Promise<AuthSessionResponse | null> {
  const raw = await SecureStore.getItemAsync(SESSION_KEY, SECURE_OPTIONS);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as AuthSessionResponse;
    if (!parsed?.user?.id || !parsed?.device?.deviceId || !parsed?.tokens?.accessToken) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function saveSecureSession(session: AuthSessionResponse): Promise<void> {
  await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(session), SECURE_OPTIONS);
}

export async function clearSecureSession(): Promise<void> {
  await SecureStore.deleteItemAsync(SESSION_KEY, SECURE_OPTIONS);
}
