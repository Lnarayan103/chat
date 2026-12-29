import fs from "node:fs/promises";
import path from "node:path";
import { env } from "../../config/env.js";
import { deleteStoredObject } from "../media/minio.service.js";
import { MediaCleanupOutboxModel } from "./cleanup.models.js";
import { AccountDeletionRequestModel } from "./privacy.models.js";
import { recordPrivacyAuditLog } from "./privacy.service.js";

export function computeRetryBackoffMs(attempts: number): number {
  const baseMs = 30_000;
  const maxMs = 6 * 60 * 60 * 1000; // 6 hours cap
  const exp = Math.min(Math.max(attempts, 1) - 1, 10);
  return Math.min(baseMs * 2 ** exp, maxMs);
}

/**
 * Enqueues a durable object-storage deletion job. Idempotent per `storageKey`.
 */
export async function enqueueMediaCleanupJob(params: {
  userId: string;
  attachmentId: string;
  storageKey: string;
}): Promise<void> {
  await MediaCleanupOutboxModel.updateOne(
    { storageKey: params.storageKey },
    {
      $setOnInsert: {
        userId: params.userId,
        attachmentId: params.attachmentId,
        storageKey: params.storageKey,
        status: "pending",
        attempts: 0,
        maxAttempts: 8,
        nextAttemptAt: new Date()
      }
    },
    { upsert: true }
  );
}

export interface MediaCleanupRunSummary {
  processed: number;
  completed: number;
  retrying: number;
  deadLettered: number;
}

/**
 * Processes pending/retryable S3/RustFS deletion jobs with exponential backoff.
 * Accepts an injectable `deleteFn` for deterministic failure/recovery testing.
 */
export async function processMediaCleanupOutbox(options?: {
  batchSize?: number;
  now?: Date;
  deleteFn?: (storageKey: string) => Promise<void>;
}): Promise<MediaCleanupRunSummary> {
  const batchSize = options?.batchSize ?? 50;
  const now = options?.now ?? new Date();
  const deleteFn = options?.deleteFn ?? deleteStoredObject;

  const jobs = await MediaCleanupOutboxModel.find({
    status: { $in: ["pending", "retrying"] },
    nextAttemptAt: { $lte: now }
  })
    .sort({ nextAttemptAt: 1 })
    .limit(batchSize);

  const summary: MediaCleanupRunSummary = {
    processed: jobs.length,
    completed: 0,
    retrying: 0,
    deadLettered: 0
  };

  for (const job of jobs) {
    try {
      await deleteFn(job.storageKey);
      job.status = "completed";
      job.completedAt = now;
      job.lastError = null;
      job.attempts += 1;
      await job.save();
      summary.completed += 1;
    } catch (err) {
      job.attempts += 1;
      job.lastError = (err instanceof Error ? err.message : String(err)).slice(0, 256);
      if (job.attempts >= job.maxAttempts) {
        job.status = "dead_letter";
        summary.deadLettered += 1;
      } else {
        job.status = "retrying";
        job.nextAttemptAt = new Date(now.getTime() + computeRetryBackoffMs(job.attempts));
        summary.retrying += 1;
      }
      await job.save();
    }
  }

  return summary;
}

export interface BackupPurgeRunSummary {
  expiredRequestsProcessed: number;
  expiredBackupFilesDeleted: number;
}

/**
 * Deletes local encrypted backup archive files older than `BACKUP_RETENTION_DAYS`
 * from `backupDir` and records `backupPurgedAt` + audit logs for every expired
 * `AccountDeletionRequest`.
 *
 * Note: For off-site object-storage or snapshot backups, operators must pair this
 * worker with matching bucket lifecycle rules (documented in infrastructure/backups/).
 */
export async function runBackupPurgeJob(options?: {
  now?: Date;
  backupDir?: string;
  retentionDays?: number;
}): Promise<BackupPurgeRunSummary> {
  const now = options?.now ?? new Date();
  const backupDir = options?.backupDir ?? env.BACKUP_DIR;
  const retentionDays = options?.retentionDays ?? env.BACKUP_RETENTION_DAYS;
  const cutoffMs = now.getTime() - retentionDays * 24 * 60 * 60 * 1000;

  let expiredBackupFilesDeleted = 0;
  try {
    const entries = await fs.readdir(backupDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      if (!/\.(enc|age|gpg|tar\.gz\.enc|archive\.enc)$/i.test(entry.name)) continue;
      const fullPath = path.join(backupDir, entry.name);
      const stat = await fs.stat(fullPath);
      if (stat.mtimeMs < cutoffMs) {
        await fs.unlink(fullPath);
        expiredBackupFilesDeleted += 1;
      }
    }
  } catch (err) {
    // Missing backup directory on dev/CI machines is non-fatal
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") {
      throw err;
    }
  }

  const expiredRequests = await AccountDeletionRequestModel.find({
    status: "completed",
    purgeAfter: { $lte: now },
    backupPurgedAt: null
  }).limit(200);

  for (const reqDoc of expiredRequests) {
    reqDoc.backupPurgedAt = now;
    reqDoc.backupPurgeNote = `Backup retention window expired; automated purge sweep completed (${expiredBackupFilesDeleted} expired archive file(s) removed).`;
    await reqDoc.save();
    await recordPrivacyAuditLog({
      userId: reqDoc.userId.toString(),
      action: "backup.purge.completed",
      targetId: reqDoc._id.toString(),
      metadata: {
        retentionDays,
        expiredBackupFilesDeleted
      }
    });
  }

  return {
    expiredRequestsProcessed: expiredRequests.length,
    expiredBackupFilesDeleted
  };
}

let maintenanceTimer: ReturnType<typeof setInterval> | null = null;

export async function runMaintenanceCycle(): Promise<{
  mediaCleanup: MediaCleanupRunSummary;
  backupPurge: BackupPurgeRunSummary;
}> {
  const [mediaCleanup, backupPurge] = await Promise.all([
    processMediaCleanupOutbox(),
    runBackupPurgeJob()
  ]);
  return { mediaCleanup, backupPurge };
}

export function startMaintenanceScheduler(): void {
  if (!env.MAINTENANCE_WORKER_ENABLED || maintenanceTimer) return;
  const intervalMs = env.MAINTENANCE_INTERVAL_MINUTES * 60 * 1000;
  maintenanceTimer = setInterval(() => {
    void runMaintenanceCycle().catch((err) => {
      console.error("[maintenance] cycle failed:", err instanceof Error ? err.message : String(err));
    });
  }, intervalMs);
  maintenanceTimer.unref?.();
}

export function stopMaintenanceScheduler(): void {
  if (maintenanceTimer) {
    clearInterval(maintenanceTimer);
    maintenanceTimer = null;
  }
}
