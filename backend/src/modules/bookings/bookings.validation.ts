import { z } from 'zod';

function isValidIanaTimezone(tz: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const shoutoutDetailsSchema = z
  .object({
    recipientName: z.string().trim().min(1).max(120),
    occasion: z.string().trim().min(1).max(120),
    messageContext: z.string().trim().min(1).max(2000),
    licenseType: z.enum(['personal', 'commercial']).optional().default('personal'),
    commercialBrief: z.string().trim().max(2000).optional(),
    expressDelivery: z.boolean().optional().default(false),
  })
  .strict();

const promotionDetailsSchema = z
  .object({
    targetPlatform: z.string().trim().min(1).max(64),
    deliverableFormat: z.string().trim().min(1).max(120),
    campaignRequirements: z.string().trim().min(1).max(4000),
    scheduledWindowStart: z.string().datetime({ offset: true }).optional(),
    scheduledWindowEnd: z.string().datetime({ offset: true }).optional(),
    noPerformanceGuaranteeAcknowledged: z.literal(true, {
      errorMap: () => ({
        message: 'You must acknowledge that views, engagement, and conversions are not guaranteed',
      }),
    }),
  })
  .strict();

const endorsementDetailsSchema = z
  .object({
    campaignScope: z.string().trim().min(1).max(4000),
    deliverablesSummary: z.string().trim().min(1).max(2000),
    usageRights: z.record(z.unknown()),
    exclusivityTerms: z.string().trim().max(2000).optional(),
    milestones: z
      .array(
        z
          .object({
            title: z.string().trim().min(1).max(200),
            description: z.string().trim().max(2000).optional(),
            dueAt: z.string().datetime({ offset: true }).optional(),
          })
          .strict(),
      )
      .min(1, 'Brand endorsements require at least one milestone'),
  })
  .strict();

const eventDetailsSchema = z
  .object({
    venueName: z.string().trim().min(1).max(200),
    locationAddress: z.string().trim().min(1).max(500),
    eventStartAt: z.string().datetime({ offset: true }),
    eventEndAt: z.string().datetime({ offset: true }),
    eventTimezone: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .refine(isValidIanaTimezone, 'eventTimezone must be a valid IANA time zone'),
    durationMinutes: z.number().int().positive(),
    agreedDeliverables: z.string().trim().min(1).max(2000),
  })
  .strict()
  .refine((data) => new Date(data.eventEndAt).getTime() > new Date(data.eventStartAt).getTime(), {
    message: 'eventEndAt must be strictly after eventStartAt',
    path: ['eventEndAt'],
  });

export const createBookingSchema = z
  .object({
    customerProfileId: z.string().uuid(),
    talentProfileId: z.string().uuid(),
    serviceCode: z.enum([
      'personal_video_shoutout',
      'social_media_promotion',
      'brand_endorsement',
      'live_appearance_event',
    ]),
    quoteId: z.string().uuid().optional(),
    requestedDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'requestedDate must be YYYY-MM-DD')
      .optional(),
    requestedSlotStart: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/, 'requestedSlotStart must be HH:MM')
      .optional(),
    requestedSlotEnd: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/, 'requestedSlotEnd must be HH:MM')
      .optional(),
    shoutoutDetails: shoutoutDetailsSchema.optional(),
    promotionDetails: promotionDetailsSchema.optional(),
    endorsementDetails: endorsementDetailsSchema.optional(),
    eventDetails: eventDetailsSchema.optional(),
  })
  .strict();

export const bookingReasonSchema = z
  .object({
    reason: z.string().trim().max(500).optional(),
  })
  .strict()
  .optional();

export const completeBookingSchema = z
  .object({
    notes: z.string().trim().max(2000).optional(),
  })
  .strict()
  .optional();

export const deliverBookingSchema = z
  .object({
    deliverableType: z.enum([
      'video_shoutout',
      'social_post_evidence',
      'endorsement_asset',
      'event_attendance_confirmation',
    ]),
    milestoneId: z.string().uuid().optional(),
    mediaAssetId: z.string().uuid().optional(),
    externalUrl: z.string().url().optional(),
    notes: z.string().trim().max(2000).optional(),
    metadata: z.record(z.unknown()).optional().default({}),
  })
  .strict();

export const inspectDecisionSchema = z
  .object({
    notes: z.string().trim().max(2000).optional(),
  })
  .strict()
  .optional();

export const updateEventDetailsSchema = z
  .object({
    eventStartAt: z.string().datetime({ offset: true }).optional(),
    eventEndAt: z.string().datetime({ offset: true }).optional(),
    venueName: z.string().trim().min(1).max(200).optional(),
    locationAddress: z.string().trim().min(1).max(500).optional(),
    agreedDeliverables: z.string().trim().min(1).max(2000).optional(),
  })
  .strict();

export const createChangeOrderSchema = z
  .object({
    changeSummary: z.string().trim().min(1).max(500),
    proposedChanges: z.record(z.unknown()),
    priceDeltaMinor: z.number().int().default(0),
    currency: z.string().length(3).optional().default('INR'),
  })
  .strict();

export const respondChangeOrderSchema = z
  .object({
    decision: z.enum(['approve', 'reject']),
  })
  .strict();
