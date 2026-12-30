import { Schema, model } from "mongoose";
const preKeySchema = new Schema({
    userId: {
        type: Schema.Types.ObjectId,
        ref: "User",
        required: true
    },
    deviceDocId: {
        type: Schema.Types.ObjectId,
        ref: "Device",
        required: true
    },
    deviceId: {
        type: String,
        required: true,
        trim: true,
        maxlength: 128
    },
    kind: {
        type: String,
        enum: ["ec", "kem"],
        required: true
    },
    keyId: {
        type: Number,
        required: true,
        min: 1
    },
    publicKey: {
        type: String,
        required: true
    },
    // Required for ML-KEM-1024 one-time prekeys (PQXDH); null for EC one-time prekeys
    signature: {
        type: String,
        default: null
    },
    consumed: {
        type: Boolean,
        default: false
    },
    consumedAt: {
        type: Date,
        default: null
    },
    consumedByUserId: {
        type: Schema.Types.ObjectId,
        ref: "User",
        default: null
    },
    consumedByDeviceId: {
        type: String,
        default: null
    }
}, {
    collection: "preKeys",
    timestamps: { createdAt: true, updatedAt: false }
});
preKeySchema.index({ userId: 1, deviceId: 1, kind: 1, keyId: 1 }, { unique: true });
preKeySchema.index({ userId: 1, deviceId: 1, kind: 1, consumed: 1, keyId: 1 });
export const PreKeyModel = model("PreKey", preKeySchema);
//# sourceMappingURL=preKey.model.js.map