import crypto from "node:crypto";
import type { IceServerConfigDTO, TurnCredentialsResponse } from "@narayan-chat/shared";
import { env } from "../../config/env.js";

function parseUrlList(raw: string): string[] {
  return raw
    .split(",")
    .map((u) => u.trim())
    .filter(Boolean);
}

/**
 * Generates short-lived ephemeral TURN credentials compatible with Coturn's
 * `use-auth-secret` REST API specification (HMAC-SHA1 over `<unix_expiry>:<userId>:<deviceId>`).
 * Note: HMAC-SHA1 is mandated by the Coturn TURN REST draft; the server NEVER exposes
 * TURN_STATIC_AUTH_SECRET to clients.
 */
export function generateTurnCredentials(
  userId: string,
  deviceId: string,
  options: {
    forceRelay?: boolean;
    ttlSeconds?: number;
    nowUnixSeconds?: number;
    stunUrls?: string[];
    turnUrls?: string[];
    staticAuthSecret?: string;
  } = {}
): TurnCredentialsResponse {
  const ttlSeconds = options.ttlSeconds ?? env.TURN_CREDENTIAL_TTL_SECONDS;
  const nowUnix = options.nowUnixSeconds ?? Math.floor(Date.now() / 1000);
  const expiresAtUnix = nowUnix + ttlSeconds;
  const stunUrls = options.stunUrls ?? parseUrlList(env.STUN_URLS);
  const turnUrls = options.turnUrls ?? parseUrlList(env.TURN_URLS);
  const secret = options.staticAuthSecret ?? env.TURN_STATIC_AUTH_SECRET ?? "";

  const iceServers: IceServerConfigDTO[] = [];

  if (stunUrls.length > 0 && !options.forceRelay) {
    iceServers.push({ urls: stunUrls });
  }

  let turnConfigured = false;
  if (turnUrls.length > 0 && secret.length >= 16) {
    const username = `${expiresAtUnix}:${userId}:${deviceId}`;
    const credential = crypto.createHmac("sha1", secret).update(username).digest("base64");
    iceServers.push({
      urls: turnUrls,
      username,
      credential
    });
    turnConfigured = true;
  }

  return {
    iceServers,
    ttlSeconds,
    expiresAt: new Date(expiresAtUnix * 1000).toISOString(),
    transportPolicy: options.forceRelay ? "relay" : "all",
    turnConfigured
  };
}
