import type { PoolClient } from 'pg';
import { pool, type QueryRunner } from '../../config/database.js';
import type { BookingActorRole, DbBookingStatus } from './bookingStateMachine.js';

export interface BookingRow {
  id: string;
  booking_reference: string;
  customer_profile_id: string;
  talent_profile_id: string;
  talent_account_id: string;
  offering_id: string;
  service_id: string;
  service_code: string;
  quote_id: string | null;
  booking_status: DbBookingStatus;
  payout_eligibility_status: string;
  subtotal_amount_minor: string;
  platform_fee_minor: string;
  tax_amount_minor: string;
  net_payout_minor?: string;
  commission_percent?: string;
  gst_percent_on_commission?: string;
  total_amount_minor: string;
  currency: string;
  payment_status?: string;
  payment_confirmed_at: Date | null;
  talent_response_deadline_at: Date | null;
  talent_responded_at: Date | null;
  requested_date: Date | string | null;
  requested_slot_start: string | null;
  requested_slot_end: string | null;
  completed_at: Date | null;
  cancelled_at: Date | null;
  cancellation_reason: string | null;
  created_by_user_id: string;
  created_at: Date;
  updated_at: Date;
}

export interface BookingStatusHistoryRow {
  id: string;
  booking_id: string;
  from_status: string | null;
  to_status: string;
  actor_user_id: string | null;
  actor_type: string;
  reason: string | null;
  metadata_json: Record<string, unknown>;
  created_at: Date;
}

export async function findBookingByIdForUpdate(
  client: PoolClient,
  bookingId: string,
): Promise<BookingRow | null> {
  const res = await client.query<BookingRow>(
    `SELECT * FROM bookings WHERE id = $1 FOR UPDATE`,
    [bookingId],
  );
  return res.rows[0] ?? null;
}

export async function insertBookingStatusHistory(
  client: PoolClient,
  input: {
    bookingId: string;
    fromStatus: string | null;
    toStatus: string;
    actorUserId: string | null;
    actorType: BookingActorRole;
    reason?: string;
    metadata?: Record<string, unknown>;
  },
): Promise<void> {
  await client.query(
    `INSERT INTO booking_status_history (
       booking_id, from_status, to_status, actor_user_id, actor_type, reason, metadata_json
     ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
    [
      input.bookingId,
      input.fromStatus,
      input.toStatus,
      input.actorUserId,
      input.actorType,
      input.reason ?? null,
      JSON.stringify(input.metadata ?? {}),
    ],
  );
}

export async function getStatusHistory(
  bookingId: string,
  runner: QueryRunner = pool,
): Promise<BookingStatusHistoryRow[]> {
  const res = await runner.query<BookingStatusHistoryRow>(
    `SELECT * FROM booking_status_history WHERE booking_id = $1 ORDER BY created_at ASC`,
    [bookingId],
  );
  return res.rows;
}
