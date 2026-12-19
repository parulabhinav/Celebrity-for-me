-- Up Migration
-- 0002_identity_auth_rbac.sql

CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    primary_email TEXT NULL UNIQUE,
    primary_phone TEXT NULL UNIQUE,
    email_verified_at TIMESTAMPTZ NULL,
    phone_verified_at TIMESTAMPTZ NULL,
    password_hash TEXT NULL,
    account_status TEXT NOT NULL DEFAULT 'active'
        CHECK (account_status IN ('active', 'suspended', 'locked', 'deactivated')),
    failed_login_attempts INT NOT NULL DEFAULT 0 CHECK (failed_login_attempts >= 0),
    locked_until TIMESTAMPTZ NULL,
    last_login_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chk_users_contact_present CHECK (primary_email IS NOT NULL OR primary_phone IS NOT NULL)
);

CREATE TRIGGER trg_users_updated_at
    BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE user_identities (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    provider TEXT NOT NULL CHECK (provider IN ('email_password', 'phone_otp', 'google', 'apple')),
    provider_subject TEXT NOT NULL,
    verified_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (provider, provider_subject)
);

CREATE INDEX idx_user_identities_user_id ON user_identities(user_id);

-- OTP issuance MUST mark prior unconsumed OTPs consumed in the same transaction
-- (UPDATE otp_challenges SET consumed_at = now() WHERE target_identity = $1 AND purpose = $2 AND consumed_at IS NULL)
-- before INSERT. OTP verification MUST filter on (target_identity, purpose, consumed_at IS NULL, expires_at > now())
-- and lock the row using SELECT ... FOR UPDATE.
CREATE TABLE otp_challenges (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NULL REFERENCES users(id) ON DELETE CASCADE,
    purpose TEXT NOT NULL CHECK (purpose IN ('login', 'verify_email', 'verify_phone', 'password_reset')),
    target_identity TEXT NOT NULL,
    code_hash TEXT NOT NULL,
    attempts INT NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    max_attempts INT NOT NULL DEFAULT 5 CHECK (max_attempts > 0),
    expires_at TIMESTAMPTZ NOT NULL,
    consumed_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX uq_otp_challenges_one_active
    ON otp_challenges(target_identity, purpose)
    WHERE consumed_at IS NULL;

CREATE TABLE sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    refresh_token_hash TEXT NOT NULL UNIQUE,
    token_family_id UUID NOT NULL,
    device_name TEXT NULL,
    user_agent TEXT NULL,
    ip_hash TEXT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ NULL,
    revoke_reason TEXT NULL,
    reuse_detected_at TIMESTAMPTZ NULL,
    last_used_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_sessions_user_id ON sessions(user_id);
CREATE INDEX idx_sessions_family_id ON sessions(token_family_id);

CREATE TABLE roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    is_system BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE permissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT NOT NULL UNIQUE,
    description TEXT NOT NULL,
    is_manager_assignable BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE role_permissions (
    role_id UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    permission_id UUID NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
    PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE user_roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role_id UUID NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,
    granted_by_user_id UUID NULL REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, role_id)
);

CREATE INDEX idx_user_roles_user_id ON user_roles(user_id);

CREATE TABLE admin_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE RESTRICT,
    display_name TEXT NOT NULL,
    created_by_admin_id UUID NULL REFERENCES admin_accounts(id),
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_admin_accounts_updated_at
    BEFORE UPDATE ON admin_accounts
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Seed canonical roles
INSERT INTO roles (code, name, description) VALUES
    ('customer', 'Customer', 'Registered user managing one or more customer profiles'),
    ('talent', 'Talent', 'Talent account owner'),
    ('talent_manager', 'Talent Manager', 'Delegated manager authorized by a talent account owner'),
    ('support_admin', 'Support Administrator', 'Read-only triage and support administrator'),
    ('ops_admin', 'Operations Administrator', 'Verification and marketplace operations administrator'),
    ('trust_admin', 'Trust & Safety Administrator', 'Dispute resolution and moderation administrator'),
    ('finance_admin', 'Finance Administrator', 'Refund, payout authorization, and ledger administrator'),
    ('super_admin', 'Super Administrator', 'Highest privileged administrative permission bundle');

