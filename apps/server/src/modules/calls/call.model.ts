import mongoose, { Schema, type InferSchemaType, type HydratedDocument } from "mongoose";
import { CALL_END_REASONS, CALL_STATUSES, CALL_TYPES, type CallRecordDTO } from "@narayan-chat/shared";

const callSchema = new Schema(
  {
    conversationId: { type: Schema.Types.ObjectId, ref: "Conversation", required: true },
    clientCallId: { type: String, required: true, trim: true },
    callerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    callerDeviceId: { type: String, required: true, trim: true },
    calleeId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    calleeDeviceId: { type: String, default: null },
    type: { type: String, enum: CALL_TYPES, required: true },
    status: { type: String, enum: CALL_STATUSES, default: "ringing", required: true },
    startedAt: { type: Date, default: () => new Date(), required: true },
    ringExpiresAt: { type: Date, required: true },
    acceptedAt: { type: Date, default: null },
    endedAt: { type: Date, default: null },
    durationSeconds: { type: Number, default: 0, min: 0 },
    endReason: { type: String, enum: [...CALL_END_REASONS, null], default: null },
    missed: { type: Boolean, default: false },
    endedByUserId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    endedByDeviceId: { type: String, default: null },
    callerDtlsFingerprint: { type: String, default: null },
    calleeDtlsFingerprint: { type: String, default: null }
  },
  {
    collection: "calls",
    timestamps: true
  }
);

callSchema.index({ callerId: 1, callerDeviceId: 1, clientCallId: 1 }, { unique: true });
callSchema.index({ conversationId: 1, startedAt: -1 });
callSchema.index({ callerId: 1, startedAt: -1 });
callSchema.index({ calleeId: 1, startedAt: -1 });
callSchema.index({ status: 1, ringExpiresAt: 1 });
callSchema.index({ status: 1, callerId: 1, calleeId: 1 });

export type CallSchemaType = InferSchemaType<typeof callSchema>;
export type CallDocument = HydratedDocument<CallSchemaType>;

export const CallModel =
  (mongoose.models.Call as mongoose.Model<CallSchemaType> | undefined) ??
  mongoose.model<CallSchemaType>("Call", callSchema);

export function toCallRecordDTO(doc: CallDocument): CallRecordDTO {
  return {
    id: doc._id.toString(),
    conversationId: doc.conversationId.toString(),
    clientCallId: doc.clientCallId,
    callerId: doc.callerId.toString(),
    callerDeviceId: doc.callerDeviceId,
    calleeId: doc.calleeId.toString(),
    calleeDeviceId: doc.calleeDeviceId ?? null,
    type: doc.type,
    status: doc.status,
    startedAt: doc.startedAt.toISOString(),
    ringExpiresAt: doc.ringExpiresAt.toISOString(),
    acceptedAt: doc.acceptedAt ? doc.acceptedAt.toISOString() : null,
    endedAt: doc.endedAt ? doc.endedAt.toISOString() : null,
    durationSeconds: doc.durationSeconds ?? 0,
    endReason: doc.endReason ?? null,
    missed: Boolean(doc.missed),
    endedByUserId: doc.endedByUserId ? doc.endedByUserId.toString() : null,
    endedByDeviceId: doc.endedByDeviceId ?? null,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString()
  };
}
