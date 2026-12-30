import crypto from "node:crypto";
import { Client as MinioClient } from "minio";
import { env } from "../../config/env.js";
import { AppError } from "../../utils/errors.js";
const UNREACHABLE_CODES = new Set([
    "ECONNREFUSED",
    "ENOTFOUND",
    "ETIMEDOUT",
    "EHOSTUNREACH",
    "ECONNRESET"
]);
function isStorageConnectionError(err) {
    if (!err || typeof err !== "object")
        return false;
    const code = err.code;
    if (typeof code === "string" && UNREACHABLE_CODES.has(code))
        return true;
    const cause = err.cause;
    if (cause && typeof cause === "object") {
        const causeCode = cause.code;
        if (typeof causeCode === "string" && UNREACHABLE_CODES.has(causeCode))
            return true;
    }
    const errors = err.errors;
    if (Array.isArray(errors)) {
        return errors.some((inner) => isStorageConnectionError(inner));
    }
    return false;
}
function wrapStorageError(err) {
    if (isStorageConnectionError(err)) {
        throw new AppError(503, "STORAGE_UNAVAILABLE", "Encrypted media storage (MinIO/RustFS) is currently unavailable");
    }
    throw err;
}
let client = null;
let bucketReady = false;
export function getMinioClient() {
    if (!client) {
        client = new MinioClient({
            endPoint: env.MINIO_ENDPOINT,
            port: env.MINIO_PORT,
            useSSL: env.MINIO_USE_SSL,
            accessKey: env.MINIO_ROOT_USER,
            secretKey: env.MINIO_ROOT_PASSWORD
        });
    }
    return client;
}
export async function ensureMediaBucket() {
    if (bucketReady) {
        return;
    }
    const minio = getMinioClient();
    try {
        const exists = await minio.bucketExists(env.MINIO_BUCKET);
        if (!exists) {
            await minio.makeBucket(env.MINIO_BUCKET);
        }
        bucketReady = true;
    }
    catch (err) {
        wrapStorageError(err);
    }
}
export async function createPresignedUploadUrl(storageKey, expirySeconds = env.MINIO_PRESIGN_EXPIRY_SECONDS) {
    await ensureMediaBucket();
    const minio = getMinioClient();
    return await minio.presignedPutObject(env.MINIO_BUCKET, storageKey, expirySeconds);
}
export async function createPresignedDownloadUrl(storageKey, expirySeconds = env.MINIO_PRESIGN_EXPIRY_SECONDS) {
    await ensureMediaBucket();
    const minio = getMinioClient();
    return await minio.presignedGetObject(env.MINIO_BUCKET, storageKey, expirySeconds);
}
export async function statStoredObject(storageKey) {
    await ensureMediaBucket();
    const minio = getMinioClient();
    try {
        const stat = await minio.statObject(env.MINIO_BUCKET, storageKey);
        const metaContentType = typeof stat.metaData?.["content-type"] === "string"
            ? stat.metaData["content-type"]
            : "application/octet-stream";
        return {
            size: stat.size,
            contentType: metaContentType
        };
    }
    catch (err) {
        const code = err?.code;
        if (code === "NotFound" || code === "NoSuchKey") {
            return null;
        }
        throw err;
    }
}
export async function computeStoredObjectSha256(storageKey) {
    await ensureMediaBucket();
    const minio = getMinioClient();
    const stream = await minio.getObject(env.MINIO_BUCKET, storageKey);
    const hash = crypto.createHash("sha256");
    return await new Promise((resolve, reject) => {
        stream.on("data", (chunk) => hash.update(chunk));
        stream.on("end", () => resolve(hash.digest("hex")));
        stream.on("error", reject);
    });
}
export async function deleteStoredObject(storageKey) {
    await ensureMediaBucket();
    const minio = getMinioClient();
    await minio.removeObject(env.MINIO_BUCKET, storageKey);
}
export function resetMinioClientForTests() {
    client = null;
    bucketReady = false;
}
//# sourceMappingURL=minio.service.js.map