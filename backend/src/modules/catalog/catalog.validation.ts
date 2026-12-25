import { z } from 'zod';

const timeLocalRegex = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;
const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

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
    configJson: z.record(z.unknown()).optional(),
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
    dayOfWeek: z.number().int().min(0).max(6).optional(),
    specificDate: z.string().regex(isoDateRegex, 'specificDate must be YYYY-MM-DD').optional(),
    startTimeLocal: z.string().regex(timeLocalRegex, 'startTimeLocal must be HH:MM or HH:MM:SS'),
    endTimeLocal: z.string().regex(timeLocalRegex, 'endTimeLocal must be HH:MM or HH:MM:SS'),
    timezone: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .refine(isValidIanaTimezone, 'timezone must be a valid IANA time zone (e.g., Asia/Kolkata)'),
    slotDurationMinutes: z.number().int().min(10).max(600).optional().default(30),
    appearanceType: z.enum(['online', 'offline']).optional().default('online'),
    location: z.string().trim().max(240).optional(),
    isActive: z.boolean().optional().default(true),
    isPublished: z.boolean().optional().default(true),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.dayOfWeek === undefined && !data.specificDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['dayOfWeek'],
        message: 'Either dayOfWeek or specificDate is required',
      });
    }
    if (data.endTimeLocal <= data.startTimeLocal) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endTimeLocal'],
        message: 'endTimeLocal must be strictly after startTimeLocal',
      });
    }
    if (data.appearanceType === 'offline') {
      if (!data.location || data.location.trim().length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['location'],
          message: 'location (city or venue) is required for offline appearance slots',
        });
      }
      if (data.slotDurationMinutes < 120 || data.slotDurationMinutes > 300) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['slotDurationMinutes'],
          message: 'Offline event slots must have duration between 2 and 5 hours (120–300 minutes)',
        });
      }
    }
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

export const createPortfolioItemSchema = z
  .object({
    mediaAssetId: z.string().uuid('Valid mediaAssetId UUID is required'),
    title: z.string().trim().min(1, 'Title is required').max(160),
    description: z.string().trim().max(1000).optional(),
    eventDate: z.string().regex(isoDateRegex, 'eventDate must be YYYY-MM-DD').optional(),
    location: z.string().trim().max(160).optional(),
    eventType: z.string().trim().max(80).optional(),
  })
  .strict();

export const publishWeekSchema = z
  .object({
    weekStartDate: z.string().regex(isoDateRegex, 'weekStartDate must be YYYY-MM-DD').optional(),
    rules: z.array(createAvailabilityRuleSchema).optional(),
  })
  .strict()
  .optional()
  .default({});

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
