import assert from "node:assert/strict";
import crypto from "node:crypto";
import { describe, it } from "node:test";
import type { Request } from "express";

process.env.NODE_ENV = "test";
process.env.MONGODB_URI = "mongodb://127.0.0.1:27017/narayan_chat_unit";
process.env.JWT_ACCESS_SECRET = crypto.randomBytes(48).toString("base64url");
process.env.JWT_REFRESH_SECRET = crypto.randomBytes(48).toString("base64url");

const { isAllowedCsrfOrigin, parseCookies, serializeRefreshCookie } = await import(
  "../../src/modules/auth/auth.cookies.js"
);
const { computeRetryBackoffMs } = await import("../../src/modules/privacy/cleanup.service.js");

function mockReq(headers: Record<string, string | undefined>): Request {
  return {
    get(name: string) {
      return headers[name.toLowerCase()];
    }
  } as unknown as Request;
}

describe("Phase 12 hardening unit tests", () => {
  it("parses and serializes HttpOnly SameSite=Strict refresh cookies accurately", () => {
    const cookie = serializeRefreshCookie("tok+abc/123=", 3600, true);
    assert.ok(cookie.includes("nc_refresh=tok%2Babc%2F123%3D"));
    assert.ok(cookie.includes("HttpOnly"));
    assert.ok(cookie.includes("SameSite=Strict"));
    assert.ok(cookie.includes("Secure"));
    assert.ok(cookie.includes("Path=/api/v1/auth"));
    assert.ok(cookie.includes("Max-Age=3600"));

    const parsed = parseCookies("foo=bar; nc_refresh=tok%2Babc%2F123%3D; theme=light");
    assert.equal(parsed.nc_refresh, "tok+abc/123=");
    assert.equal(parsed.foo, "bar");
    assert.equal(parsed.theme, "light");

    const cleared = serializeRefreshCookie("", 0, false);
    assert.ok(cleared.includes("Max-Age=0"));
    assert.equal(cleared.includes("; Secure"), false);
  });

  it("enforces Origin / Sec-Fetch-Site CSRF allowlist for cookie-authenticated endpoints", () => {
    const allowed = ["https://chat.narayan.app", "http://localhost:5173"];
    assert.equal(isAllowedCsrfOrigin(mockReq({ origin: "https://chat.narayan.app" }), allowed), true);
    assert.equal(isAllowedCsrfOrigin(mockReq({ origin: "https://evil.example" }), allowed), false);
    assert.equal(isAllowedCsrfOrigin(mockReq({ "sec-fetch-site": "cross-site" }), allowed), false);
    assert.equal(isAllowedCsrfOrigin(mockReq({ "sec-fetch-site": "same-origin" }), allowed), true);
    assert.equal(
      isAllowedCsrfOrigin(mockReq({ referer: "https://evil.example/steal" }), allowed),
      false
    );
    assert.equal(
      isAllowedCsrfOrigin(mockReq({ referer: "http://localhost:5173/settings" }), allowed),
      true
    );
  });

  it("computes bounded exponential retry backoff for durable media cleanup outbox", () => {
    assert.equal(computeRetryBackoffMs(1), 30_000);
    assert.equal(computeRetryBackoffMs(2), 60_000);
    assert.equal(computeRetryBackoffMs(3), 120_000);
    assert.equal(computeRetryBackoffMs(20), 6 * 60 * 60 * 1000);
  });
});
