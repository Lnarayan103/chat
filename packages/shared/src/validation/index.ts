import { z } from "zod";

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, "Username must be at least 3 characters")
  .max(32, "Username must be at most 32 characters")
  .regex(
    /^[a-z0-9._-]+$/,
    "Username may only contain lowercase letters, numbers, dots, underscores, and hyphens"
  );

export const passwordSchema = z
  .string()
  .min(10, "Password must be at least 10 characters")
  .max(128, "Password must be at most 128 characters");

export const deviceInputSchema = z.object({
  deviceId: z
    .string()
    .trim()
    .min(4, "deviceId must be at least 4 characters")
    .max(128, "deviceId must be at most 128 characters")
    .regex(/^[a-zA-Z0-9._:-]+$/, "deviceId contains invalid characters"),
  deviceName: z.string().trim().min(1, "deviceName is required").max(80),
  identityPublicKey: z.string().trim().min(1).max(2048).optional(),
  registrationId: z.number().int().positive().max(2_147_483_647).optional()
});

export const registerSchema = z.object({
  username: usernameSchema,
  displayName: z.string().trim().min(1, "displayName is required").max(64),
  email: z.string().trim().toLowerCase().email("Invalid email address").optional(),
  password: passwordSchema,
  device: deviceInputSchema
});

export const loginSchema = z.object({
  username: usernameSchema,
  password: z.string().min(1, "Password is required").max(128),
  device: deviceInputSchema
});

export const refreshTokenSchema = z.object({
  refreshToken: z.string().trim().min(16, "Invalid refresh token")
});

export const logoutSchema = z.object({
  refreshToken: z.string().trim().min(16).optional()
});

export const updateProfileSchema = z
  .object({
    displayName: z.string().trim().min(1).max(64).optional(),
    bio: z.string().trim().max(240).optional(),
    avatar: z.string().trim().url("Avatar must be a valid URL").nullable().optional(),
    email: z.string().trim().toLowerCase().email().nullable().optional()
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided for update"
  });

export const createPrivateConversationSchema = z
  .object({
    participantId: z.string().trim().min(1, "participantId is required").max(64)
  })
  .strict();

export const sendMessageSchema = z
  .object({
    conversationId: z.string().trim().min(1, "conversationId is required").max(64),
    clientMessageId: z
      .string()
      .trim()
      .min(8, "clientMessageId must be at least 8 characters")
      .max(128, "clientMessageId must be at most 128 characters")
      .regex(/^[a-zA-Z0-9._:-]+$/, "clientMessageId contains invalid characters"),
    type: z.enum(["text", "image", "video", "audio", "file"]).default("text"),
    // Opaque client-encrypted payload only; Phase 06 integrates audited Signal Protocol envelopes.
    ciphertext: z
      .string()
      .min(1, "ciphertext is required")
      .max(65536, "ciphertext exceeds maximum envelope size"),
    protocolVersion: z.number().int().min(1).max(10).default(1),
    expiresAt: z.string().datetime().nullable().optional()
  })
  .strict();

export const messageReceiptSchema = z
  .object({
    status: z.enum(["delivered", "read"])
  })
  .strict();

export const socketReceiptSchema = z
  .object({
    messageId: z.string().trim().min(1, "messageId is required").max(64)
  })
  .strict();

export const typingEventSchema = z
  .object({
    conversationId: z.string().trim().min(1, "conversationId is required").max(64)
  })
  .strict();

export const syncMissedSchema = z
  .object({
    conversationId: z.string().trim().min(1, "conversationId is required").max(64),
    afterSeq: z.number().int().min(0),
    limit: z.number().int().min(1).max(100).default(50)
  })
  .strict();

export const messagesQuerySchema = z.object({
  cursor: z.coerce.number().int().positive().optional(),
  afterSeq: z.coerce.number().int().min(0).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30)
});

