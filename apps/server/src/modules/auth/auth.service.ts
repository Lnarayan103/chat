import crypto from "node:crypto";
import type { AuthSessionResponse, DeviceInput, LoginInput, RegisterInput } from "@narayan-chat/shared";
import { env } from "../../config/env.js";
import {
  generateOpaqueRefreshToken,
  hashPassword,
  hashRefreshToken,
  signAccessToken,
  verifyPassword
} from "../../utils/crypto.js";
import { AppError } from "../../utils/errors.js";
import { DeviceModel, toDeviceDTO, type DeviceDocument } from "../devices/device.model.js";
import { emitSecurityEventToUser } from "../../sockets/index.js";
import { getOrCreatePrivacySettings, recordSecurityEvent } from "../privacy/privacy.service.js";
import { UserModel, toPublicUserDTO, type UserDocument } from "../users/user.model.js";
import { SessionModel } from "./session.model.js";

interface RequestMeta {
  userAgent?: string | null;
  ipAddress?: string | null;
}

async function upsertDeviceForUser(userId: string, input: DeviceInput): Promise<DeviceDocument> {
  const existing = await DeviceModel.findOne({ userId, deviceId: input.deviceId });

  if (existing) {
    if (existing.revoked) {
      throw new AppError(
        403,
        "DEVICE_REVOKED",
        "This device was revoked. Please register with a new device identifier."
      );
    }

    existing.deviceName = input.deviceName;
    if (input.identityPublicKey !== undefined) {
      existing.identityPublicKey = input.identityPublicKey;
    }
    if (input.registrationId !== undefined) {
      existing.registrationId = input.registrationId;
    }
    existing.lastSeen = new Date();
    await existing.save();
    return existing;
  }

  const priorCount = await DeviceModel.countDocuments({ userId });
  const created = await DeviceModel.create({
    userId,
    deviceId: input.deviceId,
    deviceName: input.deviceName,
    identityPublicKey: input.identityPublicKey ?? null,
    registrationId: input.registrationId ?? null,
    lastSeen: new Date(),
    revoked: false
  });

  const regEvent = await recordSecurityEvent({
    userId,
    deviceId: created.deviceId,
    eventType: "device_registered",
    actorUserId: userId,
    actorDeviceId: created.deviceId,
    metadata: { deviceName: created.deviceName, isFirstDevice: priorCount === 0 }
  });
  emitSecurityEventToUser(userId, regEvent);

  if (priorCount > 0) {
    const privacy = await getOrCreatePrivacySettings(userId);
    if (privacy.unknownDeviceAlertEnabled) {
      const alertEvent = await recordSecurityEvent({
        userId,
        deviceId: created.deviceId,
        eventType: "device_unknown_alert",
        actorUserId: userId,
        actorDeviceId: created.deviceId,
        metadata: { deviceName: created.deviceName }
      });
      emitSecurityEventToUser(userId, alertEvent);
    }
  }

  return created;
}

async function issueSessionTokens(
  user: UserDocument,
  device: DeviceDocument,
  familyId: string,
  meta: RequestMeta
): Promise<AuthSessionResponse> {
  const refresh = generateOpaqueRefreshToken();

  const session = await SessionModel.create({
    userId: user._id,
    deviceDocId: device._id,
    deviceId: device.deviceId,
    refreshTokenHash: refresh.tokenHash,
    familyId,
    expiresAt: refresh.expiresAt,
    userAgent: meta.userAgent ?? null,
    ipAddress: meta.ipAddress ?? null
  });

  const accessToken = signAccessToken({
    sub: user._id.toString(),
    did: device._id.toString(),
    deviceId: device.deviceId,
    sid: session._id.toString()
  });

  return {
    user: toPublicUserDTO(user),
    device: toDeviceDTO(device),
    tokens: {
      accessToken,
      refreshToken: refresh.token,
      accessTokenExpiresIn: env.JWT_ACCESS_EXPIRES_IN,
      refreshTokenExpiresAt: refresh.expiresAt.toISOString()
    }
  };
}

export async function registerUser(
  input: RegisterInput,
  meta: RequestMeta
): Promise<AuthSessionResponse> {
  const existingUsername = await UserModel.findOne({ username: input.username }).select("_id").lean();
  if (existingUsername) {
    throw new AppError(409, "USERNAME_TAKEN", "Username is already taken");
  }

  if (input.email) {
    const existingEmail = await UserModel.findOne({ email: input.email }).select("_id").lean();
    if (existingEmail) {
      throw new AppError(409, "EMAIL_TAKEN", "Email is already registered");
    }
  }

  const passwordHash = await hashPassword(input.password);

  const user = await UserModel.create({
    username: input.username,
    displayName: input.displayName,
    email: input.email ?? null,
    passwordHash,
    status: "active"
  });

  const device = await upsertDeviceForUser(user._id.toString(), input.device);
  const familyId = crypto.randomUUID();

  return issueSessionTokens(user, device, familyId, meta);
}

