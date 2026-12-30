import mongoose, { Schema } from "mongoose";
const mediaCleanupOutboxSchema = new Schema({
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
}, {
    timestamps: true,
    collection: "media_cleanup_outbox"
});
mediaCleanupOutboxSchema.index({ status: 1, nextAttemptAt: 1 });
export const MediaCleanupOutboxModel = mongoose.models.MediaCleanupOutbox ??
    mongoose.model("MediaCleanupOutbox", mediaCleanupOutboxSchema);
//# sourceMappingURL=cleanup.models.js.map