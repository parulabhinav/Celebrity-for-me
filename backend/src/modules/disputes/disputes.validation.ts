import { z } from 'zod';

export const openDisputeSchema = z
  .object({
    reasonCode: z.string().trim().min(1).max(80),
    description: z.string().trim().min(5).max(4000),
  })
  .strict();

export const resolveDisputeSchema = z
  .object({
    outcome: z.enum(['release_funds', 'full_refund', 'partial_refund']),
    refundAmountMinor: z.number().int().positive().optional(),
    notes: z.string().trim().min(1).max(4000),
  })
  .strict();
