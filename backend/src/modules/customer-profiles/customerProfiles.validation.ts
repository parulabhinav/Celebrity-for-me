import { z } from 'zod';

export const customerProfileTypeSchema = z.enum([
  'individual',
  'business',
  'event_organizer',
  'agency',
]);

export const createCustomerProfileSchema = z
  .object({
    profileType: customerProfileTypeSchema,
    displayName: z.string().trim().min(1, 'displayName is required').max(120),
    organizationName: z.string().trim().min(1).max(200).optional(),
    taxIdentifier: z.string().trim().min(1).max(64).optional(),
    billingAddress: z.record(z.unknown()).optional(),
    isDefault: z.boolean().optional().default(false),
  })
  .strict();

export const updateCustomerProfileSchema = z
  .object({
    displayName: z.string().trim().min(1).max(120).optional(),
    organizationName: z.string().trim().min(1).max(200).nullable().optional(),
    taxIdentifier: z.string().trim().min(1).max(64).nullable().optional(),
    billingAddress: z.record(z.unknown()).nullable().optional(),
    isDefault: z.boolean().optional(),
  })
  .strict();
