import { Router } from "express";
import rateLimit from "express-rate-limit";
import { loginSchema, logoutSchema, refreshTokenSchema, registerSchema } from "@narayan-chat/shared";
import { env } from "../../config/env.js";
import { requireAuth } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/error.js";
import { AppError } from "../../utils/errors.js";
import { DeviceModel, toDeviceDTO } from "../devices/device.model.js";
import { UserModel, toPublicUserDTO } from "../users/user.model.js";
import { clearRefreshCookie, isAllowedCsrfOrigin, readRefreshCookie, setRefreshCookie, usesWebCookieTransport } from "./auth.cookies.js";
import { loginUser, logoutSession, registerUser, rotateRefreshToken } from "./auth.service.js";
const authRateLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
        error: {
            code: "RATE_LIMITED",
            message: "Too many authentication requests, please try again later"
        }
    }
});
function sanitizeWebCookieSession(session) {
    return {
        ...session,
        tokens: {
            ...session.tokens,
            // Refresh token is delivered solely via HttpOnly cookie — never exposed to JS/localStorage
            refreshToken: ""
        }
    };
}
export const authRouter = Router();
authRouter.post("/register", authRateLimiter, validateBody(registerSchema), async (req, res, next) => {
    try {
        const session = await registerUser(req.body, {
            userAgent: req.get("user-agent") ?? null,
            ipAddress: req.ip ?? null
        });
        if (usesWebCookieTransport(req)) {
            setRefreshCookie(res, session.tokens.refreshToken);
            res.status(201).json(sanitizeWebCookieSession(session));
            return;
        }
        res.status(201).json(session);
    }
    catch (err) {
        next(err);
    }
});
authRouter.post("/login", authRateLimiter, validateBody(loginSchema), async (req, res, next) => {
    try {
        const session = await loginUser(req.body, {
            userAgent: req.get("user-agent") ?? null,
            ipAddress: req.ip ?? null
        });
        if (usesWebCookieTransport(req)) {
            setRefreshCookie(res, session.tokens.refreshToken);
            res.json(sanitizeWebCookieSession(session));
            return;
        }
        res.json(session);
    }
    catch (err) {
        next(err);
    }
});
authRouter.post("/refresh", authRateLimiter, async (req, res, next) => {
    try {
        const cookieMode = usesWebCookieTransport(req);
        const cookieToken = readRefreshCookie(req);
        if (cookieMode || (!req.body?.refreshToken && cookieToken)) {
            if (!isAllowedCsrfOrigin(req, env.allowedOrigins)) {
                throw new AppError(403, "CSRF_ORIGIN_DENIED", "Cross-origin cookie refresh rejected");
            }
            if (!cookieToken) {
                throw new AppError(401, "REFRESH_COOKIE_MISSING", "Refresh cookie missing");
            }
            const session = await rotateRefreshToken(cookieToken, {
                userAgent: req.get("user-agent") ?? null,
                ipAddress: req.ip ?? null
            });
            setRefreshCookie(res, session.tokens.refreshToken);
            res.json(sanitizeWebCookieSession(session));
            return;
        }
        const parsed = refreshTokenSchema.safeParse(req.body);
        if (!parsed.success) {
            throw new AppError(400, "VALIDATION_ERROR", "Invalid refresh token payload", parsed.error.flatten());
        }
        const session = await rotateRefreshToken(parsed.data.refreshToken, {
            userAgent: req.get("user-agent") ?? null,
            ipAddress: req.ip ?? null
        });
        res.json(session);
    }
    catch (err) {
        next(err);
    }
});
authRouter.post("/logout", requireAuth, validateBody(logoutSchema), async (req, res, next) => {
    try {
        if (!req.auth) {
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        }
        const cookieToken = readRefreshCookie(req);
        await logoutSession(req.auth.userId, req.auth.sessionId, req.body.refreshToken ?? cookieToken ?? undefined);
        if (usesWebCookieTransport(req) || cookieToken) {
            clearRefreshCookie(res);
        }
        res.status(204).send();
    }
    catch (err) {
        next(err);
    }
});
authRouter.get("/me", requireAuth, async (req, res, next) => {
    try {
        if (!req.auth) {
            throw new AppError(401, "UNAUTHORIZED", "Authentication required");
        }
        const [user, device] = await Promise.all([
            UserModel.findById(req.auth.userId),
            DeviceModel.findOne({ _id: req.auth.deviceDocId, userId: req.auth.userId })
        ]);
        if (!user || !device) {
            throw new AppError(404, "NOT_FOUND", "Authenticated user or device not found");
        }
        res.json({
            user: toPublicUserDTO(user),
            device: toDeviceDTO(device)
        });
    }
    catch (err) {
        next(err);
    }
});
//# sourceMappingURL=auth.routes.js.map