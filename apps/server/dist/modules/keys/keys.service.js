import mongoose from "mongoose";
import { computeIdentityCommitmentHex, verifySignedEcPreKey, verifySignedKemPreKey } from "@narayan-chat/crypto";
import { AppError } from "../../utils/errors.js";
import { assertValidObjectId } from "../conversations/conversations.service.js";
import { DeviceModel } from "../devices/device.model.js";
import { UserModel } from "../users/user.model.js";
import { IdentityKeyModel } from "./identityKey.model.js";
import { PreKeyModel } from "./preKey.model.js";
const PREKEY_LOW_THRESHOLD = 5;
async function getPreKeyCounts(userId, deviceId) {
    const [ecCount, kemCount] = await Promise.all([
        PreKeyModel.countDocuments({ userId, deviceId, kind: "ec", consumed: false }),
        PreKeyModel.countDocuments({ userId, deviceId, kind: "kem", consumed: false })
    ]);
    return { ecCount, kemCount };
}
async function toDeviceKeySummary(doc, deviceName, lastSeen, deviceRevoked) {
    const { ecCount, kemCount } = await getPreKeyCounts(doc.userId.toString(), doc.deviceId);
    return {
        userId: doc.userId.toString(),
        deviceId: doc.deviceId,
        deviceName,
        signalDeviceId: doc.signalDeviceId,
        registrationId: doc.registrationId,
        identity: {
            version: 1,
            x25519PublicKey: doc.identity.x25519PublicKey,
            ed25519PublicKey: doc.identity.ed25519PublicKey
        },
        identityCommitment: doc.identityCommitment,
        ecSignedPreKey: {
            keyId: doc.ecSignedPreKey.keyId,
            publicKey: doc.ecSignedPreKey.publicKey,
            signature: doc.ecSignedPreKey.signature
        },
        kemLastResortPreKey: {
            keyId: doc.kemLastResortPreKey.keyId,
            publicKey: doc.kemLastResortPreKey.publicKey,
            signature: doc.kemLastResortPreKey.signature
        },
        ecOneTimePreKeysRemaining: ecCount,
        kemOneTimePreKeysRemaining: kemCount,
        revoked: doc.revoked || deviceRevoked,
        lastSeen: lastSeen.toISOString(),
        rotatedAt: doc.rotatedAt ? doc.rotatedAt.toISOString() : null
    };
}
async function upsertOneTimePreKeys(userId, deviceDocId, deviceId, input) {
    const userObjectId = new mongoose.Types.ObjectId(userId);
    const deviceObjectId = new mongoose.Types.ObjectId(deviceDocId);
    const ops = [
        ...input.ecOneTimePreKeys.map((pk) => ({
            updateOne: {
                filter: { userId: userObjectId, deviceId, kind: "ec", keyId: pk.keyId },
                update: {
                    $setOnInsert: {
                        userId: userObjectId,
                        deviceDocId: deviceObjectId,
                        deviceId,
                        kind: "ec",
                        keyId: pk.keyId,
                        publicKey: pk.publicKey,
                        signature: null,
                        consumed: false,
                        consumedAt: null,
                        consumedByUserId: null,
                        consumedByDeviceId: null
                    }
                },
                upsert: true
            }
        })),
        ...input.kemOneTimePreKeys.map((pk) => ({
            updateOne: {
                filter: { userId: userObjectId, deviceId, kind: "kem", keyId: pk.keyId },
                update: {
                    $setOnInsert: {
                        userId: userObjectId,
                        deviceDocId: deviceObjectId,
                        deviceId,
                        kind: "kem",
                        keyId: pk.keyId,
                        publicKey: pk.publicKey,
                        signature: pk.signature,
                        consumed: false,
                        consumedAt: null,
                        consumedByUserId: null,
                        consumedByDeviceId: null
                    }
                },
                upsert: true
            }
        }))
    ];
    if (ops.length > 0) {
        await PreKeyModel.bulkWrite(ops, { ordered: false });
    }
}
export async function registerDeviceKeyBundle(userId, deviceDocId, deviceId, input) {
    const device = await DeviceModel.findOne({ _id: deviceDocId, userId });
    if (!device || device.revoked) {
        throw new AppError(403, "DEVICE_REVOKED", "Revoked or unknown device cannot register keys");
    }
    // Cryptographically verify all signed public prekeys before accepting the bundle
    const ecSigValid = await verifySignedEcPreKey(input.identity, input.ecSignedPreKey);
    if (!ecSigValid) {
        throw new AppError(400, "INVALID_KEY_SIGNATURE", "Invalid EC signed prekey signature");
    }
    const kemLrValid = await verifySignedKemPreKey(input.identity, input.kemLastResortPreKey);
    if (!kemLrValid) {
        throw new AppError(400, "INVALID_KEY_SIGNATURE", "Invalid ML-KEM-1024 last-resort prekey signature");
    }
    for (const kemOtp of input.kemOneTimePreKeys) {
        const ok = await verifySignedKemPreKey(input.identity, kemOtp);
        if (!ok) {
            throw new AppError(400, "INVALID_KEY_SIGNATURE", `Invalid ML-KEM-1024 one-time prekey signature (keyId ${kemOtp.keyId})`);
        }
    }
    const identityCommitment = computeIdentityCommitmentHex(input.identity);
    const signalIdConflict = await IdentityKeyModel.findOne({
        userId,
        signalDeviceId: input.signalDeviceId,
        deviceDocId: { $ne: device._id }
    })
        .select("_id")
        .lean();
    if (signalIdConflict) {
        throw new AppError(409, "SIGNAL_DEVICE_ID_IN_USE", "signalDeviceId is already assigned to another device on this account");
    }
    let record = await IdentityKeyModel.findOne({ userId, deviceDocId: device._id });
    const now = new Date();
    if (record) {
        if (record.revoked) {
            throw new AppError(403, "DEVICE_REVOKED", "Revoked device cannot re-register keys");
        }
        // Refuse silently overwriting an existing device identity tuple
        if (record.identityCommitment !== identityCommitment) {
            throw new AppError(409, "IDENTITY_KEY_MISMATCH", "Device already has a different identity key registered");
        }
        record.registrationId = input.registrationId;
        record.ecSignedPreKey = { ...input.ecSignedPreKey, uploadedAt: now };
        record.kemLastResortPreKey = { ...input.kemLastResortPreKey, uploadedAt: now };
        await record.save();
    }
    else {
        record = await IdentityKeyModel.create({
            userId,
            deviceDocId: device._id,
            deviceId,
            signalDeviceId: input.signalDeviceId,
            registrationId: input.registrationId,
            identity: input.identity,
            identityCommitment,
            ecSignedPreKey: { ...input.ecSignedPreKey, uploadedAt: now },
            kemLastResortPreKey: { ...input.kemLastResortPreKey, uploadedAt: now },
            revoked: false
        });
    }
    await upsertOneTimePreKeys(userId, device._id.toString(), deviceId, {
        ecOneTimePreKeys: input.ecOneTimePreKeys,
        kemOneTimePreKeys: input.kemOneTimePreKeys
    });
    device.identityPublicKey = identityCommitment;
    device.registrationId = input.registrationId;
    device.lastSeen = now;
    await device.save();
    return await toDeviceKeySummary(record, device.deviceName, device.lastSeen, device.revoked);
}
export async function listOwnKeyDevices(userId) {
    const [devices, keys] = await Promise.all([
        DeviceModel.find({ userId }),
        IdentityKeyModel.find({ userId }).sort({ signalDeviceId: 1 })
    ]);
    const deviceMap = new Map(devices.map((d) => [d._id.toString(), d]));
    const summaries = [];
    for (const keyDoc of keys) {
        const device = deviceMap.get(keyDoc.deviceDocId.toString());
        if (!device)
            continue;
        summaries.push(await toDeviceKeySummary(keyDoc, device.deviceName, device.lastSeen, device.revoked));
    }
    return summaries;
}
export async function getActiveUserKeys(userId) {
    assertValidObjectId(userId, "userId");
    const user = await UserModel.findOne({ _id: userId, status: "active" }).select("_id").lean();
    if (!user) {
        throw new AppError(404, "USER_NOT_FOUND", "User not found");
    }
    const [devices, keys] = await Promise.all([
        DeviceModel.find({ userId, revoked: false }),
        IdentityKeyModel.find({ userId, revoked: false }).sort({ signalDeviceId: 1 })
    ]);
    const deviceMap = new Map(devices.map((d) => [d._id.toString(), d]));
    const summaries = [];
    for (const keyDoc of keys) {
        const device = deviceMap.get(keyDoc.deviceDocId.toString());
        if (!device || device.revoked)
            continue;
        summaries.push(await toDeviceKeySummary(keyDoc, device.deviceName, device.lastSeen, false));
    }
    return summaries;
}
export async function getActiveDeviceKey(userId, deviceId) {
    assertValidObjectId(userId, "userId");
    const device = await DeviceModel.findOne({ userId, deviceId });
    if (!device) {
        throw new AppError(404, "DEVICE_NOT_FOUND", "Device not found");
    }
    if (device.revoked) {
        throw new AppError(403, "DEVICE_REVOKED", "Device has been revoked");
    }
    const keyDoc = await IdentityKeyModel.findOne({ userId, deviceDocId: device._id });
    if (!keyDoc || keyDoc.revoked) {
        throw new AppError(404, "KEY_BUNDLE_NOT_FOUND", "No active key bundle registered for device");
    }
    return await toDeviceKeySummary(keyDoc, device.deviceName, device.lastSeen, false);
}
export async function uploadDeviceOneTimePreKeys(userId, deviceDocId, deviceId, input) {
    const keyDoc = await IdentityKeyModel.findOne({ userId, deviceDocId, revoked: false });
    if (!keyDoc) {
        throw new AppError(404, "KEY_BUNDLE_NOT_FOUND", "Register device identity keys before uploading prekeys");
    }
    const identity = {
        version: 1,
        x25519PublicKey: keyDoc.identity.x25519PublicKey,
        ed25519PublicKey: keyDoc.identity.ed25519PublicKey
    };
    for (const kemOtp of input.kemOneTimePreKeys) {
        const ok = await verifySignedKemPreKey(identity, kemOtp);
        if (!ok) {
            throw new AppError(400, "INVALID_KEY_SIGNATURE", `Invalid ML-KEM-1024 one-time prekey signature (keyId ${kemOtp.keyId})`);
        }
    }
    await upsertOneTimePreKeys(userId, deviceDocId, deviceId, input);
    const { ecCount, kemCount } = await getPreKeyCounts(userId, deviceId);
    return {
        deviceId,
        ecOneTimePreKeysRemaining: ecCount,
        kemOneTimePreKeysRemaining: kemCount,
        needsReplenishment: ecCount < PREKEY_LOW_THRESHOLD || kemCount < PREKEY_LOW_THRESHOLD
    };
}
/**
 * Atomically claims one EC one-time prekey and one KEM one-time prekey (if available)
 * per target active device. Concurrent claims are guaranteed never to receive the same
 * one-time prekey due to MongoDB single-document findOneAndUpdate atomicity.
 */
