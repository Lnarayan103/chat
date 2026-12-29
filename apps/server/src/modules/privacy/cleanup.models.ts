import mongoose, { Schema, type HydratedDocument, type InferSchemaType } from "mongoose";

export type CleanupJobStatus = "pending" | "retrying" | "completed" | "dead_letter";

const mediaCleanupOutboxSchema = new Schema(
  {
    userId: { type: String, required: true, index: true },
    attachmentId: { type: String, required: true },
    storageKey: { type: String, required: true, unique: true },
    status: {
      type: String,
      enum: ["pending", "retrying", "completed", "dead_letter"],
      default: "pending",
      index: true
    },
    attempts: { type: Number, default: 0, min: 0 },
    maxAttempts: { type: Number, default: 8, min: 1 },
    nextAttemptAt: { type: Date, default: () => new Date(), index: true },
    lastError: { type: String, default: null },
    completedAt: { type: Date, default: null }
  },
  {
    timestamps: true,
    collection: "media_cleanup_outbox"
  }
);

mediaCleanupOutboxSchema.index({ status: 1, nextAttemptAt: 1 });

export type MediaCleanupOutboxType = InferSchemaType<typeof mediaCleanupOutboxSchema>;
export type MediaCleanupOutboxDocument = HydratedDocument<MediaCleanupOutboxType>;
export const MediaCleanupOutboxModel =
  (mongoose.models.MediaCleanupOutbox as mongoose.Model<MediaCleanupOutboxType> | undefined) ??
  mongoose.model<MediaCleanupOutboxType>("MediaCleanupOutbox", mediaCleanupOutboxSchema);
