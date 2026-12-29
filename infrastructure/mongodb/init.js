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
