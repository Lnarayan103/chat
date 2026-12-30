import { verifyAccessToken } from "../utils/crypto.js";
import { AppError } from "../utils/errors.js";
import { DeviceModel } from "../modules/devices/device.model.js";
import { SessionModel } from "../modules/auth/session.model.js";
import { UserModel } from "../modules/users/user.model.js";
export async function requireAuth(req, _res, next) {
    try {
        const authHeader = req.headers.authorization;
        if (!authHeader?.startsWith("Bearer ")) {
            throw new AppError(401, "UNAUTHORIZED", "Missing or invalid authorization header");
        }
        const token = authHeader.slice("Bearer ".length).trim();
        if (!token) {
            throw new AppError(401, "UNAUTHORIZED", "Missing access token");
        }
        let payload;
        try {
            payload = verifyAccessToken(token);
        }
        catch {
            throw new AppError(401, "INVALID_TOKEN", "Access token is invalid or expired");
        }
        const [user, device, session] = await Promise.all([
            UserModel.findById(payload.sub).select("_id status").lean(),
            DeviceModel.findOne({ _id: payload.did, userId: payload.sub }).select("_id revoked").lean(),
            SessionModel.findOne({ _id: payload.sid, userId: payload.sub, revokedAt: null }).select("_id expiresAt").lean()
        ]);
        if (!user || user.status !== "active") {
            throw new AppError(401, "UNAUTHORIZED", "Account is unavailable");
        }
        if (!device || device.revoked) {
            throw new AppError(401, "DEVICE_REVOKED", "This device has been revoked");
        }
        if (!session || session.expiresAt.getTime() <= Date.now()) {
            throw new AppError(401, "SESSION_REVOKED", "Session is no longer active");
        }
        req.auth = {
            userId: payload.sub,
            deviceDocId: payload.did,
            deviceId: payload.deviceId,
            sessionId: payload.sid
        };
        next();
    }
    catch (err) {
        next(err);
    }
}
//# sourceMappingURL=auth.js.map