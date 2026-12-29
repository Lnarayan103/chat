import { Schema, model, type HydratedDocument, type InferSchemaType } from "mongoose";

const compositeIdentitySchema = new Schema(
  {
    version: { type: Number, required: true, enum: [1] },
    x25519PublicKey: { type: String, required: true },
    ed25519PublicKey: { type: String, required: true }
  },
  { _id: false }
);

const signedPreKeySchema = new Schema(
  {
    keyId: { type: Number, required: true },
    publicKey: { type: String, required: true },
    signature: { type: String, required: true },
    uploadedAt: { type: Date, default: () => new Date() }
  },
  { _id: false }
);

const identityKeySchema = new Schema(
  {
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
    signalDeviceId: {
      type: Number,
      required: true,
      min: 1,
      max: 100
    },
    registrationId: {
      type: Number,
      required: true,
      min: 1,
      max: 16383
    },
    // Public composite identity tuple only. Private keys are NEVER uploaded to the server.
    identity: {
      type: compositeIdentitySchema,
      required: true
    },
    identityCommitment: {
      type: String,
      required: true
    },
    ecSignedPreKey: {
      type: signedPreKeySchema,
      required: true
    },
    previousEcSignedPreKeys: {
      type: [signedPreKeySchema],
      default: []
    },
    kemLastResortPreKey: {
      type: signedPreKeySchema,
      required: true
    },
    previousKemLastResortPreKeys: {
      type: [signedPreKeySchema],
      default: []
    },
    revoked: {
      type: Boolean,
      default: false
    },
    rotatedAt: {
      type: Date,
      default: null
    }
  },
  {
    collection: "identityKeys",
    timestamps: true
  }
);

identityKeySchema.index({ userId: 1, deviceDocId: 1 }, { unique: true });
identityKeySchema.index({ userId: 1, deviceId: 1 }, { unique: true });
identityKeySchema.index({ userId: 1, signalDeviceId: 1 }, { unique: true });
identityKeySchema.index({ userId: 1, revoked: 1 });

export type IdentityKey = InferSchemaType<typeof identityKeySchema>;
export type IdentityKeyDocument = HydratedDocument<IdentityKey>;

export const IdentityKeyModel = model<IdentityKey>("IdentityKey", identityKeySchema);