export const base64KeySchema = z
  .string()
  .trim()
  .min(16, "Key value is too short")
  .max(4096, "Key value exceeds maximum length")
  .regex(/^[A-Za-z0-9+/=]+$/, "Key must be valid standard base64");

export const compositeIdentityPublicSchema = z
  .object({
    version: z.literal(1),
    x25519PublicKey: base64KeySchema,
    ed25519PublicKey: base64KeySchema
  })
  .strict();

export const signedEcPreKeyPublicSchema = z
  .object({
    keyId: z.number().int().positive().max(2_147_483_647),
    publicKey: base64KeySchema,
    signature: base64KeySchema
  })
  .strict();

export const oneTimeEcPreKeyPublicSchema = z
  .object({
    keyId: z.number().int().positive().max(2_147_483_647),
    publicKey: base64KeySchema
  })
  .strict();

export const signedKemPreKeyPublicSchema = z
  .object({
    keyId: z.number().int().positive().max(2_147_483_647),
    publicKey: base64KeySchema,
    signature: base64KeySchema
  })
  .strict();

export const registerKeysSchema = z
  .object({
    signalDeviceId: z.number().int().min(1).max(100),
    registrationId: z.number().int().min(1).max(16383),
    identity: compositeIdentityPublicSchema,
    ecSignedPreKey: signedEcPreKeyPublicSchema,
    kemLastResortPreKey: signedKemPreKeyPublicSchema,
    ecOneTimePreKeys: z.array(oneTimeEcPreKeyPublicSchema).max(200).default([]),
    kemOneTimePreKeys: z.array(signedKemPreKeyPublicSchema).max(200).default([])
  })
  .strict();

export const uploadPreKeysSchema = z
  .object({
    ecOneTimePreKeys: z.array(oneTimeEcPreKeyPublicSchema).max(200).default([]),
    kemOneTimePreKeys: z.array(signedKemPreKeyPublicSchema).max(200).default([])
  })
  .strict()
  .refine(
    (data) => data.ecOneTimePreKeys.length > 0 || data.kemOneTimePreKeys.length > 0,
    { message: "At least one EC or KEM one-time prekey is required" }
  );

export const claimPreKeysSchema = z
  .object({
    userId: z.string().trim().min(1).max(64),
    deviceId: z.string().trim().min(1).max(128).optional()
  })
  .strict();

export const rotateSignedPreKeySchema = z
  .object({
    ecSignedPreKey: signedEcPreKeyPublicSchema.optional(),
    kemLastResortPreKey: signedKemPreKeyPublicSchema.optional()
  })
  .strict()
  .refine(
    (data) => data.ecSignedPreKey !== undefined || data.kemLastResortPreKey !== undefined,
    { message: "Provide ecSignedPreKey and/or kemLastResortPreKey to rotate" }
  );

export const base64WireSchema = z
  .string()
  .trim()
  .min(16, "Wire payload is too short")
  .max(262_144, "Wire payload exceeds maximum size")
  .regex(/^[A-Za-z0-9+/=]+$/, "Wire payload must be standard base64");

export const uploadMlsKeyPackagesSchema = z
  .object({
    ciphersuite: z.string().trim().min(1).max(120).default("MLS_128_DHKEMX25519_AES128GCM_SHA256_Ed25519"),
    keyPackages: z.array(base64WireSchema).min(1).max(50)
  })
  .strict();

export const claimMlsKeyPackageSchema = z
  .object({
    userId: z.string().trim().min(1).max(64),
    deviceId: z.string().trim().min(1).max(128).optional()
  })
  .strict();

export const createMlsGroupSchema = z
  .object({
    name: z.string().trim().min(1, "Group name is required").max(80),
    description: z.string().trim().max(300).default(""),
    mlsGroupId: z
      .string()
      .trim()
      .min(8, "mlsGroupId must be at least 8 characters")
      .max(128)
      .regex(/^[A-Za-z0-9+/=._:-]+$/, "mlsGroupId contains invalid characters"),
    ciphersuite: z.string().trim().min(1).max(120).default("MLS_128_DHKEMX25519_AES128GCM_SHA256_Ed25519"),
    initialRatchetTree: base64WireSchema
  })
  .strict();

