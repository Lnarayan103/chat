import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createServer, type Server as HttpServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";
import mongoose from "mongoose";
import type { AuthSessionResponse } from "@narayan-chat/shared";

process.env.NODE_ENV = "test";
process.env.PORT = "5009";
process.env.MONGODB_URI =
  process.env.TEST_MONGODB_URI ??
  "mongodb://narayan:change_me_in_prod@127.0.0.1:27017/narayan_chat_p12_test?authSource=admin";
process.env.JWT_ACCESS_SECRET = crypto.randomBytes(48).toString("base64url");
process.env.JWT_REFRESH_SECRET = crypto.randomBytes(48).toString("base64url");
process.env.CLIENT_ORIGIN = "http://localhost:5173";
process.env.COOKIE_SECURE = "false";
process.env.SOCKET_REDIS_ENABLED = "false";

const { createApp } = await import("../../src/app.js");
const { connectDatabase, disconnectDatabase } = await import("../../src/config/database.js");
const { MediaCleanupOutboxModel } = await import("../../src/modules/privacy/cleanup.models.js");
const {
  enqueueMediaCleanupJob,
  processMediaCleanupOutbox,
  runBackupPurgeJob
} = await import("../../src/modules/privacy/cleanup.service.js");
const { AccountDeletionRequestModel, PrivacyAuditLogModel } = await import(
  "../../src/modules/privacy/privacy.models.js"
);
const { UserModel } = await import("../../src/modules/users/user.model.js");

let httpServer: HttpServer;
let apiUrl = "";

