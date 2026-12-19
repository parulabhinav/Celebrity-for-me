import { z } from 'zod';
import { withTransaction } from '../../config/database.js';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../../shared/errors/index.js';
import { findBookingByIdForUpdate } from '../bookings/bookings.repository.js';

export async function createBookingReview(
  actorUserId: string,
  bookingId: string,
  input: { rating: number; comment?: string; isPublic: boolean },
) {
  if (!z.string().uuid().safeParse(bookingId).success) {
    throw new ValidationError('Invalid bookingId format', [
      { field: 'bookingId', issue: 'Must be a valid UUID' },
    ]);
  }

  try {
    return await withTransaction(async (client) => {
      const booking = await findBookingByIdForUpdate(client, bookingId);
      if (!booking) {
        throw new NotFoundError('Booking not found');
      }

      const custRes = await client.query<{ id: string }>(
        `SELECT id FROM customer_profiles
         WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL`,
        [booking.customer_profile_id, actorUserId],
      );
      if (custRes.rows.length === 0) {
        throw new ForbiddenError('Only the booking customer can submit a review');
      }

      if (booking.booking_status !== 'completed') {
        throw new ValidationError(
          `Reviews can only be submitted after booking is completed (current: ${booking.booking_status})`,
        );
      }

      const res = await client.query<{
        id: string;
        booking_id: string;
        customer_profile_id: string;
        talent_profile_id: string;
        rating: number;
        comment: string | null;
        is_public: boolean;
        created_at: Date;
      }>(
        `INSERT INTO reviews (
           booking_id, customer_profile_id, talent_profile_id, rating, comment, is_public
         ) VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, booking_id, customer_profile_id, talent_profile_id, rating, comment, is_public, created_at`,
        [
          booking.id,
          booking.customer_profile_id,
          booking.talent_profile_id,
          input.rating,
          input.comment ?? null,
          input.isPublic,
        ],
      );
      const r = res.rows[0]!;
      return {
        id: r.id,
        bookingId: r.booking_id,
        customerProfileId: r.customer_profile_id,
        talentProfileId: r.talent_profile_id,
        rating: r.rating,
        comment: r.comment,
        isPublic: r.is_public,
        createdAt: r.created_at,
      };
    });
  } catch (err: unknown) {
    if (typeof err === 'object' && err !== null && 'code' in err && err.code === '23505') {
      throw new ConflictError('A review has already been submitted for this booking');
    }
    throw err;
  }
}