export const commitMlsEpochSchema = z
  .object({
    expectedEpoch: z.number().int().min(0),
    action: z.enum(["add", "remove", "update"]),
    commitMessage: base64WireSchema,
    ratchetTree: base64WireSchema,
    targetUserId: z.string().trim().min(1).max(64).optional(),
    targetDeviceId: z.string().trim().min(1).max(128).optional(),
    targetLeafIndex: z.number().int().min(0).optional(),
    newMemberRole: z.enum(["admin", "member"]).optional(),
    welcomeTargets: z
      .array(
        z
          .object({
            userId: z.string().trim().min(1).max(64),
            deviceId: z.string().trim().min(1).max(128),
            leafIndex: z.number().int().min(0),
            welcomeMessage: base64WireSchema
          })
          .strict()
      )
      .max(20)
      .optional()
  })
  .strict();

export const sendGroupMessageSchema = z
  .object({
    clientMessageId: z
      .string()
      .trim()
      .min(8, "clientMessageId must be at least 8 characters")
      .max(128)
      .regex(/^[a-zA-Z0-9._:-]+$/, "clientMessageId contains invalid characters"),
    epoch: z.number().int().min(0),
    type: z.enum(["text", "image", "video", "audio", "file"]).default("text"),
    ciphertext: base64WireSchema
  })
  .strict();

export const groupEpochQuerySchema = z.object({
  afterEpoch: z.coerce.number().int().min(-1).default(-1)
});

export const groupSyncSocketSchema = z
  .object({
    groupId: z.string().trim().min(1).max(64),
    afterEpoch: z.number().int().min(-1).default(-1),
    afterSeq: z.number().int().min(0).default(0),
    limit: z.number().int().min(1).max(100).default(50)
  })
  .strict();

export const groupSocketMessageSchema = sendGroupMessageSchema
  .extend({
    groupId: z.string().trim().min(1).max(64)
  })
  .strict();

export const sha256HexSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-f0-9]{64}$/, "ciphertextSha256 must be a 64-character lowercase hex SHA-256 digest");

export const requestMediaUploadUrlSchema = z
  .object({
    scope: z.enum(["private", "group"]),
    conversationId: z.string().trim().min(1).max(64).optional(),
    groupId: z.string().trim().min(1).max(64).optional(),
    category: z.enum(["image", "video", "document", "voice"]),
    clientUploadId: z
      .string()
      .trim()
      .min(8, "clientUploadId must be at least 8 characters")
      .max(128)
      .regex(/^[a-zA-Z0-9._:-]+$/, "clientUploadId contains invalid characters"),
    encryptedSize: z.number().int().positive(),
    ciphertextSha256: sha256HexSchema
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.scope === "private" && !data.conversationId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["conversationId"],
        message: "conversationId is required when scope is private"
      });
    }
    if (data.scope === "private" && data.groupId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["groupId"],
        message: "groupId must not be set when scope is private"
      });
    }
    if (data.scope === "group" && !data.groupId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["groupId"],
        message: "groupId is required when scope is group"
      });
    }
    if (data.scope === "group" && data.conversationId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["conversationId"],
        message: "conversationId must not be set when scope is group"
      });
    }
  });

export const requestVoiceUploadUrlSchema = z
  .object({
    scope: z.enum(["private", "group"]),
    conversationId: z.string().trim().min(1).max(64).optional(),
    groupId: z.string().trim().min(1).max(64).optional(),
    clientUploadId: z
      .string()
      .trim()
      .min(8)
      .max(128)
      .regex(/^[a-zA-Z0-9._:-]+$/),
    encryptedSize: z.number().int().positive(),
    ciphertextSha256: sha256HexSchema
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.scope === "private" && !data.conversationId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["conversationId"],
        message: "conversationId is required when scope is private"
      });
    }
    if (data.scope === "group" && !data.groupId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["groupId"],
        message: "groupId is required when scope is group"
      });
    }
  });

