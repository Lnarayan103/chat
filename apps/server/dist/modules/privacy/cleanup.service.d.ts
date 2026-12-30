export declare function computeRetryBackoffMs(attempts: number): number;
/**
 * Enqueues a durable object-storage deletion job. Idempotent per `storageKey`.
 */
export declare function enqueueMediaCleanupJob(params: {
    userId: string;
    attachmentId: string;
    storageKey: string;
}): Promise<void>;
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
export declare function processMediaCleanupOutbox(options?: {
    batchSize?: number;
    now?: Date;
    deleteFn?: (storageKey: string) => Promise<void>;
}): Promise<MediaCleanupRunSummary>;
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
export declare function runBackupPurgeJob(options?: {
    now?: Date;
    backupDir?: string;
    retentionDays?: number;
}): Promise<BackupPurgeRunSummary>;
export declare function runMaintenanceCycle(): Promise<{
    mediaCleanup: MediaCleanupRunSummary;
    backupPurge: BackupPurgeRunSummary;
}>;
export declare function startMaintenanceScheduler(): void;
export declare function stopMaintenanceScheduler(): void;
//# sourceMappingURL=cleanup.service.d.ts.map