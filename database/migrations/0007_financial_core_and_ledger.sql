-- Up Migration
-- 0007_financial_core_and_ledger.sql

CREATE TABLE payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE RESTRICT,
    change_order_id UUID NULL REFERENCES change_orders(id) ON DELETE RESTRICT,
    idempotency_key TEXT NOT NULL UNIQUE,
    provider_name TEXT NOT NULL,
    provider_order_id TEXT NULL,
    provider_payment_id TEXT NULL,
    status TEXT NOT NULL DEFAULT 'initiated' CHECK (status IN (
        'initiated',
        'requires_action',
        'authorized',
        'captured',
        'partially_refunded',
        'refunded',
        'failed',
        'cancelled'
    )),
    amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
    captured_amount_minor BIGINT NOT NULL DEFAULT 0 CHECK (captured_amount_minor >= 0),
    refunded_amount_minor BIGINT NOT NULL DEFAULT 0 CHECK (refunded_amount_minor >= 0),
    currency CHAR(3) NOT NULL DEFAULT 'INR',
    authorized_at TIMESTAMPTZ NULL,
    captured_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chk_payments_refund_bounds CHECK (refunded_amount_minor <= amount_minor)
);

CREATE INDEX idx_payments_booking ON payments(booking_id);
CREATE INDEX idx_payments_provider_order ON payments(provider_name, provider_order_id) WHERE provider_order_id IS NOT NULL;

CREATE TRIGGER trg_payments_updated_at
    BEFORE UPDATE ON payments
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE payment_attempts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_id UUID NOT NULL REFERENCES payments(id) ON DELETE RESTRICT,
    provider_payment_id TEXT NULL,
    status TEXT NOT NULL CHECK (status IN ('created', 'authorized', 'captured', 'failed')),
    failure_code TEXT NULL,
    failure_message TEXT NULL,
    raw_meta_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE refunds (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_id UUID NOT NULL REFERENCES payments(id) ON DELETE RESTRICT,
    booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE RESTRICT,
    idempotency_key TEXT NOT NULL UNIQUE,
    provider_refund_id TEXT NULL,
    reason_code TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'succeeded', 'failed')),
    amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
    currency CHAR(3) NOT NULL DEFAULT 'INR',
    initiated_by_user_id UUID NULL REFERENCES users(id),
    processed_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_refunds_booking ON refunds(booking_id);

CREATE TRIGGER trg_refunds_updated_at
    BEFORE UPDATE ON refunds
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE payout_bank_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    talent_account_id UUID NOT NULL REFERENCES talent_accounts(id) ON DELETE RESTRICT,
    account_holder_name TEXT NOT NULL,
    ifsc_code TEXT NOT NULL,
    account_number_last4 CHAR(4) NOT NULL,
    provider_beneficiary_id TEXT NOT NULL,
    verification_status TEXT NOT NULL DEFAULT 'pending'
        CHECK (verification_status IN ('pending', 'verified', 'rejected')),
    is_primary BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX uq_payout_bank_primary
    ON payout_bank_accounts(talent_account_id)
    WHERE is_primary = true;

CREATE TRIGGER trg_payout_bank_accounts_updated_at
    BEFORE UPDATE ON payout_bank_accounts
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE payouts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE RESTRICT,
    talent_account_id UUID NOT NULL REFERENCES talent_accounts(id) ON DELETE RESTRICT,
    payout_bank_account_id UUID NOT NULL REFERENCES payout_bank_accounts(id) ON DELETE RESTRICT,
    idempotency_key TEXT NOT NULL UNIQUE,
    provider_name TEXT NOT NULL,
    provider_payout_id TEXT NULL,
    provider_settlement_ref TEXT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN (
        'pending',
        'processing',
        'settled',
        'failed',
        'reversed'
    )),
    amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
    currency CHAR(3) NOT NULL DEFAULT 'INR',
    authorized_by_admin_id UUID NULL REFERENCES admin_accounts(id),
    settled_at TIMESTAMPTZ NULL,
    failure_reason TEXT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_payouts_booking ON payouts(booking_id);
CREATE INDEX idx_payouts_talent_account ON payouts(talent_account_id, created_at DESC);

CREATE TRIGGER trg_payouts_updated_at
    BEFORE UPDATE ON payouts
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE ledger_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    account_type TEXT NOT NULL CHECK (account_type IN ('asset', 'liability', 'revenue', 'expense')),
    normal_balance TEXT NOT NULL CHECK (normal_balance IN ('debit', 'credit')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO ledger_accounts (code, name, account_type, normal_balance) VALUES
    ('customer_clearing', 'Customer Payment Clearing', 'asset', 'debit'),
    ('escrow_holding', 'Booking Escrow Holding Liability', 'liability', 'credit'),
    ('platform_fee_revenue', 'Platform Commission Revenue', 'revenue', 'credit'),
    ('tax_payable', 'GST and TDS Tax Payable', 'liability', 'credit'),
    ('talent_payable', 'Talent Net Payable', 'liability', 'credit'),
    ('refund_liability', 'Customer Refund Liability', 'liability', 'credit'),
    ('payout_clearing', 'Talent Payout Clearing', 'asset', 'credit');

CREATE TABLE financial_ledger_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    journal_id UUID NOT NULL,
    ledger_account_id UUID NOT NULL REFERENCES ledger_accounts(id) ON DELETE RESTRICT,
    booking_id UUID NULL REFERENCES bookings(id) ON DELETE RESTRICT,
    payment_id UUID NULL REFERENCES payments(id) ON DELETE RESTRICT,
    refund_id UUID NULL REFERENCES refunds(id) ON DELETE RESTRICT,
    payout_id UUID NULL REFERENCES payouts(id) ON DELETE RESTRICT,
    entry_type TEXT NOT NULL,
    debit_minor BIGINT NOT NULL DEFAULT 0 CHECK (debit_minor >= 0),
    credit_minor BIGINT NOT NULL DEFAULT 0 CHECK (credit_minor >= 0),
    currency CHAR(3) NOT NULL DEFAULT 'INR',
    description TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chk_ledger_single_sided_nonzero CHECK ((debit_minor > 0) <> (credit_minor > 0))
);

