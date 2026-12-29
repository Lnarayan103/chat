import type { Request, Response } from "express";
import { API_PREFIX } from "@narayan-chat/shared";
import { env } from "../../config/env.js";

export const REFRESH_COOKIE_NAME = "nc_refresh";
export const CLIENT_TRANSPORT_HEADER = "x-client-transport";
export const WEB_COOKIE_TRANSPORT = "web-cookie";
const COOKIE_PATH = `${API_PREFIX}/auth`;

export function usesWebCookieTransport(req: Request): boolean {
  return req.get(CLIENT_TRANSPORT_HEADER)?.toLowerCase() === WEB_COOKIE_TRANSPORT;
}

export function isCookieSecure(): boolean {
  if (env.COOKIE_SECURE !== undefined) {
    return env.COOKIE_SECURE;
  }
  return env.NODE_ENV === "production";
}

export function parseCookies(headerValue: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!headerValue) return cookies;
  for (const part of headerValue.split(";")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (!key) continue;
    try {
      cookies[key] = decodeURIComponent(val);
    } catch {
      cookies[key] = val;
    }
  }
  return cookies;
}

export function readRefreshCookie(req: Request): string | null {
  const cookies = parseCookies(req.get("cookie"));
  const val = cookies[REFRESH_COOKIE_NAME];
  return val && val.length >= 20 ? val : null;
}

export function serializeRefreshCookie(token: string, maxAgeSeconds: number, secure: boolean): string {
  const parts = [
    `${REFRESH_COOKIE_NAME}=${encodeURIComponent(token)}`,
    `Path=${COOKIE_PATH}`,
    `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
    "HttpOnly",
    "SameSite=Strict"
  ];
  if (secure) {
    parts.push("Secure");
  }
  return parts.join("; ");
}

export function setRefreshCookie(res: Response, refreshToken: string): void {
  const maxAgeSeconds = env.JWT_REFRESH_EXPIRES_DAYS * 24 * 60 * 60;
  res.append("Set-Cookie", serializeRefreshCookie(refreshToken, maxAgeSeconds, isCookieSecure()));
}

export function clearRefreshCookie(res: Response): void {
  res.append("Set-Cookie", serializeRefreshCookie("", 0, isCookieSecure()));
}

/**
 * CSRF defense for cookie-authenticated auth endpoints (`/refresh`, `/logout`).
 * Rejects requests whose Origin or Referer origin is not explicitly allowlisted.
 */
export function isAllowedCsrfOrigin(req: Request, allowedOrigins: readonly string[]): boolean {
  const origin = req.get("origin");
  if (origin) {
    return allowedOrigins.includes(origin);
  }
  const secFetchSite = req.get("sec-fetch-site");
  if (secFetchSite && secFetchSite !== "same-origin" && secFetchSite !== "none") {
    return false;
  }
  const referer = req.get("referer");
  if (referer) {
    try {
      return allowedOrigins.includes(new URL(referer).origin);
    } catch {
      return false;
    }
  }
  // Allow same-origin proxy / non-browser requests without cross-site headers
  return true;
}
