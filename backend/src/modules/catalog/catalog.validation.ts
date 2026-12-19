import { z } from 'zod';

const timeLocalRegex = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;

function isValidIanaTimezone(tz: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export const upsertOfferingSchema = z
  .object({
    serviceCode: z.enum([
      'personal_video_shoutout',
      'social_media_promotion',
      'brand_endorsement',
      'live_appearance_event',
    ]),
    isEnabled: z.boolean().optional().default(true),
    description: z.string().trim().max(2000).optional(),
    defaultDeliveryHours: z.number().int().positive().optional(),
    expressEnabled: z.boolean().optional().default(false),
    expressDeliveryHours: z.number().int().positive().optional(),
    commercialLicenseEnabled: z.boolean().optional().default(false),
    pricingTiers: z
      .array(
        z
          .object({
            tierType: z.enum([
              'shoutout_personal_base',
              'shoutout_express_surcharge',
              'shoutout_commercial_base',
              'quote_starting_guide',
            ]),
            amountMinor: z.number().int().nonnegative(),
            currency: z.string().length(3).optional().default('INR'),
          })
          .strict(),
      )
      .min(1, 'At least one pricing tier is required'),
  })
  .strict();

export const createAvailabilityRuleSchema = z
  .object({
    dayOfWeek: z.number().int().min(0).max(6),
    startTimeLocal: z.string().regex(timeLocalRegex, 'startTimeLocal must be HH:MM or HH:MM:SS'),
    endTimeLocal: z.string().regex(timeLocalRegex, 'endTimeLocal must be HH:MM or HH:MM:SS'),
    timezone: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .refine(isValidIanaTimezone, 'timezone must be a valid IANA time zone (e.g., Asia/Kolkata)'),
    isActive: z.boolean().optional().default(true),
  })
  .strict()
  .refine((data) => data.endTimeLocal > data.startTimeLocal, {
    message: 'endTimeLocal must be strictly after startTimeLocal',
    path: ['endTimeLocal'],
  });

export const createAvailabilityBlockSchema = z
  .object({
    startAt: z.string().datetime({ offset: true }),
    endAt: z.string().datetime({ offset: true }),
    reason: z.string().trim().max(500).optional(),
  })
  .strict()
  .refine((data) => new Date(data.endAt).getTime() > new Date(data.startAt).getTime(), {
    message: 'endAt must be strictly after startAt',
    path: ['endAt'],
  });

export const discoveryQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  q: z.string().trim().max(100).optional(),
  category: z.string().trim().max(80).optional(),
  language: z.string().trim().max(16).optional(),
  serviceCode: z
    .enum([
      'personal_video_shoutout',
      'social_media_promotion',
      'brand_endorsement',
      'live_appearance_event',
    ])
    .optional(),
});
