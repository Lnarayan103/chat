import crypto from "node:crypto";
import argon2 from "argon2";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
export async function hashPassword(password) {
    return argon2.hash(password, {
        type: argon2.argon2id,
        memoryCost: 65536,
        timeCost: 3,
        parallelism: 1
    });
}
export async function verifyPassword(hash, password) {
    try {
        return await argon2.verify(hash, password);
    }
    catch {
        return false;
    }
}
export function signAccessToken(payload) {
    const options = {
        expiresIn: env.JWT_ACCESS_EXPIRES_IN,
        issuer: env.JWT_ISSUER,
        audience: env.JWT_AUDIENCE,
        algorithm: "HS256"
    };
    return jwt.sign({ ...payload, typ: "access" }, env.JWT_ACCESS_SECRET, options);
}
export function verifyAccessToken(token) {
    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET, {
        issuer: env.JWT_ISSUER,
        audience: env.JWT_AUDIENCE,
        algorithms: ["HS256"]
    });
    if (typeof decoded !== "object" ||
        decoded === null ||
        decoded.typ !== "access" ||
        typeof decoded.sub !== "string" ||
        typeof decoded.did !== "string" ||
        typeof decoded.deviceId !== "string" ||
        typeof decoded.sid !== "string") {
        throw new Error("Invalid access token payload");
    }
    return decoded;
}
export function generateOpaqueRefreshToken() {
    const randomBytes = crypto.randomBytes(48).toString("base64url");
    const tokenHash = hashRefreshToken(randomBytes);
    const expiresAt = new Date(Date.now() + env.JWT_REFRESH_EXPIRES_DAYS * 24 * 60 * 60 * 1000);
    return { token: randomBytes, tokenHash, expiresAt };
}
export function hashRefreshToken(token) {
    return crypto
        .createHmac("sha256", env.JWT_REFRESH_SECRET)
        .update(token)
        .digest("hex");
}
//# sourceMappingURL=crypto.js.map