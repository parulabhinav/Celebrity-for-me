import { z } from 'zod';
import { withTransaction } from '../../config/database.js';
import {
  BusinessRuleError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../../shared/errors/index.js';
import {
  findBookingByIdForUpdate,
  insertBookingStatusHistory,
} from '../bookings/bookings.repository.js';
import {
  BookingState,
  fromDbBookingStatus,
  validateBookingTransition,
} from '../bookings/bookingStateMachine.js';
import { notifyUserEmail } from '../notifications/notification.service.js';
import { getActivePaymentProvider } from '../payments/payment.service.js';
import {
  initiateFullRefundForBookingInTx,
  initiatePartialRefundForBookingInTx,
} from '../refunds/refund.service.js';
import { assertActorCanManageTalentProfile } from '../talent/talent.service.js';

function assertUuid(id: string, field = 'id'): void {
  if (!z.string().uuid().safeParse(id).success) {
    throw new ValidationError(`Invalid ${field} format`, [
      { field, issue: 'Must be a valid UUID' },
    ]);
  }
}

export async function openDispute(
  actorUserId: string,
  bookingId: string,
  input: { reasonCode: string; description: string },
) {
  assertUuid(bookingId, 'bookingId');

  try {
    return await withTransaction(async (client) => {
      const booking = await findBookingByIdForUpdate(client, bookingId);
      if (!booking) {
        throw new NotFoundError('Booking not found');
      }

      const custRes = await client.query<{ user_id: string }>(
        `SELECT user_id FROM customer_profiles
         WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL`,
        [booking.customer_profile_id, actorUserId],
      );

      let openedBySide: 'customer' | 'talent' = 'customer';
      let actorRole: 'customer' | 'talent' | 'manager' = 'customer';

      if (custRes.rows.length === 0) {
        const { isOwner } = await assertActorCanManageTalentProfile(
          actorUserId,
          booking.talent_profile_id,
          'dispute:open_and_submit_evidence',
          client,
        );
        openedBySide = 'talent';
        actorRole = isOwner ? 'talent' : 'manager';
      }

      const { nextDbStatus } = validateBookingTransition({
        fromState: fromDbBookingStatus(booking.booking_status),
        toState: BookingState.DISPUTED,
        actorRole,
      });

      const disputeRes = await client.query<{
        id: string;
        booking_id: string;
        opened_by_side: string;
        reason_code: string;
        description: string;
        status: string;
        created_at: Date;
      }>(
        `INSERT INTO disputes (
           booking_id, opened_by_user_id, opened_by_side, reason_code, description, status
         ) VALUES ($1, $2, $3, $4, $5, 'open')
         RETURNING id, booking_id, opened_by_side, reason_code, description, status, created_at`,
        [booking.id, actorUserId, openedBySide, input.reasonCode, input.description],
      );
      const dispute = disputeRes.rows[0]!;

      // Automatically freeze payout eligibility on dispute
      await client.query(
        `UPDATE bookings
         SET booking_status = $2,
             payout_eligibility_status = 'blocked_by_dispute'
         WHERE id = $1`,
        [booking.id, nextDbStatus],
      );

      await insertBookingStatusHistory(client, {
        bookingId: booking.id,
        fromStatus: booking.booking_status,
        toStatus: nextDbStatus,
        actorUserId,
        actorType: actorRole,
        reason: `Dispute opened (${input.reasonCode})`,
      });

      const parties = await client.query<{ cust_user_id: string; talent_user_id: string }>(
        `SELECT cp.user_id AS cust_user_id, ta.user_id AS talent_user_id
         FROM bookings b
         JOIN customer_profiles cp ON cp.id = b.customer_profile_id
         JOIN talent_accounts ta ON ta.id = b.talent_account_id
         WHERE b.id = $1`,
        [booking.id],
      );
      const party = parties.rows[0];
      if (party) {
        const notifyTarget =
          openedBySide === 'customer' ? party.talent_user_id : party.cust_user_id;
        await notifyUserEmail(
          {
            userId: notifyTarget,
            eventType: 'DISPUTE_OPENED',
            title: `Dispute opened on booking ${booking.booking_reference}`,
            body: `A dispute (${input.reasonCode}) was opened on booking ${booking.booking_reference}. Payouts are frozen pending review.`,
            payload: { bookingId: booking.id, disputeId: dispute.id },
          },
          client,
        );
      }

      return {
        id: dispute.id,
        bookingId: dispute.booking_id,
        openedBySide: dispute.opened_by_side,
        reasonCode: dispute.reason_code,
        description: dispute.description,
        status: dispute.status,
        payoutEligibilityStatus: 'blocked_by_dispute',
        createdAt: dispute.created_at,
      };
    });
  } catch (err: unknown) {
    if (typeof err === 'object' && err !== null && 'code' in err && err.code === '23505') {
      throw new ConflictError('An active dispute is already open for this booking');
    }
    throw err;
  }
}

export async function resolveDisputeAsAdmin(
  adminUserId: string,
  disputeId: string,
  input: {
    outcome: 'release_funds' | 'full_refund' | 'partial_refund';
    refundAmountMinor?: number;
    notes: string;
  },
) {
  assertUuid(disputeId, 'disputeId');

  if (input.outcome === 'partial_refund' && !input.refundAmountMinor) {
    throw new ValidationError('refundAmountMinor is required for partial_refund');
  }

  return withTransaction(async (client) => {
    const adminAcctRes = await client.query<{ id: string }>(
      `SELECT id FROM admin_accounts WHERE user_id = $1 AND is_active = true LIMIT 1`,
      [adminUserId],
    );
    const adminAccount = adminAcctRes.rows[0];
    if (!adminAccount) {
      throw new ForbiddenError('Active admin account required to resolve disputes');
    }

    const dispRes = await client.query<{
      id: string;
      booking_id: string;
      status: string;
    }>(`SELECT id, booking_id, status FROM disputes WHERE id = $1 FOR UPDATE`, [disputeId]);
    const dispute = dispRes.rows[0];
    if (!dispute) {
      throw new NotFoundError('Dispute not found');
    }
    if (!['open', 'under_review'].includes(dispute.status)) {
      throw new ConflictError(`Dispute is already resolved (status: ${dispute.status})`);
    }

    const booking = await findBookingByIdForUpdate(client, dispute.booking_id);
    if (!booking) {
      throw new NotFoundError('Associated booking not found');
    }

    const provider = getActivePaymentProvider();
    let refundResult: { refundId: string; amountMinor: number } | null = null;
    let disputeStatus: string;
    let targetBookingState: BookingState;
    let nextPayoutEligibility = 'not_eligible';

    if (input.outcome === 'release_funds') {
      disputeStatus = 'resolved_completed';
      targetBookingState = BookingState.COMPLETED;
      nextPayoutEligibility = 'pending_clearance';
    } else if (input.outcome === 'full_refund') {
      disputeStatus = 'resolved_cancelled_full_refund';
      targetBookingState = BookingState.CANCELLED;
      refundResult = await initiateFullRefundForBookingInTx(client, provider, {
        bookingId: booking.id,
        reasonCode: 'dispute_full_refund',
        initiatedByUserId: adminUserId,
      });
    } else {
      const capturedRes = await client.query<{ captured_amount_minor: string }>(
        `SELECT captured_amount_minor::text FROM payments WHERE booking_id = $1 AND status IN ('captured', 'partially_refunded') LIMIT 1`,
        [booking.id],
      );
      const captured = Number(capturedRes.rows[0]?.captured_amount_minor ?? '0');
      if (input.refundAmountMinor! >= captured) {
        throw new BusinessRuleError(
          'partial_refund refundAmountMinor must be strictly less than captured amount (use full_refund otherwise)',
        );
      }
      disputeStatus = 'resolved_partially_refunded';
      targetBookingState = BookingState.PARTIALLY_REFUNDED;
      refundResult = await initiatePartialRefundForBookingInTx(client, provider, {
        bookingId: booking.id,
        amountMinor: input.refundAmountMinor!,
        reasonCode: 'dispute_partial_refund',
        initiatedByUserId: adminUserId,
      });
      nextPayoutEligibility = 'pending_clearance';
    }

    const { nextDbStatus } = validateBookingTransition({
      fromState: fromDbBookingStatus(booking.booking_status),
      toState: targetBookingState,
      actorRole: 'admin',
    });

    await client.query(
      `UPDATE disputes
       SET status = $2,
           resolution_notes = $3,
           resolved_by_admin_id = $4,
           resolved_at = now()
       WHERE id = $1`,
      [dispute.id, disputeStatus, input.notes, adminAccount.id],
    );

    await client.query(
      `UPDATE bookings
       SET booking_status = $2,
           payout_eligibility_status = $3,
           completed_at = CASE WHEN $2 = 'completed' THEN COALESCE(completed_at, now()) ELSE completed_at END,
           cancelled_at = CASE WHEN $2 = 'cancelled' THEN COALESCE(cancelled_at, now()) ELSE cancelled_at END
       WHERE id = $1`,
      [booking.id, nextDbStatus, nextPayoutEligibility],
    );

    await insertBookingStatusHistory(client, {
      bookingId: booking.id,
      fromStatus: booking.booking_status,
      toStatus: nextDbStatus,
      actorUserId: adminUserId,
      actorType: 'admin',
      reason: `Dispute resolved (${input.outcome}): ${input.notes}`,
    });

    await client.query(
      `INSERT INTO audit_logs (
         actor_user_id, actor_role, action, resource_type, resource_id, after_state_json
       ) VALUES ($1, 'admin', 'DISPUTE_RESOLVED', 'dispute', $2, $3::jsonb)`,
      [
        adminUserId,
        dispute.id,
        JSON.stringify({ outcome: input.outcome, bookingStatus: nextDbStatus, refund: refundResult }),
      ],
    );

    return {
      id: dispute.id,
      bookingId: booking.id,
      status: disputeStatus,
      bookingStatus: nextDbStatus,
      payoutEligibilityStatus: nextPayoutEligibility,
      refund: refundResult,
    };
  });
}
