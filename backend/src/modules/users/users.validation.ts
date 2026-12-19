import { z } from 'zod';

export const updateMeSchema = z
  .object({
    name: z.string().trim().min(1, 'Name cannot be empty').max(120, 'Name max length is 120'),
  })
  .strict();
