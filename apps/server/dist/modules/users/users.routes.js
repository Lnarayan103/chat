import { Router } from "express";
import mongoose from "mongoose";
import { blockUserSchema, reportUserSchema, updateProfileSchema } from "@narayan-chat/shared";
import { requireAuth } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/error.js";
import { AppError } from "../../utils/errors.js";
import { DeviceModel, toDeviceDTO } from "../devices/device.model.js";
import { applyProfilePrivacy, blockUser, getUsersWhoBlocked, listBlockedUsers, reportUser, unblockUser } from "../privacy/privacy.service.js";
import { revokeDeviceComplete } from "../privacy/security.service.js";
import { UserModel, toPublicUserDTO } from "./user.model.js";
export const usersRouter = Router();
usersRouter.use(requireAuth);
function escapeRegex(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
usersRouter.get("/search", async (req, res, next) => {
    try {
        if (!req.auth)
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        const query = typeof req.query.q === "string" ? req.query.q.trim() : "";
        if (query.length < 2) {
            res.json({ users: [] });
            return;
        }
        const pattern = new RegExp(escapeRegex(query), "i");
        const [users, blockedBy] = await Promise.all([
            UserModel.find({
                status: "active",
                $or: [{ username: pattern }, { displayName: pattern }]
            })
                .limit(20)
                .sort({ username: 1 }),
            getUsersWhoBlocked(req.auth.userId)
        ]);
        const visible = users.filter((u) => !blockedBy.has(u._id.toString()));
        const profiles = await Promise.all(visible.map((u) => applyProfilePrivacy(req.auth.userId, toPublicUserDTO(u))));
        res.json({ users: profiles });
    }
    catch (err) {
        next(err);
    }
});
usersRouter.patch("/me", validateBody(updateProfileSchema), async (req, res, next) => {
    try {
        if (!req.auth) {
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        }
        const updated = await UserModel.findByIdAndUpdate(req.auth.userId, { $set: req.body }, { new: true, runValidators: true });
        if (!updated) {
            throw new AppError(404, "NOT_FOUND", "User not found");
        }
        res.json({ user: toPublicUserDTO(updated) });
    }
    catch (err) {
        next(err);
    }
});
usersRouter.get("/me/blocked", async (req, res, next) => {
    try {
        if (!req.auth)
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        const blocked = await listBlockedUsers(req.auth.userId);
        res.json({ blocked });
    }
    catch (err) {
        next(err);
    }
});
usersRouter.get("/me/devices", async (req, res, next) => {
    try {
        if (!req.auth) {
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        }
        const devices = await DeviceModel.find({ userId: req.auth.userId }).sort({ lastSeen: -1 });
        res.json({ devices: devices.map(toDeviceDTO) });
    }
    catch (err) {
        next(err);
    }
});
usersRouter.delete("/me/devices/:id", async (req, res, next) => {
    try {
        if (!req.auth) {
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        }
        const id = typeof req.params.id === "string" ? req.params.id : "";
        await revokeDeviceComplete(req.auth.userId, req.auth.deviceId, id);
        res.status(204).send();
    }
    catch (err) {
        next(err);
    }
});
usersRouter.post("/:id/block", validateBody(blockUserSchema), async (req, res, next) => {
    try {
        if (!req.auth)
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        const targetId = typeof req.params.id === "string" ? req.params.id : "";
        const blocked = await blockUser(req.auth.userId, req.auth.deviceId, targetId, req.body.reason);
        res.status(201).json({ blocked });
    }
    catch (err) {
        next(err);
    }
});
usersRouter.delete("/:id/block", async (req, res, next) => {
    try {
        if (!req.auth)
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        const targetId = typeof req.params.id === "string" ? req.params.id : "";
        await unblockUser(req.auth.userId, req.auth.deviceId, targetId);
        res.status(204).send();
    }
    catch (err) {
        next(err);
    }
});
usersRouter.post("/:id/report", validateBody(reportUserSchema), async (req, res, next) => {
    try {
        if (!req.auth)
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        const targetId = typeof req.params.id === "string" ? req.params.id : "";
        const report = await reportUser(req.auth.userId, req.auth.deviceId, targetId, req.body);
        res.status(201).json({ report });
    }
    catch (err) {
        next(err);
    }
});
usersRouter.get("/:id", async (req, res, next) => {
    try {
        if (!req.auth)
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        const id = typeof req.params.id === "string" ? req.params.id : "";
        const query = mongoose.isValidObjectId(id)
            ? { _id: id, status: "active" }
            : { username: id.toLowerCase(), status: "active" };
        const user = await UserModel.findOne(query);
        if (!user) {
            throw new AppError(404, "USER_NOT_FOUND", "User not found");
        }
        const profile = await applyProfilePrivacy(req.auth.userId, toPublicUserDTO(user));
        res.json({ user: profile });
    }
    catch (err) {
        next(err);
    }
});
//# sourceMappingURL=users.routes.js.map