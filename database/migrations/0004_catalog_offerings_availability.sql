-- Up Migration
-- 0004_catalog_offerings_availability.sql

CREATE TABLE media_assets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    uploaded_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    storage_provider TEXT NOT NULL,
    storage_key TEXT NOT NULL UNIQUE,
    visibility TEXT NOT NULL CHECK (visibility IN ('public', 'private')),
    purpose TEXT NOT NULL CHECK (purpose IN (
        'profile_avatar', 'profile_cover', 'portfolio', 'kyc_document',
        'shoutout_deliverable', 'promotion_evidence', 'endorsement_agreement',
        'endorsement_deliverable', 'event_document', 'dispute_evidence'
    )),
    mime_type TEXT NOT NULL,
    size_bytes BIGINT NOT NULL CHECK (size_bytes > 0),
    sha256_checksum TEXT NULL,
    scan_status TEXT NOT NULL DEFAULT 'pending'
        CHECK (scan_status IN ('pending', 'clean', 'quarantined')),
    scanned_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at TIMESTAMPTZ NULL
);

CREATE INDEX idx_media_assets_uploader ON media_assets(uploaded_by_user_id, created_at DESC);

ALTER TABLE talent_profiles
    ADD CONSTRAINT fk_talent_profiles_profile_image
        FOREIGN KEY (profile_image_asset_id) REFERENCES media_assets(id),
    ADD CONSTRAINT fk_talent_profiles_cover_image
        FOREIGN KEY (cover_image_asset_id) REFERENCES media_assets(id);

CREATE TABLE file_access_audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    media_asset_id UUID NOT NULL REFERENCES media_assets(id) ON DELETE RESTRICT,
    actor_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    access_type TEXT NOT NULL CHECK (access_type IN ('signed_url_issued', 'stream_download', 'admin_review')),
    ip_hash TEXT NULL,
    request_id TEXT NULL,
    accessed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_file_access_audit_media ON file_access_audit_logs(media_asset_id, accessed_at DESC);

CREATE TABLE categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT true,
    sort_order INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE languages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE talent_profile_categories (
    talent_profile_id UUID NOT NULL REFERENCES talent_profiles(id) ON DELETE CASCADE,
    category_id UUID NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
    PRIMARY KEY (talent_profile_id, category_id)
);

CREATE TABLE talent_profile_languages (
    talent_profile_id UUID NOT NULL REFERENCES talent_profiles(id) ON DELETE CASCADE,
    language_id UUID NOT NULL REFERENCES languages(id) ON DELETE RESTRICT,
    PRIMARY KEY (talent_profile_id, language_id)
);

CREATE TABLE talent_portfolio_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    talent_profile_id UUID NOT NULL REFERENCES talent_profiles(id) ON DELETE CASCADE,
    media_asset_id UUID NOT NULL REFERENCES media_assets(id) ON DELETE RESTRICT,
    title TEXT NULL,
    sort_order INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE services (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT NOT NULL UNIQUE CHECK (code IN (
        'personal_video_shoutout',
        'social_media_promotion',
        'brand_endorsement',
        'live_appearance_event'
    )),
    name TEXT NOT NULL,
    pricing_mode TEXT NOT NULL CHECK (pricing_mode IN ('fixed', 'quote')),
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Seed the 4 canonical platform services
INSERT INTO services (code, name, pricing_mode) VALUES
    ('personal_video_shoutout', 'Personal Video Shoutouts', 'fixed'),
    ('social_media_promotion', 'Social Media Promotions', 'quote'),
    ('brand_endorsement', 'Brand Endorsements', 'quote'),
    ('live_appearance_event', 'Live Appearances and Events', 'quote');

CREATE TABLE talent_service_offerings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    talent_profile_id UUID NOT NULL REFERENCES talent_profiles(id) ON DELETE CASCADE,
    service_id UUID NOT NULL REFERENCES services(id) ON DELETE RESTRICT,
    is_enabled BOOLEAN NOT NULL DEFAULT false,
    description TEXT NULL,
    default_delivery_hours INT NULL CHECK (default_delivery_hours IS NULL OR default_delivery_hours > 0),
    express_delivery_hours INT NULL CHECK (express_delivery_hours IS NULL OR express_delivery_hours > 0),
    express_enabled BOOLEAN NOT NULL DEFAULT false,
    commercial_license_enabled BOOLEAN NOT NULL DEFAULT false,
    config_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at TIMESTAMPTZ NULL
);

CREATE UNIQUE INDEX uq_talent_service_offering_active
    ON talent_service_offerings(talent_profile_id, service_id)
    WHERE deleted_at IS NULL;

CREATE TRIGGER trg_talent_service_offerings_updated_at
    BEFORE UPDATE ON talent_service_offerings
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE service_pricing_tiers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    offering_id UUID NOT NULL REFERENCES talent_service_offerings(id) ON DELETE CASCADE,
    tier_type TEXT NOT NULL CHECK (tier_type IN (
        'shoutout_personal_base',
        'shoutout_express_surcharge',
        'shoutout_commercial_base',
        'quote_starting_guide'
    )),
    amount_minor BIGINT NOT NULL CHECK (amount_minor >= 0),
    currency CHAR(3) NOT NULL DEFAULT 'INR',
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (offering_id, tier_type)
);

CREATE TRIGGER trg_service_pricing_tiers_updated_at
    BEFORE UPDATE ON service_pricing_tiers
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE talent_availability_rules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    talent_profile_id UUID NOT NULL REFERENCES talent_profiles(id) ON DELETE CASCADE,
    day_of_week SMALLINT NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
    start_time_local TIME NOT NULL,
    end_time_local TIME NOT NULL,
    timezone VARCHAR(64) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chk_availability_rule_time CHECK (end_time_local > start_time_local)
);

CREATE TABLE talent_availability_blocks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    talent_profile_id UUID NOT NULL REFERENCES talent_profiles(id) ON DELETE CASCADE,
    block_type TEXT NOT NULL CHECK (block_type IN ('manual_blackout', 'booking_hold', 'booking_confirmed')),
    reference_id UUID NULL,
    start_at TIMESTAMPTZ NOT NULL,
    end_at TIMESTAMPTZ NOT NULL,
    reason TEXT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chk_availability_block_range CHECK (end_at > start_at)
);

CREATE INDEX idx_talent_availability_blocks_range
    ON talent_availability_blocks(talent_profile_id, start_at, end_at);

-- Down Migration

DROP TABLE IF EXISTS talent_availability_blocks;
DROP TABLE IF EXISTS talent_availability_rules;
DROP TABLE IF EXISTS service_pricing_tiers;
DROP TABLE IF EXISTS talent_service_offerings;
DROP TABLE IF EXISTS services;
DROP TABLE IF EXISTS talent_portfolio_items;
DROP TABLE IF EXISTS talent_profile_languages;
DROP TABLE IF EXISTS talent_profile_categories;
DROP TABLE IF EXISTS languages;
DROP TABLE IF EXISTS categories;
DROP TABLE IF EXISTS file_access_audit_logs;
ALTER TABLE talent_profiles
    DROP CONSTRAINT IF EXISTS fk_talent_profiles_cover_image,
    DROP CONSTRAINT IF EXISTS fk_talent_profiles_profile_image;
DROP TABLE IF EXISTS media_assets;
