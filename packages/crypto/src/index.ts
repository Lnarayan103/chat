export * from "./identity/index.js";
export * from "./sessions/index.js";
export * from "./encryption/index.js";
export * from "./groups/index.js";

/**
 * NOTE: End-to-end encryption primitives are intentionally NOT hand-rolled.
 * Phase 06 will integrate an audited Signal Protocol implementation for 1:1 chats,
 * and Phase 07 will integrate an audited group key protocol (e.g., MLS).
 */
export const CRYPTO_PROTOCOL_VERSION = 1;
