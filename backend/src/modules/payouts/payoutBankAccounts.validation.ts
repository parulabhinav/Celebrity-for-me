import { z } from 'zod';

export const createBankAccountSchema = z
  .object({
    accountHolderName: z.string().trim().min(2).max(150),
    ifscCode: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'ifscCode must be a valid 11-character Indian IFSC code'),
    accountNumber: z
      .string()
      .trim()
      .regex(/^\d{6,20}$/, 'accountNumber must contain 6 to 20 digits'),
    bankName: z.string().trim().max(120).optional(),
    isPrimary: z.boolean().optional().default(true),
  })
  .strict();
