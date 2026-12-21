import { z } from 'zod';

export const initTalentAccountSchema = z
  .object({
    legalName: z.string().trim().min(1, 'legalName is required').max(150),
  })
  .strict();

export const createTalentProfileSchema = z
  .object({
    slug: z
      .string()
      .trim()
      .min(2)
      .max(80)
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'slug must be lowercase alphanumeric with hyphens')
      .optional(),
    displayName: z.string().trim().min(1, 'displayName is required').max(120),
    bio: z.string().trim().max(4000).optional(),
    headline: z.string().trim().max(200).optional(),
    isPrimary: z.boolean().optional().default(false),
    isDiscoverable: z.boolean().optional().default(true),
    socialLinks: z.record(z.string().url()).optional().default({}),
    profileImageAssetId: z.string().uuid().nullable().optional(),
    coverImageAssetId: z.string().uuid().nullable().optional(),
    categoryIds: z.array(z.string().uuid()).optional(),
    languageIds: z.array(z.string().uuid()).optional(),
  })
  .strict();

export const updateTalentProfileSchema = z
  .object({
    displayName: z.string().trim().min(1).max(120).optional(),
    bio: z.string().trim().max(4000).nullable().optional(),
    headline: z.string().trim().max(200).nullable().optional(),
    isPrimary: z.boolean().optional(),
    isDiscoverable: z.boolean().optional(),
    socialLinks: z.record(z.string().url()).optional(),
    profileImageAssetId: z.string().uuid().nullable().optional(),
    coverImageAssetId: z.string().uuid().nullable().optional(),
    categoryIds: z.array(z.string().uuid()).optional(),
    languageIds: z.array(z.string().uuid()).optional(),
  })
  .strict();

export const submitTalentVerificationSchema = z
  .object({
    submittedPayload: z.record(z.unknown()).optional().default({}),
    documentAssetIds: z.array(z.string().uuid()).optional().default([]),
  })
  .strict();
