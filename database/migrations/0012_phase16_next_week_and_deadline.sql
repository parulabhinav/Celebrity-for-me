-- Phase 16: Next-week availability publication tracking, requested booking slot columns,
-- and configurable 24-48h talent response deadline configuration.

-- Up Migration

ALTER TABLE talent_availability_rules
    ADD COLUMN IF NOT EXISTS is_published BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS talent_availability_publications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    talent_profile_id UUID NOT NULL REFERENCES talent_profiles(id) ON DELETE CASCADE,
    week_start_date DATE NOT NULL,
    published_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    published_by_user_id UUID NULL REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT uq_talent_avail_pub_profile_week UNIQUE (talent_profile_id, week_start_date)
);

CREATE INDEX IF NOT EXISTS idx_talent_avail_pub_profile_week
    ON talent_availability_publications(talent_profile_id, week_start_date);

ALTER TABLE bookings
    ADD COLUMN IF NOT EXISTS requested_date DATE NULL,
    ADD COLUMN IF NOT EXISTS requested_slot_start VARCHAR(8) NULL,
    ADD COLUMN IF NOT EXISTS requested_slot_end VARCHAR(8) NULL;

INSERT INTO system_configurations (key, value_json, description)
VALUES (
    'talent_response_deadline_hours',
    '48'::jsonb,
    'Hours allowed (24-48) for celebrity/manager to respond to a booking request before auto-expiry'
)
ON CONFLICT (key) DO NOTHING;

-- Down Migration

ALTER TABLE bookings
    DROP COLUMN IF EXISTS requested_slot_end,
    DROP COLUMN IF EXISTS requested_slot_start,
    DROP COLUMN IF EXISTS requested_date;

DROP TABLE IF EXISTS talent_availability_publications;

ALTER TABLE talent_availability_rules
    DROP COLUMN IF EXISTS is_published;

DELETE FROM system_configurations WHERE key = 'talent_response_deadline_hours';