CREATE INDEX idx_ledger_journal ON financial_ledger_entries(journal_id);
CREATE INDEX idx_ledger_booking ON financial_ledger_entries(booking_id, created_at);
CREATE INDEX idx_ledger_account ON financial_ledger_entries(ledger_account_id, created_at);

CREATE TRIGGER trg_financial_ledger_immutable
    BEFORE UPDATE OR DELETE ON financial_ledger_entries
    FOR EACH ROW EXECUTE FUNCTION prevent_mutation();

CREATE TABLE provider_webhook_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    provider_name TEXT NOT NULL,
    provider_event_id TEXT NOT NULL,
    event_type TEXT NOT NULL,
    raw_body BYTEA NOT NULL,
    parsed_body JSONB NULL,
    signature_header TEXT NOT NULL,
    signature_valid BOOLEAN NOT NULL,
    processing_status TEXT NOT NULL DEFAULT 'received'
        CHECK (processing_status IN ('received', 'processing', 'processed', 'failed')),
    attempts INT NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    last_error TEXT NULL,
    processed_at TIMESTAMPTZ NULL,
    received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (provider_name, provider_event_id)
);

CREATE INDEX idx_webhook_events_status
    ON provider_webhook_events(processing_status, received_at)
    WHERE processing_status IN ('received', 'failed');

CREATE OR REPLACE FUNCTION guard_webhook_event_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'provider_webhook_events is append-only and does not allow DELETE'
            USING ERRCODE = 'restrict_violation';
    END IF;

    IF OLD.processing_status = 'processed' THEN
        RAISE EXCEPTION 'Cannot update provider_webhook_events after processing_status is processed'
            USING ERRCODE = 'restrict_violation';
    END IF;

    IF NEW.provider_name IS DISTINCT FROM OLD.provider_name
       OR NEW.provider_event_id IS DISTINCT FROM OLD.provider_event_id
       OR NEW.event_type IS DISTINCT FROM OLD.event_type
       OR NEW.raw_body IS DISTINCT FROM OLD.raw_body
       OR NEW.signature_header IS DISTINCT FROM OLD.signature_header
       OR NEW.signature_valid IS DISTINCT FROM OLD.signature_valid
       OR NEW.received_at IS DISTINCT FROM OLD.received_at THEN
        RAISE EXCEPTION 'Immutable columns on provider_webhook_events cannot be modified'
            USING ERRCODE = 'restrict_violation';
    END IF;

    IF NOT (
        (OLD.processing_status = 'received' AND NEW.processing_status IN ('received', 'processing', 'processed', 'failed')) OR
        (OLD.processing_status = 'processing' AND NEW.processing_status IN ('processing', 'processed', 'failed')) OR
        (OLD.processing_status = 'failed' AND NEW.processing_status IN ('processing', 'processed', 'failed'))
    ) THEN
        RAISE EXCEPTION 'Invalid provider_webhook_events status transition from % to %',
            OLD.processing_status, NEW.processing_status
            USING ERRCODE = 'restrict_violation';
    END IF;

    RETURN COALESCE(NEW, OLD);
END;
$$;

CREATE TRIGGER trg_provider_webhook_events_guard
    BEFORE UPDATE OR DELETE ON provider_webhook_events
    FOR EACH ROW EXECUTE FUNCTION guard_webhook_event_mutation();

CREATE TABLE idempotency_keys (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    endpoint_key TEXT NOT NULL,
    idempotency_key TEXT NOT NULL,
    request_hash TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'completed', 'failed')),
    response_status_code INT NULL,
    response_body JSONB NULL,
    response_cached_at TIMESTAMPTZ NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, endpoint_key, idempotency_key)
);

CREATE INDEX idx_idempotency_keys_expires ON idempotency_keys(expires_at);

-- Down Migration

DROP TABLE IF EXISTS idempotency_keys;
DROP TRIGGER IF EXISTS trg_provider_webhook_events_guard ON provider_webhook_events;
DROP FUNCTION IF EXISTS guard_webhook_event_mutation();
DROP TABLE IF EXISTS provider_webhook_events;
DROP TRIGGER IF EXISTS trg_financial_ledger_immutable ON financial_ledger_entries;
DROP TABLE IF EXISTS financial_ledger_entries;
DROP TABLE IF EXISTS ledger_accounts;
DROP TABLE IF EXISTS payouts;
DROP TABLE IF EXISTS payout_bank_accounts;
DROP TABLE IF EXISTS refunds;
DROP TABLE IF EXISTS payment_attempts;
DROP TABLE IF EXISTS payments;
