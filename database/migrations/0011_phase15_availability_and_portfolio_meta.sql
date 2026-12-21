-- Up Migration
-- 0011_phase15_availability_and_portfolio_meta.sql

ALTER TABLE talent_availability_rules
    ADD COLUMN IF NOT EXISTS specific_date DATE NULL,
    ADD COLUMN IF NOT EXISTS slot_duration_minutes INT NOT NULL DEFAULT 30
        CHECK (slot_duration_minutes BETWEEN 10 AND 600),
    ADD COLUMN IF NOT EXISTS appearance_type TEXT NOT NULL DEFAULT 'online'
        CHECK (appearance_type IN ('online', 'offline')),
    ADD COLUMN IF NOT EXISTS location TEXT NULL;

ALTER TABLE talent_portfolio_items
    ADD COLUMN IF NOT EXISTS event_date DATE NULL,
    ADD COLUMN IF NOT EXISTS location TEXT NULL,
    ADD COLUMN IF NOT EXISTS description TEXT NULL,
    ADD COLUMN IF NOT EXISTS event_type TEXT NULL;

-- Down Migration

ALTER TABLE talent_portfolio_items
    DROP COLUMN IF EXISTS event_type,
    DROP COLUMN IF EXISTS description,
    DROP COLUMN IF EXISTS location,
    DROP COLUMN IF EXISTS event_date;

ALTER TABLE talent_availability_rules
    DROP COLUMN IF EXISTS location,
    DROP COLUMN IF EXISTS appearance_type,
    DROP COLUMN IF EXISTS slot_duration_minutes,
    DROP COLUMN IF EXISTS specific_date;
