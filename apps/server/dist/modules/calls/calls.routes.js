import { Router } from "express";
import rateLimit from "express-rate-limit";
import { SOCKET_EVENTS, answerCallSchema, callHistoryQuerySchema, createCallSchema, endCallSchema } from "@narayan-chat/shared";
import { requireAuth } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/error.js";
import { AppError } from "../../utils/errors.js";
import { emitCallEventToDevices } from "../../sockets/index.js";
import { acceptCall, cancelCall, createCall, endCall, getCallById, listCallHistory, rejectCall } from "./calls.service.js";
import { generateTurnCredentials } from "./turn.service.js";
const callsRateLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 60,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
        error: {
            code: "RATE_LIMITED",
            message: "Too many call requests, please slow down"
        }
    }
});
export const callsRouter = Router();
callsRouter.use(requireAuth);
callsRouter.use(callsRateLimiter);
callsRouter.get("/turn-credentials", (req, res, next) => {
    try {
        if (!req.auth)
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        const forceRelay = req.query.forceRelay === "true";
        const creds = generateTurnCredentials(req.auth.userId, req.auth.deviceId, { forceRelay });
        res.json(creds);
    }
    catch (err) {
        next(err);
    }
});
callsRouter.get("/history", async (req, res, next) => {
    try {
        if (!req.auth)
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        const parsed = callHistoryQuerySchema.safeParse(req.query);
        if (!parsed.success) {
            throw new AppError(400, "VALIDATION_ERROR", "Invalid call history query", parsed.error.flatten().fieldErrors);
        }
        const result = await listCallHistory(req.auth.userId, parsed.data);
        res.json(result);
    }
    catch (err) {
        next(err);
    }
});
callsRouter.post("/", validateBody(createCallSchema), async (req, res, next) => {
    try {
        if (!req.auth)
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        const result = await createCall(req.auth.userId, req.auth.deviceId, req.body);
        const payload = {
            callId: result.call.id,
            conversationId: result.call.conversationId,
            fromUserId: req.auth.userId,
            fromDeviceId: req.auth.deviceId,
            signalId: `rest-invite:${result.call.clientCallId}`,
            signalSeq: 1,
            sentAt: new Date().toISOString(),
            call: result.call
        };
        if (!result.duplicate) {
            if (result.busy) {
                emitCallEventToDevices([{ userId: req.auth.userId, deviceId: req.auth.deviceId }], SOCKET_EVENTS.CALL_BUSY, { ...payload, reason: "busy" });
            }
            else {
                emitCallEventToDevices(result.calleeDeviceTargets, SOCKET_EVENTS.CALL_INVITE, payload);
            }
        }
        res.status(result.duplicate ? 200 : 201).json({
            call: result.call,
            duplicate: result.duplicate,
            busy: result.busy
        });
    }
    catch (err) {
        next(err);
    }
});
callsRouter.get("/:id", async (req, res, next) => {
    try {
        if (!req.auth)
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        const id = typeof req.params.id === "string" ? req.params.id : "";
        const call = await getCallById(id, req.auth.userId);
        res.json({ call });
    }
    catch (err) {
        next(err);
    }
});
callsRouter.patch("/:id/answer", validateBody(answerCallSchema), async (req, res, next) => {
    try {
        if (!req.auth)
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        const id = typeof req.params.id === "string" ? req.params.id : "";
        const result = await acceptCall(id, req.auth.userId, req.auth.deviceId, req.body.dtlsFingerprint);
        const basePayload = {
            callId: result.call.id,
            conversationId: result.call.conversationId,
            fromUserId: req.auth.userId,
            fromDeviceId: req.auth.deviceId,
            signalId: `rest-accept:${result.call.id}:${req.auth.deviceId}`,
            signalSeq: 1,
            sentAt: new Date().toISOString(),
            call: result.call
        };
        emitCallEventToDevices([result.callerTarget], SOCKET_EVENTS.CALL_ACCEPT, basePayload);
        if (result.otherCalleeTargets.length > 0) {
            emitCallEventToDevices(result.otherCalleeTargets, SOCKET_EVENTS.CALL_END, {
                ...basePayload,
                reason: "answered_elsewhere"
            });
        }
        res.json({ call: result.call });
    }
    catch (err) {
        next(err);
    }
});
callsRouter.patch("/:id/end", validateBody(endCallSchema), async (req, res, next) => {
    try {
        if (!req.auth)
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        const id = typeof req.params.id === "string" ? req.params.id : "";
        const reason = req.body.reason;
        if (reason === "rejected" || reason === "busy") {
            const result = await rejectCall(id, req.auth.userId, req.auth.deviceId, reason);
            emitCallEventToDevices(result.targets, reason === "busy" ? SOCKET_EVENTS.CALL_BUSY : SOCKET_EVENTS.CALL_REJECT, {
                callId: result.call.id,
                conversationId: result.call.conversationId,
                fromUserId: req.auth.userId,
                fromDeviceId: req.auth.deviceId,
                signalId: `rest-reject:${result.call.id}:${Date.now()}`,
                signalSeq: 1,
                sentAt: new Date().toISOString(),
                call: result.call,
                reason
            });
            res.json({ call: result.call });
            return;
        }
        if (reason === "canceled") {
            const result = await cancelCall(id, req.auth.userId, req.auth.deviceId);
            emitCallEventToDevices(result.targets, SOCKET_EVENTS.CALL_CANCEL, {
                callId: result.call.id,
                conversationId: result.call.conversationId,
                fromUserId: req.auth.userId,
                fromDeviceId: req.auth.deviceId,
                signalId: `rest-cancel:${result.call.id}:${Date.now()}`,
                signalSeq: 1,
                sentAt: new Date().toISOString(),
                call: result.call,
                reason: "canceled"
            });
            res.json({ call: result.call });
            return;
        }
        const result = await endCall(id, req.auth.userId, req.auth.deviceId, reason);
        emitCallEventToDevices(result.targets, SOCKET_EVENTS.CALL_END, {
            callId: result.call.id,
            conversationId: result.call.conversationId,
            fromUserId: req.auth.userId,
            fromDeviceId: req.auth.deviceId,
            signalId: `rest-end:${result.call.id}:${Date.now()}`,
            signalSeq: 1,
            sentAt: new Date().toISOString(),
            call: result.call,
            reason
        });
        res.json({ call: result.call });
    }
    catch (err) {
        next(err);
    }
});
//# sourceMappingURL=calls.routes.js.map