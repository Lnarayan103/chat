import type { TurnCredentialsResponse } from "@narayan-chat/shared";
/**
 * Generates short-lived ephemeral TURN credentials compatible with Coturn's
 * `use-auth-secret` REST API specification (HMAC-SHA1 over `<unix_expiry>:<userId>:<deviceId>`).
 * Note: HMAC-SHA1 is mandated by the Coturn TURN REST draft; the server NEVER exposes
 * TURN_STATIC_AUTH_SECRET to clients.
 */
export declare function generateTurnCredentials(userId: string, deviceId: string, options?: {
    forceRelay?: boolean;
    ttlSeconds?: number;
    nowUnixSeconds?: number;
    stunUrls?: string[];
    turnUrls?: string[];
    staticAuthSecret?: string;
}): TurnCredentialsResponse;
//# sourceMappingURL=turn.service.d.ts.map