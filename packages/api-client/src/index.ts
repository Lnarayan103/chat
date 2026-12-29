import type {
  AccountDeletionStatusDTO,
  AccountExportDTO,
  AnswerCallInput,
  ApiErrorResponse,
  AttachmentRecordDTO,
  AuthSessionResponse,
  BlockUserInput,
  BlockedUserDTO,
  CallHistoryQueryInput,
  CallRecordDTO,
  DeleteAccountInput,
  DeviceSecurityEventDTO,
  ExportAccountInput,
  LinkedDeviceSecurityDTO,
  PrivacySettingsDTO,
  ReportUserInput,
  SecurityDashboardDTO,
  SecurityEventsQueryInput,
  UpdatePrivacySettingsInput,
  UserReportDTO,
  ClaimMlsKeyPackageInput,
  ClaimPreKeysInput,
  ClaimedMlsKeyPackageDTO,
  ClaimedPreKeyBundleDTO,
  CommitMlsEpochInput,
  CompleteMediaUploadInput,
  ConversationDTO,
  CreateCallInput,
  CreateMlsGroupInput,
  CreatePrivateConversationInput,
  EndCallInput,
  PaginatedCallHistoryResponse,
  TurnCredentialsResponse,
  DeviceDTO,
  DeviceKeySummaryDTO,
  GroupDTO,
  GroupDetailsDTO,
  GroupEpochDTO,
  GroupEventDTO,
  GroupMessageDTO,
  GroupWelcomeDTO,
  LoginInput,
  LogoutInput,
  MediaDownloadUrlResponse,
  MediaUploadUrlResponse,
  MessageReceiptDTO,
  MessageReceiptInput,
  MessagesQueryInput,
  PaginatedGroupMessagesResponse,
  PaginatedMessagesResponse,
  PreKeyStatusDTO,
  PublicUserDTO,
  RefreshTokenInput,
  RegisterInput,
  RegisterKeysInput,
  RequestMediaUploadUrlInput,
  RequestVoiceUploadUrlInput,
  RotateSignedPreKeyInput,
  SendGroupMessageInput,
  SendGroupMessageResponse,
  SendMessageInput,
  SendMessageResponse,
  UpdateProfileInput,
  UploadMlsKeyPackagesInput,
  UploadPreKeysInput
} from "@narayan-chat/shared";