export const completeMediaUploadSchema = z
  .object({
    attachmentId: z.string().trim().min(1).max(64),
    ciphertextSha256: sha256HexSchema.optional()
  })
  .strict();

// --- Phase 09: WebRTC 1:1 Audio / Video Calling ---

export const signalIdSchema = z
  .string()
  .trim()
  .min(8, "signalId must be at least 8 characters")
  .max(128, "signalId must be at most 128 characters")
  .regex(/^[a-zA-Z0-9._:-]+$/, "signalId contains invalid characters");

export const clientCallIdSchema = z
  .string()
  .trim()
  .min(8, "clientCallId must be at least 8 characters")
  .max(128, "clientCallId must be at most 128 characters")
  .regex(/^[a-zA-Z0-9._:-]+$/, "clientCallId contains invalid characters");

export const dtlsFingerprintSchema = z
  .string()
  .trim()
  .regex(
    /^([0-9A-Fa-f]{2}:){31}[0-9A-Fa-f]{2}$/,
    "DTLS fingerprint must be a colon-separated SHA-256 hex digest"
  );

export const sdpDescriptionSchema = z
  .object({
    type: z.enum(["offer", "answer"]),
    sdp: z
      .string()
      .min(20, "SDP payload is too short")
      .max(65536, "SDP payload exceeds maximum size")
  })
  .strict()
  .superRefine((data, ctx) => {
    // Server-side DTLS-SRTP baseline guard (clients also cryptographically bind fingerprints)
    if (!/^a=fingerprint:sha-256\s+([0-9A-Fa-f]{2}:){31}[0-9A-Fa-f]{2}\s*$/m.test(data.sdp)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["sdp"],
        message: "SDP must include a valid SHA-256 DTLS fingerprint (a=fingerprint:sha-256)"
      });
    }
    if (!/^a=setup:(actpass|active|passive)\s*$/m.test(data.sdp)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["sdp"],
        message: "SDP must include a valid DTLS setup attribute (a=setup:)"
      });
    }
  });

export const iceCandidatePayloadSchema = z
  .object({
    candidate: z.string().min(1, "candidate is required").max(2048),
    sdpMid: z.string().max(128).nullable().optional(),
    sdpMLineIndex: z.number().int().min(0).max(64).nullable().optional(),
    usernameFragment: z.string().max(256).nullable().optional()
  })
  .strict();

export const createCallSchema = z
  .object({
    conversationId: z.string().trim().min(1, "conversationId is required").max(64),
    type: z.enum(["audio", "video"]),
    clientCallId: clientCallIdSchema,
    dtlsFingerprint: dtlsFingerprintSchema.optional()
  })
  .strict();

export const answerCallSchema = z
  .object({
    dtlsFingerprint: dtlsFingerprintSchema.optional()
  })
  .strict();

export const endCallSchema = z
  .object({
    reason: z
      .enum([
        "hangup",
        "rejected",
        "canceled",
        "busy",
        "timeout",
        "disconnect",
        "ice_failed",
        "security_mismatch"
      ])
      .default("hangup")
  })
  .strict();

export const callHistoryQuerySchema = z.object({
  cursor: z.string().datetime().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30)
});

export const callInviteSocketSchema = z
  .object({
    conversationId: z.string().trim().min(1).max(64),
    type: z.enum(["audio", "video"]),
    clientCallId: clientCallIdSchema,
    signalId: signalIdSchema,
    signalSeq: z.number().int().min(1).default(1),
    sentAt: z.string().datetime(),
    dtlsFingerprint: dtlsFingerprintSchema.optional()
  })
  .strict();

const baseCallSignalSchema = z.object({
  callId: z.string().trim().min(1).max(64),
  signalId: signalIdSchema,
  signalSeq: z.number().int().min(1),
  sentAt: z.string().datetime()
});

