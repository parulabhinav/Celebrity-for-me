-- Up Migration
-- 0001_init_extensions_and_helpers.sql
-- Sets up shared trigger functions for updated_at timestamps and append-only table immutability.

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION prevent_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'Table %.% is immutable and does not allow % operations',
        TG_TABLE_SCHEMA, TG_TABLE_NAME, TG_OP
        USING ERRCODE = 'restrict_violation';
END;
$$;

-- Down Migration

DROP FUNCTION IF EXISTS prevent_mutation();
DROP FUNCTION IF EXISTS set_updated_at();
