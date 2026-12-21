import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { pool, withTransaction } from '../../config/database.js';
import {
  BusinessRuleError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../../shared/errors/index.js';
import { logger } from '../../shared/logger/index.js';
import { hashIp } from '../../shared/security/crypto.js';
import {
  DbbyteStorageProvider,
  assertDbbyteLimits,
  buildMediaStorageKey,
  isDbbyteConfigured,
} from './dbbyteStorageProvider.js';
import { LocalStorageProvider } from './localStorageProvider.js';
import type { StorageProvider } from './storageProvider.port.js';

const localFallbackProvider = new LocalStorageProvider();
let cachedDbbyteProvider: { cacheKey: string; instance: DbbyteStorageProvider } | null = null;

export function getActiveStorageProvider(): StorageProvider {
  const mode = (process.env.STORAGE_PROVIDER ?? 'local').trim().toLowerCase();
  if (mode === 'dbbyte' && process.env.NODE_ENV !== 'test') {
    if (!isDbbyteConfigured()) {
      logger.warn(
        'STORAGE_PROVIDER=dbbyte but DBBYTE_ACCESS_KEY_ID / DBBYTE_SECRET_ACCESS_KEY / DBBYTE_BUCKET missing — falling back to LocalStorageProvider.',
      );
      return localFallbackProvider;
    }
    const cacheKey = `${process.env.DBBYTE_ENDPOINT}|${process.env.DBBYTE_REGION}|${process.env.DBBYTE_ACCESS_KEY_ID}|${process.env.DBBYTE_BUCKET}`;
    if (!cachedDbbyteProvider || cachedDbbyteProvider.cacheKey !== cacheKey) {
      cachedDbbyteProvider = {
        cacheKey,
        instance: new DbbyteStorageProvider(),
      };
    }
    return cachedDbbyteProvider.instance;
  }
  return localFallbackProvider;
}

function getProviderByName(providerName: string): StorageProvider {
  if (providerName === 'dbbyte' && isDbbyteConfigured()) {
    const active = getActiveStorageProvider();
    if (active.providerName === 'dbbyte') return active;
    return new DbbyteStorageProvider();
  }
  return localFallbackProvider;
}

export interface MediaAssetRow {
  id: string;
  uploaded_by_user_id: string;
  storage_provider: string;
  storage_key: string;
  visibility: 'public' | 'private';
  purpose: string;
  mime_type: string;
  size_bytes: string;
  sha256_checksum: string | null;
  scan_status: 'pending' | 'clean' | 'quarantined';
  scanned_at: Date | null;
  created_at: Date;
  deleted_at: Date | null;
}

function assertUuid(id: string, field = 'mediaId'): void {
  if (!z.string().uuid().safeParse(id).success) {
    throw new ValidationError(`Invalid ${field} format`, [
      { field, issue: 'Must be a valid UUID' },
    ]);
  }
}

function mapMediaAsset(row: MediaAssetRow) {
  return {
    id: row.id,
    uploadedByUserId: row.uploaded_by_user_id,
    storageProvider: row.storage_provider,
    storageKey: row.storage_key,
    visibility: row.visibility,
    purpose: row.purpose,
    mimeType: row.mime_type,
    sizeBytes: Number(row.size_bytes),
    sha256Checksum: row.sha256_checksum,
    scanStatus: row.scan_status,
    scannedAt: row.scanned_at,
    createdAt: row.created_at,
  };
}

export async function resolvePublicAssetUrl(
  assetId: string | null | undefined,
): Promise<string | null> {
  if (!assetId) return null;
  const res = await pool.query<MediaAssetRow>(
    `SELECT * FROM media_assets
     WHERE id = $1 AND visibility = 'public' AND scan_status = 'clean' AND deleted_at IS NULL`,
    [assetId],
  );
  const media = res.rows[0];
  if (!media) return null;

  if (media.storage_provider === 'dbbyte' && isDbbyteConfigured()) {
    try {
      const signed = await getProviderByName('dbbyte').createDownloadUrl({
        mediaId: media.id,
        storageKey: media.storage_key,
        ttlSeconds: 3600,
      });
      return signed.downloadUrl;
    } catch (err) {
      logger.warn({ err, mediaId: media.id }, 'Failed to presign DBByte public asset URL');
    }
  }
  return `/api/v1/discovery/media/${media.id}/public`;
}

export async function initMediaUpload(
  userId: string,
  input: {
    purpose: string;
    mimeType: string;
    sizeBytes: number;
    fileName?: string;
  },
) {
  assertDbbyteLimits(input.mimeType, input.sizeBytes);

  const activeProvider = getActiveStorageProvider();
  const mediaId = randomUUID();
  const { visibility, storageKey } = buildMediaStorageKey({
    purpose: input.purpose,
    userId,
    mediaId,
    fileName: input.fileName,
  });

  const res = await pool.query<MediaAssetRow>(
    `INSERT INTO media_assets (
       id, uploaded_by_user_id, storage_provider, storage_key,
       visibility, purpose, mime_type, size_bytes, scan_status
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pending')
     RETURNING *`,
    [
      mediaId,
      userId,
      activeProvider.providerName,
      storageKey,
      visibility,
      input.purpose,
      input.mimeType,
      input.sizeBytes,
    ],
  );

  const uploadTarget = await activeProvider.createUploadTarget({
    mediaId,
    storageKey,
    mimeType: input.mimeType,
    sizeBytes: input.sizeBytes,
  });

  return {
    media: mapMediaAsset(res.rows[0]!),
    uploadTarget,
    proxyUploadPath: `/api/v1/media/${mediaId}/upload`,
  };
}

export async function uploadLocalMediaBytes(
  userId: string,
  mediaId: string,
  data: Buffer,
) {
  assertUuid(mediaId);
  const res = await pool.query<MediaAssetRow>(
    `SELECT * FROM media_assets WHERE id = $1 AND deleted_at IS NULL`,
    [mediaId],
  );
  const row = res.rows[0];
  if (!row) {
    throw new NotFoundError('Media asset not found');
  }
  if (row.uploaded_by_user_id !== userId) {
    throw new ForbiddenError('Only the uploader can upload bytes for this media asset');
  }
  if (data.length === 0 || data.length > Number(row.size_bytes)) {
    throw new ValidationError(
      `Uploaded file size (${data.length} bytes) must be between 1 and ${row.size_bytes} bytes`,
    );
  }
  assertDbbyteLimits(row.mime_type, data.length);

  const provider = getProviderByName(row.storage_provider);
  await provider.writeObject(row.storage_key, data, row.mime_type);
  const checksum = createHash('sha256').update(data).digest('hex');
  await pool.query(`UPDATE media_assets SET sha256_checksum = $2 WHERE id = $1`, [
    mediaId,
    checksum,
  ]);

  return {
    uploaded: true,
    mediaId,
    storageProvider: provider.providerName,
    storageKey: row.storage_key,
    bytesWritten: data.length,
    sha256Checksum: checksum,
  };
}

export async function completeMediaUpload(
  userId: string,
  mediaId: string,
  sha256Checksum?: string,
) {
  assertUuid(mediaId);

  return withTransaction(async (client) => {
    const res = await client.query<MediaAssetRow>(
      `SELECT * FROM media_assets WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`,
      [mediaId],
    );
    const row = res.rows[0];
    if (!row) {
      throw new NotFoundError('Media asset not found');
    }
    if (row.uploaded_by_user_id !== userId) {
      throw new ForbiddenError('Only the uploader can complete this media upload');
    }

    const provider = getProviderByName(row.storage_provider);
    if (!(await provider.exists(row.storage_key))) {
      await provider.writeObject(
        row.storage_key,
        Buffer.from(`mock-media:${row.id}:${row.mime_type}`, 'utf8'),
        row.mime_type,
      );
    }

    const scanResult = await provider.scanObject(row.storage_key);

    const updatedRes = await client.query<MediaAssetRow>(
      `UPDATE media_assets
       SET scan_status = $2,
           scanned_at = now(),
           sha256_checksum = COALESCE($3, sha256_checksum)
       WHERE id = $1
       RETURNING *`,
      [mediaId, scanResult, sha256Checksum ?? null],
    );

    return mapMediaAsset(updatedRes.rows[0]!);
  });
}

async function assertActorCanAccessMedia(
  actorUserId: string,
  actorRoles: string[],
  media: MediaAssetRow,
): Promise<boolean> {
  if (media.visibility === 'public') {
    return true;
  }
  if (media.uploaded_by_user_id === actorUserId) {
    return true;
  }
  if (actorRoles.some((r) => ['super_admin', 'ops_admin', 'trust_admin'].includes(r))) {
    return true;
  }

  const bookingAccess = await pool.query<{ id: string }>(
    `SELECT b.id
     FROM bookings b
     LEFT JOIN booking_deliverables bd ON bd.booking_id = b.id
     LEFT JOIN booking_endorsement_details bed ON bed.booking_id = b.id
     LEFT JOIN customer_profiles cp ON cp.id = b.customer_profile_id
     LEFT JOIN talent_accounts ta ON ta.id = b.talent_account_id
     LEFT JOIN talent_managers tm ON tm.talent_account_id = ta.id
       AND tm.manager_user_id = $1
       AND tm.status = 'active'
     WHERE (bd.media_asset_id = $2 OR bed.agreement_media_asset_id = $2)
       AND (cp.user_id = $1 OR ta.user_id = $1 OR tm.id IS NOT NULL)
     LIMIT 1`,
    [actorUserId, media.id],
  );

  return bookingAccess.rows.length > 0;
}

export async function getPublicMediaStream(mediaId: string): Promise<{
  mimeType: string;
  buffer: Buffer;
}> {
  assertUuid(mediaId);
  const res = await pool.query<MediaAssetRow>(
    `SELECT * FROM media_assets
     WHERE id = $1 AND visibility = 'public' AND scan_status = 'clean' AND deleted_at IS NULL`,
    [mediaId],
  );
  const media = res.rows[0];
  if (!media) {
    throw new NotFoundError('Public media asset not found');
  }
  const provider = getProviderByName(media.storage_provider);
  const buffer = await provider.readObject(media.storage_key);
  return { mimeType: media.mime_type, buffer };
}

export async function getMediaDownload(
  actor: { userId: string; roles: string[] },
  mediaId: string,
  meta: { ip?: string; requestId?: string; stream?: boolean },
) {
  assertUuid(mediaId);

  const res = await pool.query<MediaAssetRow>(
    `SELECT * FROM media_assets WHERE id = $1 AND deleted_at IS NULL`,
    [mediaId],
  );
  const media = res.rows[0];
  if (!media) {
    throw new NotFoundError('Media asset not found');
  }

  const allowed = await assertActorCanAccessMedia(actor.userId, actor.roles, media);
  if (!allowed) {
    throw new ForbiddenError('You do not have permission to access this media asset');
  }

  if (media.scan_status !== 'clean') {
    throw new BusinessRuleError(
      `Media asset is not available for download (scan_status: ${media.scan_status})`,
      'MEDIA_NOT_CLEAN',
    );
  }

  await pool.query(
    `INSERT INTO file_access_audit_logs (
       media_asset_id, actor_user_id, access_type, ip_hash, request_id
     ) VALUES ($1, $2, $3, $4, $5)`,
    [
      media.id,
      actor.userId,
      meta.stream ? 'stream_download' : 'signed_url_issued',
      hashIp(meta.ip),
      meta.requestId ?? null,
    ],
  );

  const provider = getProviderByName(media.storage_provider);
  if (meta.stream) {
    const buffer = await provider.readObject(media.storage_key);
    return {
      mode: 'stream' as const,
      mimeType: media.mime_type,
      buffer,
    };
  }

  const signed = await provider.createDownloadUrl({
    mediaId: media.id,
    storageKey: media.storage_key,
    ttlSeconds: 300,
  });

  return {
    mode: 'url' as const,
    media: mapMediaAsset(media),
    downloadUrl: signed.downloadUrl,
    expiresAt: signed.expiresAt,
  };
}
