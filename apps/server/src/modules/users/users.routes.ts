import { Router } from "express";
import mongoose from "mongoose";
import { SOCKET_EVENTS, updateProfileSchema, type CallSignalEventDTO } from "@narayan-chat/shared";
import { requireAuth } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/error.js";
import { AppError } from "../../utils/errors.js";
import { disconnectDeviceSockets, emitCallEventToDevices, emitGroupEvent } from "../../sockets/index.js";
import { SessionModel } from "../auth/session.model.js";
import { DeviceModel, toDeviceDTO } from "../devices/device.model.js";
import { terminateCallsForRevokedDevice } from "../calls/calls.service.js";
import { revokeDeviceFromGroups } from "../groups/groups.service.js";
import { revokeDeviceKeys } from "../keys/keys.service.js";
import { UserModel, toPublicUserDTO } from "./user.model.js";

export const usersRouter: Router = Router();

usersRouter.use(requireAuth);

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

usersRouter.get("/search", async (req, res, next) => {
  try {
    const query = typeof req.query.q === "string" ? req.query.q.trim() : "";
    if (query.length < 2) {
      res.json({ users: [] });
      return;
    }

    const pattern = new RegExp(escapeRegex(query), "i");
    const users = await UserModel.find({
      status: "active",
      $or: [{ username: pattern }, { displayName: pattern }]
    })
      .limit(20)
      .sort({ username: 1 });

    res.json({ users: users.map(toPublicUserDTO) });
  } catch (err) {
    next(err);
  }
});

usersRouter.patch("/me", validateBody(updateProfileSchema), async (req, res, next) => {
  try {
    if (!req.auth) {
      throw new AppError(401, "UNAUTHORIZED", "Authentication required");
    }

    const updated = await UserModel.findByIdAndUpdate(
      req.auth.userId,
      { $set: req.body },
      { new: true, runValidators: true }
    );

    if (!updated) {
      throw new AppError(404, "NOT_FOUND", "User not found");
    }

    res.json({ user: toPublicUserDTO(updated) });
  } catch (err) {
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
  } catch (err) {
    next(err);
  }
});

usersRouter.delete("/me/devices/:id", async (req, res, next) => {
  try {
    if (!req.auth) {
      throw new AppError(401, "UNAUTHORIZED", "Authentication required");
    }

    const id = req.params.id;
    const filter = mongoose.isValidObjectId(id)
      ? { _id: id, userId: req.auth.userId }
      : { deviceId: id, userId: req.auth.userId };

    const device = await DeviceModel.findOne(filter);
    if (!device) {
      throw new AppError(404, "DEVICE_NOT_FOUND", "Device not found");
    }

    if (!device.revoked) {
      device.revoked = true;
      device.revokedAt = new Date();
      await device.save();
    }

    const [, , groupNotifications, callNotifications] = await Promise.all([
      SessionModel.updateMany(
        { userId: req.auth.userId, deviceDocId: device._id, revokedAt: null },
        { $set: { revokedAt: new Date() } }
      ),
      revokeDeviceKeys(req.auth.userId, device._id.toString(), device.deviceId),
      revokeDeviceFromGroups(req.auth.userId, device.deviceId),
      terminateCallsForRevokedDevice(req.auth.userId, device.deviceId)
    ]);

    for (const notice of groupNotifications) {
      emitGroupEvent(notice.notifyTargets, notice.event);
    }

    for (const callNotice of callNotifications) {
      const payload: CallSignalEventDTO = {
        callId: callNotice.call.id,
        conversationId: callNotice.call.conversationId,
        fromUserId: req.auth.userId,
        fromDeviceId: device.deviceId,
        signalId: `revoked:${callNotice.call.id}:${device.deviceId}`,
        signalSeq: 1,
        sentAt: new Date().toISOString(),
        call: callNotice.call,
        reason: "device_revoked"
      };
      emitCallEventToDevices(callNotice.targets, SOCKET_EVENTS.CALL_END, payload);
    }

    disconnectDeviceSockets(req.auth.userId, device.deviceId);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

usersRouter.get("/:id", async (req, res, next) => {
  try {
    const id = req.params.id;
    const query = mongoose.isValidObjectId(id)
      ? { _id: id, status: "active" }
      : { username: id.toLowerCase(), status: "active" };

    const user = await UserModel.findOne(query);
    if (!user) {
      throw new AppError(404, "USER_NOT_FOUND", "User not found");
    }

    res.json({ user: toPublicUserDTO(user) });
  } catch (err) {
    next(err);
  }
});
