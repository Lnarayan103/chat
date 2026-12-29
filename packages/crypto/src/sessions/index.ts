import type { IdentityKeyBundle } from "../identity/index.js";

export interface SessionAddress {
  userId: string;
  deviceId: string;
}

export interface SessionManager {
  establishSession(recipient: SessionAddress, bundle: IdentityKeyBundle): Promise<void>;
  hasSession(recipient: SessionAddress): Promise<boolean>;
  deleteSession(recipient: SessionAddress): Promise<void>;
}