export interface ApiClientConfig {
  baseUrl: string;
  getAccessToken?: () => string | null | Promise<string | null>;
  credentials?: RequestCredentials;
  defaultHeaders?: Record<string, string>;
}

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export class NarayanApiClient {
  private readonly baseUrl: string;
  private readonly getAccessToken?: () => string | null | Promise<string | null>;
  private readonly credentials?: RequestCredentials;
  private readonly defaultHeaders: Record<string, string>;

  constructor(config: ApiClientConfig) {
    this.baseUrl = config.baseUrl.replace(/\/+$/, "");
    this.getAccessToken = config.getAccessToken;
    this.credentials = config.credentials;
    this.defaultHeaders = config.defaultHeaders ?? {};
  }

  private async request<T>(path: string, init: RequestInit = {}, auth = true): Promise<T> {
    const headers = new Headers(init.headers);
    for (const [k, v] of Object.entries(this.defaultHeaders)) {
      if (!headers.has(k)) {
        headers.set(k, v);
      }
    }
    if (!headers.has("Content-Type") && init.body !== undefined) {
      headers.set("Content-Type", "application/json");
    }

    if (auth && this.getAccessToken) {
      const token = await this.getAccessToken();
      if (token) {
        headers.set("Authorization", `Bearer ${token}`);
      }
    }

    const res = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      ...(this.credentials ? { credentials: this.credentials } : {}),
      headers
    });

    if (res.status === 204) {
      return undefined as T;
    }

    const text = await res.text();
    let json: unknown = undefined;
    if (text) {
      try {
        json = JSON.parse(text) as unknown;
      } catch {
        json = undefined;
      }
    }

    if (!res.ok) {
      const errBody = json as Partial<ApiErrorResponse> | undefined;
      const fallbackMessage = text && !json ? text.slice(0, 200) : res.statusText;
      throw new ApiClientError(
        res.status,
        errBody?.error?.code ?? "REQUEST_FAILED",
        errBody?.error?.message ?? fallbackMessage,
        errBody?.error?.details
      );
    }

    if (text && json === undefined) {
      throw new ApiClientError(res.status, "INVALID_JSON", "Server returned non-JSON response");
    }

    return json as T;
  }

  health() {
    return this.request<{ status: string; application: string; version: string; database: string }>(
      "/health",
      { method: "GET" },
      false
    );
  }

  register(payload: RegisterInput) {
    return this.request<AuthSessionResponse>(
      "/auth/register",
      { method: "POST", body: JSON.stringify(payload) },
      false
    );
  }

  login(payload: LoginInput) {
    return this.request<AuthSessionResponse>(
      "/auth/login",
      { method: "POST", body: JSON.stringify(payload) },
      false
    );
  }

  refresh(payload: RefreshTokenInput | Record<string, never> = {}) {
    return this.request<AuthSessionResponse>(
      "/auth/refresh",
      { method: "POST", body: JSON.stringify(payload) },
      false
    );
  }

  logout(payload: LogoutInput = {}) {
    return this.request<void>("/auth/logout", {
      method: "POST",
      body: JSON.stringify(payload)
    });
  }

  me() {
    return this.request<{ user: PublicUserDTO; device: DeviceDTO }>("/auth/me", {
      method: "GET"
    });
  }

  updateProfile(payload: UpdateProfileInput) {
    return this.request<{ user: PublicUserDTO }>("/users/me", {
      method: "PATCH",
      body: JSON.stringify(payload)
    });
  }

  searchUsers(query: string) {
    const qs = new URLSearchParams({ q: query });
    return this.request<{ users: PublicUserDTO[] }>(`/users/search?${qs.toString()}`, {
      method: "GET"
    });
  }

  getUser(id: string) {
    return this.request<{ user: PublicUserDTO }>(`/users/${encodeURIComponent(id)}`, {
      method: "GET"
    });
  }

  listDevices() {
    return this.request<{ devices: DeviceDTO[] }>("/users/me/devices", {
      method: "GET"
    });
  }

  revokeDevice(deviceId: string) {
    return this.request<void>(`/users/me/devices/${encodeURIComponent(deviceId)}`, {
      method: "DELETE"
    });
  }

  listConversations() {
    return this.request<{ conversations: ConversationDTO[] }>("/conversations", {
      method: "GET"
    });
  }

  createPrivateConversation(payload: CreatePrivateConversationInput) {
    return this.request<{ conversation: ConversationDTO; created: boolean }>("/conversations", {
      method: "POST",
      body: JSON.stringify(payload)
    });
  }

  listMessages(conversationId: string, query: Partial<MessagesQueryInput> = {}) {
    const qs = new URLSearchParams();
    if (query.cursor !== undefined) qs.set("cursor", String(query.cursor));
    if (query.afterSeq !== undefined) qs.set("afterSeq", String(query.afterSeq));
    if (query.limit !== undefined) qs.set("limit", String(query.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return this.request<PaginatedMessagesResponse>(
      `/conversations/${encodeURIComponent(conversationId)}/messages${suffix}`,
      { method: "GET" }
    );
  }

  sendMessage(payload: SendMessageInput) {
    return this.request<SendMessageResponse>("/messages", {
      method: "POST",
      body: JSON.stringify(payload)
    });
  }

  updateReceipt(messageId: string, payload: MessageReceiptInput) {
    return this.request<{ receipt: MessageReceiptDTO }>(
      `/messages/${encodeURIComponent(messageId)}/receipt`,
      {
        method: "PATCH",
        body: JSON.stringify(payload)
      }
    );
  }

  registerKeys(payload: RegisterKeysInput) {
    return this.request<{ keyBundle: DeviceKeySummaryDTO }>("/keys/register", {
      method: "POST",
      body: JSON.stringify(payload)
    });
  }

  listOwnKeyDevices() {
    return this.request<{ devices: DeviceKeySummaryDTO[] }>("/keys/devices", {
      method: "GET"
    });
  }

  getUserKeys(userId: string) {
    return this.request<{ userId: string; devices: DeviceKeySummaryDTO[] }>(
      `/keys/${encodeURIComponent(userId)}`,
      { method: "GET" }
    );
  }

  getDeviceKey(userId: string, deviceId: string) {
    return this.request<{ device: DeviceKeySummaryDTO }>(
      `/keys/${encodeURIComponent(userId)}/${encodeURIComponent(deviceId)}`,
      { method: "GET" }
    );
  }

  uploadPreKeys(payload: UploadPreKeysInput) {
    return this.request<PreKeyStatusDTO>("/keys/prekeys", {
      method: "POST",
      body: JSON.stringify(payload)
    });
  }

  claimPreKeys(payload: ClaimPreKeysInput) {
    return this.request<{ bundles: ClaimedPreKeyBundleDTO[] }>("/keys/prekeys/claim", {
      method: "POST",
      body: JSON.stringify(payload)
    });
  }

  rotateSignedPreKeys(payload: RotateSignedPreKeyInput) {
    return this.request<{ keyBundle: DeviceKeySummaryDTO }>("/keys/signed-prekey/rotate", {
      method: "POST",
      body: JSON.stringify(payload)
    });
  }

  uploadMlsKeyPackages(payload: UploadMlsKeyPackagesInput) {
    return this.request<{ available: number }>("/groups/key-packages", {
      method: "POST",
      body: JSON.stringify(payload)
    });
  }

  claimMlsKeyPackage(payload: ClaimMlsKeyPackageInput) {
    return this.request<{ keyPackages: ClaimedMlsKeyPackageDTO[] }>("/groups/key-packages/claim", {
      method: "POST",
      body: JSON.stringify(payload)
    });
  }

  createGroup(payload: CreateMlsGroupInput) {
    return this.request<{ group: GroupDTO }>("/groups", {
      method: "POST",
      body: JSON.stringify(payload)
    });
  }

  listGroups() {
    return this.request<{ groups: GroupDTO[] }>("/groups", {
      method: "GET"
    });
  }

  getGroup(groupId: string) {
    return this.request<GroupDetailsDTO>(`/groups/${encodeURIComponent(groupId)}`, {
      method: "GET"
    });
  }

  commitGroupEpoch(groupId: string, payload: CommitMlsEpochInput) {
    return this.request<{ group: GroupDTO; epoch: GroupEpochDTO; event: GroupEventDTO }>(
      `/groups/${encodeURIComponent(groupId)}/commits`,
      {
        method: "POST",
        body: JSON.stringify(payload)
      }
    );
  }

  getGroupEpochs(groupId: string, afterEpoch = -1) {
    const qs = new URLSearchParams({ afterEpoch: String(afterEpoch) });
    return this.request<{ epochs: GroupEpochDTO[]; currentEpoch: number }>(
      `/groups/${encodeURIComponent(groupId)}/epochs?${qs.toString()}`,
      { method: "GET" }
    );
  }

  listGroupWelcomes() {
    return this.request<{ welcomes: GroupWelcomeDTO[] }>("/groups/welcomes", {
      method: "GET"
    });
  }

  sendGroupMessage(groupId: string, payload: SendGroupMessageInput) {
    return this.request<SendGroupMessageResponse>(
      `/groups/${encodeURIComponent(groupId)}/messages`,
      {
        method: "POST",
        body: JSON.stringify(payload)
      }
    );
  }

  listGroupMessages(groupId: string, query: Partial<MessagesQueryInput> = {}) {
    const qs = new URLSearchParams();
    if (query.cursor !== undefined) qs.set("cursor", String(query.cursor));
    if (query.afterSeq !== undefined) qs.set("afterSeq", String(query.afterSeq));
    if (query.limit !== undefined) qs.set("limit", String(query.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return this.request<PaginatedGroupMessagesResponse>(
      `/groups/${encodeURIComponent(groupId)}/messages${suffix}`,
      { method: "GET" }
    );
  }

  listGroupEvents(groupId: string, afterEpoch = -1) {
    const qs = new URLSearchParams({ afterEpoch: String(afterEpoch) });
    return this.request<{ events: GroupEventDTO[] }>(
      `/groups/${encodeURIComponent(groupId)}/events?${qs.toString()}`,
      { method: "GET" }
    );
  }

  requestMediaUploadUrl(payload: RequestMediaUploadUrlInput) {
    return this.request<MediaUploadUrlResponse>("/media/upload-url", {
      method: "POST",
      body: JSON.stringify(payload)
    });
  }

  completeMediaUpload(payload: CompleteMediaUploadInput) {
    return this.request<{ attachment: AttachmentRecordDTO }>("/media/complete", {
      method: "POST",
      body: JSON.stringify(payload)
    });
  }

  getMedia(attachmentId: string) {
    return this.request<{ attachment: AttachmentRecordDTO }>(
      `/media/${encodeURIComponent(attachmentId)}`,
      { method: "GET" }
    );
  }

  getMediaDownloadUrl(attachmentId: string) {
    return this.request<MediaDownloadUrlResponse>(
      `/media/${encodeURIComponent(attachmentId)}/download-url`,
      { method: "GET" }
    );
  }

  deleteMedia(attachmentId: string) {
    return this.request<void>(`/media/${encodeURIComponent(attachmentId)}`, {
      method: "DELETE"
    });
  }

  requestVoiceUploadUrl(payload: RequestVoiceUploadUrlInput) {
    return this.request<MediaUploadUrlResponse>("/voice/upload-url", {
      method: "POST",
      body: JSON.stringify(payload)
    });
  }

  completeVoiceUpload(payload: CompleteMediaUploadInput) {
    return this.request<{ attachment: AttachmentRecordDTO }>("/voice/complete", {
      method: "POST",
      body: JSON.stringify(payload)
    });
  }

  getTurnCredentials(options: { forceRelay?: boolean } = {}) {
    const qs = options.forceRelay ? "?forceRelay=true" : "";
    return this.request<TurnCredentialsResponse>(`/calls/turn-credentials${qs}`, {
      method: "GET"
    });
  }

  createCall(payload: CreateCallInput) {
    return this.request<{ call: CallRecordDTO; duplicate: boolean }>("/calls", {
      method: "POST",
      body: JSON.stringify(payload)
    });
  }

  answerCall(callId: string, payload: AnswerCallInput = {}) {
    return this.request<{ call: CallRecordDTO }>(`/calls/${encodeURIComponent(callId)}/answer`, {
      method: "PATCH",
      body: JSON.stringify(payload)
    });
  }

  endCall(callId: string, payload: EndCallInput = { reason: "hangup" }) {
    return this.request<{ call: CallRecordDTO }>(`/calls/${encodeURIComponent(callId)}/end`, {
      method: "PATCH",
      body: JSON.stringify(payload)
    });
  }

  getCall(callId: string) {
    return this.request<{ call: CallRecordDTO }>(`/calls/${encodeURIComponent(callId)}`, {
      method: "GET"
    });
  }

  getCallHistory(query: Partial<CallHistoryQueryInput> = {}) {
    const qs = new URLSearchParams();
    if (query.cursor !== undefined) qs.set("cursor", query.cursor);
    if (query.limit !== undefined) qs.set("limit", String(query.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return this.request<PaginatedCallHistoryResponse>(`/calls/history${suffix}`, {
      method: "GET"
    });
  }

  getPrivacySettings() {
    return this.request<{ settings: PrivacySettingsDTO }>("/privacy/settings", { method: "GET" });
  }

  updatePrivacySettings(payload: UpdatePrivacySettingsInput) {
    return this.request<{ settings: PrivacySettingsDTO }>("/privacy/settings", {
      method: "PATCH",
      body: JSON.stringify(payload)
    });
  }

  listBlockedUsers() {
    return this.request<{ blocked: BlockedUserDTO[] }>("/users/me/blocked", { method: "GET" });
  }

  blockUser(userId: string, payload: BlockUserInput = {}) {
    return this.request<{ blocked: BlockedUserDTO }>(`/users/${encodeURIComponent(userId)}/block`, {
      method: "POST",
      body: JSON.stringify(payload)
    });
  }

  unblockUser(userId: string) {
    return this.request<void>(`/users/${encodeURIComponent(userId)}/block`, { method: "DELETE" });
  }

  reportUser(userId: string, payload: ReportUserInput) {
    return this.request<{ report: UserReportDTO }>(`/users/${encodeURIComponent(userId)}/report`, {
      method: "POST",
      body: JSON.stringify(payload)
    });
  }

  getSecurityDashboard() {
    return this.request<SecurityDashboardDTO>("/security/dashboard", { method: "GET" });
  }

  listLinkedDevicesSecurity() {
    return this.request<{ devices: LinkedDeviceSecurityDTO[] }>("/security/devices", {
      method: "GET"
    });
  }

  revokeLinkedDeviceSecurity(deviceId: string) {
    return this.request<{
      deviceId: string;
      revokedSessionsCount: number;
      mlsGroupsAffected: number;
      callsTerminated: number;
    }>(`/security/devices/${encodeURIComponent(deviceId)}`, { method: "DELETE" });
  }

  listSecurityEvents(query: Partial<SecurityEventsQueryInput> = {}) {
    const qs = new URLSearchParams();
    if (query.cursor !== undefined) qs.set("cursor", query.cursor);
    if (query.limit !== undefined) qs.set("limit", String(query.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return this.request<{ events: DeviceSecurityEventDTO[]; nextCursor: string | null; hasMore: boolean }>(
      `/security/events${suffix}`,
      { method: "GET" }
    );
  }

  exportAccount(payload: Partial<ExportAccountInput> = {}) {
    return this.request<AccountExportDTO>("/account/export", {
      method: "POST",
      body: JSON.stringify(payload)
    });
  }

  deleteAccount(payload: DeleteAccountInput) {
    return this.request<AccountDeletionStatusDTO>("/account/delete", {
      method: "POST",
      body: JSON.stringify(payload)
    });
  }
}
