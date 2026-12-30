export class ApiClientError extends Error {
    status;
    code;
    details;
    constructor(status, code, message, details) {
        super(message);
        this.name = "ApiClientError";
        this.status = status;
        this.code = code;
        this.details = details;
    }
}
export class NarayanApiClient {
    baseUrl;
    getAccessToken;
    credentials;
    defaultHeaders;
    constructor(config) {
        this.baseUrl = config.baseUrl.replace(/\/+$/, "");
        this.getAccessToken = config.getAccessToken;
        this.credentials = config.credentials;
        this.defaultHeaders = config.defaultHeaders ?? {};
    }
    async request(path, init = {}, auth = true) {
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
            return undefined;
        }
        const text = await res.text();
        let json = undefined;
        if (text) {
            try {
                json = JSON.parse(text);
            }
            catch {
                json = undefined;
            }
        }
        if (!res.ok) {
            const errBody = json;
            const fallbackMessage = text && !json ? text.slice(0, 200) : res.statusText;
            throw new ApiClientError(res.status, errBody?.error?.code ?? "REQUEST_FAILED", errBody?.error?.message ?? fallbackMessage, errBody?.error?.details);
        }
        if (text && json === undefined) {
            throw new ApiClientError(res.status, "INVALID_JSON", "Server returned non-JSON response");
        }
        return json;
    }
    health() {
        return this.request("/health", { method: "GET" }, false);
    }
    register(payload) {
        return this.request("/auth/register", { method: "POST", body: JSON.stringify(payload) }, false);
    }
    login(payload) {
        return this.request("/auth/login", { method: "POST", body: JSON.stringify(payload) }, false);
    }
    refresh(payload = {}) {
        return this.request("/auth/refresh", { method: "POST", body: JSON.stringify(payload) }, false);
    }
    logout(payload = {}) {
        return this.request("/auth/logout", {
            method: "POST",
            body: JSON.stringify(payload)
        });
    }
    me() {
        return this.request("/auth/me", {
            method: "GET"
        });
    }
    updateProfile(payload) {
        return this.request("/users/me", {
            method: "PATCH",
            body: JSON.stringify(payload)
        });
    }
    searchUsers(query) {
        const qs = new URLSearchParams({ q: query });
        return this.request(`/users/search?${qs.toString()}`, {
            method: "GET"
        });
    }
    getUser(id) {
        return this.request(`/users/${encodeURIComponent(id)}`, {
            method: "GET"
        });
    }
    listDevices() {
        return this.request("/users/me/devices", {
            method: "GET"
        });
    }
    revokeDevice(deviceId) {
        return this.request(`/users/me/devices/${encodeURIComponent(deviceId)}`, {
            method: "DELETE"
        });
    }
    listConversations() {
        return this.request("/conversations", {
            method: "GET"
        });
    }
    createPrivateConversation(payload) {
        return this.request("/conversations", {
            method: "POST",
            body: JSON.stringify(payload)
        });
    }
    listMessages(conversationId, query = {}) {
        const qs = new URLSearchParams();
        if (query.cursor !== undefined)
            qs.set("cursor", String(query.cursor));
        if (query.afterSeq !== undefined)
            qs.set("afterSeq", String(query.afterSeq));
        if (query.limit !== undefined)
            qs.set("limit", String(query.limit));
        const suffix = qs.toString() ? `?${qs.toString()}` : "";
        return this.request(`/conversations/${encodeURIComponent(conversationId)}/messages${suffix}`, { method: "GET" });
    }
    sendMessage(payload) {
        return this.request("/messages", {
            method: "POST",
            body: JSON.stringify(payload)
        });
    }
    updateReceipt(messageId, payload) {
        return this.request(`/messages/${encodeURIComponent(messageId)}/receipt`, {
            method: "PATCH",
            body: JSON.stringify(payload)
        });
    }
    registerKeys(payload) {
        return this.request("/keys/register", {
            method: "POST",
            body: JSON.stringify(payload)
        });
    }
    listOwnKeyDevices() {
        return this.request("/keys/devices", {
            method: "GET"
        });
    }
    getUserKeys(userId) {
        return this.request(`/keys/${encodeURIComponent(userId)}`, { method: "GET" });
    }
    getDeviceKey(userId, deviceId) {
        return this.request(`/keys/${encodeURIComponent(userId)}/${encodeURIComponent(deviceId)}`, { method: "GET" });
    }
    uploadPreKeys(payload) {
        return this.request("/keys/prekeys", {
            method: "POST",
            body: JSON.stringify(payload)
        });
    }
    claimPreKeys(payload) {
        return this.request("/keys/prekeys/claim", {
            method: "POST",
            body: JSON.stringify(payload)
        });
    }
    rotateSignedPreKeys(payload) {
        return this.request("/keys/signed-prekey/rotate", {
            method: "POST",
            body: JSON.stringify(payload)
        });
    }
    uploadMlsKeyPackages(payload) {
        return this.request("/groups/key-packages", {
            method: "POST",
            body: JSON.stringify(payload)
        });
    }
    claimMlsKeyPackage(payload) {
        return this.request("/groups/key-packages/claim", {
            method: "POST",
            body: JSON.stringify(payload)
        });
    }
    createGroup(payload) {
        return this.request("/groups", {
            method: "POST",
            body: JSON.stringify(payload)
        });
    }
    listGroups() {
        return this.request("/groups", {
            method: "GET"
        });
    }
    getGroup(groupId) {
        return this.request(`/groups/${encodeURIComponent(groupId)}`, {
            method: "GET"
        });
    }
    commitGroupEpoch(groupId, payload) {
        return this.request(`/groups/${encodeURIComponent(groupId)}/commits`, {
            method: "POST",
            body: JSON.stringify(payload)
        });
    }
    getGroupEpochs(groupId, afterEpoch = -1) {
        const qs = new URLSearchParams({ afterEpoch: String(afterEpoch) });
        return this.request(`/groups/${encodeURIComponent(groupId)}/epochs?${qs.toString()}`, { method: "GET" });
    }
    listGroupWelcomes() {
        return this.request("/groups/welcomes", {
            method: "GET"
        });
    }
    sendGroupMessage(groupId, payload) {
        return this.request(`/groups/${encodeURIComponent(groupId)}/messages`, {
            method: "POST",
            body: JSON.stringify(payload)
        });
    }
    listGroupMessages(groupId, query = {}) {
        const qs = new URLSearchParams();
        if (query.cursor !== undefined)
            qs.set("cursor", String(query.cursor));
        if (query.afterSeq !== undefined)
            qs.set("afterSeq", String(query.afterSeq));
        if (query.limit !== undefined)
            qs.set("limit", String(query.limit));
        const suffix = qs.toString() ? `?${qs.toString()}` : "";
        return this.request(`/groups/${encodeURIComponent(groupId)}/messages${suffix}`, { method: "GET" });
    }
    listGroupEvents(groupId, afterEpoch = -1) {
        const qs = new URLSearchParams({ afterEpoch: String(afterEpoch) });
        return this.request(`/groups/${encodeURIComponent(groupId)}/events?${qs.toString()}`, { method: "GET" });
    }
    requestMediaUploadUrl(payload) {
        return this.request("/media/upload-url", {
            method: "POST",
            body: JSON.stringify(payload)
        });
    }
    completeMediaUpload(payload) {
        return this.request("/media/complete", {
            method: "POST",
            body: JSON.stringify(payload)
        });
    }
    getMedia(attachmentId) {
        return this.request(`/media/${encodeURIComponent(attachmentId)}`, { method: "GET" });
    }
    getMediaDownloadUrl(attachmentId) {
        return this.request(`/media/${encodeURIComponent(attachmentId)}/download-url`, { method: "GET" });
    }
    deleteMedia(attachmentId) {
        return this.request(`/media/${encodeURIComponent(attachmentId)}`, {
            method: "DELETE"
        });
    }
    requestVoiceUploadUrl(payload) {
        return this.request("/voice/upload-url", {
            method: "POST",
            body: JSON.stringify(payload)
        });
    }
    completeVoiceUpload(payload) {
        return this.request("/voice/complete", {
            method: "POST",
            body: JSON.stringify(payload)
        });
    }
    getTurnCredentials(options = {}) {
        const qs = options.forceRelay ? "?forceRelay=true" : "";
        return this.request(`/calls/turn-credentials${qs}`, {
            method: "GET"
        });
    }
    createCall(payload) {
        return this.request("/calls", {
            method: "POST",
            body: JSON.stringify(payload)
        });
    }
    answerCall(callId, payload = {}) {
        return this.request(`/calls/${encodeURIComponent(callId)}/answer`, {
            method: "PATCH",
            body: JSON.stringify(payload)
        });
    }
    endCall(callId, payload = { reason: "hangup" }) {
        return this.request(`/calls/${encodeURIComponent(callId)}/end`, {
            method: "PATCH",
            body: JSON.stringify(payload)
        });
    }
    getCall(callId) {
        return this.request(`/calls/${encodeURIComponent(callId)}`, {
            method: "GET"
        });
    }
    getCallHistory(query = {}) {
        const qs = new URLSearchParams();
        if (query.cursor !== undefined)
            qs.set("cursor", query.cursor);
        if (query.limit !== undefined)
            qs.set("limit", String(query.limit));
        const suffix = qs.toString() ? `?${qs.toString()}` : "";
        return this.request(`/calls/history${suffix}`, {
            method: "GET"
        });
    }
    getPrivacySettings() {
        return this.request("/privacy/settings", { method: "GET" });
    }
    updatePrivacySettings(payload) {
        return this.request("/privacy/settings", {
            method: "PATCH",
            body: JSON.stringify(payload)
        });
    }
    listBlockedUsers() {
        return this.request("/users/me/blocked", { method: "GET" });
    }
    blockUser(userId, payload = {}) {
        return this.request(`/users/${encodeURIComponent(userId)}/block`, {
            method: "POST",
            body: JSON.stringify(payload)
        });
    }
    unblockUser(userId) {
        return this.request(`/users/${encodeURIComponent(userId)}/block`, { method: "DELETE" });
    }
    reportUser(userId, payload) {
        return this.request(`/users/${encodeURIComponent(userId)}/report`, {
            method: "POST",
            body: JSON.stringify(payload)
        });
    }
    getSecurityDashboard() {
        return this.request("/security/dashboard", { method: "GET" });
    }
    listLinkedDevicesSecurity() {
        return this.request("/security/devices", {
            method: "GET"
        });
    }
    revokeLinkedDeviceSecurity(deviceId) {
        return this.request(`/security/devices/${encodeURIComponent(deviceId)}`, { method: "DELETE" });
    }
    listSecurityEvents(query = {}) {
        const qs = new URLSearchParams();
        if (query.cursor !== undefined)
            qs.set("cursor", query.cursor);
        if (query.limit !== undefined)
            qs.set("limit", String(query.limit));
        const suffix = qs.toString() ? `?${qs.toString()}` : "";
        return this.request(`/security/events${suffix}`, { method: "GET" });
    }
    exportAccount(payload = {}) {
        return this.request("/account/export", {
            method: "POST",
            body: JSON.stringify(payload)
        });
    }
    deleteAccount(payload) {
        return this.request("/account/delete", {
            method: "POST",
            body: JSON.stringify(payload)
        });
    }
}
//# sourceMappingURL=index.js.map