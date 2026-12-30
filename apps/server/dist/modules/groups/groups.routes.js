import { Router } from "express";
import rateLimit from "express-rate-limit";
import { claimMlsKeyPackageSchema, commitMlsEpochSchema, createMlsGroupSchema, groupEpochQuerySchema, messagesQuerySchema, sendGroupMessageSchema, uploadMlsKeyPackagesSchema } from "@narayan-chat/shared";
import { requireAuth } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/error.js";
import { AppError } from "../../utils/errors.js";
import { emitGroupCommit, emitGroupEvent, emitGroupMessage, emitGroupWelcome } from "../../sockets/index.js";
import { claimMlsKeyPackages, commitGroupEpoch, createMlsGroup, getGroupDetails, listGroupEpochs, listGroupEvents, listGroupMessages, listPendingWelcomes, listUserGroups, sendGroupMessage, uploadMlsKeyPackages } from "./groups.service.js";
const groupRateLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 120,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
        error: {
            code: "RATE_LIMITED",
            message: "Too many group requests, please slow down"
        }
    }
});
export const groupsRouter = Router();
groupsRouter.use(requireAuth);
groupsRouter.use(groupRateLimiter);
// Static subpaths MUST be mounted before /:id
groupsRouter.post("/key-packages", validateBody(uploadMlsKeyPackagesSchema), async (req, res, next) => {
    try {
        if (!req.auth)
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        const result = await uploadMlsKeyPackages(req.auth.userId, req.auth.deviceDocId, req.auth.deviceId, req.body);
        res.status(201).json(result);
    }
    catch (err) {
        next(err);
    }
});
groupsRouter.post("/key-packages/claim", validateBody(claimMlsKeyPackageSchema), async (req, res, next) => {
    try {
        if (!req.auth)
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        const keyPackages = await claimMlsKeyPackages(req.auth.userId, req.auth.deviceId, req.body);
        res.json({ keyPackages });
    }
    catch (err) {
        next(err);
    }
});
groupsRouter.get("/welcomes", async (req, res, next) => {
    try {
        if (!req.auth)
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        const welcomes = await listPendingWelcomes(req.auth.userId, req.auth.deviceId);
        res.json({ welcomes });
    }
    catch (err) {
        next(err);
    }
});
groupsRouter.post("/", validateBody(createMlsGroupSchema), async (req, res, next) => {
    try {
        if (!req.auth)
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        const group = await createMlsGroup(req.auth.userId, req.auth.deviceId, req.body);
        res.status(201).json({ group });
    }
    catch (err) {
        next(err);
    }
});
groupsRouter.get("/", async (req, res, next) => {
    try {
        if (!req.auth)
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        const groups = await listUserGroups(req.auth.userId, req.auth.deviceId);
        res.json({ groups });
    }
    catch (err) {
        next(err);
    }
});
groupsRouter.get("/:id", async (req, res, next) => {
    try {
        if (!req.auth)
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        const groupId = typeof req.params.id === "string" ? req.params.id : "";
        const details = await getGroupDetails(groupId, req.auth.userId, req.auth.deviceId);
        res.json(details);
    }
    catch (err) {
        next(err);
    }
});
groupsRouter.post("/:id/commits", validateBody(commitMlsEpochSchema), async (req, res, next) => {
    try {
        if (!req.auth)
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        const groupId = typeof req.params.id === "string" ? req.params.id : "";
        const result = await commitGroupEpoch(groupId, req.auth.userId, req.auth.deviceId, req.body);
        emitGroupCommit(result.existingTargets, result.epoch);
        emitGroupEvent(result.existingTargets, result.event);
        for (const welcome of result.welcomes) {
            emitGroupWelcome(welcome);
        }
        res.status(201).json({
            group: result.group,
            epoch: result.epoch,
            event: result.event
        });
    }
    catch (err) {
        next(err);
    }
});
groupsRouter.get("/:id/epochs", async (req, res, next) => {
    try {
        if (!req.auth)
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        const groupId = typeof req.params.id === "string" ? req.params.id : "";
        const parsed = groupEpochQuerySchema.safeParse(req.query);
        if (!parsed.success) {
            throw new AppError(400, "VALIDATION_ERROR", "Invalid epoch query", parsed.error.flatten().fieldErrors);
        }
        const result = await listGroupEpochs(groupId, req.auth.userId, req.auth.deviceId, parsed.data.afterEpoch);
        res.json(result);
    }
    catch (err) {
        next(err);
    }
});
groupsRouter.post("/:id/messages", validateBody(sendGroupMessageSchema), async (req, res, next) => {
    try {
        if (!req.auth)
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        const groupId = typeof req.params.id === "string" ? req.params.id : "";
        const result = await sendGroupMessage(groupId, req.auth.userId, req.auth.deviceId, req.body);
        if (!result.duplicate) {
            emitGroupMessage(result.activeTargets, result.message);
        }
        res.status(result.duplicate ? 200 : 201).json({
            message: result.message,
            duplicate: result.duplicate
        });
    }
    catch (err) {
        next(err);
    }
});
groupsRouter.get("/:id/messages", async (req, res, next) => {
    try {
        if (!req.auth)
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        const groupId = typeof req.params.id === "string" ? req.params.id : "";
        const parsed = messagesQuerySchema.safeParse(req.query);
        if (!parsed.success) {
            throw new AppError(400, "VALIDATION_ERROR", "Invalid pagination query", parsed.error.flatten().fieldErrors);
        }
        const result = await listGroupMessages(groupId, req.auth.userId, req.auth.deviceId, parsed.data);
        res.json(result);
    }
    catch (err) {
        next(err);
    }
});
groupsRouter.get("/:id/events", async (req, res, next) => {
    try {
        if (!req.auth)
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        const groupId = typeof req.params.id === "string" ? req.params.id : "";
        const parsed = groupEpochQuerySchema.safeParse(req.query);
        if (!parsed.success) {
            throw new AppError(400, "VALIDATION_ERROR", "Invalid epoch query", parsed.error.flatten().fieldErrors);
        }
        const events = await listGroupEvents(groupId, req.auth.userId, req.auth.deviceId, parsed.data.afterEpoch);
        res.json({ events });
    }
    catch (err) {
        next(err);
    }
});
//# sourceMappingURL=groups.routes.js.map