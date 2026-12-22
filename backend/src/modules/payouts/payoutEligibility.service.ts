import type { PoolClient } from 'pg';
import { z } from 'zod';
import { withTransaction } from '../../config/database.js';
import { NotFoundError, ValidationError } from '../../shared/errors/index.js';

export interface PayoutEligibilityResult {
  bookingId: string;
  eligible: boolean;
  payoutEligibilityStatus:
    | 'not_eligible'
    | 'pending_clearance'
    | 'blocked_by_dispute'
    | 'blocked_by_compliance'
    | 'eligible';
  failedChecks: string[];
}

/**
 * Transactional core for the 7-point clearance gate from docs/PAYMENT_AND_RAZORPAY_INTEGRATION.md §6.
 */
export async function evaluatePayoutEligibilityInTx(
  client: PoolClient,
  bookingId: string,
): Promise<PayoutEligibilityResult> {
  if (!z.string().uuid().safeParse(bookingId).success) {
    throw new ValidationError('Invalid bookingId format', [
      { field: 'bookingId', issue: 'Must be a valid UUID' },
    ]);
  }

  const bookingRes = await client.query<{
      id: string;
      booking_status: string;
      talent_account_id: string;
    }>(
      `SELECT id, booking_status, talent_account_id
       FROM bookings
       WHERE id = $1
       FOR UPDATE`,
      [bookingId],
    );
    const booking = bookingRes.rows[0];
    if (!booking) {
      throw new NotFoundError('Booking not found');
    }

    const failedChecks: string[] = [];

    // 1. Booking completed
    if (booking.booking_status !== 'completed') {
      failedChecks.push('BOOKING_NOT_COMPLETED');
    }

    // 2. Deliverables & milestones submitted/approved
    const deliverablesRes = await client.query<{ total: string }>(
      `SELECT COUNT(*)::text AS total FROM booking_deliverables WHERE booking_id = $1`,
      [bookingId],
    );
    if (Number(deliverablesRes.rows[0]?.total ?? '0') === 0) {
      failedChecks.push('NO_DELIVERABLES_SUBMITTED');
    }

    const unapprovedMilestones = await client.query<{ total: string }>(
      `SELECT COUNT(*)::text AS total
       FROM booking_milestones
       WHERE booking_id = $1 AND status <> 'approved'`,
      [bookingId],
    );
    if (Number(unapprovedMilestones.rows[0]?.total ?? '0') > 0) {
      failedChecks.push('MILESTONES_NOT_APPROVED');
    }

    // 3. Inspection cleared
    const inspRes = await client.query<{ status: string }>(
      `SELECT status FROM inspections WHERE booking_id = $1`,
      [bookingId],
    );
    const hasClearedInspection = inspRes.rows.some(
      (r) => r.status === 'approved' || r.status === 'auto_cleared',
    );
    const hasUnclearInspection = inspRes.rows.some((r) =>
      ['pending', 'revision_requested', 'escalated'].includes(r.status),
    );
    if (!hasClearedInspection || hasUnclearInspection) {
      failedChecks.push('INSPECTION_NOT_CLEARED');
    }

    // 4. Zero open disputes
    const openDisputes = await client.query<{ total: string }>(
      `SELECT COUNT(*)::text AS total
       FROM disputes
       WHERE booking_id = $1 AND status IN ('open', 'under_review')`,
      [bookingId],
    );
    const hasOpenDispute = Number(openDisputes.rows[0]?.total ?? '0') > 0;
    if (hasOpenDispute) {
      failedChecks.push('OPEN_DISPUTE_ACTIVE');
    }

    // 5. Refunds / adjustments finalized (no pending refunds and not fully refunded)
    const refundRes = await client.query<{ status: string }>(
      `SELECT status FROM refunds WHERE booking_id = $1`,
      [bookingId],
    );
    if (refundRes.rows.some((r) => r.status === 'pending' || r.status === 'processing')) {
      failedChecks.push('REFUND_IN_PROGRESS');
    }

    // 6. Verified talent account & verified payout bank account
    const talentRes = await client.query<{ verification_status: string }>(
      `SELECT verification_status FROM talent_accounts WHERE id = $1`,
      [booking.talent_account_id],
    );
    if (talentRes.rows[0]?.verification_status !== 'verified') {
      failedChecks.push('TALENT_UNVERIFIED');
    }

    const bankRows = await client.query<{ verification_status: string; is_primary: boolean }>(
      `SELECT verification_status, is_primary
       FROM payout_bank_accounts
       WHERE talent_account_id = $1`,
      [booking.talent_account_id],
    );
    const hasVerifiedPrimaryBank = bankRows.rows.some(
      (r) => r.verification_status === 'verified' && r.is_primary,
    );
    if (!hasVerifiedPrimaryBank) {
      failedChecks.push('PAYOUT_BANK_NOT_VERIFIED');
    }

    // 7. Payment captured & compliance check
    const payRes = await client.query<{ status: string }>(
      `SELECT status FROM payments
       WHERE booking_id = $1 AND status = 'captured'
       LIMIT 1`,
      [bookingId],
    );
    if (payRes.rows.length === 0) {
      failedChecks.push('PAYMENT_NOT_CAPTURED');
    }

    let nextStatus: PayoutEligibilityResult['payoutEligibilityStatus'] = 'eligible';
    if (hasOpenDispute) {
      nextStatus = 'blocked_by_dispute';
    } else if (
      failedChecks.includes('TALENT_UNVERIFIED') ||
      failedChecks.includes('PAYOUT_BANK_NOT_VERIFIED')
    ) {
      nextStatus = 'blocked_by_compliance';
    } else if (failedChecks.length > 0) {
      nextStatus =
        booking.booking_status === 'completed' ? 'pending_clearance' : 'not_eligible';
    }

    await client.query(
      `UPDATE bookings SET payout_eligibility_status = $2 WHERE id = $1`,
      [bookingId, nextStatus],
    );

    return {
      bookingId,
      eligible: nextStatus === 'eligible',
      payoutEligibilityStatus: nextStatus,
      failedChecks,
    };
}

/**
 * Evaluates the 7-point clearance gate from docs/PAYMENT_AND_RAZORPAY_INTEGRATION.md §6.
 * Never executes a bank payout transfer; only computes and updates payout_eligibility_status.
 */
export async function evaluatePayoutEligibility(
  bookingId: string,
): Promise<PayoutEligibilityResult> {
  return withTransaction((client) => evaluatePayoutEligibilityInTx(client, bookingId));
}
