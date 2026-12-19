-- Up Migration
-- 0005_quotes_and_bookings.sql

CREATE TABLE quotes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    quote_reference TEXT NOT NULL UNIQUE,
    customer_profile_id UUID NOT NULL REFERENCES customer_profiles(id) ON DELETE RESTRICT,
    talent_profile_id UUID NOT NULL REFERENCES talent_profiles(id) ON DELETE RESTRICT,
    offering_id UUID NOT NULL REFERENCES talent_service_offerings(id) ON DELETE RESTRICT,
    service_code TEXT NOT NULL CHECK (service_code IN (
        'social_media_promotion',
        'brand_endorsement',
        'live_appearance_event'
    )),
    status TEXT NOT NULL DEFAULT 'quote_requested' CHECK (status IN (
        'quote_requested',
        'quote_submitted',
        'quote_revised',
        'quote_accepted',
        'quote_declined',
        'quote_expired'
    )),
    last_actor_role TEXT NOT NULL CHECK (last_actor_role IN ('customer', 'talent')),
    current_amount_minor BIGINT NULL CHECK (current_amount_minor IS NULL OR current_amount_minor > 0),
    currency CHAR(3) NOT NULL DEFAULT 'INR',
    brief_json JSONB NOT NULL,
    expires_at TIMESTAMPTZ NULL,
    accepted_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_quotes_customer ON quotes(customer_profile_id, created_at DESC);
CREATE INDEX idx_quotes_talent ON quotes(talent_profile_id, created_at DESC);

CREATE TRIGGER trg_quotes_updated_at
    BEFORE UPDATE ON quotes
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE quote_revisions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    quote_id UUID NOT NULL REFERENCES quotes(id) ON DELETE CASCADE,
    revision_number INT NOT NULL CHECK (revision_number > 0),
    proposed_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    proposed_by_side TEXT NOT NULL CHECK (proposed_by_side IN ('customer', 'talent')),
    proposed_amount_minor BIGINT NOT NULL CHECK (proposed_amount_minor > 0),
    currency CHAR(3) NOT NULL DEFAULT 'INR',
    terms_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    notes TEXT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (quote_id, revision_number)
);

CREATE TABLE bookings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_reference TEXT NOT NULL UNIQUE,
    customer_profile_id UUID NOT NULL REFERENCES customer_profiles(id) ON DELETE RESTRICT,
    talent_profile_id UUID NOT NULL REFERENCES talent_profiles(id) ON DELETE RESTRICT,
    talent_account_id UUID NOT NULL REFERENCES talent_accounts(id) ON DELETE RESTRICT,
    offering_id UUID NOT NULL REFERENCES talent_service_offerings(id) ON DELETE RESTRICT,
    service_id UUID NOT NULL REFERENCES services(id) ON DELETE RESTRICT,
    service_code TEXT NOT NULL CHECK (service_code IN (
        'personal_video_shoutout',
        'social_media_promotion',
        'brand_endorsement',
        'live_appearance_event'
    )),
    quote_id UUID NULL UNIQUE REFERENCES quotes(id) ON DELETE RESTRICT,
    booking_status TEXT NOT NULL DEFAULT 'pending_payment' CHECK (booking_status IN (
        'pending_payment',
        'awaiting_talent_response',
        'accepted',
        'in_progress',
        'delivered',
        'under_inspection',
        'revision_requested',
        'disputed',
        'completed',
        'cancelled',
        'rejected',
        'expired',
        'partially_refunded'
    )),
    payout_eligibility_status TEXT NOT NULL DEFAULT 'not_eligible' CHECK (payout_eligibility_status IN (
        'not_eligible',
        'pending_clearance',
        'blocked_by_dispute',
        'blocked_by_compliance',
        'eligible',
        'scheduled',
        'settled'
    )),
    subtotal_amount_minor BIGINT NOT NULL CHECK (subtotal_amount_minor >= 0),
    platform_fee_minor BIGINT NOT NULL DEFAULT 0 CHECK (platform_fee_minor >= 0),
    tax_amount_minor BIGINT NOT NULL DEFAULT 0 CHECK (tax_amount_minor >= 0),
    total_amount_minor BIGINT NOT NULL CHECK (total_amount_minor >= 0),
    currency CHAR(3) NOT NULL DEFAULT 'INR',
    payment_confirmed_at TIMESTAMPTZ NULL,
    talent_response_deadline_at TIMESTAMPTZ NULL,
    talent_responded_at TIMESTAMPTZ NULL,
    completed_at TIMESTAMPTZ NULL,
    cancelled_at TIMESTAMPTZ NULL,
    cancellation_reason TEXT NULL,
    created_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_bookings_customer ON bookings(customer_profile_id, booking_status, created_at DESC);
CREATE INDEX idx_bookings_talent ON bookings(talent_profile_id, booking_status, created_at DESC);
CREATE INDEX idx_bookings_response_deadline
    ON bookings(talent_response_deadline_at)
    WHERE booking_status = 'awaiting_talent_response';

CREATE TRIGGER trg_bookings_updated_at
    BEFORE UPDATE ON bookings
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE booking_shoutout_details (
    booking_id UUID PRIMARY KEY REFERENCES bookings(id) ON DELETE CASCADE,
    recipient_name TEXT NOT NULL,
    occasion TEXT NOT NULL,
    message_context TEXT NOT NULL,
    license_type TEXT NOT NULL DEFAULT 'personal' CHECK (license_type IN ('personal', 'commercial')),
    commercial_brief TEXT NULL,
    express_delivery BOOLEAN NOT NULL DEFAULT false,
    delivery_deadline_hours INT NOT NULL CHECK (delivery_deadline_hours > 0),
    expected_delivery_at TIMESTAMPTZ NULL
);

