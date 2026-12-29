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
