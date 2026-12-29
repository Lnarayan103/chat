/**
 * Push notification contract (FCM high-priority wake for incoming messages & calls).
 * Implementation wires Firebase Cloud Messaging in Phase 11E.
 */
export interface PushNotificationAdapter {
  requestPermission(): Promise<boolean>;
  getDeviceToken(): Promise<string | null>;
  onTokenRefresh(callback: (token: string) => void): () => void;
}
