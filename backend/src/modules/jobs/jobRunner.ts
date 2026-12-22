import type { PoolClient } from 'pg';
import { withTransaction } from '../../config/database.js';
import { logger } from '../../shared/logger/index.js';
import {
  findBookingByIdForUpdate,
  insertBookingStatusHistory,
} from '../bookings/bookings.repository.js';
import { BookingState, fromDbBookingStatus, validateBookingTransition } from '../bookings/bookingStateMachine.js';
import { notifyUserEmail } from '../notifications/notification.service.js';
import { getActivePaymentProvider } from '../payments/payment.service.js';
import { settleBookingCompletionInTx } from '../payouts/completionSettlement.service.js';
import { initiateFullRefundForBookingInTx } from '../refunds/refund.service.js';

export interface BackgroundJobRow {
  id: string;
  job_type: string;
  idempotency_key: string;
  payload_json: Record<string, unknown>;
  status: string;
  attempts: number;
  max_attempts: number;
}

export async function enqueueJob(
  client: PoolClient,
  input: {
    jobType: 'booking_expiry' | 'quote_expiry';
    idempotencyKey: string;
    payload: Record<string, unknown>;
    runAt?: Date;
  },
): Promise<void> {
  await client.query(
    `INSERT INTO background_jobs (job_type, idempotency_key, payload_json, run_at)
     VALUES ($1, $2, $3::jsonb, $4)
     ON CONFLICT (idempotency_key) DO NOTHING`,
    [input.jobType, input.idempotencyKey, JSON.stringify(input.payload), input.runAt ?? new Date()],
  );
}