describe("Phase 12 integration: HttpOnly cookie auth, CSRF defense, durable outbox & backup purge", () => {
  before(async () => {
    await connectDatabase();
    await mongoose.connection.dropDatabase();
    httpServer = createServer(createApp());
    await new Promise<void>((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
    const addr = httpServer.address() as AddressInfo;
    apiUrl = `http://127.0.0.1:${addr.port}/api/v1`;
  });

  after(async () => {
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    await mongoose.connection.dropDatabase();
    await disconnectDatabase();
  });

  it("issues HttpOnly SameSite=Strict cookie, omits refreshToken from JSON, rotates on refresh, rejects CSRF Origin & reuse, and clears on logout", async () => {
    const regRes = await fetch(`${apiUrl}/auth/register`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Client-Transport": "web-cookie",
        Origin: "http://localhost:5173"
      },
      body: JSON.stringify({
        username: "cookieuser",
        displayName: "Cookie User",
        password: "StrongTestPassword123!",
        device: { deviceId: "web_cookie_1", deviceName: "Web Test" }
      })
    });
    assert.equal(regRes.status, 201);
    const setCookie1 = regRes.headers.get("set-cookie") ?? "";
    assert.ok(setCookie1.includes("nc_refresh="));
    assert.ok(setCookie1.includes("HttpOnly"));
    assert.ok(setCookie1.includes("SameSite=Strict"));
    const body1 = (await regRes.json()) as AuthSessionResponse;
    assert.equal(body1.tokens.refreshToken, "");
    const cookiePair1 = setCookie1.split(";")[0]!;

    // Cross-origin CSRF refresh attempt must be rejected with 403
    const csrfRes = await fetch(`${apiUrl}/auth/refresh`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Client-Transport": "web-cookie",
        Origin: "https://attacker.example",
        Cookie: cookiePair1
      },
      body: JSON.stringify({})
    });
    assert.equal(csrfRes.status, 403);

    // Same-origin refresh rotates cookie cleanly
    const refreshRes = await fetch(`${apiUrl}/auth/refresh`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Client-Transport": "web-cookie",
        Origin: "http://localhost:5173",
        Cookie: cookiePair1
      },
      body: JSON.stringify({})
    });
    assert.equal(refreshRes.status, 200);
    const setCookie2 = refreshRes.headers.get("set-cookie") ?? "";
    const cookiePair2 = setCookie2.split(";")[0]!;
    assert.notEqual(cookiePair1, cookiePair2);
    const body2 = (await refreshRes.json()) as AuthSessionResponse;
    assert.equal(body2.tokens.refreshToken, "");

    // Valid logout clears cookie & revokes session
    const logoutRes = await fetch(`${apiUrl}/auth/logout`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Client-Transport": "web-cookie",
        Authorization: `Bearer ${body2.tokens.accessToken}`,
        Cookie: cookiePair2
      },
      body: JSON.stringify({})
    });
    assert.equal(logoutRes.status, 204);
    assert.ok((logoutRes.headers.get("set-cookie") ?? "").includes("Max-Age=0"));

    // After logout, replaying rotated cookiePair1 or cookiePair2 MUST fail with 401
    const replayRes = await fetch(`${apiUrl}/auth/refresh`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Client-Transport": "web-cookie",
        Origin: "http://localhost:5173",
        Cookie: cookiePair1
      },
      body: JSON.stringify({})
    });
    assert.equal(replayRes.status, 401);

    // Separate session: prove replaying an old rotated cookie revokes the active session family
    const loginRes = await fetch(`${apiUrl}/auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Client-Transport": "web-cookie",
        Origin: "http://localhost:5173"
      },
      body: JSON.stringify({
        username: "cookieuser",
        password: "StrongTestPassword123!",
        device: { deviceId: "web_cookie_1", deviceName: "Web Test" }
      })
    });
    assert.equal(loginRes.status, 200);
    const oldCookie = (loginRes.headers.get("set-cookie") ?? "").split(";")[0]!;
    const rotRes = await fetch(`${apiUrl}/auth/refresh`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Client-Transport": "web-cookie",
        Origin: "http://localhost:5173",
        Cookie: oldCookie
      },
      body: JSON.stringify({})
    });
    assert.equal(rotRes.status, 200);
    const newBody = (await rotRes.json()) as AuthSessionResponse;

    const reuseRes = await fetch(`${apiUrl}/auth/refresh`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Client-Transport": "web-cookie",
        Origin: "http://localhost:5173",
        Cookie: oldCookie
      },
      body: JSON.stringify({})
    });
    assert.equal(reuseRes.status, 401);

    // Active access token from that family is now immediately rejected
    const meAfterReuse = await fetch(`${apiUrl}/auth/me`, {
      headers: { Authorization: `Bearer ${newBody.tokens.accessToken}` }
    });
    assert.equal(meAfterReuse.status, 401);
  });

  it("retries durable MediaCleanupOutbox failures and completes after storage recovery", async () => {
    await enqueueMediaCleanupJob({
      userId: "user_outbox_1",
      attachmentId: "att_1",
      storageKey: "enc/outbox_test_1.bin"
    });

    // Simulate S3 outage
    const run1 = await processMediaCleanupOutbox({
      deleteFn: async () => {
        throw new Error("S3 temporarily unreachable");
      }
    });
    assert.equal(run1.processed, 1);
    assert.equal(run1.retrying, 1);
    assert.equal(run1.completed, 0);

    const jobAfterFail = await MediaCleanupOutboxModel.findOne({ storageKey: "enc/outbox_test_1.bin" });
    assert.ok(jobAfterFail);
    assert.equal(jobAfterFail.status, "retrying");
    assert.equal(jobAfterFail.attempts, 1);

    // Fast-forward nextAttemptAt and recover storage
    const deletedKeys: string[] = [];
    const run2 = await processMediaCleanupOutbox({
      now: new Date(Date.now() + 120_000),
      deleteFn: async (k) => {
        deletedKeys.push(k);
      }
    });
    assert.equal(run2.processed, 1);
    assert.equal(run2.completed, 1);
    assert.deepEqual(deletedKeys, ["enc/outbox_test_1.bin"]);

    const jobDone = await MediaCleanupOutboxModel.findOne({ storageKey: "enc/outbox_test_1.bin" });
    assert.equal(jobDone?.status, "completed");
  });

  it("purges expired encrypted backups and stamps backupPurgedAt + audit logs while sparing fresh records", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "nc-backup-purge-"));
    try {
      const oldBackup = path.join(tmpDir, "narayan_chat_old.archive.enc");
      const freshBackup = path.join(tmpDir, "narayan_chat_fresh.archive.enc");
      await fs.writeFile(oldBackup, "encrypted-old");
      await fs.writeFile(freshBackup, "encrypted-fresh");
      const oldDate = new Date(Date.now() - 35 * 24 * 60 * 60 * 1000);
      await fs.utimes(oldBackup, oldDate, oldDate);

      const user = await UserModel.create({
        username: "deleted_purge_test",
        displayName: "Deleted User",
        passwordHash: "argon2id_dummy_hash",
        status: "deleted"
      });

      const expiredReq = await AccountDeletionRequestModel.create({
        userId: user._id,
        status: "completed",
        requestedAt: oldDate,
        logicalDeletedAt: oldDate,
        purgeAfter: new Date(Date.now() - 1000),
        backupRetentionDays: 30
      });
      const unexpiredReq = await AccountDeletionRequestModel.create({
        userId: user._id,
        status: "completed",
        requestedAt: new Date(),
        logicalDeletedAt: new Date(),
        purgeAfter: new Date(Date.now() + 20 * 24 * 60 * 60 * 1000),
        backupRetentionDays: 30
      });

      const summary = await runBackupPurgeJob({
        backupDir: tmpDir,
        retentionDays: 30
      });
      assert.equal(summary.expiredBackupFilesDeleted, 1);
      assert.equal(summary.expiredRequestsProcessed, 1);

      await assert.rejects(() => fs.access(oldBackup));
      await fs.access(freshBackup);

      const refreshedExpired = await AccountDeletionRequestModel.findById(expiredReq._id);
      const refreshedUnexpired = await AccountDeletionRequestModel.findById(unexpiredReq._id);
      assert.ok(refreshedExpired?.backupPurgedAt);
      assert.equal(refreshedUnexpired?.backupPurgedAt, null);

      const audit = await PrivacyAuditLogModel.findOne({
        action: "backup.purge.completed",
        targetId: expiredReq._id.toString()
      });
      assert.ok(audit);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
