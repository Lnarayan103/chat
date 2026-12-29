import { Router } from "express";
import rateLimit from "express-rate-limit";
import { loginSchema, logoutSchema, refreshTokenSchema, registerSchema } from "@narayan-chat/shared";
import { requireAuth } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/error.js";
import { AppError } from "../../utils/errors.js";
import { DeviceModel, toDeviceDTO } from "../devices/device.model.js";
import { UserModel, toPublicUserDTO } from "../users/user.model.js";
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

export const authRouter: Router = Router();

authRouter.post("/register", authRateLimiter, validateBody(registerSchema), async (req, res, next) => {
  try {
    const session = await registerUser(req.body, {
      userAgent: req.get("user-agent") ?? null,
      ipAddress: req.ip ?? null
    });
    res.status(201).json(session);
  } catch (err) {
    next(err);
  }
});

authRouter.post("/login", authRateLimiter, validateBody(loginSchema), async (req, res, next) => {
  try {
    const session = await loginUser(req.body, {
      userAgent: req.get("user-agent") ?? null,
      ipAddress: req.ip ?? null
    });
    res.json(session);
  } catch (err) {
    next(err);
  }
});

authRouter.post("/refresh", authRateLimiter, validateBody(refreshTokenSchema), async (req, res, next) => {
  try {
    const session = await rotateRefreshToken(req.body.refreshToken, {
      userAgent: req.get("user-agent") ?? null,
      ipAddress: req.ip ?? null
    });
    res.json(session);
  } catch (err) {
    next(err);
  }
});

authRouter.post("/logout", requireAuth, validateBody(logoutSchema), async (req, res, next) => {
  try {
    if (!req.auth) {
      throw new AppError(401, "UNAUTHORIZED", "Authentication required");
    }
    await logoutSession(req.auth.userId, req.auth.sessionId, req.body.refreshToken);
    res.status(204).send();
  } catch (err) {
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
  } catch (err) {
    next(err);
  }
});
