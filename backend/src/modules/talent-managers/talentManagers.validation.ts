import { z } from 'zod';

export const inviteManagerSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    email: z.string().trim().email('Valid manager email is required'),
    password: z
      .string()
      .min(8, 'Temporary password must be at least 8 characters')
      .max(128)
      .optional(),
    talentProfileId: z.string().uuid().optional(),
    permissions: z.array(z.string().trim().min(1)).min(1, 'At least one permission is required'),
  })
  .strict();
