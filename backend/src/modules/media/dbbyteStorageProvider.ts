import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl as presignS3Url } from '@aws-sdk/s3-request-presigner';
import { ValidationError } from '../../shared/errors/index.js';
import { logger } from '../../shared/logger/index.js';
import type { StorageProvider } from './storageProvider.port.js';

export const DBBYTE_MAX_FILE_BYTES = 50 * 1024 * 1024; // 50 MB DBByte cap
export const DBBYTE_MAX_SIGNED_URL_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days max

export const DBBYTE_ALLOWED_MIME_TYPES = new Set<string>([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/quicktime',
  'video/webm',
  'audio/mpeg',
  'audio/mp4',
  'audio/wav',
  'audio/ogg',
  'audio/webm',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
]);

export function isDbbyteConfigured(envObj: NodeJS.ProcessEnv = process.env): boolean {
  const key = (envObj.DBBYTE_ACCESS_KEY_ID ?? '').trim();
  const secret = (envObj.DBBYTE_SECRET_ACCESS_KEY ?? '').trim();
  const bucket = (envObj.DBBYTE_BUCKET ?? '').trim();
  if (!key || !secret || !bucket) return false;
  if (
    key === 'your_access_key' ||
    secret === 'your_secret_key' ||
    bucket === 'your-bucket-slug'
  ) {
    return false;
  }
  return true;
}

export function buildMediaStorageKey(input: {
  purpose: string;
  userId: string;
  mediaId: string;
  fileName?: string;
}): { visibility: 'public' | 'private'; storageKey: string } {
  const ext = input.fileName?.includes('.')
    ? input.fileName
        .split('.')
        .pop()
        ?.replace(/[^a-zA-Z0-9]/g, '')
        .slice(0, 10)
    : '';
  const suffix = ext ? `.${ext}` : '';

  if (input.purpose === 'profile_avatar') {
    return {
      visibility: 'public',
      storageKey: `public/profiles/${input.userId}/${input.mediaId}${suffix}`,
    };
  }
  if (input.purpose === 'profile_cover') {
    return {
      visibility: 'public',
      storageKey: `public/covers/${input.userId}/${input.mediaId}${suffix}`,
    };
  }
  if (input.purpose === 'portfolio') {
    return {
      visibility: 'public',
      storageKey: `public/portfolio/${input.userId}/${input.mediaId}${suffix}`,
    };
  }
  if (input.purpose === 'kyc_document') {
    return {
      visibility: 'private',
      storageKey: `private/kyc/${input.userId}/${input.mediaId}${suffix}`,
    };
  }

  return {
    visibility: 'private',
    storageKey: `private/deliverables/${input.userId}/${input.mediaId}${suffix}`,
  };
}

export function assertDbbyteLimits(mimeType: string, sizeBytes: number): void {
  if (!DBBYTE_ALLOWED_MIME_TYPES.has(mimeType)) {
    throw new ValidationError(
      `Unsupported file MIME type '${mimeType}'. Allowed: images, video, audio, PDF, Word, or plain text.`,
      [{ field: 'mimeType', issue: 'MIME type not allowed by DBByte policy' }],
    );
  }
  if (sizeBytes <= 0 || sizeBytes > DBBYTE_MAX_FILE_BYTES) {
    throw new ValidationError(
      `File size (${sizeBytes} bytes) exceeds DBByte 50 MB limit (${DBBYTE_MAX_FILE_BYTES} bytes).`,
      [{ field: 'sizeBytes', issue: 'Must be between 1 byte and 50 MB' }],
    );
  }
}

export class DbbyteStorageProvider implements StorageProvider {
  public readonly providerName = 'dbbyte';
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(options?: {
    endpoint?: string;
    region?: string;
    accessKeyId?: string;
    secretAccessKey?: string;
    bucket?: string;
    client?: S3Client;
  }) {
    const endpoint = (options?.endpoint ?? process.env.DBBYTE_ENDPOINT ?? 'https://s3.dbbyte.com').trim();
    const region = (options?.region ?? process.env.DBBYTE_REGION ?? 'auto').trim() || 'auto';
    const accessKeyId = (options?.accessKeyId ?? process.env.DBBYTE_ACCESS_KEY_ID ?? '').trim();
    const secretAccessKey = (options?.secretAccessKey ?? process.env.DBBYTE_SECRET_ACCESS_KEY ?? '').trim();
    this.bucket = (options?.bucket ?? process.env.DBBYTE_BUCKET ?? '').trim();

    if (!options?.client && (!accessKeyId || !secretAccessKey || !this.bucket)) {
      throw new Error('DBByte S3 credentials and bucket must be configured');
    }

    this.client =
      options?.client ??
      new S3Client({
        endpoint,
        region,
        forcePathStyle: true,
        credentials: {
          accessKeyId,
          secretAccessKey,
        },
      });
  }

