import { Router } from "express";
import rateLimit from "express-rate-limit";
import { completeMediaUploadSchema, requestMediaUploadUrlSchema, requestVoiceUploadUrlSchema } from "@narayan-chat/shared";
import { requireAuth } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/error.js";
import { AppError } from "../../utils/errors.js";
import { completeMediaUpload, deleteAttachment, getAttachmentDownloadUrl, getAttachmentMetadata, requestMediaUploadUrl } from "./media.service.js";
const mediaRateLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 60,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
        error: {
            code: "RATE_LIMITED",
            message: "Too many media requests, please slow down"
        }
    }
});
export const mediaRouter = Router();
mediaRouter.use(requireAuth);
mediaRouter.use(mediaRateLimiter);
mediaRouter.post("/upload-url", validateBody(requestMediaUploadUrlSchema), async (req, res, next) => {
    try {
        if (!req.auth)
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        const result = await requestMediaUploadUrl(req.auth.userId, req.auth.deviceId, req.body);
        res.status(result.resumed ? 200 : 201).json(result);
    }
    catch (err) {
        next(err);
    }
});
mediaRouter.post("/complete", validateBody(completeMediaUploadSchema), async (req, res, next) => {
    try {
        if (!req.auth)
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        const attachment = await completeMediaUpload(req.auth.userId, req.body);
        res.json({ attachment });
    }
    catch (err) {
        next(err);
    }
});
mediaRouter.get("/:id/download-url", async (req, res, next) => {
    try {
        if (!req.auth)
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        const id = typeof req.params.id === "string" ? req.params.id : "";
        const result = await getAttachmentDownloadUrl(id, req.auth.userId, req.auth.deviceId);
        res.json(result);
    }
    catch (err) {
        next(err);
    }
});
mediaRouter.get("/:id", async (req, res, next) => {
    try {
        if (!req.auth)
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        const id = typeof req.params.id === "string" ? req.params.id : "";
        const attachment = await getAttachmentMetadata(id, req.auth.userId, req.auth.deviceId);
        res.json({ attachment });
    }
    catch (err) {
        next(err);
    }
});
mediaRouter.delete("/:id", async (req, res, next) => {
    try {
        if (!req.auth)
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        const id = typeof req.params.id === "string" ? req.params.id : "";
        await deleteAttachment(id, req.auth.userId, req.auth.deviceId);
        res.status(204).send();
    }
    catch (err) {
        next(err);
    }
});
export const voiceRouter = Router();
voiceRouter.use(requireAuth);
voiceRouter.use(mediaRateLimiter);
voiceRouter.post("/upload-url", validateBody(requestVoiceUploadUrlSchema), async (req, res, next) => {
    try {
        if (!req.auth)
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        const result = await requestMediaUploadUrl(req.auth.userId, req.auth.deviceId, {
            ...req.body,
            category: "voice"
        });
        res.status(result.resumed ? 200 : 201).json(result);
    }
    catch (err) {
        next(err);
    }
});
voiceRouter.post("/complete", validateBody(completeMediaUploadSchema), async (req, res, next) => {
    try {
        if (!req.auth)
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        const attachment = await completeMediaUpload(req.auth.userId, req.body, "voice");
        res.json({ attachment });
    }
    catch (err) {
        next(err);
    }
});
//# sourceMappingURL=media.routes.js.map