export async function loginUser(
  input: LoginInput,
  meta: RequestMeta
): Promise<AuthSessionResponse> {
  const user = await UserModel.findOne({ username: input.username }).select("+passwordHash");

  if (!user || user.status !== "active") {
    throw new AppError(401, "INVALID_CREDENTIALS", "Invalid username or password");
  }

  const passwordValid = await verifyPassword(user.passwordHash, input.password);
  if (!passwordValid) {
    throw new AppError(401, "INVALID_CREDENTIALS", "Invalid username or password");
  }

  const device = await upsertDeviceForUser(user._id.toString(), input.device);
  // Revoke any previous active sessions for this exact device on fresh login
  await SessionModel.updateMany(
    { userId: user._id, deviceDocId: device._id, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );

  const familyId = crypto.randomUUID();
  return issueSessionTokens(user, device, familyId, meta);
}

export async function rotateRefreshToken(
  refreshToken: string,
  meta: RequestMeta
): Promise<AuthSessionResponse> {
  const tokenHash = hashRefreshToken(refreshToken);
  const existing = await SessionModel.findOne({ refreshTokenHash: tokenHash });

  if (!existing) {
    throw new AppError(401, "INVALID_REFRESH_TOKEN", "Refresh token is invalid");
  }

  if (existing.revokedAt) {
    // Reuse detection: revoke the entire token family if a rotated/revoked token is replayed
    await SessionModel.updateMany(
      { familyId: existing.familyId, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
    throw new AppError(401, "REFRESH_TOKEN_REUSED", "Refresh token reuse detected; session revoked");
  }

  if (existing.expiresAt.getTime() <= Date.now()) {
    existing.revokedAt = new Date();
    await existing.save();
    throw new AppError(401, "REFRESH_TOKEN_EXPIRED", "Refresh token has expired");
  }

  const [user, device] = await Promise.all([
    UserModel.findById(existing.userId),
    DeviceModel.findOne({ _id: existing.deviceDocId, userId: existing.userId })
  ]);

  if (!user || user.status !== "active") {
    throw new AppError(401, "UNAUTHORIZED", "Account is unavailable");
  }

  if (!device || device.revoked) {
    await SessionModel.updateMany(
      { deviceDocId: existing.deviceDocId, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
    throw new AppError(401, "DEVICE_REVOKED", "This device has been revoked");
  }

  const nextRefresh = generateOpaqueRefreshToken();
  const nextSession = await SessionModel.create({
    userId: user._id,
    deviceDocId: device._id,
    deviceId: device.deviceId,
    refreshTokenHash: nextRefresh.tokenHash,
    familyId: existing.familyId,
    expiresAt: nextRefresh.expiresAt,
    userAgent: meta.userAgent ?? null,
    ipAddress: meta.ipAddress ?? null
  });

  // Atomic rotation guard so concurrent replay cannot double-rotate the same token
  const rotated = await SessionModel.findOneAndUpdate(
    { _id: existing._id, revokedAt: null },
    { $set: { revokedAt: new Date(), replacedByTokenHash: nextRefresh.tokenHash } }
  );

  if (!rotated) {
    await SessionModel.updateMany(
      { familyId: existing.familyId, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
    throw new AppError(401, "REFRESH_TOKEN_REUSED", "Refresh token reuse detected; session revoked");
  }

  device.lastSeen = new Date();
  await device.save();

  const accessToken = signAccessToken({
    sub: user._id.toString(),
    did: device._id.toString(),
    deviceId: device.deviceId,
    sid: nextSession._id.toString()
  });

  return {
    user: toPublicUserDTO(user),
    device: toDeviceDTO(device),
    tokens: {
      accessToken,
      refreshToken: nextRefresh.token,
      accessTokenExpiresIn: env.JWT_ACCESS_EXPIRES_IN,
      refreshTokenExpiresAt: nextRefresh.expiresAt.toISOString()
    }
  };
}

export async function logoutSession(userId: string, sessionId: string, refreshToken?: string): Promise<void> {
  const now = new Date();
  await SessionModel.updateOne(
    { _id: sessionId, userId, revokedAt: null },
    { $set: { revokedAt: now } }
  );

  if (refreshToken) {
    const tokenHash = hashRefreshToken(refreshToken);
    await SessionModel.updateOne(
      { refreshTokenHash: tokenHash, userId, revokedAt: null },
      { $set: { revokedAt: now } }
    );
  }
}
