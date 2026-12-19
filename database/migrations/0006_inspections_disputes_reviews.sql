-- Up Migration
-- 0006_inspections_disputes_reviews.sql

CREATE TABLE inspections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE RESTRICT,
    milestone_id UUID NULL REFERENCES booking_milestones(id) ON DELETE SET NULL,
    inspection_type TEXT NOT NULL CHECK (inspection_type IN (
        'deliverable_review',
        'evidence_review',
        'milestone_gate',
        'final_booking_gate',
        'attendance_confirmation'
    )),
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN (
        'pending',
        'approved',
        'revision_requested',
        'escalated',
        'auto_cleared'
    )),
    inspection_deadline_at TIMESTAMPTZ NULL,
    decided_by_user_id UUID NULL REFERENCES users(id),
    decision_notes TEXT NULL,
    decided_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_inspections_booking ON inspections(booking_id, created_at DESC);
CREATE INDEX idx_inspections_pending_deadline
    ON inspections(inspection_deadline_at)
    WHERE status = 'pending' AND inspection_deadline_at IS NOT NULL;

CREATE TRIGGER trg_inspections_updated_at
    BEFORE UPDATE ON inspections
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE disputes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE RESTRICT,
    opened_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    opened_by_side TEXT NOT NULL CHECK (opened_by_side IN ('customer', 'talent', 'admin')),
    reason_code TEXT NOT NULL,
    description TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN (
        'open',
        'under_review',
        'resolved_completed',
        'resolved_cancelled_full_refund',
        'resolved_partially_refunded',
        'closed'
    )),
    resolution_notes TEXT NULL,
    resolved_by_admin_id UUID NULL REFERENCES admin_accounts(id),
    resolved_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- At most one active dispute per booking
CREATE UNIQUE INDEX uq_disputes_one_active_per_booking
    ON disputes(booking_id)
    WHERE status IN ('open', 'under_review');

CREATE TRIGGER trg_disputes_updated_at
    BEFORE UPDATE ON disputes
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE dispute_evidence (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    dispute_id UUID NOT NULL REFERENCES disputes(id) ON DELETE CASCADE,
    submitted_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    statement TEXT NULL,
    media_asset_id UUID NULL REFERENCES media_assets(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chk_dispute_evidence_content CHECK (statement IS NOT NULL OR media_asset_id IS NOT NULL)
);

CREATE TABLE reviews (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID NOT NULL UNIQUE REFERENCES bookings(id) ON DELETE RESTRICT,
    customer_profile_id UUID NOT NULL REFERENCES customer_profiles(id) ON DELETE RESTRICT,
    talent_profile_id UUID NOT NULL REFERENCES talent_profiles(id) ON DELETE RESTRICT,
    rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment TEXT NULL,
    is_public BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_reviews_talent_public
    ON reviews(talent_profile_id, created_at DESC)
    WHERE is_public = true;

CREATE TRIGGER trg_reviews_updated_at
    BEFORE UPDATE ON reviews
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Down Migration

DROP TABLE IF EXISTS reviews;
DROP TABLE IF EXISTS dispute_evidence;
DROP TABLE IF EXISTS disputes;
DROP TABLE IF EXISTS inspections;