-- Seed canonical permissions (explicitly marking which permissions can be delegated to managers)
INSERT INTO permissions (code, description, is_manager_assignable) VALUES
    ('customer_profile:manage_own', 'Create and manage own customer profiles', false),
    ('talent_account:apply_verification', 'Submit talent KYC verification package', false),
    ('talent_profile:create', 'Create talent profile under verified talent account', false),
    ('talent_profile:update_permitted', 'Update permitted talent profile fields', true),
    ('talent_offering:manage', 'Configure talent service offerings and pricing', true),
    ('talent_availability:manage', 'Manage talent availability rules and blocks', true),
    ('talent_manager:authorize', 'Authorize or revoke talent managers', false),
    ('quote:create_and_negotiate', 'Create and negotiate quotes as customer', false),
    ('quote:respond_and_negotiate', 'Respond to and negotiate quotes for talent', true),
    ('booking:create', 'Create a booking as customer', false),
    ('booking:read_own_scoped', 'View scoped bookings', true),
    ('booking:accept_reject', 'Accept or reject booking requests', true),
    ('booking:communicate', 'Send booking communications', true),
    ('booking:upload_deliverable', 'Upload booking deliverables and evidence', true),
    ('booking:change_order_propose', 'Propose or respond to written change orders', true),
    ('inspection:approve_or_revise', 'Approve deliverable inspection or request revision', false),
    ('dispute:open_and_submit_evidence', 'Open dispute and submit evidence', true),
    ('review:create', 'Submit verified booking review', false),
    ('payout:bank_manage', 'Manage talent payout bank account details (OWNER ONLY)', false),
    ('payout:view_own', 'View talent payout history (OWNER ONLY)', false),
    ('talent_account:transfer_ownership', 'Transfer talent account ownership (PROHIBITED)', false),
    ('talent:verify', 'Approve or reject talent verification submissions', false),
    ('dispute:resolve', 'Resolve disputes and decide financial outcomes', false),
    ('refund:execute', 'Execute policy refunds', false),
    ('payout:authorize', 'Authorize eligible payouts for settlement', false),
    ('ledger:read', 'Read financial ledger entries', false),
    ('audit:read', 'Read security and administrative audit logs', false),
    ('config:write', 'Modify system configurations', false),
    ('admin:create', 'Create additional administrator accounts', false);

-- Assign permissions to roles
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN (
    'customer_profile:manage_own', 'quote:create_and_negotiate', 'booking:create',
    'booking:read_own_scoped', 'booking:communicate', 'booking:change_order_propose',
    'inspection:approve_or_revise', 'dispute:open_and_submit_evidence', 'review:create'
) WHERE r.code = 'customer';

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN (
    'talent_account:apply_verification', 'talent_profile:create', 'talent_profile:update_permitted',
    'talent_offering:manage', 'talent_availability:manage', 'talent_manager:authorize',
    'quote:respond_and_negotiate', 'booking:read_own_scoped', 'booking:accept_reject',
    'booking:communicate', 'booking:upload_deliverable', 'booking:change_order_propose',
    'dispute:open_and_submit_evidence', 'payout:bank_manage', 'payout:view_own'
) WHERE r.code = 'talent';

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.is_manager_assignable = true
WHERE r.code = 'talent_manager';

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN (
    'booking:read_own_scoped'
) WHERE r.code = 'support_admin';

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN (
    'booking:read_own_scoped', 'inspection:approve_or_revise', 'talent:verify', 'audit:read'
) WHERE r.code = 'ops_admin';

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN (
    'booking:read_own_scoped', 'talent:verify', 'dispute:resolve', 'refund:execute', 'audit:read'
) WHERE r.code = 'trust_admin';

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN (
    'booking:read_own_scoped', 'payout:view_own', 'refund:execute', 'payout:authorize', 'ledger:read', 'audit:read'
) WHERE r.code = 'finance_admin';

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN (
    'booking:read_own_scoped', 'inspection:approve_or_revise', 'payout:view_own',
    'talent:verify', 'dispute:resolve', 'refund:execute', 'payout:authorize',
    'ledger:read', 'audit:read', 'config:write', 'admin:create'
) WHERE r.code = 'super_admin';

-- Down Migration

DROP TABLE IF EXISTS admin_accounts;
DROP TABLE IF EXISTS user_roles;
DROP TABLE IF EXISTS role_permissions;
DROP TABLE IF EXISTS permissions;
DROP TABLE IF EXISTS roles;
DROP TABLE IF EXISTS sessions;
DROP TABLE IF EXISTS otp_challenges;
DROP TABLE IF EXISTS user_identities;
DROP TABLE IF EXISTS users;
