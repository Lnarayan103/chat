import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  deleteAccountSchema,
  disappearingSecondsSchema,
  exportAccountSchema,
  reportUserSchema,
  updatePrivacySettingsSchema
} from "@narayan-chat/shared";

describe("Phase 10 privacy & device management schema unit tests", () => {
  it("validates privacy settings strictly and rejects invalid timers or extra fields", () => {
    assert.equal(
      updatePrivacySettingsSchema.safeParse({
        lastSeenVisibility: "contacts",
        onlineStatusVisibility: "nobody",
        profilePhotoVisibility: "contacts",
        readReceiptsEnabled: false,
        typingIndicatorsEnabled: false,
        disappearingMessageDefaultSeconds: 86400,
        unknownDeviceAlertEnabled: true
      }).success,
      true
    );

    // Must provide at least one field
    assert.equal(updatePrivacySettingsSchema.safeParse({}).success, false);
    // Reject arbitrary keys
    assert.equal(updatePrivacySettingsSchema.safeParse({ userId: "spoof" }).success, false);
    // Reject non-allowlisted disappearing timers
    assert.equal(disappearingSecondsSchema.safeParse(123).success, false);
    assert.equal(disappearingSecondsSchema.safeParse(3600).success, true);
  });

  it("validates reports, export, and account deletion confirmation schemas strictly", () => {
    assert.equal(
      reportUserSchema.safeParse({ reason: "spam", details: "repeated spam invites" }).success,
      true
    );
    // Reject plaintext message injection in abuse report
    assert.equal(
      reportUserSchema.safeParse({ reason: "spam", plaintextMessage: "secret" }).success,
      false
    );
    assert.equal(exportAccountSchema.safeParse({ includeEncryptedMessages: true }).success, true);
    assert.equal(exportAccountSchema.safeParse({ includePrivateKeys: true }).success, false);
    assert.equal(
      deleteAccountSchema.safeParse({
        password: "StrongPassword123!",
        confirmUsername: "alice"
      }).success,
      true
    );
    assert.equal(deleteAccountSchema.safeParse({ confirmUsername: "alice" }).success, false);
  });
});
