import * as SQLite from "expo-sqlite";
import * as SecureStore from "expo-secure-store";
import {
  PERSISTENT_STORE_SCHEMA_VERSION,
  StoreCorruptionError,
  type EncryptedBlobVault
} from "@narayan-chat/crypto";
import { generateRandomKey32, hexToKeyBytes, keyBytesToHex } from "./hermesPolyfill";

const SECURE_KEY_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY
};

export interface KeystoreCapabilityReport {
  storageBackend: "expo-secure-store-android-keystore";
  hardwareBackedGuaranteed: boolean;
  note: string;
}

export function getAndroidKeystoreCapabilityReport(): KeystoreCapabilityReport {
  return {
    storageBackend: "expo-secure-store-android-keystore",
    // Honest disclosure: expo-secure-store uses Android Keystore, which may be software-backed
    // on emulators or older/budget devices lacking TEE/StrongBox hardware support.
    hardwareBackedGuaranteed: false,
    note:
      "Master keys are stored via expo-secure-store (Android Keystore). Hardware-backed TEE/StrongBox is NOT guaranteed on all Android devices and must be verified per target device class."
  };
}

function sanitizeDbName(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 64);
}

/**
 * SQLCipher-encrypted SQLite vault for Android persistent MLS state, private KeyPackages,
 * and bounded local plaintext cache.
 *
 * Security invariants:
 * - Verifies `PRAGMA cipher_version` is present before touching any table (fails closed
 *   in Expo Go or builds compiled without `useSQLCipher: true`).
 * - Applies a random 256-bit raw key (`PRAGMA key = "x'<64 hex>'"`) stored exclusively in
 *   Android Keystore via `expo-secure-store`.
 * - Enforces `locking_mode = EXCLUSIVE`, `journal_mode = WAL`, `synchronous = FULL`.
 * - Never falls back to unencrypted SQLite.
 */
export class AndroidSqlCipherVault implements EncryptedBlobVault {
  public readonly kind = "android-sqlcipher" as const;
  private readonly dbName: string;
  private readonly keySlot: string;
  private db: SQLite.SQLiteDatabase | null = null;
  private cipherVersion: string | null = null;
  private cipherProvider: string | null = null;

  constructor(params: { namespace: string }) {
    const safe = sanitizeDbName(params.namespace);
    this.dbName = `narayan_vault_${safe}.db`;
    this.keySlot = `narayan_vault_key_${safe}`;
  }

  getCipherVersion(): string | null {
    return this.cipherVersion;
  }

  getCipherProvider(): string | null {
    return this.cipherProvider;
  }