export async function claimPreKeyBundles(claimerUserId, claimerDeviceId, input) {
    assertValidObjectId(input.userId, "userId");
    const user = await UserModel.findOne({ _id: input.userId, status: "active" })
        .select("_id")
        .lean();
    if (!user) {
        throw new AppError(404, "USER_NOT_FOUND", "User not found");
    }
    let targetDevices;
    if (input.deviceId) {
        const single = await DeviceModel.findOne({ userId: input.userId, deviceId: input.deviceId });
        if (!single) {
            throw new AppError(404, "DEVICE_NOT_FOUND", "Device not found");
        }
        if (single.revoked) {
            throw new AppError(403, "DEVICE_REVOKED", "Target device has been revoked");
        }
        targetDevices = [single];
    }
    else {
        targetDevices = await DeviceModel.find({ userId: input.userId, revoked: false });
    }
    const bundles = [];
    const now = new Date();
    for (const device of targetDevices) {
        const keyDoc = await IdentityKeyModel.findOne({
            userId: input.userId,
            deviceDocId: device._id,
            revoked: false
        });
        if (!keyDoc) {
            if (input.deviceId) {
                throw new AppError(404, "KEY_BUNDLE_NOT_FOUND", "No active key bundle registered for device");
            }
            continue;
        }
        const [claimedEc, claimedKem] = await Promise.all([
            PreKeyModel.findOneAndUpdate({
                userId: input.userId,
                deviceId: device.deviceId,
                kind: "ec",
                consumed: false
            }, {
                $set: {
                    consumed: true,
                    consumedAt: now,
                    consumedByUserId: claimerUserId,
                    consumedByDeviceId: claimerDeviceId
                }
            }, {
                sort: { keyId: 1 },
                new: true
            }),
            PreKeyModel.findOneAndUpdate({
                userId: input.userId,
                deviceId: device.deviceId,
                kind: "kem",
                consumed: false
            }, {
                $set: {
                    consumed: true,
                    consumedAt: now,
                    consumedByUserId: claimerUserId,
                    consumedByDeviceId: claimerDeviceId
                }
            }, {
                sort: { keyId: 1 },
                new: true
            })
        ]);
        bundles.push({
            userId: input.userId,
            deviceId: device.deviceId,
            signalDeviceId: keyDoc.signalDeviceId,
            registrationId: keyDoc.registrationId,
            identity: {
                version: 1,
                x25519PublicKey: keyDoc.identity.x25519PublicKey,
                ed25519PublicKey: keyDoc.identity.ed25519PublicKey
            },
            ecSignedPreKey: {
                keyId: keyDoc.ecSignedPreKey.keyId,
                publicKey: keyDoc.ecSignedPreKey.publicKey,
                signature: keyDoc.ecSignedPreKey.signature
            },
            ecOneTimePreKey: claimedEc
                ? {
                    keyId: claimedEc.keyId,
                    publicKey: claimedEc.publicKey
                }
                : null,
            kemLastResortPreKey: {
                keyId: keyDoc.kemLastResortPreKey.keyId,
                publicKey: keyDoc.kemLastResortPreKey.publicKey,
                signature: keyDoc.kemLastResortPreKey.signature
            },
            kemOneTimePreKey: claimedKem && claimedKem.signature
                ? {
                    keyId: claimedKem.keyId,
                    publicKey: claimedKem.publicKey,
                    signature: claimedKem.signature
                }
                : null
        });
    }
    return bundles;
}
export async function rotateDeviceSignedPreKeys(userId, deviceDocId, input) {
    const [device, keyDoc] = await Promise.all([
        DeviceModel.findOne({ _id: deviceDocId, userId, revoked: false }),
        IdentityKeyModel.findOne({ userId, deviceDocId, revoked: false })
    ]);
    if (!device || !keyDoc) {
        throw new AppError(404, "KEY_BUNDLE_NOT_FOUND", "Active device key bundle not found");
    }
    const identity = {
        version: 1,
        x25519PublicKey: keyDoc.identity.x25519PublicKey,
        ed25519PublicKey: keyDoc.identity.ed25519PublicKey
    };
    const now = new Date();
    if (input.ecSignedPreKey) {
        const valid = await verifySignedEcPreKey(identity, input.ecSignedPreKey);
        if (!valid) {
            throw new AppError(400, "INVALID_KEY_SIGNATURE", "Invalid EC signed prekey signature");
        }
        keyDoc.previousEcSignedPreKeys.push(keyDoc.ecSignedPreKey);
        if (keyDoc.previousEcSignedPreKeys.length > 5) {
            keyDoc.previousEcSignedPreKeys = keyDoc.previousEcSignedPreKeys.slice(-5);
        }
        keyDoc.ecSignedPreKey = { ...input.ecSignedPreKey, uploadedAt: now };
    }
    if (input.kemLastResortPreKey) {
        const valid = await verifySignedKemPreKey(identity, input.kemLastResortPreKey);
        if (!valid) {
            throw new AppError(400, "INVALID_KEY_SIGNATURE", "Invalid ML-KEM-1024 last-resort prekey signature");
        }
        keyDoc.previousKemLastResortPreKeys.push(keyDoc.kemLastResortPreKey);
        if (keyDoc.previousKemLastResortPreKeys.length > 5) {
            keyDoc.previousKemLastResortPreKeys = keyDoc.previousKemLastResortPreKeys.slice(-5);
        }
        keyDoc.kemLastResortPreKey = { ...input.kemLastResortPreKey, uploadedAt: now };
    }
    keyDoc.rotatedAt = now;
    await keyDoc.save();
    return await toDeviceKeySummary(keyDoc, device.deviceName, device.lastSeen, device.revoked);
}
export async function revokeDeviceKeys(userId, deviceDocId, deviceId) {
    await Promise.all([
        IdentityKeyModel.updateOne({ userId, deviceDocId }, { $set: { revoked: true } }),
        PreKeyModel.deleteMany({ userId, deviceId, consumed: false })
    ]);
}
//# sourceMappingURL=keys.service.js.map