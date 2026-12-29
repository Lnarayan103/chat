// Runs once on fresh MongoDB initialization to create the narayan_chat database and baseline indexes.
const appDb = db.getSiblingDB("narayan_chat");

appDb.createCollection("users");
appDb.users.createIndex({ username: 1 }, { unique: true });
appDb.users.createIndex({ email: 1 }, { unique: true, partialFilterExpression: { email: { $type: "string" } } });

appDb.createCollection("devices");
appDb.devices.createIndex({ userId: 1, deviceId: 1 }, { unique: true });
appDb.devices.createIndex({ userId: 1, revoked: 1 });

appDb.createCollection("sessions");
appDb.sessions.createIndex({ refreshTokenHash: 1 }, { unique: true });
appDb.sessions.createIndex({ userId: 1, deviceDocId: 1 });
appDb.sessions.createIndex({ familyId: 1 });
appDb.sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });

appDb.createCollection("conversations");
appDb.conversations.createIndex({ participants: 1, lastMessageAt: -1 });
appDb.conversations.createIndex(
  { participantKey: 1 },
  { unique: true, partialFilterExpression: { type: "private", participantKey: { $type: "string" } } }
);

appDb.createCollection("conversationMembers");
appDb.conversationMembers.createIndex({ conversationId: 1, userId: 1 }, { unique: true });
appDb.conversationMembers.createIndex({ userId: 1, conversationId: 1 });

appDb.createCollection("messages");
appDb.messages.createIndex({ senderId: 1, senderDeviceId: 1, clientMessageId: 1 }, { unique: true });
appDb.messages.createIndex({ conversationId: 1, seq: -1 }, { unique: true });
appDb.messages.createIndex({ conversationId: 1, createdAt: -1 });
appDb.messages.createIndex(
  { expiresAt: 1 },
  { expireAfterSeconds: 0, partialFilterExpression: { expiresAt: { $type: "date" } } }
);

appDb.createCollection("messageReceipts");
appDb.messageReceipts.createIndex(
  { messageId: 1, recipientUserId: 1, recipientDeviceId: 1 },
  { unique: true }
);
appDb.messageReceipts.createIndex({ conversationId: 1, recipientUserId: 1, status: 1 });

appDb.createCollection("identityKeys");
appDb.identityKeys.createIndex({ userId: 1, deviceDocId: 1 }, { unique: true });
appDb.identityKeys.createIndex({ userId: 1, deviceId: 1 }, { unique: true });
appDb.identityKeys.createIndex({ userId: 1, signalDeviceId: 1 }, { unique: true });
appDb.identityKeys.createIndex({ userId: 1, revoked: 1 });

appDb.createCollection("preKeys");
appDb.preKeys.createIndex({ userId: 1, deviceId: 1, kind: 1, keyId: 1 }, { unique: true });
appDb.preKeys.createIndex({ userId: 1, deviceId: 1, kind: 1, consumed: 1, keyId: 1 });

appDb.createCollection("groups");
appDb.groups.createIndex({ mlsGroupId: 1 }, { unique: true });
appDb.groups.createIndex({ createdBy: 1 });

appDb.createCollection("group_members");
appDb.group_members.createIndex({ groupId: 1, userId: 1 }, { unique: true });
appDb.group_members.createIndex({ userId: 1, status: 1 });

appDb.createCollection("group_devices");
appDb.group_devices.createIndex({ groupId: 1, userId: 1, deviceId: 1 }, { unique: true });
appDb.group_devices.createIndex({ groupId: 1, status: 1 });
appDb.group_devices.createIndex({ userId: 1, deviceId: 1, status: 1 });

appDb.createCollection("group_key_packages");
appDb.group_key_packages.createIndex({ userId: 1, deviceId: 1, consumed: 1, createdAt: 1 });

appDb.createCollection("group_epochs");
appDb.group_epochs.createIndex({ groupId: 1, epoch: 1 }, { unique: true });

appDb.createCollection("group_welcomes");
appDb.group_welcomes.createIndex({ recipientUserId: 1, recipientDeviceId: 1, createdAt: 1 });
appDb.group_welcomes.createIndex({ groupId: 1, epoch: 1 });

appDb.createCollection("group_messages");
appDb.group_messages.createIndex(
  { groupId: 1, senderId: 1, senderDeviceId: 1, clientMessageId: 1 },
  { unique: true }
);
appDb.group_messages.createIndex({ groupId: 1, seq: -1 }, { unique: true });
appDb.group_messages.createIndex({ groupId: 1, epoch: 1, seq: 1 });

appDb.createCollection("group_events");
appDb.group_events.createIndex({ groupId: 1, epoch: 1, createdAt: 1 });

appDb.createCollection("attachments");
appDb.attachments.createIndex({ storageKey: 1 }, { unique: true });
appDb.attachments.createIndex({ ownerId: 1, clientUploadId: 1 }, { unique: true });
appDb.attachments.createIndex({ conversationId: 1, status: 1 });
appDb.attachments.createIndex({ groupId: 1, status: 1 });

appDb.createCollection("calls");
appDb.calls.createIndex({ callerId: 1, callerDeviceId: 1, clientCallId: 1 }, { unique: true });
appDb.calls.createIndex({ conversationId: 1, startedAt: -1 });
appDb.calls.createIndex({ callerId: 1, startedAt: -1 });
appDb.calls.createIndex({ calleeId: 1, startedAt: -1 });
appDb.calls.createIndex({ status: 1, ringExpiresAt: 1 });
appDb.calls.createIndex({ status: 1, callerId: 1, calleeId: 1 });

appDb.createCollection("privacy_settings");
appDb.privacy_settings.createIndex({ userId: 1 }, { unique: true });

appDb.createCollection("blocked_users");
appDb.blocked_users.createIndex({ blockerId: 1, blockedId: 1 }, { unique: true });
appDb.blocked_users.createIndex({ blockedId: 1 });

appDb.createCollection("user_reports");
appDb.user_reports.createIndex({ reporterId: 1, reportedUserId: 1, createdAt: -1 });
appDb.user_reports.createIndex({ status: 1, createdAt: -1 });

appDb.createCollection("device_security_events");
appDb.device_security_events.createIndex({ userId: 1, createdAt: -1 });
appDb.device_security_events.createIndex({ createdAt: 1 }, { expireAfterSeconds: 180 * 24 * 60 * 60 });

appDb.createCollection("privacy_audit_logs");
appDb.privacy_audit_logs.createIndex({ userId: 1, createdAt: -1 });
appDb.privacy_audit_logs.createIndex({ createdAt: 1 }, { expireAfterSeconds: 365 * 24 * 60 * 60 });

appDb.createCollection("account_deletion_requests");
appDb.account_deletion_requests.createIndex({ userId: 1, requestedAt: -1 });
appDb.account_deletion_requests.createIndex({ status: 1, purgeAfter: 1 });
