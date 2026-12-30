export * from "./identity/index.js";
export * from "./sessions/index.js";
export * from "./encryption/index.js";
export * from "./groups/index.js";
export * from "./stores/index.js";
export * from "./media/index.js";
export * from "./calling/index.js";
/**
 * Protocol versions:
 * - 1: Phase 04-05 opaque envelope transport (legacy/backward compatible)
 * - 2: Signal Protocol PQXDH + Double Ratchet + ML-KEM-1024 Braid via @open-e2ee/signal-protocol-sdk
 */
export declare const CRYPTO_PROTOCOL_VERSION = 2;
//# sourceMappingURL=index.d.ts.map