export const callRingingSocketSchema = baseCallSignalSchema.strict();

export const callAcceptSocketSchema = baseCallSignalSchema
  .extend({
    dtlsFingerprint: dtlsFingerprintSchema.optional()
  })
  .strict();

export const callRejectSocketSchema = baseCallSignalSchema
  .extend({
    reason: z.enum(["rejected", "busy"]).default("rejected")
  })
  .strict();

export const callCancelSocketSchema = baseCallSignalSchema.strict();

export const callBusySocketSchema = baseCallSignalSchema.strict();

export const callEndSocketSchema = baseCallSignalSchema
  .extend({
    reason: z
      .enum(["hangup", "disconnect", "ice_failed", "security_mismatch"])
      .default("hangup")
  })
  .strict();

export const callOfferSocketSchema = baseCallSignalSchema
  .extend({
    sdp: sdpDescriptionSchema.refine((d) => d.type === "offer", {
      message: "call:offer requires SDP type 'offer'"
    }),
    iceRestart: z.boolean().default(false),
    identityEnvelopeCiphertext: z.string().min(1).max(65536).optional(),
    identityEnvelopeProtocolVersion: z.number().int().min(2).max(10).optional()
  })
  .strict();

export const callAnswerSocketSchema = baseCallSignalSchema
  .extend({
    sdp: sdpDescriptionSchema.refine((d) => d.type === "answer", {
      message: "call:answer requires SDP type 'answer'"
    }),
    identityEnvelopeCiphertext: z.string().min(1).max(65536).optional(),
    identityEnvelopeProtocolVersion: z.number().int().min(2).max(10).optional()
  })
  .strict();

export const callIceSocketSchema = baseCallSignalSchema
  .extend({
    candidate: iceCandidatePayloadSchema
  })
  .strict();

export type DeviceInput = z.infer<typeof deviceInputSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type RefreshTokenInput = z.infer<typeof refreshTokenSchema>;
export type LogoutInput = z.infer<typeof logoutSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type CreatePrivateConversationInput = z.infer<typeof createPrivateConversationSchema>;
export type SendMessageInput = z.infer<typeof sendMessageSchema>;
export type MessageReceiptInput = z.infer<typeof messageReceiptSchema>;
export type SocketReceiptInput = z.infer<typeof socketReceiptSchema>;
export type TypingEventInput = z.infer<typeof typingEventSchema>;
export type SyncMissedInput = z.infer<typeof syncMissedSchema>;
export type MessagesQueryInput = z.infer<typeof messagesQuerySchema>;
export type RegisterKeysInput = z.infer<typeof registerKeysSchema>;
export type UploadPreKeysInput = z.infer<typeof uploadPreKeysSchema>;
export type ClaimPreKeysInput = z.infer<typeof claimPreKeysSchema>;
export type RotateSignedPreKeyInput = z.infer<typeof rotateSignedPreKeySchema>;
export type UploadMlsKeyPackagesInput = z.infer<typeof uploadMlsKeyPackagesSchema>;
export type ClaimMlsKeyPackageInput = z.infer<typeof claimMlsKeyPackageSchema>;
export type CreateMlsGroupInput = z.infer<typeof createMlsGroupSchema>;
export type CommitMlsEpochInput = z.infer<typeof commitMlsEpochSchema>;
export type SendGroupMessageInput = z.infer<typeof sendGroupMessageSchema>;
export type GroupEpochQueryInput = z.infer<typeof groupEpochQuerySchema>;
export type GroupSyncSocketInput = z.infer<typeof groupSyncSocketSchema>;
export type GroupSocketMessageInput = z.infer<typeof groupSocketMessageSchema>;
export type RequestMediaUploadUrlInput = z.infer<typeof requestMediaUploadUrlSchema>;
export type RequestVoiceUploadUrlInput = z.infer<typeof requestVoiceUploadUrlSchema>;
export type CompleteMediaUploadInput = z.infer<typeof completeMediaUploadSchema>;
export type CreateCallInput = z.infer<typeof createCallSchema>;
export type AnswerCallInput = z.infer<typeof answerCallSchema>;
export type EndCallInput = z.infer<typeof endCallSchema>;
export type CallHistoryQueryInput = z.infer<typeof callHistoryQuerySchema>;
export type CallInviteSocketInput = z.infer<typeof callInviteSocketSchema>;
export type CallRingingSocketInput = z.infer<typeof callRingingSocketSchema>;
export type CallAcceptSocketInput = z.infer<typeof callAcceptSocketSchema>;
export type CallRejectSocketInput = z.infer<typeof callRejectSocketSchema>;
export type CallCancelSocketInput = z.infer<typeof callCancelSocketSchema>;
export type CallBusySocketInput = z.infer<typeof callBusySocketSchema>;
export type CallEndSocketInput = z.infer<typeof callEndSocketSchema>;
export type CallOfferSocketInput = z.infer<typeof callOfferSocketSchema>;
export type CallAnswerSocketInput = z.infer<typeof callAnswerSocketSchema>;
export type CallIceSocketInput = z.infer<typeof callIceSocketSchema>;
export type IceCandidatePayload = z.infer<typeof iceCandidatePayloadSchema>;
export type SdpDescriptionPayload = z.infer<typeof sdpDescriptionSchema>;

