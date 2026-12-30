import { Router } from "express";
import rateLimit from "express-rate-limit";
import { deleteAccountSchema, exportAccountSchema, securityEventsQuerySchema, updatePrivacySettingsSchema } from "@narayan-chat/shared";
import { requireAuth } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/error.js";
import { AppError } from "../../utils/errors.js";
import { emitPrivacySettingsUpdated } from "../../sockets/index.js";
import { getOrCreatePrivacySettings, updatePrivacySettings } from "./privacy.service.js";
import { deleteAccount, exportAccountData, getSecurityDashboard, listLinkedDevicesSecurity, listSecurityEvents, revokeDeviceComplete } from "./security.service.js";
const privacyRateLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 60,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
        error: { code: "RATE_LIMITED", message: "Too many privacy requests, please slow down" }
    }
});
const accountSensitiveRateLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
        error: { code: "RATE_LIMITED", message: "Too many account requests, please slow down" }
    }
});
export const privacyRouter = Router();
privacyRouter.use(requireAuth);
privacyRouter.use(privacyRateLimiter);
privacyRouter.get("/settings", async (req, res, next) => {
    try {
        if (!req.auth)
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        const settings = await getOrCreatePrivacySettings(req.auth.userId);
        res.json({ settings });
    }
    catch (err) {
        next(err);
    }
});
privacyRouter.patch("/settings", validateBody(updatePrivacySettingsSchema), async (req, res, next) => {
    try {
        if (!req.auth)
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        const settings = await updatePrivacySettings(req.auth.userId, req.auth.deviceId, req.body);
        // Synchronize privacy setting changes across ALL connected devices of the user
        emitPrivacySettingsUpdated(req.auth.userId, settings);
        res.json({ settings });
    }
    catch (err) {
        next(err);
    }
});
export const securityRouter = Router();
securityRouter.use(requireAuth);
securityRouter.use(privacyRateLimiter);
securityRouter.get("/dashboard", async (req, res, next) => {
    try {
        if (!req.auth)
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        const dashboard = await getSecurityDashboard(req.auth.userId);
        res.json(dashboard);
    }
    catch (err) {
        next(err);
    }
});
securityRouter.get("/devices", async (req, res, next) => {
    try {
        if (!req.auth)
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        const devices = await listLinkedDevicesSecurity(req.auth.userId, req.auth.deviceId);
        res.json({ devices });
    }
    catch (err) {
        next(err);
    }
});
securityRouter.delete("/devices/:id", async (req, res, next) => {
    try {
        if (!req.auth)
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        const id = typeof req.params.id === "string" ? req.params.id : "";
        const result = await revokeDeviceComplete(req.auth.userId, req.auth.deviceId, id);
        res.json(result);
    }
    catch (err) {
        next(err);
    }
});
securityRouter.get("/events", async (req, res, next) => {
    try {
        if (!req.auth)
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        const parsed = securityEventsQuerySchema.safeParse(req.query);
        if (!parsed.success) {
            throw new AppError(400, "VALIDATION_ERROR", "Invalid security events query", parsed.error.flatten().fieldErrors);
        }
        const result = await listSecurityEvents(req.auth.userId, parsed.data);
        res.json(result);
    }
    catch (err) {
        next(err);
    }
});
export const accountRouter = Router();
accountRouter.use(requireAuth);
accountRouter.use(accountSensitiveRateLimiter);
accountRouter.post("/export", validateBody(exportAccountSchema), async (req, res, next) => {
    try {
        if (!req.auth)
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        const data = await exportAccountData(req.auth.userId, req.auth.deviceId, req.body);
        res.json(data);
    }
    catch (err) {
        next(err);
    }
});
accountRouter.post("/delete", validateBody(deleteAccountSchema), async (req, res, next) => {
    try {
        if (!req.auth)
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        const status = await deleteAccount(req.auth.userId, req.auth.deviceId, req.body);
        res.json(status);
    }
    catch (err) {
        next(err);
    }
});
//# sourceMappingURL=privacy.routes.js.map