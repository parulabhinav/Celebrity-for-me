import { S3Client } from '@aws-sdk/client-s3';
import { describe, expect, it, vi } from 'vitest';
import {
  DBBYTE_MAX_FILE_BYTES,
  DBBYTE_MAX_SIGNED_URL_TTL_SECONDS,
  DbbyteStorageProvider,
  assertDbbyteLimits,
  buildMediaStorageKey,
  isDbbyteConfigured,
} from '../../src/modules/media/dbbyteStorageProvider.js';

describe('DbbyteStorageProvider unit tests', () => {
  it('maps media purposes to single-bucket public/private prefixes', () => {
    expect(
      buildMediaStorageKey({
        purpose: 'profile_avatar',
        userId: 'u1',
        mediaId: 'm1',
        fileName: 'avatar.jpg',
      }),
    ).toEqual({ visibility: 'public', storageKey: 'public/profiles/u1/m1.jpg' });

    expect(
      buildMediaStorageKey({
        purpose: 'profile_cover',
        userId: 'u1',
        mediaId: 'm2',
        fileName: 'cover.png',
      }),
    ).toEqual({ visibility: 'public', storageKey: 'public/covers/u1/m2.png' });

    expect(
      buildMediaStorageKey({
        purpose: 'portfolio',
        userId: 'u1',
        mediaId: 'm3',
        fileName: 'event.webp',
      }),
    ).toEqual({ visibility: 'public', storageKey: 'public/portfolio/u1/m3.webp' });

    expect(
      buildMediaStorageKey({
        purpose: 'kyc_document',
        userId: 'u1',
        mediaId: 'm4',
        fileName: 'pan.pdf',
      }),
    ).toEqual({ visibility: 'private', storageKey: 'private/kyc/u1/m4.pdf' });

    expect(
      buildMediaStorageKey({
        purpose: 'shoutout_deliverable',
        userId: 'u1',
        mediaId: 'm5',
        fileName: 'video.mp4',
      }),
    ).toEqual({ visibility: 'private', storageKey: 'private/deliverables/u1/m5.mp4' });
  });

  it('enforces 50 MB size limit and fixed MIME whitelist', () => {
    expect(() => assertDbbyteLimits('image/jpeg', 1024)).not.toThrow();
    expect(() => assertDbbyteLimits('application/pdf', DBBYTE_MAX_FILE_BYTES)).not.toThrow();
    expect(() => assertDbbyteLimits('application/x-msdownload', 1024)).toThrow(
      'Unsupported file MIME type',
    );
    expect(() => assertDbbyteLimits('image/png', DBBYTE_MAX_FILE_BYTES + 1)).toThrow(
      'exceeds DBByte 50 MB limit',
    );
  });

  it('detects missing or placeholder DBByte credentials for local fallback', () => {
    expect(isDbbyteConfigured({} as NodeJS.ProcessEnv)).toBe(false);
    expect(
      isDbbyteConfigured({
        DBBYTE_ACCESS_KEY_ID: 'your_access_key',
        DBBYTE_SECRET_ACCESS_KEY: 'your_secret_key',
        DBBYTE_BUCKET: 'your-bucket-slug',
      } as unknown as NodeJS.ProcessEnv),
    ).toBe(false);
    expect(
      isDbbyteConfigured({
        DBBYTE_ACCESS_KEY_ID: 'dbs_real_key',
        DBBYTE_SECRET_ACCESS_KEY: 'dbk_real_secret',
        DBBYTE_BUCKET: 'celebrityforme',
      } as unknown as NodeJS.ProcessEnv),
    ).toBe(true);
  });

  it('executes upload, download, delete, and caps presigned download TTL to 7 days', async () => {
    const realClient = new S3Client({
      endpoint: 'https://s3.dbbyte.com',
      region: 'us-east-1',
      forcePathStyle: true,
      credentials: { accessKeyId: 'dbs_test', secretAccessKey: 'dbk_test' },
    });
    const sendSpy = vi
      .spyOn(realClient, 'send')
      .mockImplementation(async (cmd: { constructor: { name: string } }) => {
        if (cmd.constructor.name === 'GetObjectCommand') {
          return { Body: { transformToByteArray: async () => new Uint8Array([1, 2, 3]) } };
        }
        return {};
      });

    const provider = new DbbyteStorageProvider({
      endpoint: 'https://s3.dbbyte.com',
      region: 'us-east-1',
      accessKeyId: 'dbs_test',
      secretAccessKey: 'dbk_test',
      bucket: 'celebrityforme',
      client: realClient,
    });

    await provider.upload('public/profiles/test.png', Buffer.from('abc'), 'image/png');
    const buf = await provider.download('public/profiles/test.png');
    expect(buf).toEqual(Buffer.from([1, 2, 3]));
    await provider.delete('public/profiles/test.png');
    expect(sendSpy).toHaveBeenCalledTimes(3);

    const before = Date.now();
    const signed = await provider.createDownloadUrl({
      mediaId: '00000000-0000-0000-0000-000000000001',
      storageKey: 'private/kyc/test.pdf',
      ttlSeconds: DBBYTE_MAX_SIGNED_URL_TTL_SECONDS * 2,
    });
    expect(signed.downloadUrl).toContain('s3.dbbyte.com');
    expect(signed.downloadUrl).toContain('X-Amz-Expires=604800');
    expect(signed.expiresAt.getTime() - before).toBeLessThanOrEqual(
      (DBBYTE_MAX_SIGNED_URL_TTL_SECONDS + 5) * 1000,
    );
  });
});