// --- Phase 10: Advanced Privacy & Device Management ---

export const privacyVisibilitySchema = z.enum(["everyone", "contacts", "nobody"]);

export const disappearingSecondsSchema = z
  .number()
  .int()
  .refine((v) => v === 60 || v === 3600 || v === 86400 || v === 604800 || v === 2592000, {
    message: "Disappearing timer must be one of: 60, 3600, 86400, 604800, 2592000 seconds"
  });

export const updatePrivacySettingsSchema = z
  .object({
    lastSeenVisibility: privacyVisibilitySchema.optional(),
    onlineStatusVisibility: privacyVisibilitySchema.optional(),
    profilePhotoVisibility: privacyVisibilitySchema.optional(),
    readReceiptsEnabled: z.boolean().optional(),
    typingIndicatorsEnabled: z.boolean().optional(),
    disappearingMessageDefaultSeconds: disappearingSecondsSchema.nullable().optional(),
    unknownDeviceAlertEnabled: z.boolean().optional()
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one privacy setting field must be provided"
  });

export const blockUserSchema = z
  .object({
    reason: z.string().trim().max(200).optional()
  })
  .strict();

export const reportUserSchema = z
  .object({
    reason: z.enum(["spam", "harassment", "impersonation", "malware", "other"]),
    details: z.string().trim().max(500).optional(),
    conversationId: z.string().trim().min(1).max(64).optional()
  })
  .strict();

export const securityEventsQuerySchema = z.object({
  cursor: z.string().datetime().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30)
});

export const exportAccountSchema = z
  .object({
    includeEncryptedMessages: z.boolean().default(true),
    includeCalls: z.boolean().default(true)
  })
  .strict();

export const deleteAccountSchema = z
  .object({
    password: z.string().min(1, "Password confirmation is required").max(128),
    confirmUsername: z.string().trim().toLowerCase().min(3).max(32),
    reason: z.string().trim().max(240).optional()
  })
  .strict();

export type UpdatePrivacySettingsInput = z.infer<typeof updatePrivacySettingsSchema>;
export type BlockUserInput = z.infer<typeof blockUserSchema>;
export type ReportUserInput = z.infer<typeof reportUserSchema>;
export type SecurityEventsQueryInput = z.infer<typeof securityEventsQuerySchema>;
export type ExportAccountInput = z.infer<typeof exportAccountSchema>;
export type DeleteAccountInput = z.infer<typeof deleteAccountSchema>;
