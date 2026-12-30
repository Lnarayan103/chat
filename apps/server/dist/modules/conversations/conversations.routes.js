import { Router } from "express";
import rateLimit from "express-rate-limit";
import { createPrivateConversationSchema, messagesQuerySchema } from "@narayan-chat/shared";
import { requireAuth } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/error.js";
import { AppError } from "../../utils/errors.js";
import { listConversationMessages } from "../messages/messages.service.js";
import { createOrGetPrivateConversation, listUserConversations } from "./conversations.service.js";
const conversationWriteLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 30,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
        error: {
            code: "RATE_LIMITED",
            message: "Too many conversation requests, please slow down"
        }
    }
});
export const conversationsRouter = Router();
conversationsRouter.use(requireAuth);
conversationsRouter.get("/", async (req, res, next) => {
    try {
        if (!req.auth) {
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        }
        const conversations = await listUserConversations(req.auth.userId);
        res.json({ conversations });
    }
    catch (err) {
        next(err);
    }
});
conversationsRouter.post("/", conversationWriteLimiter, validateBody(createPrivateConversationSchema), async (req, res, next) => {
    try {
        if (!req.auth) {
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        }
        const result = await createOrGetPrivateConversation(req.auth.userId, req.body.participantId);
        res.status(result.created ? 201 : 200).json(result);
    }
    catch (err) {
        next(err);
    }
});
conversationsRouter.get("/:id/messages", async (req, res, next) => {
    try {
        if (!req.auth) {
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        }
        const parsed = messagesQuerySchema.safeParse(req.query);
        if (!parsed.success) {
            throw new AppError(400, "VALIDATION_ERROR", "Invalid pagination query", parsed.error.flatten().fieldErrors);
        }
        const conversationId = typeof req.params.id === "string" ? req.params.id : "";
        const page = await listConversationMessages(req.auth.userId, conversationId, parsed.data);
        res.json(page);
    }
    catch (err) {
        next(err);
    }
});
//# sourceMappingURL=conversations.routes.js.map