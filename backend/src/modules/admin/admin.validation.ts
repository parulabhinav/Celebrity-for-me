import { z } from 'zod';

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const ledgerQuerySchema = z.object({
  bookingId: z.string().uuid('bookingId must be a valid UUID'),
});

export const verificationsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(['submitted', 'under_review', 'approved', 'rejected']).optional(),
});

export const verificationDecisionSchema = z
  .object({
    decision: z.enum(['approve', 'reject']),
    notes: z.string().trim().max(2000).optional(),
    rejectionReason: z.string().trim().max(2000).optional(),
  })
  .strict();

export const payoutBanksQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(['pending', 'verified', 'rejected']).optional(),
});

export const payoutBankDecisionSchema = z
  .object({
    decision: z.enum(['approve', 'reject']),
    notes: z.string().trim().max(1000).optional(),
  })
  .strict();

export const updateConfigSchema = z
  .object({
    value: z.unknown(),
  })
  .strict();
