import "dotenv/config";
import { z } from "zod";
const envSchema = z.object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().min(1).max(65535).default(5000),
    TRUST_PROXY: z
        .string()
        .default("false")
        .transform((v) => {
        const norm = v.trim().toLowerCase();
        if (norm === "true")
            return true;
        if (norm === "false" || norm === "" || norm === "0")
            return false;
        const hops = Number.parseInt(norm, 10);
        return Number.isInteger(hops) && hops > 0 ? hops : false;
    }),
    CLIENT_ORIGIN: z.string().default("http://localhost:5173,http://localhost:8081"),
    MONGODB_URI: z.string().min(1, "MONGODB_URI is required"),
    JWT_ACCESS_SECRET: z.string().min(32, "JWT_ACCESS_SECRET must be at least 32 characters"),
    JWT_REFRESH_SECRET: z.string().min(32, "JWT_REFRESH_SECRET must be at least 32 characters"),
    JWT_ACCESS_EXPIRES_IN: z.string().default("15m"),
    JWT_REFRESH_EXPIRES_DAYS: z.coerce.number().int().min(1).max(365).default(30),
    JWT_ISSUER: z.string().default("narayan-chat"),
    JWT_AUDIENCE: z.string().default("narayan-chat-clients"),
    REDIS_URL: z.string().url().optional(),
    SOCKET_REDIS_ENABLED: z
        .enum(["true", "false"])
        .default("false")
        .transform((v) => v === "true"),
    MINIO_ENDPOINT: z.string().default("127.0.0.1"),
    MINIO_PORT: z.coerce.number().int().min(1).max(65535).default(9000),
    MINIO_USE_SSL: z
        .enum(["true", "false"])
        .default("false")
        .transform((v) => v === "true"),
    MINIO_ROOT_USER: z.string().default("narayan_minio"),
    MINIO_ROOT_PASSWORD: z.string().default("change_me_in_prod_minio"),
    MINIO_BUCKET: z.string().default("narayan-encrypted-media"),
    MINIO_PRESIGN_EXPIRY_SECONDS: z.coerce.number().int().min(1).max(900).default(120),
    STUN_URLS: z.string().default("stun:127.0.0.1:3478"),
    TURN_URLS: z.string().default(""),
    TURN_STATIC_AUTH_SECRET: z.string().optional(),
    TURN_CREDENTIAL_TTL_SECONDS: z.coerce.number().int().min(30).max(3600).default(300),
    TURN_REALM: z.string().default("narayan-chat"),
    CALL_RING_TIMEOUT_SECONDS: z.coerce.number().int().min(1).max(120).default(45),
    BACKUP_RETENTION_DAYS: z.coerce.number().int().min(1).max(365).default(30),
    BACKUP_DIR: z.string().default("./backups"),
    COOKIE_SECURE: z
        .enum(["true", "false"])
        .optional()
        .transform((v) => (v === undefined ? undefined : v === "true")),
    MAINTENANCE_WORKER_ENABLED: z
        .enum(["true", "false"])
        .default("false")
        .transform((v) => v === "true"),
    MAINTENANCE_INTERVAL_MINUTES: z.coerce.number().int().min(1).max(1440).default(60)
});
const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
    console.error("Invalid environment configuration:", parsed.error.flatten().fieldErrors);
    process.exit(1);
}
export const env = {
    ...parsed.data,
    allowedOrigins: parsed.data.CLIENT_ORIGIN.split(",")
        .map((origin) => origin.trim())
        .filter(Boolean)
};
//# sourceMappingURL=env.js.map