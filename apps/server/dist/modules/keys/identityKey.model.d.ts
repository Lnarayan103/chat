import { Schema, type HydratedDocument, type InferSchemaType } from "mongoose";
declare const identityKeySchema: Schema<any, import("mongoose").Model<any, any, any, any, any, any>, {}, {}, {}, {}, {
    collection: string;
    timestamps: true;
}, {
    deviceId: string;
    userId: import("mongoose").Types.ObjectId;
    registrationId: number;
    revoked: boolean;
    deviceDocId: import("mongoose").Types.ObjectId;
    signalDeviceId: number;
    identity: {
        version: number;
        x25519PublicKey: string;
        ed25519PublicKey: string;
    };
    identityCommitment: string;
    ecSignedPreKey: {
        keyId: number;
        publicKey: string;
        signature: string;
        uploadedAt: NativeDate;
    };
    previousEcSignedPreKeys: import("mongoose").Types.DocumentArray<{
        keyId: number;
        publicKey: string;
        signature: string;
        uploadedAt: NativeDate;
    }, import("mongoose").Types.Subdocument<import("bson").ObjectId, any, {
        keyId: number;
        publicKey: string;
        signature: string;
        uploadedAt: NativeDate;
    }> & {
        keyId: number;
        publicKey: string;
        signature: string;
        uploadedAt: NativeDate;
    }>;
    kemLastResortPreKey: {
        keyId: number;
        publicKey: string;
        signature: string;
        uploadedAt: NativeDate;
    };
    previousKemLastResortPreKeys: import("mongoose").Types.DocumentArray<{
        keyId: number;
        publicKey: string;
        signature: string;
        uploadedAt: NativeDate;
    }, import("mongoose").Types.Subdocument<import("bson").ObjectId, any, {
        keyId: number;
        publicKey: string;
        signature: string;
        uploadedAt: NativeDate;
    }> & {
        keyId: number;
        publicKey: string;
        signature: string;
        uploadedAt: NativeDate;
    }>;
    rotatedAt?: NativeDate | null | undefined;
} & import("mongoose").DefaultTimestampProps, import("mongoose").Document<unknown, {}, import("mongoose").FlatRecord<{
    deviceId: string;
    userId: import("mongoose").Types.ObjectId;
    registrationId: number;
    revoked: boolean;
    deviceDocId: import("mongoose").Types.ObjectId;
    signalDeviceId: number;
    identity: {
        version: number;
        x25519PublicKey: string;
        ed25519PublicKey: string;
    };
    identityCommitment: string;
    ecSignedPreKey: {
        keyId: number;
        publicKey: string;
        signature: string;
        uploadedAt: NativeDate;
    };
    previousEcSignedPreKeys: import("mongoose").Types.DocumentArray<{
        keyId: number;
        publicKey: string;
        signature: string;
        uploadedAt: NativeDate;
    }, import("mongoose").Types.Subdocument<import("bson").ObjectId, any, {
        keyId: number;
        publicKey: string;
        signature: string;
        uploadedAt: NativeDate;
    }> & {
        keyId: number;
        publicKey: string;
        signature: string;
        uploadedAt: NativeDate;
    }>;
    kemLastResortPreKey: {
        keyId: number;
        publicKey: string;
        signature: string;
        uploadedAt: NativeDate;
    };
    previousKemLastResortPreKeys: import("mongoose").Types.DocumentArray<{
        keyId: number;
        publicKey: string;
        signature: string;
        uploadedAt: NativeDate;
    }, import("mongoose").Types.Subdocument<import("bson").ObjectId, any, {
        keyId: number;
        publicKey: string;
        signature: string;
        uploadedAt: NativeDate;
    }> & {
        keyId: number;
        publicKey: string;
        signature: string;
        uploadedAt: NativeDate;
    }>;
    rotatedAt?: NativeDate | null | undefined;
} & import("mongoose").DefaultTimestampProps>, {}, import("mongoose").MergeType<import("mongoose").DefaultSchemaOptions, {
    collection: string;
    timestamps: true;
}>> & import("mongoose").FlatRecord<{
    deviceId: string;
    userId: import("mongoose").Types.ObjectId;
    registrationId: number;
    revoked: boolean;
    deviceDocId: import("mongoose").Types.ObjectId;
    signalDeviceId: number;
    identity: {
        version: number;
        x25519PublicKey: string;
        ed25519PublicKey: string;
    };
    identityCommitment: string;
    ecSignedPreKey: {
        keyId: number;
        publicKey: string;
        signature: string;
        uploadedAt: NativeDate;
    };
    previousEcSignedPreKeys: import("mongoose").Types.DocumentArray<{
        keyId: number;
        publicKey: string;
        signature: string;
        uploadedAt: NativeDate;
    }, import("mongoose").Types.Subdocument<import("bson").ObjectId, any, {
        keyId: number;
        publicKey: string;
        signature: string;
        uploadedAt: NativeDate;
    }> & {
        keyId: number;
        publicKey: string;
        signature: string;
        uploadedAt: NativeDate;
    }>;
    kemLastResortPreKey: {
        keyId: number;
        publicKey: string;
        signature: string;
        uploadedAt: NativeDate;
    };
    previousKemLastResortPreKeys: import("mongoose").Types.DocumentArray<{
        keyId: number;
        publicKey: string;
        signature: string;
        uploadedAt: NativeDate;
    }, import("mongoose").Types.Subdocument<import("bson").ObjectId, any, {
        keyId: number;
        publicKey: string;
        signature: string;
        uploadedAt: NativeDate;
    }> & {
        keyId: number;
        publicKey: string;
        signature: string;
        uploadedAt: NativeDate;
    }>;
    rotatedAt?: NativeDate | null | undefined;
} & import("mongoose").DefaultTimestampProps> & {
    _id: import("mongoose").Types.ObjectId;
} & {
    __v: number;
}>;
export type IdentityKey = InferSchemaType<typeof identityKeySchema>;
export type IdentityKeyDocument = HydratedDocument<IdentityKey>;
export declare const IdentityKeyModel: import("mongoose").Model<{
    deviceId: string;
    userId: import("mongoose").Types.ObjectId;
    registrationId: number;
    revoked: boolean;
    deviceDocId: import("mongoose").Types.ObjectId;
    signalDeviceId: number;
    identity: {
        version: number;
        x25519PublicKey: string;
        ed25519PublicKey: string;
    };
    identityCommitment: string;
    ecSignedPreKey: {
        keyId: number;
        publicKey: string;
        signature: string;
        uploadedAt: NativeDate;
    };
    previousEcSignedPreKeys: import("mongoose").Types.DocumentArray<{
        keyId: number;
        publicKey: string;
        signature: string;
        uploadedAt: NativeDate;
    }, import("mongoose").Types.Subdocument<import("bson").ObjectId, any, {
        keyId: number;
        publicKey: string;
        signature: string;
        uploadedAt: NativeDate;
    }> & {
        keyId: number;
        publicKey: string;
        signature: string;
        uploadedAt: NativeDate;
    }>;
    kemLastResortPreKey: {
        keyId: number;
        publicKey: string;
        signature: string;
        uploadedAt: NativeDate;
    };
    previousKemLastResortPreKeys: import("mongoose").Types.DocumentArray<{
        keyId: number;
        publicKey: string;
        signature: string;
        uploadedAt: NativeDate;
    }, import("mongoose").Types.Subdocument<import("bson").ObjectId, any, {
        keyId: number;
        publicKey: string;
        signature: string;
        uploadedAt: NativeDate;
    }> & {
        keyId: number;
        publicKey: string;
        signature: string;
        uploadedAt: NativeDate;
    }>;
    rotatedAt?: NativeDate | null | undefined;
} & import("mongoose").DefaultTimestampProps, {}, {}, {}, import("mongoose").Document<unknown, {}, {
    deviceId: string;
    userId: import("mongoose").Types.ObjectId;
    registrationId: number;
    revoked: boolean;
    deviceDocId: import("mongoose").Types.ObjectId;
    signalDeviceId: number;
    identity: {
        version: number;
        x25519PublicKey: string;
        ed25519PublicKey: string;
    };
    identityCommitment: string;
    ecSignedPreKey: {
        keyId: number;
        publicKey: string;
        signature: string;
        uploadedAt: NativeDate;
    };
    previousEcSignedPreKeys: import("mongoose").Types.DocumentArray<{
        keyId: number;
        publicKey: string;
        signature: string;
        uploadedAt: NativeDate;
    }, import("mongoose").Types.Subdocument<import("bson").ObjectId, any, {
        keyId: number;
        publicKey: string;
        signature: string;
        uploadedAt: NativeDate;
    }> & {
        keyId: number;
        publicKey: string;
        signature: string;
        uploadedAt: NativeDate;
    }>;
    kemLastResortPreKey: {
        keyId: number;
        publicKey: string;
        signature: string;
        uploadedAt: NativeDate;
    };
    previousKemLastResortPreKeys: import("mongoose").Types.DocumentArray<{
        keyId: number;
        publicKey: string;
        signature: string;
        uploadedAt: NativeDate;
    }, import("mongoose").Types.Subdocument<import("bson").ObjectId, any, {
        keyId: number;
        publicKey: string;
        signature: string;
        uploadedAt: NativeDate;
    }> & {
        keyId: number;
        publicKey: string;
        signature: string;
        uploadedAt: NativeDate;
    }>;
    rotatedAt?: NativeDate | null | undefined;
} & import("mongoose").DefaultTimestampProps, {}, {}> & {
    deviceId: string;
    userId: import("mongoose").Types.ObjectId;
    registrationId: number;
    revoked: boolean;
    deviceDocId: import("mongoose").Types.ObjectId;
    signalDeviceId: number;
    identity: {
        version: number;
        x25519PublicKey: string;
        ed25519PublicKey: string;
    };
    identityCommitment: string;
    ecSignedPreKey: {
        keyId: number;
        publicKey: string;
        signature: string;
        uploadedAt: NativeDate;
    };
    previousEcSignedPreKeys: import("mongoose").Types.DocumentArray<{
        keyId: number;
        publicKey: string;
        signature: string;
        uploadedAt: NativeDate;
    }, import("mongoose").Types.Subdocument<import("bson").ObjectId, any, {
        keyId: number;
        publicKey: string;
        signature: string;
        uploadedAt: NativeDate;
    }> & {
        keyId: number;
        publicKey: string;
        signature: string;
        uploadedAt: NativeDate;
    }>;
    kemLastResortPreKey: {
        keyId: number;
        publicKey: string;
        signature: string;
        uploadedAt: NativeDate;
    };
    previousKemLastResortPreKeys: import("mongoose").Types.DocumentArray<{
        keyId: number;
        publicKey: string;
        signature: string;
        uploadedAt: NativeDate;
    }, import("mongoose").Types.Subdocument<import("bson").ObjectId, any, {
        keyId: number;
        publicKey: string;
        signature: string;
        uploadedAt: NativeDate;
    }> & {
        keyId: number;
        publicKey: string;
        signature: string;
        uploadedAt: NativeDate;
    }>;
    rotatedAt?: NativeDate | null | undefined;
} & import("mongoose").DefaultTimestampProps & {
    _id: import("mongoose").Types.ObjectId;
} & {
    __v: number;
}, any>;
export {};
//# sourceMappingURL=identityKey.model.d.ts.map