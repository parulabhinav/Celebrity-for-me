export interface StorageProvider {
  readonly providerName: string;
  createUploadTarget(input: {
    mediaId: string;
    storageKey: string;
    mimeType: string;
    sizeBytes: number;
  }): Promise<{ uploadUrl: string; method: 'PUT' }>;
  writeObject(storageKey: string, data: Buffer, mimeType?: string): Promise<void>;
  readObject(storageKey: string): Promise<Buffer>;
  exists(storageKey: string): Promise<boolean>;
  scanObject(storageKey: string): Promise<'clean' | 'quarantined'>;
  createDownloadUrl(input: {
    mediaId: string;
    storageKey: string;
    ttlSeconds: number;
  }): Promise<{ downloadUrl: string; expiresAt: Date }>;
  deleteObject?(storageKey: string): Promise<void>;
}
