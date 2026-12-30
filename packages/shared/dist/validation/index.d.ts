import { z } from "zod";
export declare const usernameSchema: z.ZodString;
export declare const passwordSchema: z.ZodString;
export declare const deviceInputSchema: z.ZodObject<{
    deviceId: z.ZodString;
    deviceName: z.ZodString;
    identityPublicKey: z.ZodOptional<z.ZodString>;
    registrationId: z.ZodOptional<z.ZodNumber>;
}, "strip", z.ZodTypeAny, {
    deviceId: string;
    deviceName: string;
    identityPublicKey?: string | undefined;
    registrationId?: number | undefined;
}, {
    deviceId: string;
    deviceName: string;
    identityPublicKey?: string | undefined;
    registrationId?: number | undefined;
}>;
export declare const registerSchema: z.ZodObject<{
    username: z.ZodString;
    displayName: z.ZodString;
    email: z.ZodOptional<z.ZodString>;
    password: z.ZodString;
    device: z.ZodObject<{
        deviceId: z.ZodString;
        deviceName: z.ZodString;
        identityPublicKey: z.ZodOptional<z.ZodString>;
        registrationId: z.ZodOptional<z.ZodNumber>;
    }, "strip", z.ZodTypeAny, {
        deviceId: string;
        deviceName: string;
        identityPublicKey?: string | undefined;
        registrationId?: number | undefined;
    }, {
        deviceId: string;
        deviceName: string;
        identityPublicKey?: string | undefined;
        registrationId?: number | undefined;
    }>;
}, "strip", z.ZodTypeAny, {
    username: string;
    displayName: string;
    password: string;
    device: {
        deviceId: string;
        deviceName: string;
        identityPublicKey?: string | undefined;
        registrationId?: number | undefined;
    };
    email?: string | undefined;
}, {
    username: string;
    displayName: string;
    password: string;
    device: {
        deviceId: string;
        deviceName: string;
        identityPublicKey?: string | undefined;
        registrationId?: number | undefined;
    };
    email?: string | undefined;
}>;
export declare const loginSchema: z.ZodObject<{
    username: z.ZodString;
    password: z.ZodString;
    device: z.ZodObject<{
        deviceId: z.ZodString;
        deviceName: z.ZodString;
        identityPublicKey: z.ZodOptional<z.ZodString>;
        registrationId: z.ZodOptional<z.ZodNumber>;
    }, "strip", z.ZodTypeAny, {
        deviceId: string;
        deviceName: string;
        identityPublicKey?: string | undefined;
        registrationId?: number | undefined;
    }, {
        deviceId: string;
        deviceName: string;
        identityPublicKey?: string | undefined;
        registrationId?: number | undefined;
    }>;
}, "strip", z.ZodTypeAny, {
    username: string;
    password: string;
    device: {
        deviceId: string;
        deviceName: string;
        identityPublicKey?: string | undefined;
        registrationId?: number | undefined;
    };
}, {
    username: string;
    password: string;
    device: {
        deviceId: string;
        deviceName: string;
        identityPublicKey?: string | undefined;
        registrationId?: number | undefined;
    };
}>;
export declare const refreshTokenSchema: z.ZodObject<{
    refreshToken: z.ZodString;
}, "strip", z.ZodTypeAny, {
    refreshToken: string;
}, {
    refreshToken: string;
}>;
export declare const logoutSchema: z.ZodObject<{
    refreshToken: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    refreshToken?: string | undefined;
}, {
    refreshToken?: string | undefined;
}>;
export declare const updateProfileSchema: z.ZodEffects<z.ZodObject<{
    displayName: z.ZodOptional<z.ZodString>;
    bio: z.ZodOptional<z.ZodString>;
    avatar: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    email: z.ZodOptional<z.ZodNullable<z.ZodString>>;
}, "strip", z.ZodTypeAny, {
    displayName?: string | undefined;
    email?: string | null | undefined;
    bio?: string | undefined;
    avatar?: string | null | undefined;
}, {
    displayName?: string | undefined;
    email?: string | null | undefined;
    bio?: string | undefined;
    avatar?: string | null | undefined;
}>, {
    displayName?: string | undefined;
    email?: string | null | undefined;
    bio?: string | undefined;
    avatar?: string | null | undefined;
}, {
    displayName?: string | undefined;
    email?: string | null | undefined;
    bio?: string | undefined;
    avatar?: string | null | undefined;
}>;
export declare const createPrivateConversationSchema: z.ZodObject<{
    participantId: z.ZodString;
}, "strict", z.ZodTypeAny, {
    participantId: string;
}, {
    participantId: string;
}>;
export declare const sendMessageSchema: z.ZodObject<{
    conversationId: z.ZodString;
    clientMessageId: z.ZodString;
    type: z.ZodDefault<z.ZodEnum<["text", "image", "video", "audio", "file"]>>;
    ciphertext: z.ZodString;
    protocolVersion: z.ZodDefault<z.ZodNumber>;
    expiresAt: z.ZodOptional<z.ZodNullable<z.ZodString>>;
}, "strict", z.ZodTypeAny, {
    type: "text" | "image" | "video" | "audio" | "file";
    conversationId: string;
    clientMessageId: string;
    ciphertext: string;
    protocolVersion: number;
    expiresAt?: string | null | undefined;
}, {
    conversationId: string;
    clientMessageId: string;
    ciphertext: string;
    type?: "text" | "image" | "video" | "audio" | "file" | undefined;
    protocolVersion?: number | undefined;
    expiresAt?: string | null | undefined;
}>;
export declare const messageReceiptSchema: z.ZodObject<{
    status: z.ZodEnum<["delivered", "read"]>;
}, "strict", z.ZodTypeAny, {
    status: "delivered" | "read";
}, {
    status: "delivered" | "read";
}>;
export declare const socketReceiptSchema: z.ZodObject<{
    messageId: z.ZodString;
}, "strict", z.ZodTypeAny, {
    messageId: string;
}, {
    messageId: string;
}>;
export declare const typingEventSchema: z.ZodObject<{
    conversationId: z.ZodString;
}, "strict", z.ZodTypeAny, {
    conversationId: string;
}, {
    conversationId: string;
}>;
export declare const syncMissedSchema: z.ZodObject<{
    conversationId: z.ZodString;
    afterSeq: z.ZodNumber;
    limit: z.ZodDefault<z.ZodNumber>;
}, "strict", z.ZodTypeAny, {
    conversationId: string;
    afterSeq: number;
    limit: number;
}, {
    conversationId: string;
    afterSeq: number;
    limit?: number | undefined;
}>;
export declare const messagesQuerySchema: z.ZodObject<{
    cursor: z.ZodOptional<z.ZodNumber>;
    afterSeq: z.ZodOptional<z.ZodNumber>;
    limit: z.ZodDefault<z.ZodNumber>;
}, "strip", z.ZodTypeAny, {
    limit: number;
    afterSeq?: number | undefined;
    cursor?: number | undefined;
}, {
    afterSeq?: number | undefined;
    limit?: number | undefined;
    cursor?: number | undefined;
}>;
export declare const base64KeySchema: z.ZodString;
export declare const compositeIdentityPublicSchema: z.ZodObject<{
    version: z.ZodLiteral<1>;
    x25519PublicKey: z.ZodString;
    ed25519PublicKey: z.ZodString;
}, "strict", z.ZodTypeAny, {
    version: 1;
    x25519PublicKey: string;
    ed25519PublicKey: string;
}, {
    version: 1;
    x25519PublicKey: string;
    ed25519PublicKey: string;
}>;
export declare const signedEcPreKeyPublicSchema: z.ZodObject<{
    keyId: z.ZodNumber;
    publicKey: z.ZodString;
    signature: z.ZodString;
}, "strict", z.ZodTypeAny, {
    keyId: number;
    publicKey: string;
    signature: string;
}, {
    keyId: number;
    publicKey: string;
    signature: string;
}>;
export declare const oneTimeEcPreKeyPublicSchema: z.ZodObject<{
    keyId: z.ZodNumber;
    publicKey: z.ZodString;
}, "strict", z.ZodTypeAny, {
    keyId: number;
    publicKey: string;
}, {
    keyId: number;
    publicKey: string;
}>;
export declare const signedKemPreKeyPublicSchema: z.ZodObject<{
    keyId: z.ZodNumber;
    publicKey: z.ZodString;
    signature: z.ZodString;
}, "strict", z.ZodTypeAny, {
    keyId: number;
    publicKey: string;
    signature: string;
}, {
    keyId: number;
    publicKey: string;
    signature: string;
}>;
export declare const registerKeysSchema: z.ZodObject<{
    signalDeviceId: z.ZodNumber;
    registrationId: z.ZodNumber;
    identity: z.ZodObject<{
        version: z.ZodLiteral<1>;
        x25519PublicKey: z.ZodString;
        ed25519PublicKey: z.ZodString;
    }, "strict", z.ZodTypeAny, {
        version: 1;
        x25519PublicKey: string;
        ed25519PublicKey: string;
    }, {
        version: 1;
        x25519PublicKey: string;
        ed25519PublicKey: string;
    }>;
    ecSignedPreKey: z.ZodObject<{
        keyId: z.ZodNumber;
        publicKey: z.ZodString;
        signature: z.ZodString;
    }, "strict", z.ZodTypeAny, {
        keyId: number;
        publicKey: string;
        signature: string;
    }, {
        keyId: number;
        publicKey: string;
        signature: string;
    }>;
    kemLastResortPreKey: z.ZodObject<{
        keyId: z.ZodNumber;
        publicKey: z.ZodString;
        signature: z.ZodString;
    }, "strict", z.ZodTypeAny, {
        keyId: number;
        publicKey: string;
        signature: string;
    }, {
        keyId: number;
        publicKey: string;
        signature: string;
    }>;
    ecOneTimePreKeys: z.ZodDefault<z.ZodArray<z.ZodObject<{
        keyId: z.ZodNumber;
        publicKey: z.ZodString;
    }, "strict", z.ZodTypeAny, {
        keyId: number;
        publicKey: string;
    }, {
        keyId: number;
        publicKey: string;
    }>, "many">>;
    kemOneTimePreKeys: z.ZodDefault<z.ZodArray<z.ZodObject<{
        keyId: z.ZodNumber;
        publicKey: z.ZodString;
        signature: z.ZodString;
    }, "strict", z.ZodTypeAny, {
        keyId: number;
        publicKey: string;
        signature: string;
    }, {
        keyId: number;
        publicKey: string;
        signature: string;
    }>, "many">>;
}, "strict", z.ZodTypeAny, {
    registrationId: number;
    signalDeviceId: number;
    identity: {
        version: 1;
        x25519PublicKey: string;
        ed25519PublicKey: string;
    };
    ecSignedPreKey: {
        keyId: number;
        publicKey: string;
        signature: string;
    };
    kemLastResortPreKey: {
        keyId: number;
        publicKey: string;
        signature: string;
    };
    ecOneTimePreKeys: {
        keyId: number;
        publicKey: string;
    }[];
    kemOneTimePreKeys: {
        keyId: number;
        publicKey: string;
        signature: string;
    }[];
}, {
    registrationId: number;
    signalDeviceId: number;
    identity: {
        version: 1;
        x25519PublicKey: string;
        ed25519PublicKey: string;
    };
    ecSignedPreKey: {
        keyId: number;
        publicKey: string;
        signature: string;
    };
    kemLastResortPreKey: {
        keyId: number;
        publicKey: string;
        signature: string;
    };
    ecOneTimePreKeys?: {
        keyId: number;
        publicKey: string;
    }[] | undefined;
    kemOneTimePreKeys?: {
        keyId: number;
        publicKey: string;
        signature: string;
    }[] | undefined;
}>;
export declare const uploadPreKeysSchema: z.ZodEffects<z.ZodObject<{
    ecOneTimePreKeys: z.ZodDefault<z.ZodArray<z.ZodObject<{
        keyId: z.ZodNumber;
        publicKey: z.ZodString;
    }, "strict", z.ZodTypeAny, {
        keyId: number;
        publicKey: string;
    }, {
        keyId: number;
        publicKey: string;
    }>, "many">>;
    kemOneTimePreKeys: z.ZodDefault<z.ZodArray<z.ZodObject<{
        keyId: z.ZodNumber;
        publicKey: z.ZodString;
        signature: z.ZodString;
    }, "strict", z.ZodTypeAny, {
        keyId: number;
        publicKey: string;
        signature: string;
    }, {
        keyId: number;
        publicKey: string;
        signature: string;
    }>, "many">>;
}, "strict", z.ZodTypeAny, {
    ecOneTimePreKeys: {
        keyId: number;
        publicKey: string;
    }[];
    kemOneTimePreKeys: {
        keyId: number;
        publicKey: string;
        signature: string;
    }[];
}, {
    ecOneTimePreKeys?: {
        keyId: number;
        publicKey: string;
    }[] | undefined;
    kemOneTimePreKeys?: {
        keyId: number;
        publicKey: string;
        signature: string;
    }[] | undefined;
}>, {
    ecOneTimePreKeys: {
        keyId: number;
        publicKey: string;
    }[];
    kemOneTimePreKeys: {
        keyId: number;
        publicKey: string;
        signature: string;
    }[];
}, {
    ecOneTimePreKeys?: {
        keyId: number;
        publicKey: string;
    }[] | undefined;
    kemOneTimePreKeys?: {
        keyId: number;
        publicKey: string;
        signature: string;
    }[] | undefined;
}>;
export declare const claimPreKeysSchema: z.ZodObject<{
    userId: z.ZodString;
    deviceId: z.ZodOptional<z.ZodString>;
}, "strict", z.ZodTypeAny, {
    userId: string;
    deviceId?: string | undefined;
}, {
    userId: string;
    deviceId?: string | undefined;
}>;
export declare const rotateSignedPreKeySchema: z.ZodEffects<z.ZodObject<{
    ecSignedPreKey: z.ZodOptional<z.ZodObject<{
        keyId: z.ZodNumber;
        publicKey: z.ZodString;
        signature: z.ZodString;
    }, "strict", z.ZodTypeAny, {
        keyId: number;
        publicKey: string;
        signature: string;
    }, {
        keyId: number;
        publicKey: string;
        signature: string;
    }>>;
    kemLastResortPreKey: z.ZodOptional<z.ZodObject<{
        keyId: z.ZodNumber;
        publicKey: z.ZodString;
        signature: z.ZodString;
    }, "strict", z.ZodTypeAny, {
        keyId: number;
        publicKey: string;
        signature: string;
    }, {
        keyId: number;
        publicKey: string;
        signature: string;
    }>>;
}, "strict", z.ZodTypeAny, {
    ecSignedPreKey?: {
        keyId: number;
        publicKey: string;
        signature: string;
    } | undefined;
    kemLastResortPreKey?: {
        keyId: number;
        publicKey: string;
        signature: string;
    } | undefined;
}, {
    ecSignedPreKey?: {
        keyId: number;
        publicKey: string;
        signature: string;
    } | undefined;
    kemLastResortPreKey?: {
        keyId: number;
        publicKey: string;
        signature: string;
    } | undefined;
}>, {
    ecSignedPreKey?: {
        keyId: number;
        publicKey: string;
        signature: string;
    } | undefined;
    kemLastResortPreKey?: {
        keyId: number;
        publicKey: string;
        signature: string;
    } | undefined;
}, {
    ecSignedPreKey?: {
        keyId: number;
        publicKey: string;
        signature: string;
    } | undefined;
    kemLastResortPreKey?: {
        keyId: number;
        publicKey: string;
        signature: string;
    } | undefined;
}>;
export declare const base64WireSchema: z.ZodString;
export declare const uploadMlsKeyPackagesSchema: z.ZodObject<{
    ciphersuite: z.ZodDefault<z.ZodString>;
    keyPackages: z.ZodArray<z.ZodString, "many">;
}, "strict", z.ZodTypeAny, {
    ciphersuite: string;
    keyPackages: string[];
}, {
    keyPackages: string[];
    ciphersuite?: string | undefined;
}>;
export declare const claimMlsKeyPackageSchema: z.ZodObject<{
    userId: z.ZodString;
    deviceId: z.ZodOptional<z.ZodString>;
}, "strict", z.ZodTypeAny, {
    userId: string;
    deviceId?: string | undefined;
}, {
    userId: string;
    deviceId?: string | undefined;
}>;
export declare const createMlsGroupSchema: z.ZodObject<{
    name: z.ZodString;
    description: z.ZodDefault<z.ZodString>;
    mlsGroupId: z.ZodString;
    ciphersuite: z.ZodDefault<z.ZodString>;
    initialRatchetTree: z.ZodString;
}, "strict", z.ZodTypeAny, {
    ciphersuite: string;
    name: string;
    description: string;
    mlsGroupId: string;
    initialRatchetTree: string;
}, {
    name: string;
    mlsGroupId: string;
    initialRatchetTree: string;
    ciphersuite?: string | undefined;
    description?: string | undefined;
}>;
export declare const commitMlsEpochSchema: z.ZodObject<{
    expectedEpoch: z.ZodNumber;
    action: z.ZodEnum<["add", "remove", "update"]>;
    commitMessage: z.ZodString;
    ratchetTree: z.ZodString;
    targetUserId: z.ZodOptional<z.ZodString>;
    targetDeviceId: z.ZodOptional<z.ZodString>;
    targetLeafIndex: z.ZodOptional<z.ZodNumber>;
    newMemberRole: z.ZodOptional<z.ZodEnum<["admin", "member"]>>;
    welcomeTargets: z.ZodOptional<z.ZodArray<z.ZodObject<{
        userId: z.ZodString;
        deviceId: z.ZodString;
        leafIndex: z.ZodNumber;
        welcomeMessage: z.ZodString;
    }, "strict", z.ZodTypeAny, {
        deviceId: string;
        userId: string;
        leafIndex: number;
        welcomeMessage: string;
    }, {
        deviceId: string;
        userId: string;
        leafIndex: number;
        welcomeMessage: string;
    }>, "many">>;
}, "strict", z.ZodTypeAny, {
    expectedEpoch: number;
    action: "add" | "remove" | "update";
    commitMessage: string;
    ratchetTree: string;
    targetUserId?: string | undefined;
    targetDeviceId?: string | undefined;
    targetLeafIndex?: number | undefined;
    newMemberRole?: "admin" | "member" | undefined;
    welcomeTargets?: {
        deviceId: string;
        userId: string;
        leafIndex: number;
        welcomeMessage: string;
    }[] | undefined;
}, {
    expectedEpoch: number;
    action: "add" | "remove" | "update";
    commitMessage: string;
    ratchetTree: string;
    targetUserId?: string | undefined;
    targetDeviceId?: string | undefined;
    targetLeafIndex?: number | undefined;
    newMemberRole?: "admin" | "member" | undefined;
    welcomeTargets?: {
        deviceId: string;
        userId: string;
        leafIndex: number;
        welcomeMessage: string;
    }[] | undefined;
}>;
export declare const sendGroupMessageSchema: z.ZodObject<{
    clientMessageId: z.ZodString;
    epoch: z.ZodNumber;
    type: z.ZodDefault<z.ZodEnum<["text", "image", "video", "audio", "file"]>>;
    ciphertext: z.ZodString;
}, "strict", z.ZodTypeAny, {
    type: "text" | "image" | "video" | "audio" | "file";
    clientMessageId: string;
    ciphertext: string;
    epoch: number;
}, {
    clientMessageId: string;
    ciphertext: string;
    epoch: number;
    type?: "text" | "image" | "video" | "audio" | "file" | undefined;
}>;
export declare const groupEpochQuerySchema: z.ZodObject<{
    afterEpoch: z.ZodDefault<z.ZodNumber>;
}, "strip", z.ZodTypeAny, {
    afterEpoch: number;
}, {
    afterEpoch?: number | undefined;
}>;
export declare const groupSyncSocketSchema: z.ZodObject<{
    groupId: z.ZodString;
    afterEpoch: z.ZodDefault<z.ZodNumber>;
    afterSeq: z.ZodDefault<z.ZodNumber>;
    limit: z.ZodDefault<z.ZodNumber>;
}, "strict", z.ZodTypeAny, {
    afterSeq: number;
    limit: number;
    afterEpoch: number;
    groupId: string;
}, {
    groupId: string;
    afterSeq?: number | undefined;
    limit?: number | undefined;
    afterEpoch?: number | undefined;
}>;
export declare const groupSocketMessageSchema: z.ZodObject<{
    clientMessageId: z.ZodString;
    epoch: z.ZodNumber;
    type: z.ZodDefault<z.ZodEnum<["text", "image", "video", "audio", "file"]>>;
    ciphertext: z.ZodString;
} & {
    groupId: z.ZodString;
}, "strict", z.ZodTypeAny, {
    type: "text" | "image" | "video" | "audio" | "file";
    clientMessageId: string;
    ciphertext: string;
    epoch: number;
    groupId: string;
}, {
    clientMessageId: string;
    ciphertext: string;
    epoch: number;
    groupId: string;
    type?: "text" | "image" | "video" | "audio" | "file" | undefined;
}>;
export declare const sha256HexSchema: z.ZodString;
export declare const requestMediaUploadUrlSchema: z.ZodEffects<z.ZodObject<{
    scope: z.ZodEnum<["private", "group"]>;
    conversationId: z.ZodOptional<z.ZodString>;
    groupId: z.ZodOptional<z.ZodString>;
    category: z.ZodEnum<["image", "video", "document", "voice"]>;
    clientUploadId: z.ZodString;
    encryptedSize: z.ZodNumber;
    ciphertextSha256: z.ZodString;
}, "strict", z.ZodTypeAny, {
    scope: "private" | "group";
    category: "image" | "video" | "document" | "voice";
    clientUploadId: string;
    encryptedSize: number;
    ciphertextSha256: string;
    conversationId?: string | undefined;
    groupId?: string | undefined;
}, {
    scope: "private" | "group";
    category: "image" | "video" | "document" | "voice";
    clientUploadId: string;
    encryptedSize: number;
    ciphertextSha256: string;
    conversationId?: string | undefined;
    groupId?: string | undefined;
}>, {
    scope: "private" | "group";
    category: "image" | "video" | "document" | "voice";
    clientUploadId: string;
    encryptedSize: number;
    ciphertextSha256: string;
    conversationId?: string | undefined;
    groupId?: string | undefined;
}, {
    scope: "private" | "group";
    category: "image" | "video" | "document" | "voice";
    clientUploadId: string;
    encryptedSize: number;
    ciphertextSha256: string;
    conversationId?: string | undefined;
    groupId?: string | undefined;
}>;
export declare const requestVoiceUploadUrlSchema: z.ZodEffects<z.ZodObject<{
    scope: z.ZodEnum<["private", "group"]>;
    conversationId: z.ZodOptional<z.ZodString>;
    groupId: z.ZodOptional<z.ZodString>;
    clientUploadId: z.ZodString;
    encryptedSize: z.ZodNumber;
    ciphertextSha256: z.ZodString;
}, "strict", z.ZodTypeAny, {
    scope: "private" | "group";
    clientUploadId: string;
    encryptedSize: number;
    ciphertextSha256: string;
    conversationId?: string | undefined;
    groupId?: string | undefined;
}, {
    scope: "private" | "group";
    clientUploadId: string;
    encryptedSize: number;
    ciphertextSha256: string;
    conversationId?: string | undefined;
    groupId?: string | undefined;
}>, {
    scope: "private" | "group";
    clientUploadId: string;
    encryptedSize: number;
    ciphertextSha256: string;
    conversationId?: string | undefined;
    groupId?: string | undefined;
}, {
    scope: "private" | "group";
    clientUploadId: string;
    encryptedSize: number;
    ciphertextSha256: string;
    conversationId?: string | undefined;
    groupId?: string | undefined;
}>;
export declare const completeMediaUploadSchema: z.ZodObject<{
    attachmentId: z.ZodString;
    ciphertextSha256: z.ZodOptional<z.ZodString>;
}, "strict", z.ZodTypeAny, {
    attachmentId: string;
    ciphertextSha256?: string | undefined;
}, {
    attachmentId: string;
    ciphertextSha256?: string | undefined;
}>;
export declare const signalIdSchema: z.ZodString;
export declare const clientCallIdSchema: z.ZodString;
export declare const dtlsFingerprintSchema: z.ZodString;
export declare const sdpDescriptionSchema: z.ZodEffects<z.ZodObject<{
    type: z.ZodEnum<["offer", "answer"]>;
    sdp: z.ZodString;
}, "strict", z.ZodTypeAny, {
    type: "offer" | "answer";
    sdp: string;
}, {
    type: "offer" | "answer";
    sdp: string;
}>, {
    type: "offer" | "answer";
    sdp: string;
}, {
    type: "offer" | "answer";
    sdp: string;
}>;
export declare const iceCandidatePayloadSchema: z.ZodObject<{
    candidate: z.ZodString;
    sdpMid: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    sdpMLineIndex: z.ZodOptional<z.ZodNullable<z.ZodNumber>>;
    usernameFragment: z.ZodOptional<z.ZodNullable<z.ZodString>>;
}, "strict", z.ZodTypeAny, {
    candidate: string;
    sdpMid?: string | null | undefined;
    sdpMLineIndex?: number | null | undefined;
    usernameFragment?: string | null | undefined;
}, {
    candidate: string;
    sdpMid?: string | null | undefined;
    sdpMLineIndex?: number | null | undefined;
    usernameFragment?: string | null | undefined;
}>;
export declare const createCallSchema: z.ZodObject<{
    conversationId: z.ZodString;
    type: z.ZodEnum<["audio", "video"]>;
    clientCallId: z.ZodString;
    dtlsFingerprint: z.ZodOptional<z.ZodString>;
}, "strict", z.ZodTypeAny, {
    type: "video" | "audio";
    conversationId: string;
    clientCallId: string;
    dtlsFingerprint?: string | undefined;
}, {
    type: "video" | "audio";
    conversationId: string;
    clientCallId: string;
    dtlsFingerprint?: string | undefined;
}>;
export declare const answerCallSchema: z.ZodObject<{
    dtlsFingerprint: z.ZodOptional<z.ZodString>;
}, "strict", z.ZodTypeAny, {
    dtlsFingerprint?: string | undefined;
}, {
    dtlsFingerprint?: string | undefined;
}>;
export declare const endCallSchema: z.ZodObject<{
    reason: z.ZodDefault<z.ZodEnum<["hangup", "rejected", "canceled", "busy", "timeout", "disconnect", "ice_failed", "security_mismatch"]>>;
}, "strict", z.ZodTypeAny, {
    reason: "rejected" | "canceled" | "busy" | "timeout" | "hangup" | "disconnect" | "ice_failed" | "security_mismatch";
}, {
    reason?: "rejected" | "canceled" | "busy" | "timeout" | "hangup" | "disconnect" | "ice_failed" | "security_mismatch" | undefined;
}>;
export declare const callHistoryQuerySchema: z.ZodObject<{
    cursor: z.ZodOptional<z.ZodString>;
    limit: z.ZodDefault<z.ZodNumber>;
}, "strip", z.ZodTypeAny, {
    limit: number;
    cursor?: string | undefined;
}, {
    limit?: number | undefined;
    cursor?: string | undefined;
}>;
export declare const callInviteSocketSchema: z.ZodObject<{
    conversationId: z.ZodString;
    type: z.ZodEnum<["audio", "video"]>;
    clientCallId: z.ZodString;
    signalId: z.ZodString;
    signalSeq: z.ZodDefault<z.ZodNumber>;
    sentAt: z.ZodString;
    dtlsFingerprint: z.ZodOptional<z.ZodString>;
}, "strict", z.ZodTypeAny, {
    type: "video" | "audio";
    conversationId: string;
    clientCallId: string;
    signalId: string;
    signalSeq: number;
    sentAt: string;
    dtlsFingerprint?: string | undefined;
}, {
    type: "video" | "audio";
    conversationId: string;
    clientCallId: string;
    signalId: string;
    sentAt: string;
    dtlsFingerprint?: string | undefined;
    signalSeq?: number | undefined;
}>;
export declare const callRingingSocketSchema: z.ZodObject<{
    callId: z.ZodString;
    signalId: z.ZodString;
    signalSeq: z.ZodNumber;
    sentAt: z.ZodString;
}, "strict", z.ZodTypeAny, {
    signalId: string;
    signalSeq: number;
    sentAt: string;
    callId: string;
}, {
    signalId: string;
    signalSeq: number;
    sentAt: string;
    callId: string;
}>;
export declare const callAcceptSocketSchema: z.ZodObject<{
    callId: z.ZodString;
    signalId: z.ZodString;
    signalSeq: z.ZodNumber;
    sentAt: z.ZodString;
} & {
    dtlsFingerprint: z.ZodOptional<z.ZodString>;
}, "strict", z.ZodTypeAny, {
    signalId: string;
    signalSeq: number;
    sentAt: string;
    callId: string;
    dtlsFingerprint?: string | undefined;
}, {
    signalId: string;
    signalSeq: number;
    sentAt: string;
    callId: string;
    dtlsFingerprint?: string | undefined;
}>;
export declare const callRejectSocketSchema: z.ZodObject<{
    callId: z.ZodString;
    signalId: z.ZodString;
    signalSeq: z.ZodNumber;
    sentAt: z.ZodString;
} & {
    reason: z.ZodDefault<z.ZodEnum<["rejected", "busy"]>>;
}, "strict", z.ZodTypeAny, {
    reason: "rejected" | "busy";
    signalId: string;
    signalSeq: number;
    sentAt: string;
    callId: string;
}, {
    signalId: string;
    signalSeq: number;
    sentAt: string;
    callId: string;
    reason?: "rejected" | "busy" | undefined;
}>;
export declare const callCancelSocketSchema: z.ZodObject<{
    callId: z.ZodString;
    signalId: z.ZodString;
    signalSeq: z.ZodNumber;
    sentAt: z.ZodString;
}, "strict", z.ZodTypeAny, {
    signalId: string;
    signalSeq: number;
    sentAt: string;
    callId: string;
}, {
    signalId: string;
    signalSeq: number;
    sentAt: string;
    callId: string;
}>;
export declare const callBusySocketSchema: z.ZodObject<{
    callId: z.ZodString;
    signalId: z.ZodString;
    signalSeq: z.ZodNumber;
    sentAt: z.ZodString;
}, "strict", z.ZodTypeAny, {
    signalId: string;
    signalSeq: number;
    sentAt: string;
    callId: string;
}, {
    signalId: string;
    signalSeq: number;
    sentAt: string;
    callId: string;
}>;
export declare const callEndSocketSchema: z.ZodObject<{
    callId: z.ZodString;
    signalId: z.ZodString;
    signalSeq: z.ZodNumber;
    sentAt: z.ZodString;
} & {
    reason: z.ZodDefault<z.ZodEnum<["hangup", "disconnect", "ice_failed", "security_mismatch"]>>;
}, "strict", z.ZodTypeAny, {
    reason: "hangup" | "disconnect" | "ice_failed" | "security_mismatch";
    signalId: string;
    signalSeq: number;
    sentAt: string;
    callId: string;
}, {
    signalId: string;
    signalSeq: number;
    sentAt: string;
    callId: string;
    reason?: "hangup" | "disconnect" | "ice_failed" | "security_mismatch" | undefined;
}>;
export declare const callOfferSocketSchema: z.ZodObject<{
    callId: z.ZodString;
    signalId: z.ZodString;
    signalSeq: z.ZodNumber;
    sentAt: z.ZodString;
} & {
    sdp: z.ZodEffects<z.ZodEffects<z.ZodObject<{
        type: z.ZodEnum<["offer", "answer"]>;
        sdp: z.ZodString;
    }, "strict", z.ZodTypeAny, {
        type: "offer" | "answer";
        sdp: string;
    }, {
        type: "offer" | "answer";
        sdp: string;
    }>, {
        type: "offer" | "answer";
        sdp: string;
    }, {
        type: "offer" | "answer";
        sdp: string;
    }>, {
        type: "offer" | "answer";
        sdp: string;
    }, {
        type: "offer" | "answer";
        sdp: string;
    }>;
    iceRestart: z.ZodDefault<z.ZodBoolean>;
    identityEnvelopeCiphertext: z.ZodOptional<z.ZodString>;
    identityEnvelopeProtocolVersion: z.ZodOptional<z.ZodNumber>;
}, "strict", z.ZodTypeAny, {
    sdp: {
        type: "offer" | "answer";
        sdp: string;
    };
    signalId: string;
    signalSeq: number;
    sentAt: string;
    callId: string;
    iceRestart: boolean;
    identityEnvelopeCiphertext?: string | undefined;
    identityEnvelopeProtocolVersion?: number | undefined;
}, {
    sdp: {
        type: "offer" | "answer";
        sdp: string;
    };
    signalId: string;
    signalSeq: number;
    sentAt: string;
    callId: string;
    iceRestart?: boolean | undefined;
    identityEnvelopeCiphertext?: string | undefined;
    identityEnvelopeProtocolVersion?: number | undefined;
}>;
export declare const callAnswerSocketSchema: z.ZodObject<{
    callId: z.ZodString;
    signalId: z.ZodString;
    signalSeq: z.ZodNumber;
    sentAt: z.ZodString;
} & {
    sdp: z.ZodEffects<z.ZodEffects<z.ZodObject<{
        type: z.ZodEnum<["offer", "answer"]>;
        sdp: z.ZodString;
    }, "strict", z.ZodTypeAny, {
        type: "offer" | "answer";
        sdp: string;
    }, {
        type: "offer" | "answer";
        sdp: string;
    }>, {
        type: "offer" | "answer";
        sdp: string;
    }, {
        type: "offer" | "answer";
        sdp: string;
    }>, {
        type: "offer" | "answer";
        sdp: string;
    }, {
        type: "offer" | "answer";
        sdp: string;
    }>;
    identityEnvelopeCiphertext: z.ZodOptional<z.ZodString>;
    identityEnvelopeProtocolVersion: z.ZodOptional<z.ZodNumber>;
}, "strict", z.ZodTypeAny, {
    sdp: {
        type: "offer" | "answer";
        sdp: string;
    };
    signalId: string;
    signalSeq: number;
    sentAt: string;
    callId: string;
    identityEnvelopeCiphertext?: string | undefined;
    identityEnvelopeProtocolVersion?: number | undefined;
}, {
    sdp: {
        type: "offer" | "answer";
        sdp: string;
    };
    signalId: string;
    signalSeq: number;
    sentAt: string;
    callId: string;
    identityEnvelopeCiphertext?: string | undefined;
    identityEnvelopeProtocolVersion?: number | undefined;
}>;
export declare const callIceSocketSchema: z.ZodObject<{
    callId: z.ZodString;
    signalId: z.ZodString;
    signalSeq: z.ZodNumber;
    sentAt: z.ZodString;
} & {
    candidate: z.ZodObject<{
        candidate: z.ZodString;
        sdpMid: z.ZodOptional<z.ZodNullable<z.ZodString>>;
        sdpMLineIndex: z.ZodOptional<z.ZodNullable<z.ZodNumber>>;
        usernameFragment: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    }, "strict", z.ZodTypeAny, {
        candidate: string;
        sdpMid?: string | null | undefined;
        sdpMLineIndex?: number | null | undefined;
        usernameFragment?: string | null | undefined;
    }, {
        candidate: string;
        sdpMid?: string | null | undefined;
        sdpMLineIndex?: number | null | undefined;
        usernameFragment?: string | null | undefined;
    }>;
}, "strict", z.ZodTypeAny, {
    candidate: {
        candidate: string;
        sdpMid?: string | null | undefined;
        sdpMLineIndex?: number | null | undefined;
        usernameFragment?: string | null | undefined;
    };
    signalId: string;
    signalSeq: number;
    sentAt: string;
    callId: string;
}, {
    candidate: {
        candidate: string;
        sdpMid?: string | null | undefined;
        sdpMLineIndex?: number | null | undefined;
        usernameFragment?: string | null | undefined;
    };
    signalId: string;
    signalSeq: number;
    sentAt: string;
    callId: string;
}>;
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
export declare const privacyVisibilitySchema: z.ZodEnum<["everyone", "contacts", "nobody"]>;
export declare const disappearingSecondsSchema: z.ZodEffects<z.ZodNumber, 60 | 3600 | 86400 | 604800 | 2592000, number>;
export declare const updatePrivacySettingsSchema: z.ZodEffects<z.ZodObject<{
    lastSeenVisibility: z.ZodOptional<z.ZodEnum<["everyone", "contacts", "nobody"]>>;
    onlineStatusVisibility: z.ZodOptional<z.ZodEnum<["everyone", "contacts", "nobody"]>>;
    profilePhotoVisibility: z.ZodOptional<z.ZodEnum<["everyone", "contacts", "nobody"]>>;
    readReceiptsEnabled: z.ZodOptional<z.ZodBoolean>;
    typingIndicatorsEnabled: z.ZodOptional<z.ZodBoolean>;
    disappearingMessageDefaultSeconds: z.ZodOptional<z.ZodNullable<z.ZodEffects<z.ZodNumber, 60 | 3600 | 86400 | 604800 | 2592000, number>>>;
    unknownDeviceAlertEnabled: z.ZodOptional<z.ZodBoolean>;
}, "strict", z.ZodTypeAny, {
    lastSeenVisibility?: "everyone" | "contacts" | "nobody" | undefined;
    onlineStatusVisibility?: "everyone" | "contacts" | "nobody" | undefined;
    profilePhotoVisibility?: "everyone" | "contacts" | "nobody" | undefined;
    readReceiptsEnabled?: boolean | undefined;
    typingIndicatorsEnabled?: boolean | undefined;
    disappearingMessageDefaultSeconds?: 60 | 3600 | 86400 | 604800 | 2592000 | null | undefined;
    unknownDeviceAlertEnabled?: boolean | undefined;
}, {
    lastSeenVisibility?: "everyone" | "contacts" | "nobody" | undefined;
    onlineStatusVisibility?: "everyone" | "contacts" | "nobody" | undefined;
    profilePhotoVisibility?: "everyone" | "contacts" | "nobody" | undefined;
    readReceiptsEnabled?: boolean | undefined;
    typingIndicatorsEnabled?: boolean | undefined;
    disappearingMessageDefaultSeconds?: number | null | undefined;
    unknownDeviceAlertEnabled?: boolean | undefined;
}>, {
    lastSeenVisibility?: "everyone" | "contacts" | "nobody" | undefined;
    onlineStatusVisibility?: "everyone" | "contacts" | "nobody" | undefined;
    profilePhotoVisibility?: "everyone" | "contacts" | "nobody" | undefined;
    readReceiptsEnabled?: boolean | undefined;
    typingIndicatorsEnabled?: boolean | undefined;
    disappearingMessageDefaultSeconds?: 60 | 3600 | 86400 | 604800 | 2592000 | null | undefined;
    unknownDeviceAlertEnabled?: boolean | undefined;
}, {
    lastSeenVisibility?: "everyone" | "contacts" | "nobody" | undefined;
    onlineStatusVisibility?: "everyone" | "contacts" | "nobody" | undefined;
    profilePhotoVisibility?: "everyone" | "contacts" | "nobody" | undefined;
    readReceiptsEnabled?: boolean | undefined;
    typingIndicatorsEnabled?: boolean | undefined;
    disappearingMessageDefaultSeconds?: number | null | undefined;
    unknownDeviceAlertEnabled?: boolean | undefined;
}>;
export declare const blockUserSchema: z.ZodObject<{
    reason: z.ZodOptional<z.ZodString>;
}, "strict", z.ZodTypeAny, {
    reason?: string | undefined;
}, {
    reason?: string | undefined;
}>;
export declare const reportUserSchema: z.ZodObject<{
    reason: z.ZodEnum<["spam", "harassment", "impersonation", "malware", "other"]>;
    details: z.ZodOptional<z.ZodString>;
    conversationId: z.ZodOptional<z.ZodString>;
}, "strict", z.ZodTypeAny, {
    reason: "spam" | "harassment" | "impersonation" | "malware" | "other";
    conversationId?: string | undefined;
    details?: string | undefined;
}, {
    reason: "spam" | "harassment" | "impersonation" | "malware" | "other";
    conversationId?: string | undefined;
    details?: string | undefined;
}>;
export declare const securityEventsQuerySchema: z.ZodObject<{
    cursor: z.ZodOptional<z.ZodString>;
    limit: z.ZodDefault<z.ZodNumber>;
}, "strip", z.ZodTypeAny, {
    limit: number;
    cursor?: string | undefined;
}, {
    limit?: number | undefined;
    cursor?: string | undefined;
}>;
export declare const exportAccountSchema: z.ZodObject<{
    includeEncryptedMessages: z.ZodDefault<z.ZodBoolean>;
    includeCalls: z.ZodDefault<z.ZodBoolean>;
}, "strict", z.ZodTypeAny, {
    includeEncryptedMessages: boolean;
    includeCalls: boolean;
}, {
    includeEncryptedMessages?: boolean | undefined;
    includeCalls?: boolean | undefined;
}>;
export declare const deleteAccountSchema: z.ZodObject<{
    password: z.ZodString;
    confirmUsername: z.ZodString;
    reason: z.ZodOptional<z.ZodString>;
}, "strict", z.ZodTypeAny, {
    password: string;
    confirmUsername: string;
    reason?: string | undefined;
}, {
    password: string;
    confirmUsername: string;
    reason?: string | undefined;
}>;
export type UpdatePrivacySettingsInput = z.infer<typeof updatePrivacySettingsSchema>;
export type BlockUserInput = z.infer<typeof blockUserSchema>;
export type ReportUserInput = z.infer<typeof reportUserSchema>;
export type SecurityEventsQueryInput = z.infer<typeof securityEventsQuerySchema>;
export type ExportAccountInput = z.infer<typeof exportAccountSchema>;
export type DeleteAccountInput = z.infer<typeof deleteAccountSchema>;
//# sourceMappingURL=index.d.ts.map