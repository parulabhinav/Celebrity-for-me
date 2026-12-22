-- Phase 17: Booking payment_status tracking, net payout / commission / GST breakdown fields,
-- and configurable platform_commission_percent & gst_percent_on_commission defaults.

-- Up Migration

ALTER TABLE bookings
    ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'not_required'
        CHECK (payment_status IN ('not_required', 'pending', 'paid', 'refunded', 'partially_refunded')),
    ADD COLUMN IF NOT EXISTS net_payout_minor BIGINT NOT NULL DEFAULT 0 CHECK (net_payout_minor >= 0),
    ADD COLUMN IF NOT EXISTS commission_percent NUMERIC(5, 2) NOT NULL DEFAULT 10,
    ADD COLUMN IF NOT EXISTS gst_percent_on_commission NUMERIC(5, 2) NOT NULL DEFAULT 18;

UPDATE bookings
SET payment_status = CASE
    WHEN booking_status IN ('cancelled', 'rejected', 'expired') AND payment_confirmed_at IS NOT NULL THEN 'refunded'
    WHEN booking_status = 'partially_refunded' THEN 'partially_refunded'
    WHEN payment_confirmed_at IS NOT NULL THEN 'paid'
    WHEN booking_status = 'pending_payment' THEN 'pending'
    ELSE 'not_required'
END;

INSERT INTO system_configurations (key, value_json, description) VALUES
    ('platform_commission_percent', '10'::jsonb, 'Platform commission percentage deducted at booking completion (e.g. 10 = 10%)'),
    ('gst_percent_on_commission', '18'::jsonb, 'GST percentage charged on the platform commission (e.g. 18 = 18%)')
ON CONFLICT (key) DO NOTHING;

-- Down Migration

ALTER TABLE bookings
    DROP COLUMN IF EXISTS gst_percent_on_commission,
    DROP COLUMN IF EXISTS commission_percent,
    DROP COLUMN IF EXISTS net_payout_minor,
    DROP COLUMN IF EXISTS payment_status;

DELETE FROM system_configurations
WHERE key IN ('platform_commission_percent', 'gst_percent_on_commission');
