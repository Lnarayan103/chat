import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { messagesQuerySchema, sendMessageSchema } from "@narayan-chat/shared";
import { buildPrivateParticipantKey } from "../../src/modules/conversations/conversation.model.js";
import { SlidingWindowRateLimiter } from "../../src/utils/rateLimiter.js";

describe("Phase 04-05 unit checks", () => {
  it("accepts a valid encrypted message envelope", () => {
    const parsed = sendMessageSchema.safeParse({
      conversationId: "676f1234567890abcdef1234",
      clientMessageId: "client-msg-0001",
      type: "text",
      ciphertext: "v1:opaque-base64-ciphertext==",
      protocolVersion: 1
    });

    assert.equal(parsed.success, true);
  });

  it("strictly rejects plaintext fields inside message payloads", () => {
    for (const forbidden of [
      { text: "hello plaintext" },
      { body: "hello plaintext" },
      { content: "hello plaintext" },
      { plaintext: "hello plaintext" }
    ]) {
      const parsed = sendMessageSchema.safeParse({
        conversationId: "676f1234567890abcdef1234",
        clientMessageId: "client-msg-0002",
        type: "text",
        ciphertext: "v1:opaque==",
        protocolVersion: 1,
        ...forbidden
      });

      assert.equal(parsed.success, false, `Expected rejection for key ${Object.keys(forbidden)[0]}`);
    }
  });

  it("rejects empty ciphertext and malformed clientMessageId", () => {
    assert.equal(
      sendMessageSchema.safeParse({
        conversationId: "676f1234567890abcdef1234",
        clientMessageId: "bad",
        ciphertext: "abc"
      }).success,
      false
    );

    assert.equal(
      sendMessageSchema.safeParse({
        conversationId: "676f1234567890abcdef1234",
        clientMessageId: "valid-msg-id-01",
        ciphertext: ""
      }).success,
      false
    );
  });

  it("validates pagination query bounds", () => {
    const ok = messagesQuerySchema.safeParse({ afterSeq: "0", limit: "25" });
    assert.equal(ok.success, true);
    if (ok.success) {
      assert.equal(ok.data.afterSeq, 0);
      assert.equal(ok.data.limit, 25);
    }

    assert.equal(messagesQuerySchema.safeParse({ cursor: "0" }).success, false);
    assert.equal(messagesQuerySchema.safeParse({ limit: "101" }).success, false);
  });

  it("produces deterministic order-independent private participant keys", () => {
    const key1 = buildPrivateParticipantKey("user_b", "user_a");
    const key2 = buildPrivateParticipantKey("user_a", "user_b");
    assert.equal(key1, "user_a:user_b");
    assert.equal(key1, key2);
  });

  it("enforces sliding-window rate limits per key and expires old events", () => {
    const limiter = new SlidingWindowRateLimiter({ maxEvents: 2, windowMs: 1000 });

    assert.equal(limiter.allow("u1:d1", 0), true);
    assert.equal(limiter.allow("u1:d1", 100), true);
    assert.equal(limiter.allow("u1:d1", 200), false);
    // Independent key stays unaffected
    assert.equal(limiter.allow("u2:d1", 200), true);
    // After window passes, events expire
    assert.equal(limiter.allow("u1:d1", 1001), true);
  });
});
