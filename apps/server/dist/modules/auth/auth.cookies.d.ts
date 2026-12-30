import type { Request, Response } from "express";
export declare const REFRESH_COOKIE_NAME = "nc_refresh";
export declare const CLIENT_TRANSPORT_HEADER = "x-client-transport";
export declare const WEB_COOKIE_TRANSPORT = "web-cookie";
export declare function usesWebCookieTransport(req: Request): boolean;
export declare function isCookieSecure(): boolean;
export declare function parseCookies(headerValue: string | undefined): Record<string, string>;
export declare function readRefreshCookie(req: Request): string | null;
export declare function serializeRefreshCookie(token: string, maxAgeSeconds: number, secure: boolean): string;
export declare function setRefreshCookie(res: Response, refreshToken: string): void;
export declare function clearRefreshCookie(res: Response): void;
/**
 * CSRF defense for cookie-authenticated auth endpoints (`/refresh`, `/logout`).
 * Rejects requests whose Origin or Referer origin is not explicitly allowlisted.
 */
export declare function isAllowedCsrfOrigin(req: Request, allowedOrigins: readonly string[]): boolean;
//# sourceMappingURL=auth.cookies.d.ts.map