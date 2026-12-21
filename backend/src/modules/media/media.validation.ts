import { z } from 'zod';

export const ALLOWED_MEDIA_MIME_TYPES = [
  'video/mp4',
  'video/quicktime',
  'video/webm',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'audio/mpeg',
  'audio/mp4',
  'audio/wav',
  'audio/ogg',
  'audio/webm',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
] as const;

export const MAX_MEDIA_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB DBByte limit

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
    sizeBytes: z
      .number()
      .int()
      .positive()
      .max(MAX_MEDIA_SIZE_BYTES, 'Maximum file size is 50 MB (52,428,800 bytes)'),
    fileName: z.string().trim().min(1).max(200).optional(),
  })
  .strict();

export const uploadCompleteSchema = z
  .object({
    sha256Checksum: z.string().regex(/^[0-9a-fA-F]{64}$/).optional(),
  })
  .strict()
  .optional();
