import { z } from 'zod';

export const ALLOWED_MEDIA_MIME_TYPES = [
  'video/mp4',
  'video/quicktime',
  'video/webm',
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
] as const;

export const MAX_MEDIA_SIZE_BYTES = 100 * 1024 * 1024; // 100 MB

export const uploadInitSchema = z
  .object({
    purpose: z.enum([
      'profile_avatar',
      'profile_cover',
      'portfolio',
      'kyc_document',
      'shoutout_deliverable',
      'promotion_evidence',
      'endorsement_agreement',
      'endorsement_deliverable',
      'event_document',
      'dispute_evidence',
    ]),
    mimeType: z.enum(ALLOWED_MEDIA_MIME_TYPES),
    sizeBytes: z.number().int().positive().max(MAX_MEDIA_SIZE_BYTES),
    fileName: z.string().trim().min(1).max(200).optional(),
  })
  .strict();

export const uploadCompleteSchema = z
  .object({
    sha256Checksum: z.string().regex(/^[0-9a-fA-F]{64}$/).optional(),
  })
  .strict()
  .optional();
