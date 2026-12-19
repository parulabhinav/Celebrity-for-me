import { z } from 'zod';

export const quoteServiceCodeSchema = z.enum([
  'social_media_promotion',
  'brand_endorsement',
  'live_appearance_event',
]);

export const createQuoteRequestSchema = z
  .object({
    customerProfileId: z.string().uuid(),
    talentProfileId: z.string().uuid(),
    serviceCode: quoteServiceCodeSchema,
    proposedAmountMinor: z.number().int().positive().optional(),
    currency: z.string().length(3).optional().default('INR'),
    brief: z.record(z.unknown()),
    notes: z.string().trim().max(2000).optional(),
    expiresInDays: z.number().int().min(1).max(30).optional().default(7),
  })
  .strict();

export const createQuoteRevisionSchema = z
  .object({
    proposedAmountMinor: z.number().int().positive(),
    currency: z.string().length(3).optional().default('INR'),
    terms: z.record(z.unknown()).optional().default({}),
    notes: z.string().trim().max(2000).optional(),
  })
  .strict();

export const quoteActionSchema = z
  .object({
    reason: z.string().trim().max(500).optional(),
  })
  .strict()
  .optional();
