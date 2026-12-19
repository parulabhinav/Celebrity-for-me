-- Up Migration
-- 0003_profiles_and_managers.sql

CREATE TABLE customer_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    profile_type TEXT NOT NULL CHECK (profile_type IN ('individual', 'business', 'event_organizer', 'agency')),
    display_name TEXT NOT NULL,
    organization_name TEXT NULL,
    tax_identifier TEXT NULL,
    billing_address_json JSONB NULL,
    is_default BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at TIMESTAMPTZ NULL
);

CREATE INDEX idx_customer_profiles_user_id ON customer_profiles(user_id) WHERE deleted_at IS NULL;

CREATE TRIGGER trg_customer_profiles_updated_at
    BEFORE UPDATE ON customer_profiles
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE talent_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE RESTRICT,
    legal_name TEXT NOT NULL,
    verification_status TEXT NOT NULL DEFAULT 'unverified'
        CHECK (verification_status IN ('unverified', 'pending_review', 'verified', 'rejected', 'suspended')),
    payout_account_status TEXT NOT NULL DEFAULT 'not_configured'
        CHECK (payout_account_status IN ('not_configured', 'pending_verification', 'verified', 'suspended')),
    verified_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_talent_accounts_updated_at
    BEFORE UPDATE ON talent_accounts
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE talent_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    talent_account_id UUID NOT NULL REFERENCES talent_accounts(id) ON DELETE RESTRICT,
    slug TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    bio TEXT NULL,
    headline TEXT NULL,
    is_primary BOOLEAN NOT NULL DEFAULT false,
    is_discoverable BOOLEAN NOT NULL DEFAULT false,
    profile_image_asset_id UUID NULL,
    cover_image_asset_id UUID NULL,
    social_links_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    private_contact_notes TEXT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at TIMESTAMPTZ NULL
);

-- Enforce single active primary profile per talent account
CREATE UNIQUE INDEX uq_talent_profiles_single_primary
    ON talent_profiles(talent_account_id)
    WHERE is_primary = true AND deleted_at IS NULL;

CREATE INDEX idx_talent_profiles_discovery
    ON talent_profiles(is_discoverable, created_at DESC)
    WHERE deleted_at IS NULL;

CREATE TRIGGER trg_talent_profiles_updated_at
    BEFORE UPDATE ON talent_profiles
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE talent_verifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    talent_account_id UUID NOT NULL REFERENCES talent_accounts(id) ON DELETE RESTRICT,
    status TEXT NOT NULL DEFAULT 'submitted'
        CHECK (status IN ('submitted', 'under_review', 'approved', 'rejected')),
    submitted_payload_json JSONB NOT NULL,
    document_asset_ids UUID[] NOT NULL DEFAULT '{}',
    reviewed_by_admin_id UUID NULL REFERENCES admin_accounts(id),
    review_notes TEXT NULL,
    rejection_reason TEXT NULL,
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    reviewed_at TIMESTAMPTZ NULL
);

CREATE INDEX idx_talent_verifications_account ON talent_verifications(talent_account_id, submitted_at DESC);

CREATE TABLE talent_managers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    talent_account_id UUID NOT NULL REFERENCES talent_accounts(id) ON DELETE CASCADE,
    talent_profile_id UUID NULL REFERENCES talent_profiles(id) ON DELETE CASCADE,
    manager_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('invited', 'active', 'revoked')),
    authorized_by_user_id UUID NOT NULL REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    revoked_at TIMESTAMPTZ NULL,
    UNIQUE (talent_account_id, manager_user_id)
);

CREATE INDEX idx_talent_managers_user ON talent_managers(manager_user_id) WHERE status = 'active';

CREATE TRIGGER trg_talent_managers_updated_at
    BEFORE UPDATE ON talent_managers
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE manager_permissions (
    talent_manager_id UUID NOT NULL REFERENCES talent_managers(id) ON DELETE CASCADE,
    permission_id UUID NOT NULL REFERENCES permissions(id) ON DELETE RESTRICT,
    granted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (talent_manager_id, permission_id)
);

-- Database-level guardrail: managers can NEVER be granted payout, ownership transfer, or admin permissions
CREATE OR REPLACE FUNCTION enforce_manager_permission_restriction()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_code TEXT;
    v_assignable BOOLEAN;
BEGIN
    SELECT code, is_manager_assignable
    INTO v_code, v_assignable
    FROM permissions
    WHERE id = NEW.permission_id;

    IF v_code IS NULL THEN
        RAISE EXCEPTION 'Unknown permission_id %', NEW.permission_id;
    END IF;

    IF v_assignable IS NOT TRUE OR v_code IN (
        'payout:bank_manage',
        'payout:view_own',
        'talent_manager:authorize',
        'talent_account:transfer_ownership',
        'admin:create',
        'config:write',
        'talent:verify',
        'dispute:resolve',
        'refund:execute',
        'payout:authorize',
        'ledger:read',
        'audit:read'
    ) OR v_code LIKE 'admin:%' THEN
        RAISE EXCEPTION 'Permission % is strictly prohibited for talent managers', v_code
            USING ERRCODE = 'check_violation';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_manager_permissions_guard
    BEFORE INSERT OR UPDATE ON manager_permissions
    FOR EACH ROW EXECUTE FUNCTION enforce_manager_permission_restriction();

-- Down Migration

DROP TRIGGER IF EXISTS trg_manager_permissions_guard ON manager_permissions;
DROP FUNCTION IF EXISTS enforce_manager_permission_restriction();
DROP TABLE IF EXISTS manager_permissions;
DROP TABLE IF EXISTS talent_managers;
DROP TABLE IF EXISTS talent_verifications;
DROP TABLE IF EXISTS talent_profiles;
DROP TABLE IF EXISTS talent_accounts;
DROP TABLE IF EXISTS customer_profiles;
