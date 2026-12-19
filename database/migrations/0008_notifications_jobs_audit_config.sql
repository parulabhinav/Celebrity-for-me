-- Up Migration
-- 0008_notifications_jobs_audit_config.sql

CREATE TABLE notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    channel TEXT NOT NULL CHECK (channel IN ('email', 'sms', 'push', 'in_app')),
    event_type TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed', 'read')),
    sent_at TIMESTAMPTZ NULL,
    read_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_notifications_user ON notifications(user_id, created_at DESC);

CREATE TABLE background_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_type TEXT NOT NULL,
    idempotency_key TEXT NOT NULL UNIQUE,
    payload_json JSONB NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'running', 'retry_scheduled', 'completed', 'dead_letter')),
    run_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    attempts INT NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    max_attempts INT NOT NULL DEFAULT 5 CHECK (max_attempts > 0),
    last_error TEXT NULL,
    locked_at TIMESTAMPTZ NULL,
    completed_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_background_jobs_claimable
    ON background_jobs(run_at)
    WHERE status IN ('pending', 'retry_scheduled');

CREATE TABLE audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_user_id UUID NULL REFERENCES users(id) ON DELETE RESTRICT,
    actor_role TEXT NULL,
    action TEXT NOT NULL,
    resource_type TEXT NOT NULL,
    resource_id TEXT NOT NULL,
    before_state_json JSONB NULL,
    after_state_json JSONB NULL,
    ip_hash TEXT NULL,
    request_id TEXT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_audit_logs_resource ON audit_logs(resource_type, resource_id, created_at DESC);
CREATE INDEX idx_audit_logs_actor ON audit_logs(actor_user_id, created_at DESC);

CREATE TRIGGER trg_audit_logs_immutable
    BEFORE UPDATE OR DELETE ON audit_logs
    FOR EACH ROW EXECUTE FUNCTION prevent_mutation();

CREATE TABLE system_configurations (
    key TEXT PRIMARY KEY,
    value_json JSONB NOT NULL,
    description TEXT NOT NULL,
    updated_by_user_id UUID NULL REFERENCES users(id) ON DELETE RESTRICT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_system_configurations_updated_at
    BEFORE UPDATE ON system_configurations
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE config_change_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    config_key TEXT NOT NULL REFERENCES system_configurations(key) ON DELETE RESTRICT,
    old_value_json JSONB NULL,
    new_value_json JSONB NOT NULL,
    changed_by_user_id UUID NULL REFERENCES users(id) ON DELETE RESTRICT,
    reason TEXT NULL,
    changed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_config_change_history_immutable
    BEFORE UPDATE OR DELETE ON config_change_history
    FOR EACH ROW EXECUTE FUNCTION prevent_mutation();

CREATE OR REPLACE FUNCTION log_config_change()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    INSERT INTO config_change_history (
        config_key,
        old_value_json,
        new_value_json,
        changed_by_user_id,
        reason
    ) VALUES (
        NEW.key,
        CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE OLD.value_json END,
        NEW.value_json,
        NEW.updated_by_user_id,
        CASE WHEN TG_OP = 'INSERT' THEN 'Initial configuration insert' ELSE 'Configuration updated' END
    );
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_system_configurations_log_change
    AFTER INSERT OR UPDATE ON system_configurations
    FOR EACH ROW EXECUTE FUNCTION log_config_change();

-- Seed configurable policy defaults (unresolved business values kept configurable).
-- Note: initial seed rows auto-populate config_change_history with changed_by_user_id = NULL.
INSERT INTO system_configurations (key, value_json, description) VALUES
    ('talent_response_ttl_hours', '24'::jsonb, 'Hours allowed for talent/manager to accept or reject a paid booking'),
    ('inspection_window_hours', '{"personal_video_shoutout": 72, "social_media_promotion": 24, "brand_endorsement": 72, "live_appearance_event": 0}'::jsonb, 'Configurable inspection window in hours per service type'),
    ('default_currency', '"INR"'::jsonb, 'Primary platform operating currency'),
    ('platform_fee_bps', '{"default": 0, "status": "pending_owner_confirmation"}'::jsonb, 'Configurable platform commission in basis points (pending final owner rate decision)');

-- Down Migration

DROP TRIGGER IF EXISTS trg_system_configurations_log_change ON system_configurations;
DROP FUNCTION IF EXISTS log_config_change();
DROP TRIGGER IF EXISTS trg_config_change_history_immutable ON config_change_history;
DROP TABLE IF EXISTS config_change_history;
DROP TABLE IF EXISTS system_configurations;
DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON audit_logs;
DROP TABLE IF EXISTS audit_logs;
DROP TABLE IF EXISTS background_jobs;
DROP TABLE IF EXISTS notifications;
