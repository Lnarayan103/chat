import express from "express";
import cors from "cors";
import helmet from "helmet";
import { API_PREFIX, APP_NAME, APP_VERSION } from "@narayan-chat/shared";
import { env } from "./config/env.js";
import { getDatabaseStatus } from "./config/database.js";
import { errorHandler, notFoundHandler } from "./middleware/error.js";
import { authRouter } from "./modules/auth/auth.routes.js";
import { usersRouter } from "./modules/users/users.routes.js";
import { conversationsRouter } from "./modules/conversations/conversations.routes.js";
import { messagesRouter } from "./modules/messages/messages.routes.js";
import { keysRouter } from "./modules/keys/keys.routes.js";
import { groupsRouter } from "./modules/groups/groups.routes.js";
import { mediaRouter, voiceRouter } from "./modules/media/media.routes.js";
import { callsRouter } from "./modules/calls/calls.routes.js";
import { accountRouter, privacyRouter, securityRouter } from "./modules/privacy/privacy.routes.js";
export function createApp() {
    const app = express();
    app.disable("x-powered-by");
    if (env.TRUST_PROXY !== false) {
        app.set("trust proxy", env.TRUST_PROXY);
    }
    app.use(helmet());
    app.use(cors({
        origin(origin, callback) {
            // Allow non-browser clients (curl, native mobile) with no Origin header
            if (!origin) {
                callback(null, true);
                return;
            }
            if (env.allowedOrigins.includes(origin)) {
                callback(null, true);
                return;
            }
            callback(null, false);
        },
        credentials: true
    }));
    app.use(express.json({ limit: "1mb" }));
    app.get(`${API_PREFIX}/health`, (_req, res) => {
        const database = getDatabaseStatus();
        const isHealthy = database === "connected";
        res.status(isHealthy ? 200 : 503).json({
            status: isHealthy ? "ok" : "degraded",
            application: APP_NAME,
            version: APP_VERSION,
            database
        });
    });
    app.use(`${API_PREFIX}/auth`, authRouter);
    app.use(`${API_PREFIX}/users`, usersRouter);
    app.use(`${API_PREFIX}/conversations`, conversationsRouter);
    app.use(`${API_PREFIX}/messages`, messagesRouter);
    app.use(`${API_PREFIX}/keys`, keysRouter);
    app.use(`${API_PREFIX}/groups`, groupsRouter);
    app.use(`${API_PREFIX}/media`, mediaRouter);
    app.use(`${API_PREFIX}/voice`, voiceRouter);
    app.use(`${API_PREFIX}/calls`, callsRouter);
    app.use(`${API_PREFIX}/privacy`, privacyRouter);
    app.use(`${API_PREFIX}/security`, securityRouter);
    app.use(`${API_PREFIX}/account`, accountRouter);
    app.use(notFoundHandler);
    app.use(errorHandler);
    return app;
}
//# sourceMappingURL=app.js.map