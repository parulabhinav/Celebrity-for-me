-- Phase 18: Bank name field on payout_bank_accounts, booking slot lock partial unique index,
-- and availability block unique reference index.

-- Up Migration

ALTER TABLE payout_bank_accounts
    ADD COLUMN IF NOT EXISTS bank_name TEXT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_bookings_active_slot_lock
    ON bookings (talent_profile_id, requested_date, requested_slot_start)
    WHERE requested_date IS NOT NULL
      AND requested_slot_start IS NOT NULL
      AND booking_status IN (
        'awaiting_talent_response',
        'pending_payment',
        'accepted',
        'in_progress',
        'delivered',
        'under_inspection',
        'completed'
      );

CREATE UNIQUE INDEX IF NOT EXISTS uq_avail_block_booking_reference
    ON talent_availability_blocks (reference_id)
    WHERE reference_id IS NOT NULL
      AND block_type IN ('booking_hold', 'booking_confirmed');

-- Down Migration

DROP INDEX IF EXISTS uq_avail_block_booking_reference;
DROP INDEX IF EXISTS uq_bookings_active_slot_lock;

ALTER TABLE payout_bank_accounts
    DROP COLUMN IF EXISTS bank_name;