  public async upload(
    storageKey: string,
    data: Buffer,
    mimeType = 'application/octet-stream',
  ): Promise<void> {
    assertDbbyteLimits(mimeType, data.length);
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: storageKey,
        Body: data,
        ContentType: mimeType,
      }),
    );
  }

  public async download(storageKey: string): Promise<Buffer> {
    const res = await this.client.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: storageKey,
      }),
    );
    if (!res.Body) {
      throw new Error(`Empty response body for key '${storageKey}'`);
    }
    const bytes = await res.Body.transformToByteArray();
    return Buffer.from(bytes);
  }

  public async getSignedUrl(
    storageKey: string,
    ttlSeconds = 3600,
    operation: 'get' | 'put' = 'get',
    mimeType?: string,
  ): Promise<string> {
    const boundedTtl = Math.min(Math.max(1, ttlSeconds), DBBYTE_MAX_SIGNED_URL_TTL_SECONDS);
    const command =
      operation === 'put'
        ? new PutObjectCommand({
            Bucket: this.bucket,
            Key: storageKey,
            ...(mimeType ? { ContentType: mimeType } : {}),
          })
        : new GetObjectCommand({
            Bucket: this.bucket,
            Key: storageKey,
          });

    return presignS3Url(this.client, command, { expiresIn: boundedTtl });
  }

  public async delete(storageKey: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: storageKey,
      }),
    );
  }

  public async createUploadTarget(input: {
    mediaId: string;
    storageKey: string;
    mimeType: string;
    sizeBytes: number;
  }): Promise<{ uploadUrl: string; method: 'PUT' }> {
    assertDbbyteLimits(input.mimeType, input.sizeBytes);
    const uploadUrl = await this.getSignedUrl(input.storageKey, 900, 'put', input.mimeType);
    return {
      uploadUrl,
      method: 'PUT',
    };
  }

  public async writeObject(storageKey: string, data: Buffer, mimeType?: string): Promise<void> {
    if (mimeType) {
      await this.upload(storageKey, data, mimeType);
      return;
    }
    if (data.length <= 0 || data.length > DBBYTE_MAX_FILE_BYTES) {
      throw new ValidationError(
        `File size (${data.length} bytes) exceeds DBByte 50 MB limit (${DBBYTE_MAX_FILE_BYTES} bytes).`,
      );
    }
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: storageKey,
        Body: data,
      }),
    );
  }

  public async readObject(storageKey: string): Promise<Buffer> {
    return this.download(storageKey);
  }

  public async exists(storageKey: string): Promise<boolean> {
    try {
      await this.client.send(
        new HeadObjectCommand({
          Bucket: this.bucket,
          Key: storageKey,
        }),
      );
      return true;
    } catch (err) {
      logger.debug({ err, storageKey }, 'DBByte HeadObject returned missing/error');
      return false;
    }
  }

  public async scanObject(_storageKey: string): Promise<'clean' | 'quarantined'> {
    return 'clean';
  }

  public async createDownloadUrl(input: {
    mediaId: string;
    storageKey: string;
    ttlSeconds: number;
  }): Promise<{ downloadUrl: string; expiresAt: Date }> {
    const boundedTtl = Math.min(
      Math.max(1, input.ttlSeconds),
      DBBYTE_MAX_SIGNED_URL_TTL_SECONDS,
    );
    const expiresAt = new Date(Date.now() + boundedTtl * 1000);
    const downloadUrl = await this.getSignedUrl(input.storageKey, boundedTtl, 'get');
    return { downloadUrl, expiresAt };
  }
}
