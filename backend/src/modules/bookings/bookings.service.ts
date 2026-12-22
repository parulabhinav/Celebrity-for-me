import { randomBytes } from 'node:crypto';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { pool, withTransaction } from '../../config/database.js';
import { env } from '../../config/env.js';
import {
  BusinessRuleError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../../shared/errors/index.js';
import { getConfigInt, getConfigJson, getOptionalConfigJson } from '../platform-config/config_schema.js';
import { enqueueJob } from '../jobs/jobRunner.js';
import { notifyUserEmail } from '../notifications/notification.service.js';
import { createOrderForBookingInTx, getActivePaymentProvider } from '../payments/payment.service.js';
import { settleBookingCompletionInTx } from '../payouts/completionSettlement.service.js';
import {
  initiateFullRefundForBookingInTx,
  initiatePartialRefundForBookingInTx,
} from '../refunds/refund.service.js';
import { assertActorCanManageTalentProfile } from '../talent/talent.service.js';
import * as repo from './bookings.repository.js';
import {
  BookingState,
  fromDbBookingStatus,
  validateBookingTransition,
  type BookingActorRole,
} from './bookingStateMachine.js';
import {
  evaluateDateAvailability,
  getNextWeekWindow,
  zonedTimeToEpochMs,
  type AvailabilityBlockRecord,
  type AvailabilityRuleRecord,
} from '../catalog/nextWeekWindow.js';

function assertUuid(id: string, field = 'bookingId'): void {
  if (!z.string().uuid().safeParse(id).success) {
    throw new ValidationError(`Invalid ${field} format`, [
      { field, issue: 'Must be a valid UUID' },
    ]);
  }
}

function generateBookingRef(): string {
  return `CFM-${randomBytes(4).toString('hex').toUpperCase()}`;
}

function getBookingFlowMode(): 'PAY_FIRST' | 'ACCEPT_FIRST' {
  const raw = (process.env.BOOKING_FLOW_MODE ?? env.BOOKING_FLOW_MODE ?? 'ACCEPT_FIRST')
    .trim()
    .toUpperCase();
  return raw === 'PAY_FIRST' ? 'PAY_FIRST' : 'ACCEPT_FIRST';
}

function formatDateOnly(val: Date | string | null | undefined): string | null {
  if (!val) return null;
  if (val instanceof Date) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return String(val).slice(0, 10);
}

function mapBooking(row: repo.BookingRow) {
  const flowMode = getBookingFlowMode();
  const isPostAcceptancePayment =
    row.booking_status === 'pending_payment' && row.talent_responded_at !== null;
  return {
    id: row.id,
    bookingReference: row.booking_reference,
    customerProfileId: row.customer_profile_id,
    talentProfileId: row.talent_profile_id,
    talentAccountId: row.talent_account_id,
    offeringId: row.offering_id,
    serviceCode: row.service_code,
    quoteId: row.quote_id,
    bookingStatus: row.booking_status,
    canonicalState: fromDbBookingStatus(row.booking_status),
    awaitingPaymentAfterAccept: isPostAcceptancePayment,
    flowMode,
    payoutEligibilityStatus: row.payout_eligibility_status,
    paymentStatus:
      row.payment_status ??
      (row.payment_confirmed_at
        ? 'paid'
        : row.booking_status === 'pending_payment'
          ? 'pending'
          : 'not_required'),
    subtotalAmountMinor: Number(row.subtotal_amount_minor),
    platformFeeMinor: Number(row.platform_fee_minor),
    taxAmountMinor: Number(row.tax_amount_minor),
    netPayoutMinor: Number(row.net_payout_minor ?? '0'),
    commissionPercent: Number(row.commission_percent ?? '10'),
    gstPercentOnCommission: Number(row.gst_percent_on_commission ?? '18'),
    totalAmountMinor: Number(row.total_amount_minor),
    currency: row.currency,
    paymentConfirmedAt: row.payment_confirmed_at,
    talentResponseDeadlineAt: row.talent_response_deadline_at,
    talentRespondedAt: row.talent_responded_at,
    requestedDate: formatDateOnly(row.requested_date),
    requestedSlotStart: row.requested_slot_start ?? null,
    requestedSlotEnd: row.requested_slot_end ?? null,
    completedAt: row.completed_at,
    cancelledAt: row.cancelled_at,
    cancellationReason: row.cancellation_reason,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function resolveBookingActor(
  actorUserId: string,
  booking: repo.BookingRow,
  requiredManagerPermission: string,
  client: PoolClient,
): Promise<{ actorRole: BookingActorRole }> {
  const custRes = await client.query<{ id: string }>(
    `SELECT id FROM customer_profiles
     WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL`,
    [booking.customer_profile_id, actorUserId],
  );
  if (custRes.rows.length > 0) {
    return { actorRole: 'customer' };
  }

  const { isOwner } = await assertActorCanManageTalentProfile(
    actorUserId,
    booking.talent_profile_id,
    requiredManagerPermission,
    client,
  );
  return { actorRole: isOwner ? 'talent' : 'manager' };
}

async function applyTransitionInTx(
  client: PoolClient,
  input: {
    booking: repo.BookingRow;
    toState: BookingState;
    actorUserId: string | null;
    actorRole: BookingActorRole;
    reason?: string;
    metadata?: Record<string, unknown>;
    extraSetSql?: string;
    extraParams?: unknown[];
  },
): Promise<repo.BookingRow> {
  const fromState = fromDbBookingStatus(input.booking.booking_status);
  const { nextDbStatus } = validateBookingTransition({
    fromState,
    toState: input.toState,
    actorRole: input.actorRole,
    context: {
      talentResponseDeadlineAt: input.booking.talent_response_deadline_at,
    },
  });

  const extraSql = input.extraSetSql ? `, ${input.extraSetSql}` : '';
  const params = [input.booking.id, nextDbStatus, ...(input.extraParams ?? [])];
  const updatedRes = await client.query<repo.BookingRow>(
    `UPDATE bookings
     SET booking_status = $2 ${extraSql}
     WHERE id = $1
     RETURNING *`,
    params,
  );

  await repo.insertBookingStatusHistory(client, {
    bookingId: input.booking.id,
    fromStatus: input.booking.booking_status,
    toStatus: nextDbStatus,
    actorUserId: input.actorUserId,
    actorType: input.actorRole,
    reason: input.reason,
    metadata: input.metadata,
  });

  return updatedRes.rows[0]!;
}

/**
 * Canonical Phase 5B state transition function validating allowed transitions,
 * actor permissions, and guard conditions inside a PostgreSQL transaction.
 */
export async function transitionBookingState(
  bookingId: string,
  newState: BookingState,
  actor: { userId: string | null; role: BookingActorRole; reason?: string },
) {
  assertUuid(bookingId);

  return withTransaction(async (client) => {
    const booking = await repo.findBookingByIdForUpdate(client, bookingId);
    if (!booking) {
      throw new NotFoundError('Booking not found');
    }

    const updated = await applyTransitionInTx(client, {
      booking,
      toState: newState,
      actorUserId: actor.userId,
      actorRole: actor.role,
      reason: actor.reason,
    });

    return mapBooking(updated);
  });
}

async function lazilyExpireIfPastDeadline(
  client: PoolClient,
  booking: repo.BookingRow,
): Promise<{ booking: repo.BookingRow; expiredNow: boolean }> {
  if (
    booking.booking_status === 'awaiting_talent_response' &&
    booking.talent_response_deadline_at !== null &&
    Date.now() > booking.talent_response_deadline_at.getTime()
  ) {
    const expiredBooking = await applyTransitionInTx(client, {
      booking,
      toState: BookingState.EXPIRED,
      actorUserId: null,
      actorRole: 'system',
      reason: 'Talent response deadline elapsed (lazy expiration check)',
    });
    await client.query(
      `DELETE FROM talent_availability_blocks
       WHERE reference_id = $1 AND block_type IN ('booking_hold', 'booking_confirmed')`,
      [expiredBooking.id],
    );
    const capturedRes = await client.query<{ id: string }>(
      `SELECT id FROM payments WHERE booking_id = $1 AND status = 'captured' LIMIT 1`,
      [expiredBooking.id],
    );
    const hadCapturedPayment = capturedRes.rows.length > 0;
    if (hadCapturedPayment) {
      await initiateFullRefundForBookingInTx(client, getActivePaymentProvider(), {
        bookingId: expiredBooking.id,
        reasonCode: 'booking_expired',
        initiatedByUserId: null,
      });
    }
    const parties = await client.query<{ cust_user_id: string; talent_user_id: string }>(
      `SELECT cp.user_id AS cust_user_id, ta.user_id AS talent_user_id
       FROM bookings b
       JOIN customer_profiles cp ON cp.id = b.customer_profile_id
       JOIN talent_accounts ta ON ta.id = b.talent_account_id
       WHERE b.id = $1`,
      [expiredBooking.id],
    );
    const party = parties.rows[0];
    if (party) {
      await notifyUserEmail(
        {
          userId: party.cust_user_id,
          eventType: 'BOOKING_EXPIRED',
          title: `Booking ${expiredBooking.booking_reference} expired`,
          body: hadCapturedPayment
            ? `Your booking ${expiredBooking.booking_reference} expired because the celebrity did not respond before the deadline. A full refund has been initiated.`
            : `Your booking request ${expiredBooking.booking_reference} expired because the celebrity did not respond before the deadline.`,
          payload: { bookingId: expiredBooking.id },
        },
        client,
      );
      await notifyUserEmail(
        {
          userId: party.talent_user_id,
          eventType: 'BOOKING_EXPIRED',
          title: `Booking request ${expiredBooking.booking_reference} expired`,
          body: `Booking ${expiredBooking.booking_reference} has automatically expired after the response deadline passed without acceptance.`,
          payload: { bookingId: expiredBooking.id },
        },
        client,
      );
    }
    return { booking: expiredBooking, expiredNow: true };
  }

  return { booking, expiredNow: false };
}

export async function createBooking(
  actorUserId: string,
  input: {
    customerProfileId: string;
    talentProfileId: string;
    serviceCode:
      | 'personal_video_shoutout'
      | 'social_media_promotion'
      | 'brand_endorsement'
      | 'live_appearance_event';
    quoteId?: string;
    requestedDate?: string;
    requestedSlotStart?: string;
    requestedSlotEnd?: string;
    shoutoutDetails?: {
      recipientName: string;
      occasion: string;
      messageContext: string;
      licenseType: 'personal' | 'commercial';
      commercialBrief?: string;
      expressDelivery: boolean;
    };
    promotionDetails?: {
      targetPlatform: string;
      deliverableFormat: string;
      campaignRequirements: string;
      scheduledWindowStart?: string;
      scheduledWindowEnd?: string;
      noPerformanceGuaranteeAcknowledged: true;
    };
    endorsementDetails?: {
      campaignScope: string;
      deliverablesSummary: string;
      usageRights: Record<string, unknown>;
      exclusivityTerms?: string;
      milestones: Array<{ title: string; description?: string; dueAt?: string }>;
    };
    eventDetails?: {
      venueName: string;
      locationAddress: string;
      eventStartAt: string;
      eventEndAt: string;
      eventTimezone: string;
      durationMinutes: number;
      agreedDeliverables: string;
    };
  },
) {
  // Validate service-specific payload presence before opening transaction
  if (input.serviceCode === 'personal_video_shoutout') {
    if (input.quoteId) {
      throw new ValidationError('Personal video shoutouts are fixed-price and must not supply quoteId');
    }
    if (!input.shoutoutDetails) {
      throw new ValidationError('shoutoutDetails is required for personal_video_shoutout');
    }
  } else {
    if (!input.quoteId) {
      throw new BusinessRuleError(`Service '${input.serviceCode}' requires an accepted quoteId`);
    }
    if (input.serviceCode === 'social_media_promotion' && !input.promotionDetails) {
      throw new ValidationError('promotionDetails is required for social_media_promotion');
    }
    if (input.serviceCode === 'brand_endorsement' && !input.endorsementDetails) {
      throw new ValidationError('endorsementDetails is required for brand_endorsement');
    }
    if (input.serviceCode === 'live_appearance_event' && !input.eventDetails) {
      throw new ValidationError('eventDetails is required for live_appearance_event');
    }
  }

  // Verify config keys are readable at booking creation
  await getConfigInt('talent_response_ttl_hours');
  const deadlineHours = await getOptionalConfigJson(
    'talent_response_deadline_hours',
    z.number().int().min(24).max(48),
    48,
  );
  const flowMode = getBookingFlowMode();

  return withTransaction(async (client) => {
    const custRes = await client.query<{ id: string }>(
      `SELECT id FROM customer_profiles
       WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL`,
      [input.customerProfileId, actorUserId],
    );
    if (custRes.rows.length === 0) {
      throw new ForbiddenError('Customer profile does not belong to the authenticated user');
    }

    const offeringRes = await client.query<{
      offering_id: string;
      service_id: string;
      talent_account_id: string;
      verification_status: string;
      talent_user_id: string;
      default_delivery_hours: number | null;
      express_delivery_hours: number | null;
      express_enabled: boolean;
      commercial_license_enabled: boolean;
    }>(
      `SELECT tso.id AS offering_id,
              s.id AS service_id,
              ta.id AS talent_account_id,
              ta.verification_status,
              ta.user_id AS talent_user_id,
              tso.default_delivery_hours,
              tso.express_delivery_hours,
              tso.express_enabled,
              tso.commercial_license_enabled
       FROM talent_profiles tp
       JOIN talent_accounts ta ON ta.id = tp.talent_account_id
       JOIN talent_service_offerings tso ON tso.talent_profile_id = tp.id
       JOIN services s ON s.id = tso.service_id
       WHERE tp.id = $1
         AND tp.deleted_at IS NULL
         AND s.code = $2
         AND tso.is_enabled = true
         AND tso.deleted_at IS NULL
       LIMIT 1`,
      [input.talentProfileId, input.serviceCode],
    );
    const offering = offeringRes.rows[0];
    if (!offering) {
      throw new NotFoundError(
        `Enabled offering for '${input.serviceCode}' not found on talent profile`,
      );
    }
    if (offering.verification_status !== 'verified') {
      throw new BusinessRuleError(
        'Bookings can only be placed with verified talent accounts',
        'TALENT_UNVERIFIED',
      );
    }
    if (offering.talent_user_id === actorUserId) {
      throw new BusinessRuleError('Cannot place a booking with your own talent account');
    }

    if (input.requestedDate || input.requestedSlotStart) {
      if (!input.requestedDate) {
        throw new BusinessRuleError(
          'requestedDate is required when selecting an availability time slot',
          'MISSING_BOOKING_DATE',
        );
      }

      const window = getNextWeekWindow();
      if (input.requestedDate <= window.todayIso) {
        throw new BusinessRuleError(
          'Bookings cannot be placed for today or past dates',
          'BOOKING_DATE_IN_PAST',
        );
      }
      if (
        input.requestedDate < window.weekStartDate ||
        input.requestedDate > window.weekEndDate
      ) {
        throw new BusinessRuleError(
          `Bookings can only be placed within next week's window (${window.weekStartDate} to ${window.weekEndDate})`,
          'BOOKING_OUTSIDE_NEXT_WEEK_WINDOW',
        );
      }

      const rulesRes = await client.query<{
        id: string;
        day_of_week: number;
        specific_date: string | null;
        start_time_local: string;
        end_time_local: string;
        timezone: string;
        slot_duration_minutes: number;
        appearance_type: 'online' | 'offline';
        location: string | null;
        is_published: boolean;
      }>(
        `SELECT id, day_of_week, specific_date::text, start_time_local::text, end_time_local::text,
                timezone, slot_duration_minutes, appearance_type, location, is_published
         FROM talent_availability_rules
         WHERE talent_profile_id = $1 AND is_active = true AND is_published = true`,
        [input.talentProfileId],
      );
      const blocksRes = await client.query<{
        id: string;
        block_type: string;
        start_at: Date;
        end_at: Date;
      }>(
        `SELECT id, block_type, start_at, end_at
         FROM talent_availability_blocks
         WHERE talent_profile_id = $1 AND end_at > now()`,
        [input.talentProfileId],
      );
      const pubRes = await client.query<{ id: string }>(
        `SELECT id FROM talent_availability_publications
         WHERE talent_profile_id = $1 AND week_start_date = $2::date
         LIMIT 1`,
        [input.talentProfileId, window.weekStartDate],
      );

      const rules: AvailabilityRuleRecord[] = rulesRes.rows.map((r) => ({
        id: r.id,
        dayOfWeek: r.day_of_week,
        specificDate: r.specific_date,
        startTimeLocal: r.start_time_local,
        endTimeLocal: r.end_time_local,
        timezone: r.timezone,
        slotDurationMinutes: r.slot_duration_minutes,
        appearanceType: r.appearance_type,
        location: r.location,
        isPublished: r.is_published,
      }));
      const blocks: AvailabilityBlockRecord[] = blocksRes.rows.map((b) => ({
        id: b.id,
        blockType: b.block_type,
        startAt: b.start_at,
        endAt: b.end_at,
      }));

      const dateAvailability = evaluateDateAvailability({
        dateIso: input.requestedDate,
        window,
        rules,
        blocks,
        weekExplicitlyPublished: pubRes.rows.length > 0,
      });

      if (dateAvailability.isBlocked) {
        throw new BusinessRuleError(
          'Date is blocked by celebrity',
          'DATE_BLOCKED_BY_CELEBRITY',
        );
      }

      if (dateAvailability.slots.length === 0) {
        throw new BusinessRuleError(
          dateAvailability.reason ?? 'No availability published for this date',
          'NO_AVAILABILITY_FOR_DATE',
        );
      }

      if (input.requestedSlotStart) {
        const normalizedStart = input.requestedSlotStart.slice(0, 5);
        const conflictCheck = await client.query<{ id: string }>(
          `SELECT id FROM bookings
           WHERE talent_profile_id = $1
             AND requested_date = $2::date
             AND requested_slot_start = $3
             AND booking_status IN (
               'awaiting_talent_response',
               'pending_payment',
               'accepted',
               'in_progress',
               'delivered',
               'under_inspection',
               'completed'
             )
           LIMIT 1`,
          [input.talentProfileId, input.requestedDate, normalizedStart],
        );
        if (conflictCheck.rows.length > 0) {
          throw new ConflictError('Slot already taken.');
        }

        const matchingSlot = dateAvailability.slots.find(
          (slot) => slot.startTimeLocal === normalizedStart,
        );
        if (!matchingSlot) {
          throw new BusinessRuleError(
            'Selected time slot is unavailable or blocked by celebrity',
            'SLOT_UNAVAILABLE',
          );
        }
      }
    }

    let subtotalMinor = 0;
    let currency = 'INR';

    if (input.serviceCode === 'personal_video_shoutout') {
      const tiersRes = await client.query<{
        tier_type: string;
        amount_minor: string;
        currency: string;
      }>(
        `SELECT tier_type, amount_minor::text, currency
         FROM service_pricing_tiers
         WHERE offering_id = $1 AND is_active = true`,
        [offering.offering_id],
      );
      const tierMap = new Map(tiersRes.rows.map((r) => [r.tier_type, r]));
      const shoutout = input.shoutoutDetails!;

      if (shoutout.licenseType === 'commercial') {
        if (!offering.commercial_license_enabled) {
          throw new BusinessRuleError('Talent does not offer commercial shoutout licenses');
        }
        const commTier = tierMap.get('shoutout_commercial_base');
        if (!commTier) {
          throw new BusinessRuleError('Commercial shoutout pricing tier is not configured');
        }
        subtotalMinor = Number(commTier.amount_minor);
        currency = commTier.currency;
      } else {
        const baseTier = tierMap.get('shoutout_personal_base');
        if (!baseTier) {
          throw new BusinessRuleError('Personal shoutout base pricing tier is not configured');
        }
        subtotalMinor = Number(baseTier.amount_minor);
        currency = baseTier.currency;
      }

      if (shoutout.expressDelivery) {
        if (!offering.express_enabled) {
          throw new BusinessRuleError('Express delivery is not enabled for this offering');
        }
        const expressTier = tierMap.get('shoutout_express_surcharge');
        if (expressTier) {
          subtotalMinor += Number(expressTier.amount_minor);
        }
      }
    } else {
      const quoteRes = await client.query<{
        id: string;
        customer_profile_id: string;
        talent_profile_id: string;
        service_code: string;
        status: string;
        current_amount_minor: string | null;
        currency: string;
      }>(
        `SELECT id, customer_profile_id, talent_profile_id, service_code, status,
                current_amount_minor::text, currency
         FROM quotes WHERE id = $1 FOR UPDATE`,
        [input.quoteId!],
      );
      const quote = quoteRes.rows[0];
      if (!quote) {
        throw new NotFoundError('Referenced quote not found');
      }
      if (
        quote.customer_profile_id !== input.customerProfileId ||
        quote.talent_profile_id !== input.talentProfileId ||
        quote.service_code !== input.serviceCode
      ) {
        throw new BusinessRuleError(
          'Quote does not match customerProfileId, talentProfileId, or serviceCode',
        );
      }
      if (quote.status !== 'quote_accepted' || quote.current_amount_minor === null) {
        throw new BusinessRuleError('Quote must be accepted before creating a booking');
      }

      const existingForQuote = await client.query<{ id: string }>(
        `SELECT id FROM bookings WHERE quote_id = $1 LIMIT 1`,
        [quote.id],
      );
      if (existingForQuote.rows.length > 0) {
        throw new ConflictError('A booking has already been created for this quote');
      }

      subtotalMinor = Number(quote.current_amount_minor);
      currency = quote.currency;
    }

    const initialStatus =
      flowMode === 'ACCEPT_FIRST' ? 'awaiting_talent_response' : 'pending_payment';
    const initialPaymentStatus = flowMode === 'ACCEPT_FIRST' ? 'not_required' : 'pending';
    const acceptFirstHours = flowMode === 'ACCEPT_FIRST' ? deadlineHours : null;

    let booking: repo.BookingRow;
    try {
      const insertRes = await client.query<repo.BookingRow>(
        `INSERT INTO bookings (
           booking_reference, customer_profile_id, talent_profile_id, talent_account_id,
           offering_id, service_id, service_code, quote_id,
           booking_status, payment_status, payout_eligibility_status,
           subtotal_amount_minor, total_amount_minor, currency,
           talent_response_deadline_at, requested_date, requested_slot_start, requested_slot_end,
           created_by_user_id
         ) VALUES (
           $1, $2, $3, $4,
           $5, $6, $7, $8,
           $9, $10, 'not_eligible',
           $11, $11, $12,
           CASE WHEN $13::int IS NOT NULL THEN now() + make_interval(hours => $13::int) ELSE NULL END,
           $14::date, $15, $16,
           $17
         ) RETURNING *`,
        [
          generateBookingRef(),
          input.customerProfileId,
          input.talentProfileId,
          offering.talent_account_id,
          offering.offering_id,
          offering.service_id,
          input.serviceCode,
          input.quoteId ?? null,
          initialStatus,
          initialPaymentStatus,
          subtotalMinor,
          currency,
          acceptFirstHours,
          input.requestedDate ?? null,
          input.requestedSlotStart ? input.requestedSlotStart.slice(0, 5) : null,
          input.requestedSlotEnd ? input.requestedSlotEnd.slice(0, 5) : null,
          actorUserId,
        ],
      );
      booking = insertRes.rows[0]!;
    } catch (err) {
      const pgErr = err as { code?: string; constraint?: string };
      if (pgErr?.code === '23505') {
        throw new ConflictError('Slot already taken.');
      }
      throw err;
    }

    if (input.serviceCode === 'personal_video_shoutout') {
      const s = input.shoutoutDetails!;
      const slaHours = s.expressDelivery
        ? (offering.express_delivery_hours ?? 24)
        : (offering.default_delivery_hours ?? 72);
      await client.query(
        `INSERT INTO booking_shoutout_details (
           booking_id, recipient_name, occasion, message_context,
           license_type, commercial_brief, express_delivery, delivery_deadline_hours
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          booking.id,
          s.recipientName,
          s.occasion,
          s.messageContext,
          s.licenseType,
          s.commercialBrief ?? null,
          s.expressDelivery,
          slaHours,
        ],
      );
    } else if (input.serviceCode === 'social_media_promotion') {
      const p = input.promotionDetails!;
      await client.query(
        `INSERT INTO booking_promotion_details (
           booking_id, target_platform, deliverable_format, campaign_requirements,
           scheduled_window_start, scheduled_window_end, no_performance_guarantee_acknowledged
         ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          booking.id,
          p.targetPlatform,
          p.deliverableFormat,
          p.campaignRequirements,
          p.scheduledWindowStart ?? null,
          p.scheduledWindowEnd ?? null,
          p.noPerformanceGuaranteeAcknowledged,
        ],
      );
    } else if (input.serviceCode === 'brand_endorsement') {
      const e = input.endorsementDetails!;
      await client.query(
        `INSERT INTO booking_endorsement_details (
           booking_id, campaign_scope, deliverables_summary, usage_rights_json, exclusivity_terms
         ) VALUES ($1, $2, $3, $4::jsonb, $5)`,
        [
          booking.id,
          e.campaignScope,
          e.deliverablesSummary,
          JSON.stringify(e.usageRights),
          e.exclusivityTerms ?? null,
        ],
      );

      for (let idx = 0; idx < e.milestones.length; idx++) {
        const m = e.milestones[idx]!;
        await client.query(
          `INSERT INTO booking_milestones (booking_id, sequence_no, title, description, due_at)
           VALUES ($1, $2, $3, $4, $5)`,
          [booking.id, idx + 1, m.title, m.description ?? null, m.dueAt ?? null],
        );
      }
    } else if (input.serviceCode === 'live_appearance_event') {
      const ev = input.eventDetails!;
      await client.query(
        `INSERT INTO booking_event_details (
           booking_id, venue_name, location_address, event_start_at, event_end_at,
           event_timezone, duration_minutes, agreed_deliverables
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          booking.id,
          ev.venueName,
          ev.locationAddress,
          ev.eventStartAt,
          ev.eventEndAt,
          ev.eventTimezone,
          ev.durationMinutes,
          ev.agreedDeliverables,
        ],
      );
    }

    await repo.insertBookingStatusHistory(client, {
      bookingId: booking.id,
      fromStatus: null,
      toStatus: initialStatus,
      actorUserId,
      actorType: 'customer',
      reason:
        flowMode === 'ACCEPT_FIRST'
          ? 'Booking request sent; awaiting celebrity acceptance before payment'
          : 'Booking created; awaiting payment',
    });

    let paymentOrder: Awaited<ReturnType<typeof createOrderForBookingInTx>> | null = null;
    if (flowMode === 'ACCEPT_FIRST') {
      if (booking.talent_response_deadline_at) {
        await enqueueJob(client, {
          jobType: 'booking_expiry',
          idempotencyKey: `booking_expiry:${booking.id}`,
          payload: { bookingId: booking.id },
          runAt: booking.talent_response_deadline_at,
        });
      }
      await notifyUserEmail(
        {
          userId: offering.talent_user_id,
          eventType: 'BOOKING_NEW_REQUEST',
          title: `New booking request ${booking.booking_reference}`,
          body: `You have a new booking request (${booking.booking_reference}). Please accept or reject within ${deadlineHours} hours.`,
          payload: { bookingId: booking.id },
        },
        client,
      );
    } else {
      paymentOrder = await createOrderForBookingInTx(client, {
        bookingId: booking.id,
        bookingReference: booking.booking_reference,
        amountMinor: Number(booking.total_amount_minor),
        currency: booking.currency,
      });
    }

    const history = await repo.getStatusHistory(booking.id, client);
    return {
      ...mapBooking(booking),
      paymentOrder,
      statusHistory: history,
    };
  });
}

export async function listScopedBookings(actorUserId: string, statusFilter?: string) {
  return withTransaction(async (client) => {
    const validStatus =
      statusFilter && statusFilter.trim().length > 0 ? statusFilter.trim() : null;
    const params: unknown[] = [actorUserId];
    let statusSql = '';
    if (validStatus) {
      if (validStatus === 'awaiting_payment') {
        statusSql = `AND b.booking_status = 'pending_payment'`;
      } else {
        params.push(validStatus);
        statusSql = `AND b.booking_status = $2`;
      }
    }

    const res = await client.query<repo.BookingRow>(
      `SELECT DISTINCT b.*
       FROM bookings b
       LEFT JOIN customer_profiles cp ON cp.id = b.customer_profile_id
       LEFT JOIN talent_accounts ta ON ta.id = b.talent_account_id
       LEFT JOIN talent_managers tm ON tm.talent_account_id = ta.id
         AND tm.manager_user_id = $1
         AND tm.status = 'active'
         AND (tm.talent_profile_id IS NULL OR tm.talent_profile_id = b.talent_profile_id)
       LEFT JOIN manager_permissions mp ON mp.talent_manager_id = tm.id
       LEFT JOIN permissions p ON p.id = mp.permission_id AND p.code = 'booking:read_own_scoped'
       WHERE ((cp.user_id = $1 AND cp.deleted_at IS NULL)
          OR ta.user_id = $1
          OR p.id IS NOT NULL)
         ${statusSql}
       ORDER BY b.created_at DESC`,
      params,
    );

    const results = [];
    for (const row of res.rows) {
      const { booking } = await lazilyExpireIfPastDeadline(client, row);
      results.push(mapBooking(booking));
    }
    return results;
  });
}

export async function getBookingDetail(actorUserId: string, bookingId: string) {
  assertUuid(bookingId);

  return withTransaction(async (client) => {
    const locked = await repo.findBookingByIdForUpdate(client, bookingId);
    if (!locked) {
      throw new NotFoundError('Booking not found');
    }

    await resolveBookingActor(actorUserId, locked, 'booking:read_own_scoped', client);
    const { booking } = await lazilyExpireIfPastDeadline(client, locked);

    const history = await repo.getStatusHistory(booking.id, client);
    const milestonesRes = await client.query(
      `SELECT * FROM booking_milestones WHERE booking_id = $1 ORDER BY sequence_no ASC`,
      [booking.id],
    );
    const deliverablesRes = await client.query(
      `SELECT * FROM booking_deliverables WHERE booking_id = $1 ORDER BY submitted_at ASC`,
      [booking.id],
    );
    const inspectionsRes = await client.query(
      `SELECT * FROM inspections WHERE booking_id = $1 ORDER BY created_at DESC`,
      [booking.id],
    );

    return {
      ...mapBooking(booking),
      statusHistory: history,
      milestones: milestonesRes.rows,
      deliverables: deliverablesRes.rows,
      inspections: inspectionsRes.rows,
    };
  });
}

export async function acceptBooking(actorUserId: string, bookingId: string) {
  assertUuid(bookingId);

  const outcome = await withTransaction(async (client) => {
    const booking = await repo.findBookingByIdForUpdate(client, bookingId);
    if (!booking) {
      throw new NotFoundError('Booking not found');
    }

    const { actorRole } = await resolveBookingActor(
      actorUserId,
      booking,
      'booking:accept_reject',
      client,
    );

    // Check role BEFORE expiry so customer attempting to accept always gets 403
    if (actorRole !== 'talent' && actorRole !== 'manager') {
      throw new ForbiddenError('Only the talent or an authorized manager can accept a booking');
    }

    const { booking: maybeExpired, expiredNow } = await lazilyExpireIfPastDeadline(client, booking);
    if (expiredNow) {
      return { expired: true as const };
    }

    const needsPaymentAfterAccept = maybeExpired.payment_confirmed_at === null;
    const updated = await applyTransitionInTx(client, {
      booking: maybeExpired,
      toState: needsPaymentAfterAccept ? BookingState.AWAITING_PAYMENT : BookingState.ACCEPTED,
      actorUserId,
      actorRole,
      reason: needsPaymentAfterAccept
        ? 'Celebrity accepted. Please complete payment to confirm.'
        : 'Talent accepted booking',
      extraSetSql: needsPaymentAfterAccept
        ? "talent_responded_at = now(), payment_status = 'pending'"
        : 'talent_responded_at = now()',
    });

    let paymentOrder: Awaited<ReturnType<typeof createOrderForBookingInTx>> | null = null;
    if (needsPaymentAfterAccept) {
      paymentOrder = await createOrderForBookingInTx(client, {
        bookingId: updated.id,
        bookingReference: updated.booking_reference,
        amountMinor: Number(updated.total_amount_minor),
        currency: updated.currency,
      });
    }

    // Lock the requested calendar slot inside talent_availability_blocks on acceptance
    const acceptedDateIso = formatDateOnly(updated.requested_date);
    if (acceptedDateIso && updated.requested_slot_start) {
      const slotStart = updated.requested_slot_start.slice(0, 5);
      const startMs = zonedTimeToEpochMs(acceptedDateIso, `${slotStart}:00`, 'Asia/Kolkata');
      let endMs = updated.requested_slot_end
        ? zonedTimeToEpochMs(acceptedDateIso, `${updated.requested_slot_end.slice(0, 5)}:00`, 'Asia/Kolkata')
        : startMs + 30 * 60 * 1000;
      if (endMs <= startMs) {
        endMs = startMs + 30 * 60 * 1000;
      }
      await client.query(
        `INSERT INTO talent_availability_blocks (
           talent_profile_id, block_type, reference_id, start_at, end_at, reason
         ) VALUES ($1, 'booking_hold', $2, $3::timestamptz, $4::timestamptz, $5)
         ON CONFLICT DO NOTHING`,
        [
          updated.talent_profile_id,
          updated.id,
          new Date(startMs).toISOString(),
          new Date(endMs).toISOString(),
          `Reserved by booking ${updated.booking_reference}`,
        ],
      );
    }

    const custUser = await client.query<{ user_id: string }>(
      `SELECT user_id FROM customer_profiles WHERE id = $1`,
      [updated.customer_profile_id],
    );
    if (custUser.rows[0]) {
      await notifyUserEmail(
        {
          userId: custUser.rows[0].user_id,
          eventType: needsPaymentAfterAccept ? 'BOOKING_ACCEPTED_PAYMENT_REQUIRED' : 'BOOKING_ACCEPTED',
          title: `Booking ${updated.booking_reference} accepted`,
          body: needsPaymentAfterAccept
            ? 'Celebrity accepted. Please complete payment to confirm.'
            : `Your booking ${updated.booking_reference} has been accepted by the talent.`,
          payload: { bookingId: updated.id },
        },
        client,
      );
    }

    const history = await repo.getStatusHistory(updated.id, client);
    return {
      expired: false as const,
      booking: { ...mapBooking(updated), ...(paymentOrder ? { paymentOrder } : {}) },
      statusHistory: history,
    };
  });

  if (outcome.expired) {
    throw new BusinessRuleError(
      'Cannot accept booking after the 24-hour talent response deadline',
      'BOOKING_EXPIRED',
    );
  }

  return {
    ...outcome.booking,
    statusHistory: outcome.statusHistory,
  };
}

export async function rejectBooking(actorUserId: string, bookingId: string, reason?: string) {
  assertUuid(bookingId);

  const outcome = await withTransaction(async (client) => {
    const booking = await repo.findBookingByIdForUpdate(client, bookingId);
    if (!booking) {
      throw new NotFoundError('Booking not found');
    }

    const { actorRole } = await resolveBookingActor(
      actorUserId,
      booking,
      'booking:accept_reject',
      client,
    );
    if (actorRole !== 'talent' && actorRole !== 'manager') {
      throw new ForbiddenError('Only the talent or an authorized manager can reject a booking');
    }

    const { booking: maybeExpired, expiredNow } = await lazilyExpireIfPastDeadline(client, booking);
    if (expiredNow) {
      return { expired: true as const };
    }

    const updated = await applyTransitionInTx(client, {
      booking: maybeExpired,
      toState: BookingState.REJECTED,
      actorUserId,
      actorRole,
      reason: reason ?? 'Talent rejected booking',
      extraSetSql: 'talent_responded_at = now()',
    });

    await client.query(
      `DELETE FROM talent_availability_blocks
       WHERE reference_id = $1 AND block_type IN ('booking_hold', 'booking_confirmed')`,
      [updated.id],
    );

    const capturedPay = await client.query<{ id: string }>(
      `SELECT id FROM payments WHERE booking_id = $1 AND status = 'captured' LIMIT 1`,
      [updated.id],
    );
    const refund =
      capturedPay.rows.length > 0
        ? await initiateFullRefundForBookingInTx(client, getActivePaymentProvider(), {
            bookingId: updated.id,
            reasonCode: 'talent_rejected',
            initiatedByUserId: actorUserId,
          })
        : null;

    const custUser = await client.query<{ user_id: string }>(
      `SELECT user_id FROM customer_profiles WHERE id = $1`,
      [updated.customer_profile_id],
    );
    if (custUser.rows[0]) {
      await notifyUserEmail(
        {
          userId: custUser.rows[0].user_id,
          eventType: 'BOOKING_REJECTED',
          title: `Booking ${updated.booking_reference} rejected`,
          body: `Your booking ${updated.booking_reference} was declined by the talent. A full refund has been initiated.`,
          payload: { bookingId: updated.id },
        },
        client,
      );
    }

    const history = await repo.getStatusHistory(updated.id, client);
    return { expired: false as const, booking: mapBooking(updated), refund, statusHistory: history };
  });

  if (outcome.expired) {
    throw new BusinessRuleError(
      'Booking already expired past the 24-hour talent response deadline',
      'BOOKING_EXPIRED',
    );
  }

  return {
    ...outcome.booking,
    refund: outcome.refund,
    statusHistory: outcome.statusHistory,
  };
}

export async function cancelBooking(actorUserId: string, bookingId: string, reason?: string) {
  assertUuid(bookingId);

  const cancellationPolicySchema = z
    .object({
      defaultRefundPercent: z.number().min(0).max(100),
    })
    .passthrough();

  return withTransaction(async (client) => {
    const booking = await repo.findBookingByIdForUpdate(client, bookingId);
    if (!booking) {
      throw new NotFoundError('Booking not found');
    }

    const { actorRole } = await resolveBookingActor(
      actorUserId,
      booking,
      'booking:accept_reject',
      client,
    );

    const policy = await getOptionalConfigJson(
      'cancellation_policy',
      cancellationPolicySchema,
      { defaultRefundPercent: 100 },
      client,
    );

    const effectiveReason =
      reason?.trim() || (actorRole === 'customer' ? 'Cancelled by customer' : 'Booking cancelled');

    const updated = await applyTransitionInTx(client, {
      booking,
      toState: BookingState.CANCELLED,
      actorUserId,
      actorRole,
      reason: effectiveReason,
      extraSetSql: 'cancelled_at = now(), cancellation_reason = $3',
      extraParams: [effectiveReason],
    });

    await client.query(
      `DELETE FROM talent_availability_blocks
       WHERE reference_id = $1 AND block_type IN ('booking_hold', 'booking_confirmed')`,
      [updated.id],
    );

    const provider = getActivePaymentProvider();
    let refund: { refundId: string; amountMinor: number } | null = null;

    if (policy.defaultRefundPercent >= 100) {
      refund = await initiateFullRefundForBookingInTx(client, provider, {
        bookingId: updated.id,
        reasonCode: 'booking_cancelled',
        initiatedByUserId: actorUserId,
      });
    } else if (policy.defaultRefundPercent > 0) {
      const payRes = await client.query<{
        captured_amount_minor: string;
        refunded_amount_minor: string;
      }>(
        `SELECT captured_amount_minor::text, refunded_amount_minor::text
         FROM payments
         WHERE booking_id = $1 AND status IN ('captured', 'partially_refunded')
         ORDER BY created_at DESC
         LIMIT 1`,
        [updated.id],
      );
      const payRow = payRes.rows[0];
      if (payRow) {
        const remaining =
          Number(payRow.captured_amount_minor) - Number(payRow.refunded_amount_minor);
        const partialMinor = Math.round((remaining * policy.defaultRefundPercent) / 100);
        if (partialMinor > 0) {
          refund = await initiatePartialRefundForBookingInTx(client, provider, {
            bookingId: updated.id,
            amountMinor: partialMinor,
            reasonCode: 'booking_cancelled',
            initiatedByUserId: actorUserId,
          });
        }
      }
    }

    const partiesRes = await client.query<{ cust_user_id: string; talent_user_id: string }>(
      `SELECT cp.user_id AS cust_user_id, ta.user_id AS talent_user_id
       FROM bookings b
       JOIN customer_profiles cp ON cp.id = b.customer_profile_id
       JOIN talent_accounts ta ON ta.id = b.talent_account_id
       WHERE b.id = $1`,
      [updated.id],
    );
    const party = partiesRes.rows[0];
    if (party) {
      const refundNote = refund ? ' A refund has been initiated.' : '';
      await notifyUserEmail(
        {
          userId: party.cust_user_id,
          eventType: 'BOOKING_CANCELLED',
          title: `Booking ${updated.booking_reference} cancelled`,
          body: `Booking ${updated.booking_reference} has been cancelled.${refundNote}`,
          payload: { bookingId: updated.id, refundId: refund?.refundId ?? null },
        },
        client,
      );
      await notifyUserEmail(
        {
          userId: party.talent_user_id,
          eventType: 'BOOKING_CANCELLED',
          title: `Booking ${updated.booking_reference} cancelled`,
          body: `Booking ${updated.booking_reference} has been cancelled.`,
          payload: { bookingId: updated.id },
        },
        client,
      );
    }

    const history = await repo.getStatusHistory(updated.id, client);
    return {
      ...mapBooking(updated),
      refund,
      statusHistory: history,
    };
  });
}

export async function deliverBooking(
  actorUserId: string,
  bookingId: string,
  input: {
    deliverableType: string;
    milestoneId?: string;
    mediaAssetId?: string;
    externalUrl?: string;
    notes?: string;
    metadata: Record<string, unknown>;
  },
) {
  assertUuid(bookingId);

  return withTransaction(async (client) => {
    const booking = await repo.findBookingByIdForUpdate(client, bookingId);
    if (!booking) {
      throw new NotFoundError('Booking not found');
    }

    const { actorRole } = await resolveBookingActor(
      actorUserId,
      booking,
      'booking:upload_deliverable',
      client,
    );
    if (actorRole !== 'talent' && actorRole !== 'manager') {
      throw new ForbiddenError('Only talent or authorized manager can submit deliverables');
    }

    if (input.mediaAssetId) {
      const mediaRes = await client.query<{ id: string; scan_status: string }>(
        `SELECT id, scan_status FROM media_assets WHERE id = $1 AND deleted_at IS NULL`,
        [input.mediaAssetId],
      );
      const media = mediaRes.rows[0];
      if (!media) {
        throw new NotFoundError('Referenced mediaAssetId not found');
      }
      if (media.scan_status !== 'clean') {
        throw new BusinessRuleError(
          `Deliverable media must pass malware scan before delivery (current: ${media.scan_status})`,
          'MEDIA_NOT_CLEAN',
        );
      }
    }

    // Move ACCEPTED/IN_FULFILMENT/REVISION_REQUESTED -> DELIVERED -> INSPECTION
    const deliveredBooking = await applyTransitionInTx(client, {
      booking,
      toState: BookingState.DELIVERED,
      actorUserId,
      actorRole,
      reason: 'Deliverable submitted',
    });

    if (input.milestoneId) {
      const mRes = await client.query<{ id: string }>(
        `UPDATE booking_milestones
         SET status = 'submitted'
         WHERE id = $1 AND booking_id = $2
         RETURNING id`,
        [input.milestoneId, booking.id],
      );
      if (mRes.rows.length === 0) {
        throw new NotFoundError('Milestone not found on this booking');
      }
    }

    const deliverableRes = await client.query(
      `INSERT INTO booking_deliverables (
         booking_id, milestone_id, submitted_by_user_id, deliverable_type,
         media_asset_id, external_url, notes, metadata_json
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
       RETURNING *`,
      [
        booking.id,
        input.milestoneId ?? null,
        actorUserId,
        input.deliverableType,
        input.mediaAssetId ?? null,
        input.externalUrl ?? null,
        input.notes ?? null,
        JSON.stringify(input.metadata),
      ],
    );

    const inspectionTypeMap: Record<string, string> = {
      personal_video_shoutout: 'deliverable_review',
      social_media_promotion: 'evidence_review',
      brand_endorsement: input.milestoneId ? 'milestone_gate' : 'final_booking_gate',
      live_appearance_event: 'attendance_confirmation',
    };

    const inspectionWindows = await getConfigJson(
      'inspection_window_hours',
      z.record(z.number().nonnegative()),
      client,
    );
    const windowHours = inspectionWindows[booking.service_code] ?? 72;
    const inspectionDeadlineAt = new Date(Date.now() + windowHours * 60 * 60 * 1000);

    const inspectionRes = await client.query(
      `INSERT INTO inspections (
         booking_id, milestone_id, inspection_type, status, inspection_deadline_at
       ) VALUES ($1, $2, $3, 'pending', $4)
       RETURNING *`,
      [
        booking.id,
        input.milestoneId ?? null,
        inspectionTypeMap[booking.service_code] ?? 'deliverable_review',
        inspectionDeadlineAt,
      ],
    );

    const underInspection = await applyTransitionInTx(client, {
      booking: deliveredBooking,
      toState: BookingState.INSPECTION,
      actorUserId: null,
      actorRole: 'system',
      reason: 'Inspection window opened',
    });

    const history = await repo.getStatusHistory(underInspection.id, client);
    return {
      ...mapBooking(underInspection),
      deliverable: deliverableRes.rows[0],
      inspection: inspectionRes.rows[0],
      statusHistory: history,
    };
  });
}

export async function completeBooking(
  actorUserId: string,
  bookingId: string,
  notes?: string,
) {
  assertUuid(bookingId);

  return withTransaction(async (client) => {
    const booking = await repo.findBookingByIdForUpdate(client, bookingId);
    if (!booking) {
      throw new NotFoundError('Booking not found');
    }

    const { actorRole } = await resolveBookingActor(
      actorUserId,
      booking,
      'booking:upload_deliverable',
      client,
    );
    if (actorRole !== 'talent' && actorRole !== 'manager') {
      throw new ForbiddenError('Only the celebrity or an authorized manager can mark a booking completed');
    }

    if (booking.payment_confirmed_at === null) {
      throw new BusinessRuleError(
        'Cannot complete booking before customer payment is captured',
        'PAYMENT_REQUIRED',
      );
    }

    await applyTransitionInTx(client, {
      booking,
      toState: BookingState.COMPLETED,
      actorUserId,
      actorRole,
      reason: notes?.trim() || 'Marked completed by celebrity',
      extraSetSql: "completed_at = COALESCE(completed_at, now()), payout_eligibility_status = 'pending_clearance'",
    });

    // Ensure baseline completion deliverable & approved inspection audit rows exist
    const delivCountRes = await client.query<{ total: string }>(
      `SELECT COUNT(*)::text AS total FROM booking_deliverables WHERE booking_id = $1`,
      [booking.id],
    );
    if (Number(delivCountRes.rows[0]?.total ?? '0') === 0) {
      const deliverableTypeMap: Record<string, string> = {
        personal_video_shoutout: 'video_shoutout',
        social_media_promotion: 'social_post_evidence',
        brand_endorsement: 'endorsement_asset',
        live_appearance_event: 'event_attendance_confirmation',
      };
      await client.query(
        `INSERT INTO booking_deliverables (
           booking_id, submitted_by_user_id, deliverable_type, notes, metadata_json
         ) VALUES ($1, $2, $3, $4, '{"source":"celebrity_complete"}'::jsonb)`,
        [
          booking.id,
          actorUserId,
          deliverableTypeMap[booking.service_code] ?? 'video_shoutout',
          notes?.trim() || 'Completed by celebrity',
        ],
      );
    }

    await client.query(
      `UPDATE booking_milestones SET status = 'approved' WHERE booking_id = $1 AND status <> 'approved'`,
      [booking.id],
    );

    const inspCountRes = await client.query<{ total: string }>(
      `SELECT COUNT(*)::text AS total FROM inspections WHERE booking_id = $1`,
      [booking.id],
    );
    if (Number(inspCountRes.rows[0]?.total ?? '0') === 0) {
      await client.query(
        `INSERT INTO inspections (
           booking_id, inspection_type, status, decided_by_user_id, decision_notes, decided_at
         ) VALUES ($1, 'deliverable_review', 'approved', $2, $3, now())`,
        [booking.id, actorUserId, notes?.trim() || 'Confirmed at completion'],
      );
    } else {
      await client.query(
        `UPDATE inspections
         SET status = 'approved',
             decided_by_user_id = COALESCE(decided_by_user_id, $2),
             decided_at = COALESCE(decided_at, now())
         WHERE booking_id = $1 AND status = 'pending'`,
        [booking.id, actorUserId],
      );
    }

    const payoutBreakdown = await settleBookingCompletionInTx(client, booking.id);
    const refreshed = (await repo.findBookingByIdForUpdate(client, booking.id))!;

    const partiesRes = await client.query<{ cust_user_id: string; talent_user_id: string }>(
      `SELECT cp.user_id AS cust_user_id, ta.user_id AS talent_user_id
       FROM bookings b
       JOIN customer_profiles cp ON cp.id = b.customer_profile_id
       JOIN talent_accounts ta ON ta.id = b.talent_account_id
       WHERE b.id = $1`,
      [booking.id],
    );
    const party = partiesRes.rows[0];
    if (party) {
      await notifyUserEmail(
        {
          userId: party.cust_user_id,
          eventType: 'BOOKING_COMPLETED',
          title: `Booking ${refreshed.booking_reference} completed`,
          body: `Your booking ${refreshed.booking_reference} has been marked completed by the celebrity.`,
          payload: { bookingId: refreshed.id },
        },
        client,
      );
      await notifyUserEmail(
        {
          userId: party.talent_user_id,
          eventType: 'BOOKING_COMPLETED',
          title: `Payout calculated for ${refreshed.booking_reference}`,
          body: `Booking ${refreshed.booking_reference} is completed. Payout eligibility: ${payoutBreakdown.eligibility.payoutEligibilityStatus}.`,
          payload: { bookingId: refreshed.id },
        },
        client,
      );
    }

    const history = await repo.getStatusHistory(refreshed.id, client);
    return {
      ...mapBooking(refreshed),
      payoutBreakdown,
      statusHistory: history,
    };
  });
}

export async function approveInspection(
  actorUserId: string,
  bookingId: string,
  notes?: string,
) {
  assertUuid(bookingId);

  return withTransaction(async (client) => {
    const booking = await repo.findBookingByIdForUpdate(client, bookingId);
    if (!booking) {
      throw new NotFoundError('Booking not found');
    }

    const { actorRole } = await resolveBookingActor(
      actorUserId,
      booking,
      'booking:read_own_scoped',
      client,
    );
    if (actorRole !== 'customer') {
      throw new ForbiddenError('Only the customer can approve inspection');
    }

    const inspRes = await client.query<{ id: string; milestone_id: string | null }>(
      `UPDATE inspections
       SET status = 'approved',
           decided_by_user_id = $2,
           decision_notes = $3,
           decided_at = now()
       WHERE id = (
         SELECT id FROM inspections
         WHERE booking_id = $1 AND status = 'pending'
         ORDER BY created_at DESC LIMIT 1
       )
       RETURNING id, milestone_id`,
      [booking.id, actorUserId, notes ?? null],
    );

    const clearedInsp = inspRes.rows[0];
    if (clearedInsp?.milestone_id) {
      await client.query(
        `UPDATE booking_milestones SET status = 'approved' WHERE id = $1`,
        [clearedInsp.milestone_id],
      );
    }

    const updated = await applyTransitionInTx(client, {
      booking,
      toState: BookingState.COMPLETED,
      actorUserId,
      actorRole,
      reason: notes ?? 'Inspection approved by customer',
      extraSetSql: "completed_at = now(), payout_eligibility_status = 'pending_clearance'",
    });

    const payoutBreakdown = await settleBookingCompletionInTx(client, updated.id);
    const refreshed = (await repo.findBookingByIdForUpdate(client, updated.id))!;

    const history = await repo.getStatusHistory(refreshed.id, client);
    return {
      ...mapBooking(refreshed),
      payoutBreakdown,
      statusHistory: history,
    };
  });
}

export async function rejectInspection(
  actorUserId: string,
  bookingId: string,
  notes?: string,
) {
  assertUuid(bookingId);

  return withTransaction(async (client) => {
    const booking = await repo.findBookingByIdForUpdate(client, bookingId);
    if (!booking) {
      throw new NotFoundError('Booking not found');
    }

    const { actorRole } = await resolveBookingActor(
      actorUserId,
      booking,
      'booking:read_own_scoped',
      client,
    );
    if (actorRole !== 'customer') {
      throw new ForbiddenError('Only the customer can request deliverable revision');
    }

    const inspRes = await client.query<{ id: string; milestone_id: string | null }>(
      `UPDATE inspections
       SET status = 'revision_requested',
           decided_by_user_id = $2,
           decision_notes = $3,
           decided_at = now()
       WHERE id = (
         SELECT id FROM inspections
         WHERE booking_id = $1 AND status = 'pending'
         ORDER BY created_at DESC LIMIT 1
       )
       RETURNING id, milestone_id`,
      [booking.id, actorUserId, notes ?? null],
    );

    const rejectedInsp = inspRes.rows[0];
    if (rejectedInsp?.milestone_id) {
      await client.query(
        `UPDATE booking_milestones SET status = 'revision_requested' WHERE id = $1`,
        [rejectedInsp.milestone_id],
      );
    }

    const updated = await applyTransitionInTx(client, {
      booking,
      toState: BookingState.REVISION_REQUESTED,
      actorUserId,
      actorRole,
      reason: notes ?? 'Customer requested deliverable revision',
    });

    const history = await repo.getStatusHistory(updated.id, client);
    return {
      ...mapBooking(updated),
      statusHistory: history,
    };
  });
}

export async function updateLiveEventDetails(
  actorUserId: string,
  bookingId: string,
  input: {
    eventStartAt?: string;
    eventEndAt?: string;
    venueName?: string;
    locationAddress?: string;
    agreedDeliverables?: string;
  },
) {
  assertUuid(bookingId);

  return withTransaction(async (client) => {
    const booking = await repo.findBookingByIdForUpdate(client, bookingId);
    if (!booking) {
      throw new NotFoundError('Booking not found');
    }
    if (booking.service_code !== 'live_appearance_event') {
      throw new ValidationError('Event details apply only to live_appearance_event bookings');
    }

    await resolveBookingActor(actorUserId, booking, 'booking:change_order_propose', client);

    const lockedStatuses = new Set([
      'accepted',
      'in_progress',
      'delivered',
      'under_inspection',
      'revision_requested',
      'disputed',
      'completed',
    ]);
    if (lockedStatuses.has(booking.booking_status)) {
      throw new BusinessRuleError(
        'Cannot directly modify date, venue, or scope on an accepted Live Event; submit a formal Change Order or cancel and rebook',
        'BOOKING_SCOPE_LOCKED',
      );
    }

    const existingEv = await client.query<{
      venue_name: string;
      location_address: string;
      event_start_at: Date;
      event_end_at: Date;
      agreed_deliverables: string;
    }>(`SELECT * FROM booking_event_details WHERE booking_id = $1 FOR UPDATE`, [booking.id]);
    const ev = existingEv.rows[0];
    if (!ev) {
      throw new NotFoundError('Event details record not found');
    }

    const nextStart = input.eventStartAt ? new Date(input.eventStartAt) : ev.event_start_at;
    const nextEnd = input.eventEndAt ? new Date(input.eventEndAt) : ev.event_end_at;
    if (nextEnd.getTime() <= nextStart.getTime()) {
      throw new ValidationError('eventEndAt must be strictly after eventStartAt');
    }

    const updatedRes = await client.query(
      `UPDATE booking_event_details
       SET venue_name = $2,
           location_address = $3,
           event_start_at = $4,
           event_end_at = $5,
           agreed_deliverables = $6
       WHERE booking_id = $1
       RETURNING *`,
      [
        booking.id,
        input.venueName ?? ev.venue_name,
        input.locationAddress ?? ev.location_address,
        nextStart,
        nextEnd,
        input.agreedDeliverables ?? ev.agreed_deliverables,
      ],
    );

    return updatedRes.rows[0];
  });
}

export async function createChangeOrder(
  actorUserId: string,
  bookingId: string,
  input: {
    changeSummary: string;
    proposedChanges: Record<string, unknown>;
    priceDeltaMinor: number;
    currency: string;
  },
) {
  assertUuid(bookingId);

  return withTransaction(async (client) => {
    const booking = await repo.findBookingByIdForUpdate(client, bookingId);
    if (!booking) {
      throw new NotFoundError('Booking not found');
    }

    const { actorRole } = await resolveBookingActor(
      actorUserId,
      booking,
      'booking:change_order_propose',
      client,
    );
    const side = actorRole === 'customer' ? 'customer' : 'talent';

    if (!['accepted', 'in_progress'].includes(booking.booking_status)) {
      throw new BusinessRuleError(
        `Change orders can only be proposed for accepted/in-progress bookings (current: ${booking.booking_status})`,
      );
    }

    const res = await client.query(
      `INSERT INTO change_orders (
         booking_id, proposed_by_user_id, proposed_by_side,
         change_summary, proposed_changes_json, price_delta_minor, currency
       ) VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7)
       RETURNING *`,
      [
        booking.id,
        actorUserId,
        side,
        input.changeSummary,
        JSON.stringify(input.proposedChanges),
        input.priceDeltaMinor,
        input.currency.toUpperCase(),
      ],
    );

    return res.rows[0];
  });
}

export async function respondToChangeOrder(
  actorUserId: string,
  bookingId: string,
  changeOrderId: string,
  decision: 'approve' | 'reject',
) {
  assertUuid(bookingId);
  assertUuid(changeOrderId, 'changeOrderId');

  return withTransaction(async (client) => {
    const booking = await repo.findBookingByIdForUpdate(client, bookingId);
    if (!booking) {
      throw new NotFoundError('Booking not found');
    }

    const { actorRole } = await resolveBookingActor(
      actorUserId,
      booking,
      'booking:change_order_propose',
      client,
    );
    const responderSide = actorRole === 'customer' ? 'customer' : 'talent';

    const coRes = await client.query<{
      id: string;
      proposed_by_side: 'customer' | 'talent';
      price_delta_minor: string;
      status: string;
    }>(
      `SELECT id, proposed_by_side, price_delta_minor::text, status
       FROM change_orders
       WHERE id = $1 AND booking_id = $2
       FOR UPDATE`,
      [changeOrderId, bookingId],
    );
    const co = coRes.rows[0];
    if (!co) {
      throw new NotFoundError('Change order not found');
    }
    if (co.status !== 'pending_counterparty') {
      throw new ConflictError(`Change order already in status '${co.status}'`);
    }
    if (co.proposed_by_side === responderSide) {
      throw new ForbiddenError('Proposer cannot approve or reject their own change order');
    }

    const nextStatus =
      decision === 'reject'
        ? 'rejected'
        : Number(co.price_delta_minor) > 0
          ? 'approved_pending_payment'
          : 'active';

    const updated = await client.query(
      `UPDATE change_orders
       SET status = $2,
           responded_by_user_id = $3,
           responded_at = now()
       WHERE id = $1
       RETURNING *`,
      [changeOrderId, nextStatus, actorUserId],
    );

    return updated.rows[0];
  });
}