CREATE TABLE booking_promotion_details (
    booking_id UUID PRIMARY KEY REFERENCES bookings(id) ON DELETE CASCADE,
    target_platform TEXT NOT NULL,
    deliverable_format TEXT NOT NULL,
    campaign_requirements TEXT NOT NULL,
    scheduled_window_start TIMESTAMPTZ NULL,
    scheduled_window_end TIMESTAMPTZ NULL,
    no_performance_guarantee_acknowledged BOOLEAN NOT NULL CHECK (no_performance_guarantee_acknowledged = true)
);

CREATE TABLE booking_endorsement_details (
    booking_id UUID PRIMARY KEY REFERENCES bookings(id) ON DELETE CASCADE,
    campaign_scope TEXT NOT NULL,
    deliverables_summary TEXT NOT NULL,
    usage_rights_json JSONB NOT NULL,
    agreement_media_asset_id UUID NULL REFERENCES media_assets(id),
    exclusivity_terms TEXT NULL
);

-- Note: event_timezone is validated at the application layer (Intl.DateTimeFormat / tz library),
-- NOT via a DB CHECK against pg_timezone_names.
CREATE TABLE booking_event_details (
    booking_id UUID PRIMARY KEY REFERENCES bookings(id) ON DELETE CASCADE,
    venue_name TEXT NOT NULL,
    location_address TEXT NOT NULL,
    event_start_at TIMESTAMPTZ NOT NULL,
    event_end_at TIMESTAMPTZ NOT NULL,
    event_timezone VARCHAR(64) NOT NULL,
    duration_minutes INT NOT NULL CHECK (duration_minutes > 0),
    agreed_deliverables TEXT NOT NULL,
    CONSTRAINT chk_booking_event_range CHECK (event_end_at > event_start_at)
);

CREATE TABLE booking_status_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE RESTRICT,
    from_status TEXT NULL,
    to_status TEXT NOT NULL,
    actor_user_id UUID NULL REFERENCES users(id) ON DELETE RESTRICT,
    actor_type TEXT NOT NULL CHECK (actor_type IN ('customer', 'talent', 'manager', 'admin', 'system')),
    reason TEXT NULL,
    metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_booking_status_history_booking ON booking_status_history(booking_id, created_at ASC);

CREATE TRIGGER trg_booking_status_history_immutable
    BEFORE UPDATE OR DELETE ON booking_status_history
    FOR EACH ROW EXECUTE FUNCTION prevent_mutation();

CREATE TABLE booking_milestones (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
    sequence_no INT NOT NULL CHECK (sequence_no > 0),
    title TEXT NOT NULL,
    description TEXT NULL,
    due_at TIMESTAMPTZ NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'submitted', 'approved', 'revision_requested')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (booking_id, sequence_no)
);

CREATE TRIGGER trg_booking_milestones_updated_at
    BEFORE UPDATE ON booking_milestones
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE booking_deliverables (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
    milestone_id UUID NULL REFERENCES booking_milestones(id) ON DELETE SET NULL,
    submitted_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    deliverable_type TEXT NOT NULL CHECK (deliverable_type IN (
        'video_shoutout',
        'social_post_evidence',
        'endorsement_asset',
        'event_attendance_confirmation'
    )),
    media_asset_id UUID NULL REFERENCES media_assets(id) ON DELETE RESTRICT,
    external_url TEXT NULL,
    notes TEXT NULL,
    metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_booking_deliverables_booking ON booking_deliverables(booking_id, submitted_at DESC);

CREATE TABLE change_orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE RESTRICT,
    proposed_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    proposed_by_side TEXT NOT NULL CHECK (proposed_by_side IN ('customer', 'talent')),
    change_summary TEXT NOT NULL,
    proposed_changes_json JSONB NOT NULL,
    price_delta_minor BIGINT NOT NULL DEFAULT 0,
    currency CHAR(3) NOT NULL DEFAULT 'INR',
    status TEXT NOT NULL DEFAULT 'pending_counterparty' CHECK (status IN (
        'pending_counterparty',
        'approved_pending_payment',
        'active',
        'rejected',
        'cancelled'
    )),
    responded_by_user_id UUID NULL REFERENCES users(id),
    responded_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_change_orders_booking ON change_orders(booking_id, created_at DESC);

CREATE TRIGGER trg_change_orders_updated_at
    BEFORE UPDATE ON change_orders
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Down Migration

DROP TABLE IF EXISTS change_orders;
DROP TABLE IF EXISTS booking_deliverables;
DROP TABLE IF EXISTS booking_milestones;
DROP TRIGGER IF EXISTS trg_booking_status_history_immutable ON booking_status_history;
DROP TABLE IF EXISTS booking_status_history;
DROP TABLE IF EXISTS booking_event_details;
DROP TABLE IF EXISTS booking_endorsement_details;
DROP TABLE IF EXISTS booking_promotion_details;
DROP TABLE IF EXISTS booking_shoutout_details;
DROP TABLE IF EXISTS bookings;
DROP TABLE IF EXISTS quote_revisions;
DROP TABLE IF EXISTS quotes;
