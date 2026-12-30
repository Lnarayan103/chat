import { Router } from "express";
import rateLimit from "express-rate-limit";
import { claimPreKeysSchema, registerKeysSchema, rotateSignedPreKeySchema, uploadPreKeysSchema } from "@narayan-chat/shared";
import { requireAuth } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/error.js";
import { AppError } from "../../utils/errors.js";
import { claimPreKeyBundles, getActiveDeviceKey, getActiveUserKeys, listOwnKeyDevices, registerDeviceKeyBundle, rotateDeviceSignedPreKeys, uploadDeviceOneTimePreKeys } from "./keys.service.js";
const keyRateLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 60,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
        error: {
            code: "RATE_LIMITED",
            message: "Too many key distribution requests, please slow down"
        }
    }
});
export const keysRouter = Router();
keysRouter.use(requireAuth);
keysRouter.use(keyRateLimiter);
keysRouter.post("/register", validateBody(registerKeysSchema), async (req, res, next) => {
    try {
        if (!req.auth) {
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        }
        const keyBundle = await registerDeviceKeyBundle(req.auth.userId, req.auth.deviceDocId, req.auth.deviceId, req.body);
        res.status(201).json({ keyBundle });
    }
    catch (err) {
        next(err);
    }
});
// Register static subpaths BEFORE /:userId so Express does not capture them as userId params
keysRouter.get("/devices", async (req, res, next) => {
    try {
        if (!req.auth) {
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        }
        const devices = await listOwnKeyDevices(req.auth.userId);
        res.json({ devices });
    }
    catch (err) {
        next(err);
    }
});
keysRouter.post("/prekeys", validateBody(uploadPreKeysSchema), async (req, res, next) => {
    try {
        if (!req.auth) {
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        }
        const status = await uploadDeviceOneTimePreKeys(req.auth.userId, req.auth.deviceDocId, req.auth.deviceId, req.body);
        res.status(201).json(status);
    }
    catch (err) {
        next(err);
    }
});
keysRouter.post("/prekeys/claim", validateBody(claimPreKeysSchema), async (req, res, next) => {
    try {
        if (!req.auth) {
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        }
        const bundles = await claimPreKeyBundles(req.auth.userId, req.auth.deviceId, req.body);
        res.json({ bundles });
    }
    catch (err) {
        next(err);
    }
});
keysRouter.post("/signed-prekey/rotate", validateBody(rotateSignedPreKeySchema), async (req, res, next) => {
    try {
        if (!req.auth) {
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        }
        const keyBundle = await rotateDeviceSignedPreKeys(req.auth.userId, req.auth.deviceDocId, req.body);
        res.json({ keyBundle });
    }
    catch (err) {
        next(err);
    }
});
keysRouter.get("/:userId", async (req, res, next) => {
    try {
        const userId = typeof req.params.userId === "string" ? req.params.userId : "";
        const devices = await getActiveUserKeys(userId);
        res.json({ userId, devices });
    }
    catch (err) {
        next(err);
    }
});
keysRouter.get("/:userId/:deviceId", async (req, res, next) => {
    try {
        const userId = typeof req.params.userId === "string" ? req.params.userId : "";
        const deviceId = typeof req.params.deviceId === "string" ? req.params.deviceId : "";
        const device = await getActiveDeviceKey(userId, deviceId);
        res.json({ device });
    }
    catch (err) {
        next(err);
    }
});
//# sourceMappingURL=keys.routes.js.map