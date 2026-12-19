import { createHmac } from 'node:crypto';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { env } from '../../config/env.js';
import { ForbiddenError } from '../../shared/errors/index.js';
import type { StorageProvider } from './storageProvider.port.js';

export class LocalStorageProvider implements StorageProvider {
  public readonly providerName = 'local';
  private readonly rootDir: string;

  constructor(rootDir = path.resolve(process.cwd(), 'tmp', 'uploads')) {
    this.rootDir = rootDir;
  }

  private resolveSafePath(storageKey: string): string {
    const cleaned = storageKey.replace(/^\/+/, '');
    const resolved = path.resolve(this.rootDir, cleaned);
    if (!resolved.startsWith(this.rootDir + path.sep) && resolved !== this.rootDir) {
      throw new ForbiddenError('Invalid storage key path');
    }
    return resolved;
  }

  public async createUploadTarget(input: {
    mediaId: string;
    storageKey: string;
    mimeType: string;
    sizeBytes: number;
  }): Promise<{ uploadUrl: string; method: 'PUT' }> {
    return {
      uploadUrl: `/api/v1/media/${input.mediaId}/upload`,
      method: 'PUT',
    };
  }

  public async writeObject(storageKey: string, data: Buffer): Promise<void> {
    const filePath = this.resolveSafePath(storageKey);
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, data);
  }

  public async readObject(storageKey: string): Promise<Buffer> {
    const filePath = this.resolveSafePath(storageKey);
    return readFile(filePath);
  }

  public async exists(storageKey: string): Promise<boolean> {
    const filePath = this.resolveSafePath(storageKey);
    try {
      await access(filePath);
      return true;
    } catch {
      return false;
    }
  }

  public async scanObject(_storageKey: string): Promise<'clean' | 'quarantined'> {
    // Phase 7 local dev mock malware scan; real ClamAV/managed scanner moves to post-pilot.
    return 'clean';
  }

  public async createDownloadUrl(input: {
    mediaId: string;
    storageKey: string;
    ttlSeconds: number;
  }): Promise<{ downloadUrl: string; expiresAt: Date }> {
    const expiresAt = new Date(Date.now() + input.ttlSeconds * 1000);
    const expEpoch = Math.floor(expiresAt.getTime() / 1000);
    const sig = createHmac('sha256', env.JWT_ACCESS_SECRET)
      .update(`${input.mediaId}:${input.storageKey}:${expEpoch}`)
      .digest('hex');

    return {
      downloadUrl: `/api/v1/media/${input.mediaId}/download?stream=true&exp=${expEpoch}&sig=${sig}`,
      expiresAt,
    };
  }
}