  async open(): Promise<{
    cipherVersion: string;
    cipherProvider: string;
    migratedFrom: number;
    currentSchema: number;
  }> {
    if (this.db && this.cipherVersion && this.cipherProvider) {
      return {
        cipherVersion: this.cipherVersion,
        cipherProvider: this.cipherProvider,
        migratedFrom: PERSISTENT_STORE_SCHEMA_VERSION,
        currentSchema: PERSISTENT_STORE_SCHEMA_VERSION
      };
    }

    // 1. Fail closed immediately if this binary was built without SQLCipher codec
    //    (mirrors @open-e2ee/signal-protocol-sdk expo/driver.js: check cipher_provider first)
    const probeDb = await SQLite.openDatabaseAsync(":memory:", { useNewConnection: true });
    let cipherVersion: string | null = null;
    let cipherProvider: string | null = null;
    try {
      const providerRow = await probeDb.getFirstAsync<{ cipher_provider?: string }>(
        "PRAGMA cipher_provider"
      );
      if (typeof providerRow?.cipher_provider === "string" && providerRow.cipher_provider.length > 0) {
        cipherProvider = providerRow.cipher_provider;
        const versionRow = await probeDb.getFirstAsync<{ cipher_version?: string }>(
          "PRAGMA cipher_version"
        );
        if (typeof versionRow?.cipher_version === "string" && versionRow.cipher_version.length > 0) {
          cipherVersion = versionRow.cipher_version;
        }
      }
    } finally {
      await probeDb.closeAsync();
    }

    if (!cipherProvider || !cipherVersion) {
      throw new StoreCorruptionError(
        "SQLCIPHER_UNAVAILABLE",
        "expo-sqlite build has no SQLCipher codec. Build with expo-dev-client / EAS / `expo run:android` with `useSQLCipher: true` (Expo Go is NOT supported for encrypted storage)."
      );
    }

    // 2. Load or create random 256-bit master key in Android Keystore (expo-secure-store)
    let keyHex = await SecureStore.getItemAsync(this.keySlot, SECURE_KEY_OPTIONS);
    if (!keyHex) {
      const rawKey = await generateRandomKey32();
      keyHex = keyBytesToHex(rawKey);
      rawKey.fill(0);
      await SecureStore.setItemAsync(this.keySlot, keyHex, SECURE_KEY_OPTIONS);
    }
    const keyBytes = hexToKeyBytes(keyHex);
    const verifiedHex = keyBytesToHex(keyBytes);
    keyBytes.fill(0);

    // 3. Open encrypted SQLCipher database on a dedicated exclusive connection
    const database = await SQLite.openDatabaseAsync(this.dbName, { useNewConnection: true });
    try {
      await database.execAsync(`PRAGMA key = "x'${verifiedHex}'"`);
      await database.execAsync("PRAGMA locking_mode = EXCLUSIVE");
      // Forces decryption of page 1 — throws immediately if key is wrong or DB is corrupted
      await database.getFirstAsync("SELECT count(*) AS cnt FROM sqlite_master");

      const journal = await database.getFirstAsync<{ journal_mode?: string }>(
        "PRAGMA journal_mode = WAL"
      );
      if (journal?.journal_mode?.toLowerCase() !== "wal") {
        throw new StoreCorruptionError(
          "SQLCIPHER_WAL_FAILED",
          `Expected WAL journal mode, got ${String(journal?.journal_mode)}`
        );
      }
      await database.execAsync("PRAGMA synchronous = FULL");

      // 4. Schema setup & version tracking
      await database.execAsync(`
        CREATE TABLE IF NOT EXISTS vault_meta (
          k TEXT PRIMARY KEY NOT NULL,
          v TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS vault_entries (
          k TEXT PRIMARY KEY NOT NULL,
          val BLOB NOT NULL,
          updated_at INTEGER NOT NULL
        );
      `);

      const versionRow = await database.getFirstAsync<{ v?: string }>(
        "SELECT v FROM vault_meta WHERE k = 'schema_version'"
      );
      const migratedFrom = versionRow?.v ? Number(versionRow.v) : 0;
      if (migratedFrom > PERSISTENT_STORE_SCHEMA_VERSION) {
        throw new StoreCorruptionError(
          "SCHEMA_TOO_NEW",
          `Vault schema ${migratedFrom} is newer than supported version ${PERSISTENT_STORE_SCHEMA_VERSION}`
        );
      }
      if (migratedFrom !== PERSISTENT_STORE_SCHEMA_VERSION) {
        await database.runAsync(
          "INSERT INTO vault_meta (k, v) VALUES ('schema_version', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v",
          [String(PERSISTENT_STORE_SCHEMA_VERSION)]
        );
      }

      this.db = database;
      this.cipherVersion = cipherVersion;
      this.cipherProvider = cipherProvider;
      return {
        cipherVersion,
        cipherProvider,
        migratedFrom,
        currentSchema: PERSISTENT_STORE_SCHEMA_VERSION
      };
    } catch (err) {
      await database.closeAsync();
      if (err instanceof StoreCorruptionError) throw err;
      throw new StoreCorruptionError(
        "SQLCIPHER_OPEN_FAILED",
        `Failed to open SQLCipher vault (corrupted file or lost key): ${
          err instanceof Error ? err.message : String(err)
        }`
      );
    }
  }

  /**
   * Rotates the SQLCipher database encryption key via `PRAGMA rekey`, then updates
   * the Keystore entry. Throws if SQLCipher is unavailable or DB is closed.
   */
  async rotateDatabaseKey(): Promise<void> {
    if (!this.db) throw new Error("SQLCipher vault is not open");
    const newKey = await generateRandomKey32();
    const newHex = keyBytesToHex(newKey);
    newKey.fill(0);
    await this.db.execAsync(`PRAGMA rekey = "x'${newHex}'"`);
    await SecureStore.setItemAsync(this.keySlot, newHex, SECURE_KEY_OPTIONS);
  }

  private requireDb(): SQLite.SQLiteDatabase {
    if (!this.db) {
      throw new Error("AndroidSqlCipherVault must be opened before use");
    }
    return this.db;
  }

  async getBytes(key: string): Promise<Uint8Array | null> {
    const db = this.requireDb();
    const row = await db.getFirstAsync<{ val: Uint8Array | null }>(
      "SELECT val FROM vault_entries WHERE k = ?",
      [key]
    );
    if (!row || !row.val) return null;
    return new Uint8Array(row.val);
  }

  async setBytes(key: string, value: Uint8Array): Promise<void> {
    const db = this.requireDb();
    await db.runAsync(
      `INSERT INTO vault_entries (k, val, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(k) DO UPDATE SET val = excluded.val, updated_at = excluded.updated_at`,
      [key, value, Date.now()]
    );
  }

  async delete(key: string): Promise<void> {
    const db = this.requireDb();
    await db.runAsync("DELETE FROM vault_entries WHERE k = ?", [key]);
  }

  async keys(): Promise<string[]> {
    const db = this.requireDb();
    const rows = await db.getAllAsync<{ k: string }>("SELECT k FROM vault_entries ORDER BY k ASC");
    return rows.map((r) => r.k);
  }

  async clear(): Promise<void> {
    const db = this.requireDb();
    await db.execAsync("DELETE FROM vault_entries");
  }

  async close(): Promise<void> {
    if (this.db) {
      await this.db.closeAsync();
      this.db = null;
    }
  }

  async destroyAndReset(): Promise<void> {
    await this.close();
    await SQLite.deleteDatabaseAsync(this.dbName).catch(() => undefined);
    await SecureStore.deleteItemAsync(this.keySlot, SECURE_KEY_OPTIONS).catch(() => undefined);
  }
}
