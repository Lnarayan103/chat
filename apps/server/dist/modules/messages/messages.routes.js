import { Router } from "express";
import rateLimit from "express-rate-limit";
import { messageReceiptSchema, sendMessageSchema } from "@narayan-chat/shared";
import { requireAuth } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/error.js";
import { AppError } from "../../utils/errors.js";
import { emitNewMessage, emitReceiptUpdate } from "../../sockets/index.js";
import { recordMessageReceipt, sendEncryptedMessage } from "./messages.service.js";
const messageWriteLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 120,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
        error: {
            code: "RATE_LIMITED",
            message: "Too many messages sent, please slow down"
        }
    }
});
export const messagesRouter = Router();
messagesRouter.use(requireAuth);
messagesRouter.post("/", messageWriteLimiter, validateBody(sendMessageSchema), async (req, res, next) => {
    try {
        if (!req.auth) {
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        }
        const result = await sendEncryptedMessage(req.auth.userId, req.auth.deviceId, req.body);
        if (!result.duplicate) {
            emitNewMessage(result.participantIds, result.message);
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
messagesRouter.patch("/:id/receipt", messageWriteLimiter, validateBody(messageReceiptSchema), async (req, res, next) => {
    try {
        if (!req.auth) {
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        }
        const messageId = typeof req.params.id === "string" ? req.params.id : "";
        const result = await recordMessageReceipt(req.auth.userId, req.auth.deviceId, messageId, req.body.status);
        if (result.changed) {
            emitReceiptUpdate(result.senderId, result.receipt);
        }
        res.json({ receipt: result.receipt });
    }
    catch (err) {
        next(err);
    }
});
//# sourceMappingURL=messages.routes.js.map