async function expireOverdueBookingsInTx(
  client: PoolClient,
  targetBookingId?: string,
): Promise<number> {
  const provider = getActivePaymentProvider();
  const queryRes = targetBookingId
    ? await client.query<{ id: string }>(
        `SELECT id FROM bookings
         WHERE id = $1
           AND booking_status = 'awaiting_talent_response'
           AND talent_response_deadline_at IS NOT NULL
           AND talent_response_deadline_at < now()`,
        [targetBookingId],
      )
    : await client.query<{ id: string }>(
        `SELECT id FROM bookings
         WHERE booking_status = 'awaiting_talent_response'
           AND talent_response_deadline_at IS NOT NULL
           AND talent_response_deadline_at < now()
         LIMIT 50`,
      );

  let expiredCount = 0;
  for (const row of queryRes.rows) {
    const locked = await findBookingByIdForUpdate(client, row.id);
    if (!locked || locked.booking_status !== 'awaiting_talent_response') {
      continue;
    }

    const { nextDbStatus } = validateBookingTransition({
      fromState: fromDbBookingStatus(locked.booking_status),
      toState: BookingState.EXPIRED,
      actorRole: 'system',
    });

    await client.query(`UPDATE bookings SET booking_status = $2 WHERE id = $1`, [
      locked.id,
      nextDbStatus,
    ]);

    await client.query(
      `DELETE FROM talent_availability_blocks
       WHERE reference_id = $1 AND block_type IN ('booking_hold', 'booking_confirmed')`,
      [locked.id],
    );

    await insertBookingStatusHistory(client, {
      bookingId: locked.id,
      fromStatus: locked.booking_status,
      toStatus: nextDbStatus,
      actorUserId: null,
      actorType: 'system',
      reason: 'Talent response deadline expired (background worker)',
    });

    const capturedRes = await client.query<{ id: string }>(
      `SELECT id FROM payments WHERE booking_id = $1 AND status = 'captured' LIMIT 1`,
      [locked.id],
    );
    const hadCapturedPayment = capturedRes.rows.length > 0;
    if (hadCapturedPayment) {
      await initiateFullRefundForBookingInTx(client, provider, {
        bookingId: locked.id,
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
      [locked.id],
    );
    const party = parties.rows[0];
    if (party) {
      await notifyUserEmail(
        {
          userId: party.cust_user_id,
          eventType: 'BOOKING_EXPIRED',
          title: `Booking ${locked.booking_reference} expired`,
          body: hadCapturedPayment
            ? `Your booking ${locked.booking_reference} expired because the celebrity did not respond before the deadline. A full refund has been initiated.`
            : `Your booking request ${locked.booking_reference} expired because the celebrity did not respond before the deadline.`,
          payload: { bookingId: locked.id },
        },
        client,
      );
      await notifyUserEmail(
        {
          userId: party.talent_user_id,
          eventType: 'BOOKING_EXPIRED',
          title: `Booking request ${locked.booking_reference} expired`,
          body: `Booking ${locked.booking_reference} has automatically expired after the response deadline passed without acceptance.`,
          payload: { bookingId: locked.id },
        },
        client,
      );
    }

    expiredCount++;
  }

  return expiredCount;
}

async function expireOverdueQuotesInTx(client: PoolClient): Promise<number> {
  const res = await client.query(
    `UPDATE quotes
     SET status = 'quote_expired'
     WHERE status IN ('quote_requested', 'quote_submitted', 'quote_revised')
       AND expires_at IS NOT NULL
       AND expires_at < now()`,
  );
  return res.rowCount ?? 0;
}

async function autoClearExpiredInspectionsInTx(client: PoolClient): Promise<number> {
  const dueRes = await client.query<{
    id: string;
    booking_id: string;
    milestone_id: string | null;
  }>(
    `SELECT i.id, i.booking_id, i.milestone_id
     FROM inspections i
     JOIN bookings b ON b.id = i.booking_id
     WHERE i.status = 'pending'
       AND i.inspection_deadline_at IS NOT NULL
       AND i.inspection_deadline_at < now()
       AND b.booking_status = 'under_inspection'
       AND NOT EXISTS (
         SELECT 1 FROM disputes d
         WHERE d.booking_id = i.booking_id
           AND d.status IN ('open', 'under_review')
       )
     LIMIT 50
     FOR UPDATE OF i SKIP LOCKED`,
  );

  let clearedCount = 0;
  for (const insp of dueRes.rows) {
    const lockedBooking = await findBookingByIdForUpdate(client, insp.booking_id);
    if (!lockedBooking || lockedBooking.booking_status !== 'under_inspection') {
      continue;
    }

    await client.query(
      `UPDATE inspections
       SET status = 'auto_cleared',
           decision_notes = 'Auto-cleared after inspection deadline expiry',
           decided_at = now()
       WHERE id = $1`,
      [insp.id],
    );

    if (insp.milestone_id) {
      await client.query(
        `UPDATE booking_milestones SET status = 'approved' WHERE id = $1`,
        [insp.milestone_id],
      );
    }

    const remainingPendingRes = await client.query<{ total: string }>(
      `SELECT COUNT(*)::text AS total
       FROM inspections
       WHERE booking_id = $1 AND status = 'pending'`,
      [lockedBooking.id],
    );
    const remainingPending = Number(remainingPendingRes.rows[0]?.total ?? '0');

    const unapprovedMilestonesRes = await client.query<{ total: string }>(
      `SELECT COUNT(*)::text AS total
       FROM booking_milestones
       WHERE booking_id = $1 AND status <> 'approved'`,
      [lockedBooking.id],
    );
    const unapprovedMilestones = Number(unapprovedMilestonesRes.rows[0]?.total ?? '0');

    if (remainingPending === 0 && unapprovedMilestones === 0) {
      const { nextDbStatus } = validateBookingTransition({
        fromState: fromDbBookingStatus(lockedBooking.booking_status),
        toState: BookingState.COMPLETED,
        actorRole: 'system',
      });

      await client.query(
        `UPDATE bookings
         SET booking_status = $2,
             completed_at = COALESCE(completed_at, now()),
             payout_eligibility_status = 'pending_clearance'
         WHERE id = $1`,
        [lockedBooking.id, nextDbStatus],
      );

      await insertBookingStatusHistory(client, {
        bookingId: lockedBooking.id,
        fromStatus: lockedBooking.booking_status,
        toStatus: nextDbStatus,
        actorUserId: null,
        actorType: 'system',
        reason: 'Inspection auto-cleared after inspection deadline expired',
        metadata: { inspectionId: insp.id },
      });

      await settleBookingCompletionInTx(client, lockedBooking.id);
    }

    clearedCount++;
  }

  return clearedCount;
}

export async function runPendingJobsBatch(limit = 10): Promise<{
  processed: number;
  failed: number;
}> {
  return withTransaction(async (client) => {
    const claimRes = await client.query<BackgroundJobRow>(
      `SELECT id, job_type, idempotency_key, payload_json, status, attempts, max_attempts
       FROM background_jobs
       WHERE status IN ('pending', 'retry_scheduled')
         AND run_at <= now()
       ORDER BY run_at ASC
       LIMIT $1
       FOR UPDATE SKIP LOCKED`,
      [limit],
    );

    let processed = 0;
    let failed = 0;

    for (const job of claimRes.rows) {
      await client.query(
        `UPDATE background_jobs
         SET status = 'running', locked_at = now(), attempts = attempts + 1
         WHERE id = $1`,
        [job.id],
      );

      try {
        if (job.job_type === 'booking_expiry') {
          const bookingId =
            typeof job.payload_json['bookingId'] === 'string'
              ? job.payload_json['bookingId']
              : undefined;
          await expireOverdueBookingsInTx(client, bookingId);
        } else if (job.job_type === 'quote_expiry') {
          await expireOverdueQuotesInTx(client);
        }

        await client.query(
          `UPDATE background_jobs
           SET status = 'completed', completed_at = now()
           WHERE id = $1`,
          [job.id],
        );
        processed++;
      } catch (err: unknown) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        const nextStatus =
          job.attempts + 1 >= job.max_attempts ? 'dead_letter' : 'retry_scheduled';
        await client.query(
          `UPDATE background_jobs
           SET status = $2,
               last_error = $3,
               run_at = now() + interval '1 minute'
           WHERE id = $1`,
          [job.id, nextStatus, errorMsg],
        );
        logger.error({ jobId: job.id, jobType: job.job_type, err }, 'Background job failed');
        failed++;
      }
    }

    return { processed, failed };
  });
}

export async function runPeriodicSweep(): Promise<{
  expiredBookings: number;
  expiredQuotes: number;
  autoClearedInspections: number;
  jobsProcessed: number;
  jobsFailed: number;
}> {
  const jobResult = await runPendingJobsBatch(20);
  const sweepResult = await withTransaction(async (client) => {
    const expiredBookings = await expireOverdueBookingsInTx(client);
    const expiredQuotes = await expireOverdueQuotesInTx(client);
    const autoClearedInspections = await autoClearExpiredInspectionsInTx(client);
    return { expiredBookings, expiredQuotes, autoClearedInspections };
  });

  return {
    ...sweepResult,
    jobsProcessed: jobResult.processed,
    jobsFailed: jobResult.failed,
  };
}
