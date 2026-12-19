-- Up Migration
-- 0009_phase4_auth_totp_user_name_admin_read.sql

ALTER TABLE users
    ADD COLUMN name TEXT NULL,
    ADD COLUMN totp_secret_ciphertext BYTEA NULL,
    ADD COLUMN totp_secret_iv BYTEA NULL,
    ADD COLUMN totp_secret_auth_tag BYTEA NULL,
    ADD COLUMN totp_enabled_at TIMESTAMPTZ NULL,
    ADD CONSTRAINT chk_users_totp_bundle CHECK (
        (totp_secret_ciphertext IS NULL AND totp_secret_iv IS NULL AND totp_secret_auth_tag IS NULL)
        OR (totp_secret_ciphertext IS NOT NULL AND totp_secret_iv IS NOT NULL AND totp_secret_auth_tag IS NOT NULL)
    );

ALTER TABLE otp_challenges
    ADD COLUMN reset_token_hash TEXT NULL,
    ADD COLUMN reset_token_used_at TIMESTAMPTZ NULL;

CREATE UNIQUE INDEX uq_otp_challenges_reset_token_hash
    ON otp_challenges(reset_token_hash)
    WHERE reset_token_hash IS NOT NULL;

INSERT INTO permissions (code, description, is_manager_assignable)
VALUES ('admin:read', 'Read administrator and user account lists', false)
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.code = 'admin:read'
WHERE r.code IN ('super_admin', 'ops_admin', 'support_admin')
ON CONFLICT DO NOTHING;

-- Down Migration

DELETE FROM role_permissions
WHERE permission_id IN (SELECT id FROM permissions WHERE code = 'admin:read');

DELETE FROM permissions WHERE code = 'admin:read';

DROP INDEX IF EXISTS uq_otp_challenges_reset_token_hash;

ALTER TABLE otp_challenges
    DROP COLUMN IF EXISTS reset_token_used_at,
    DROP COLUMN IF EXISTS reset_token_hash;

ALTER TABLE users
    DROP CONSTRAINT IF EXISTS chk_users_totp_bundle,
    DROP COLUMN IF EXISTS totp_enabled_at,
    DROP COLUMN IF EXISTS totp_secret_auth_tag,
    DROP COLUMN IF EXISTS totp_secret_iv,
    DROP COLUMN IF EXISTS totp_secret_ciphertext,
    DROP COLUMN IF EXISTS name;
