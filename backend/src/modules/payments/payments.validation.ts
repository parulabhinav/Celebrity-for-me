import { z } from 'zod';

export const initiatePaymentSchema = z
  .object({
    bookingId: z.string().uuid('bookingId must be a valid UUID'),
  })
  .strict();
