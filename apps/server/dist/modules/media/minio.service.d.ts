import { Client as MinioClient } from "minio";
export declare function getMinioClient(): MinioClient;
export declare function ensureMediaBucket(): Promise<void>;
export declare function createPresignedUploadUrl(storageKey: string, expirySeconds?: number): Promise<string>;
export declare function createPresignedDownloadUrl(storageKey: string, expirySeconds?: number): Promise<string>;
export declare function statStoredObject(storageKey: string): Promise<{
    size: number;
    contentType: string;
} | null>;
export declare function computeStoredObjectSha256(storageKey: string): Promise<string>;
export declare function deleteStoredObject(storageKey: string): Promise<void>;
export declare function resetMinioClientForTests(): void;
//# sourceMappingURL=minio.service.d.ts.map