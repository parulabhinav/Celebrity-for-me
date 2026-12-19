import 'dotenv/config';
import assert from 'node:assert/strict';
import pg from 'pg';

const { Client } = pg;

const connectionString = process.env.TEST_DATABASE_URL || process.env.MIGRATION_DATABASE_URL;
if (!connectionString) {
  console.error('ERROR: Set TEST_DATABASE_URL or MIGRATION_DATABASE_URL in .env or environment.');
  process.exit(1);
}

const client = new Client({
  connectionString,
  ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : false,
});

async function expectError(fn, expectedCode, label) {
  let caught = null;
  try {
    await fn();
  } catch (err) {
    caught = err;
  }
  assert.ok(caught, `Expected error (${label}) but query succeeded`);
  if (expectedCode) {
    assert.equal(
      caught.code,
      expectedCode,
      `Expected PG error code ${expectedCode} for ${label}, got ${caught.code}: ${caught.message}`,
    );
  }
  console.log(`  PASS: ${label} (rejected with PG code ${caught.code})`);
}

async function run() {
  await client.connect();
  console.log('Connected to PostgreSQL for constraint verification.');

  await client.query('BEGIN');
  try {
    // Setup fixture users, talent account, customer profile, offering, booking
    const { rows: [custUser] } = await client.query(
      `INSERT INTO users (primary_email) VALUES ('cust_test@example.com') RETURNING id`,
    );
    const { rows: [talentUser] } = await client.query(
      `INSERT INTO users (primary_email) VALUES ('talent_test@example.com') RETURNING id`,
    );
    const { rows: [mgrUser] } = await client.query(
      `INSERT INTO users (primary_email) VALUES ('mgr_test@example.com') RETURNING id`,
    );

    const { rows: [custProfile] } = await client.query(
      `INSERT INTO customer_profiles (user_id, profile_type, display_name)
       VALUES ($1, 'individual', 'Test Fan') RETURNING id`,
      [custUser.id],
    );

    const { rows: [talentAccount] } = await client.query(
      `INSERT INTO talent_accounts (user_id, legal_name, verification_status)
       VALUES ($1, 'Test Celebrity Legal', 'verified') RETURNING id`,
      [talentUser.id],
    );

    // -------------------------------------------------------------------------
    // TEST 1: Single primary profile partial unique index on talent_profiles
    // -------------------------------------------------------------------------
    console.log('\n[1] Testing single-primary-profile partial unique index...');
    const { rows: [primaryProfile] } = await client.query(
      `INSERT INTO talent_profiles (talent_account_id, slug, display_name, is_primary, is_discoverable)
       VALUES ($1, 'test-celeb-primary', 'Test Celeb Primary', true, true) RETURNING id`,
      [talentAccount.id],
    );

    // Second active non-primary profile MUST succeed
    await client.query(
      `INSERT INTO talent_profiles (talent_account_id, slug, display_name, is_primary, is_discoverable)
       VALUES ($1, 'test-celeb-secondary', 'Test Celeb Secondary', false, true)`,
      [talentAccount.id],
    );
    console.log('  PASS: Secondary non-primary talent_profile allowed');

    // Second active primary profile MUST fail with 23505 (unique_violation)
    await client.query('SAVEPOINT sp_primary');
    await expectError(
      () =>
        client.query(
          `INSERT INTO talent_profiles (talent_account_id, slug, display_name, is_primary)
           VALUES ($1, 'test-celeb-primary-dup', 'Dup Primary', true)`,
          [talentAccount.id],
        ),
      '23505',
      'Duplicate active is_primary=true talent_profile rejected',
    );
    await client.query('ROLLBACK TO SAVEPOINT sp_primary');

    // Soft-deleting the first primary allows a new primary profile
    await client.query(
      `UPDATE talent_profiles SET deleted_at = now() WHERE id = $1`,
      [primaryProfile.id],
    );
    const { rows: [newPrimaryProfile] } = await client.query(
      `INSERT INTO talent_profiles (talent_account_id, slug, display_name, is_primary)
       VALUES ($1, 'test-celeb-new-primary', 'New Primary', true) RETURNING id`,
      [talentAccount.id],
    );
    console.log('  PASS: New primary profile allowed after soft-deleting previous primary');

    // -------------------------------------------------------------------------
    // TEST 2: Manager payout / ownership / admin permission rejection
    // -------------------------------------------------------------------------
    console.log('\n[2] Testing manager_permissions restriction trigger...');
    const { rows: [tm] } = await client.query(
      `INSERT INTO talent_managers (talent_account_id, manager_user_id, authorized_by_user_id)
       VALUES ($1, $2, $3) RETURNING id`,
      [talentAccount.id, mgrUser.id, talentUser.id],
    );

    // Allowed manager permission succeeds
    await client.query(
      `INSERT INTO manager_permissions (talent_manager_id, permission_id)
       SELECT $1, id FROM permissions WHERE code = 'booking:read_own_scoped'`,
      [tm.id],
    );
    console.log('  PASS: Permitted manager permission (booking:read_own_scoped) accepted');

    // Prohibited permissions must fail with 23514 (check_violation)
    for (const forbidden of [
      'payout:bank_manage',
      'payout:view_own',
      'talent_manager:authorize',
      'talent_account:transfer_ownership',
      'admin:create',
    ]) {
      await client.query('SAVEPOINT sp_mgr');
      await expectError(
        () =>
          client.query(
            `INSERT INTO manager_permissions (talent_manager_id, permission_id)
             SELECT $1, id FROM permissions WHERE code = $2`,
            [tm.id, forbidden],
          ),
        '23514',
        `Manager forbidden permission (${forbidden}) rejected`,
      );
      await client.query('ROLLBACK TO SAVEPOINT sp_mgr');
    }

    // -------------------------------------------------------------------------
    // TEST 3: Immutability triggers on ledger, booking_status_history, audit_logs, config_change_history
    // -------------------------------------------------------------------------
    console.log('\n[3] Testing immutability triggers...');
    const { rows: [svc] } = await client.query(
      `SELECT id FROM services WHERE code = 'brand_endorsement'`,
    );
    const { rows: [offering] } = await client.query(
      `INSERT INTO talent_service_offerings (talent_profile_id, service_id, is_enabled)
       VALUES ($1, $2, true) RETURNING id`,
      [newPrimaryProfile.id, svc.id],
    );
    const { rows: [booking] } = await client.query(
      `INSERT INTO bookings (
         booking_reference, customer_profile_id, talent_profile_id, talent_account_id,
         offering_id, service_id, service_code, subtotal_amount_minor, total_amount_minor, created_by_user_id
       ) VALUES (
         'CFM-TEST-001', $1, $2, $3, $4, $5, 'brand_endorsement', 500000, 500000, $6
       ) RETURNING id`,
      [custProfile.id, newPrimaryProfile.id, talentAccount.id, offering.id, svc.id, custUser.id],
    );

    const { rows: [bsh] } = await client.query(
      `INSERT INTO booking_status_history (booking_id, from_status, to_status, actor_user_id, actor_type)
       VALUES ($1, NULL, 'pending_payment', $2, 'customer') RETURNING id`,
      [booking.id, custUser.id],
    );

    const { rows: [acct] } = await client.query(
      `SELECT id FROM ledger_accounts WHERE code = 'customer_clearing'`,
    );
    const { rows: [ledgerRow] } = await client.query(
      `INSERT INTO financial_ledger_entries (
         journal_id, ledger_account_id, booking_id, entry_type, debit_minor, credit_minor, description
       ) VALUES (
         gen_random_uuid(), $1, $2, 'payment_capture', 500000, 0, 'Test ledger entry'
       ) RETURNING id`,
      [acct.id, booking.id],
    );

    const { rows: [auditRow] } = await client.query(
      `INSERT INTO audit_logs (actor_user_id, actor_role, action, resource_type, resource_id)
       VALUES ($1, 'customer', 'BOOKING_CREATED', 'booking', $2) RETURNING id`,
      [custUser.id, booking.id],
    );

    const { rows: [cfgHist] } = await client.query(
      `SELECT id FROM config_change_history WHERE config_key = 'talent_response_ttl_hours' AND changed_by_user_id IS NULL LIMIT 1`,
    );
    assert.ok(cfgHist, 'Initial seed row auto-populated config_change_history with changed_by_user_id = NULL');
    console.log('  PASS: Initial seed row auto-populated config_change_history (changed_by_user_id = NULL)');

    // Updating system_configurations auto-populates config_change_history
    await client.query(
      `UPDATE system_configurations
       SET value_json = '36'::jsonb, updated_by_user_id = $1
       WHERE key = 'talent_response_ttl_hours'`,
      [custUser.id],
    );
    const { rows: [updatedCfgHist] } = await client.query(
      `SELECT old_value_json, new_value_json, changed_by_user_id
       FROM config_change_history
       WHERE config_key = 'talent_response_ttl_hours' AND changed_by_user_id = $1
       ORDER BY changed_at DESC LIMIT 1`,
      [custUser.id],
    );
    assert.ok(updatedCfgHist, 'Updating system_configurations auto-logged config_change_history');
    assert.equal(updatedCfgHist.old_value_json, 24);
    assert.equal(updatedCfgHist.new_value_json, 36);
    assert.equal(updatedCfgHist.changed_by_user_id, custUser.id);
    console.log('  PASS: UPDATE system_configurations auto-logged old/new values and changed_by_user_id');

    // Ledger single-sided nonzero CHECK (debit XOR credit)
    await client.query('SAVEPOINT sp_ledger_chk');
    await expectError(
      () =>
        client.query(
          `INSERT INTO financial_ledger_entries (
             journal_id, ledger_account_id, booking_id, entry_type, debit_minor, credit_minor, description
           ) VALUES (gen_random_uuid(), $1, $2, 'invalid_both', 100, 100, 'Both non-zero')`,
          [acct.id, booking.id],
        ),
      '23514',
      'financial_ledger_entries rejects debit > 0 AND credit > 0',
    );
    await client.query('ROLLBACK TO SAVEPOINT sp_ledger_chk');

    const immutabilityTargets = [
      ['financial_ledger_entries', ledgerRow.id, `UPDATE financial_ledger_entries SET debit_minor = 1 WHERE id = $1`, `DELETE FROM financial_ledger_entries WHERE id = $1`],
      ['booking_status_history', bsh.id, `UPDATE booking_status_history SET to_status = 'completed' WHERE id = $1`, `DELETE FROM booking_status_history WHERE id = $1`],
      ['audit_logs', auditRow.id, `UPDATE audit_logs SET action = 'TAMPERED' WHERE id = $1`, `DELETE FROM audit_logs WHERE id = $1`],
      ['config_change_history', cfgHist.id, `UPDATE config_change_history SET reason = 'TAMPERED' WHERE id = $1`, `DELETE FROM config_change_history WHERE id = $1`],
    ];

    for (const [table, rowId, updateSql, deleteSql] of immutabilityTargets) {
      await client.query('SAVEPOINT sp_imm_u');
      await expectError(() => client.query(updateSql, [rowId]), '23001', `${table} UPDATE blocked`);
      await client.query('ROLLBACK TO SAVEPOINT sp_imm_u');

      await client.query('SAVEPOINT sp_imm_d');
      await expectError(() => client.query(deleteSql, [rowId]), '23001', `${table} DELETE blocked`);
      await client.query('ROLLBACK TO SAVEPOINT sp_imm_d');
    }

    // -------------------------------------------------------------------------
    // TEST 4: OTP replay uniqueness, webhook mutation guard, deliverable milestone FK, active dispute check
    // -------------------------------------------------------------------------
    console.log('\n[4] Testing OTP replay uniqueness, webhook guard trigger, deliverable milestone FK, and dispute uniqueness...');
    await client.query('SAVEPOINT sp_otp');
    await expectError(
      () =>
        client.query(
          `INSERT INTO otp_challenges (purpose, target_identity, code_hash, expires_at)
           VALUES ('invalid_purpose', 'a@b.com', 'hash', now() + interval '10 min')`,
        ),
      '23514',
      'otp_challenges invalid purpose rejected',
    );
    await client.query('ROLLBACK TO SAVEPOINT sp_otp');

    const { rows: [loginOtp] } = await client.query(
      `INSERT INTO otp_challenges (purpose, target_identity, code_hash, expires_at)
       VALUES ('login', 'a@b.com', 'hash_login_1', now() + interval '10 min') RETURNING id`,
    );
    await client.query('SAVEPOINT sp_otp_dup');
    await expectError(
      () =>
        client.query(
          `INSERT INTO otp_challenges (purpose, target_identity, code_hash, expires_at)
           VALUES ('login', 'a@b.com', 'hash_login_2', now() + interval '10 min')`,
        ),
      '23505',
      'Duplicate active OTP for same (purpose=login, target=a@b.com) rejected',
    );
    await client.query('ROLLBACK TO SAVEPOINT sp_otp_dup');

    await client.query(
      `INSERT INTO otp_challenges (purpose, target_identity, code_hash, expires_at)
       VALUES ('password_reset', 'a@b.com', 'hash_reset_1', now() + interval '10 min')`,
    );
    console.log('  PASS: Active OTP for different purpose (password_reset, same target) allowed');

    await client.query(`UPDATE otp_challenges SET consumed_at = now() WHERE id = $1`, [loginOtp.id]);
    await client.query(
      `INSERT INTO otp_challenges (purpose, target_identity, code_hash, expires_at)
       VALUES ('login', 'a@b.com', 'hash_login_3', now() + interval '10 min')`,
    );
    console.log('  PASS: New OTP for same (login, a@b.com) allowed after consuming prior OTP');

    const { rows: [wh1] } = await client.query(
      `INSERT INTO provider_webhook_events (
         provider_name, provider_event_id, event_type, raw_body, signature_header, signature_valid
       ) VALUES ('razorpay', 'evt_123', 'payment.captured', $1, 'sig_abc', true) RETURNING id`,
      [Buffer.from('{"id":"evt_123"}')],
    );
    await client.query('SAVEPOINT sp_wh');
    await expectError(
      () =>
        client.query(
          `INSERT INTO provider_webhook_events (
             provider_name, provider_event_id, event_type, raw_body, signature_header, signature_valid
           ) VALUES ('razorpay', 'evt_123', 'payment.captured', $1, 'sig_abc', true)`,
          [Buffer.from('{"id":"evt_123"}')],
        ),
      '23505',
      'provider_webhook_events duplicate (provider_name, provider_event_id) rejected',
    );
    await client.query('ROLLBACK TO SAVEPOINT sp_wh');

    // Guard trigger tests on provider_webhook_events
    const { rows: [wh2] } = await client.query(
      `INSERT INTO provider_webhook_events (
         provider_name, provider_event_id, event_type, raw_body, signature_header, signature_valid
       ) VALUES ('razorpay', 'evt_456', 'payment.captured', $1, 'sig_def', true) RETURNING id`,
      [Buffer.from('{"id":"evt_456"}')],
    );
    await client.query('SAVEPOINT sp_wh_raw');
    await expectError(
      () =>
        client.query(
          `UPDATE provider_webhook_events SET raw_body = $1 WHERE id = $2`,
          [Buffer.from('{"tampered":true}'), wh2.id],
        ),
      '23001',
      'provider_webhook_events UPDATE raw_body blocked',
    );
    await client.query('ROLLBACK TO SAVEPOINT sp_wh_raw');

    await client.query(
      `UPDATE provider_webhook_events SET parsed_body = '{"x":1}'::jsonb WHERE id = $1 AND processing_status = 'received'`,
      [wh2.id],
    );
    console.log("  PASS: provider_webhook_events UPDATE parsed_body while processing_status='received' succeeded");

    await client.query('SAVEPOINT sp_wh_sig');
    await expectError(
      () =>
        client.query(
          `UPDATE provider_webhook_events SET signature_valid = false WHERE id = $1`,
          [wh2.id],
        ),
      '23001',
      'provider_webhook_events UPDATE signature_valid blocked',
    );
    await client.query('ROLLBACK TO SAVEPOINT sp_wh_sig');

    await client.query(
      `UPDATE provider_webhook_events SET processing_status = 'processed', processed_at = now() WHERE id = $1`,
      [wh1.id],
    );
    console.log('  PASS: provider_webhook_events UPDATE received -> processed succeeded');

    await client.query('SAVEPOINT sp_wh_post');
    await expectError(
      () =>
        client.query(
          `UPDATE provider_webhook_events SET processing_status = 'failed' WHERE id = $1`,
          [wh1.id],
        ),
      '23001',
      'provider_webhook_events UPDATE after processed blocked',
    );
    await client.query('ROLLBACK TO SAVEPOINT sp_wh_post');

    await client.query('SAVEPOINT sp_wh_del');
    await expectError(
      () => client.query(`DELETE FROM provider_webhook_events WHERE id = $1`, [wh1.id]),
      '23001',
      'provider_webhook_events DELETE blocked',
    );
    await client.query('ROLLBACK TO SAVEPOINT sp_wh_del');

    // Check C additional state transition assertions
    const { rows: [whProc] } = await client.query(
      `INSERT INTO provider_webhook_events (
         provider_name, provider_event_id, event_type, raw_body, signature_header, signature_valid, processing_status
       ) VALUES ('razorpay', 'evt_proc_1', 'payment.captured', $1, 'sig_p1', true, 'processing') RETURNING id`,
      [Buffer.from('{"id":"evt_proc_1"}')],
    );
    await client.query('SAVEPOINT sp_wh_proc_recv');
    await expectError(
      () =>
        client.query(
          `UPDATE provider_webhook_events SET processing_status = 'received' WHERE id = $1`,
          [whProc.id],
        ),
      '23001',
      'provider_webhook_events UPDATE processing -> received blocked',
    );
    await client.query('ROLLBACK TO SAVEPOINT sp_wh_proc_recv');

    await client.query(
      `UPDATE provider_webhook_events
       SET processing_status = 'processed', attempts = attempts + 1, processed_at = now()
       WHERE id = $1`,
      [whProc.id],
    );
    console.log('  PASS: provider_webhook_events UPDATE processing -> processed with attempts increment succeeded');

    const { rows: [whFail] } = await client.query(
      `INSERT INTO provider_webhook_events (
         provider_name, provider_event_id, event_type, raw_body, signature_header, signature_valid, processing_status
       ) VALUES ('razorpay', 'evt_fail_1', 'payment.failed', $1, 'sig_f1', true, 'failed') RETURNING id`,
      [Buffer.from('{"id":"evt_fail_1"}')],
    );
    await client.query('SAVEPOINT sp_wh_fail_recv');
    await expectError(
      () =>
        client.query(
          `UPDATE provider_webhook_events SET processing_status = 'received' WHERE id = $1`,
          [whFail.id],
        ),
      '23001',
      'provider_webhook_events UPDATE failed -> received blocked',
    );
    await client.query('ROLLBACK TO SAVEPOINT sp_wh_fail_recv');

    const { rows: [whBadSig] } = await client.query(
      `INSERT INTO provider_webhook_events (
         provider_name, provider_event_id, event_type, raw_body, signature_header, signature_valid, processing_status
       ) VALUES ('razorpay', 'evt_badsig_1', 'payment.captured', $1, 'sig_bad', false, 'received') RETURNING id`,
      [Buffer.from('{"id":"evt_badsig_1"}')],
    );
    await client.query(
      `UPDATE provider_webhook_events
       SET processing_status = 'failed', attempts = attempts + 1, last_error = 'Invalid webhook signature'
       WHERE id = $1`,
      [whBadSig.id],
    );
    console.log('  PASS: provider_webhook_events UPDATE received -> failed (signature_valid = false) succeeded');

    const { rows: [milestone] } = await client.query(
      `INSERT INTO booking_milestones (booking_id, sequence_no, title)
       VALUES ($1, 1, 'Milestone 1') RETURNING id`,
      [booking.id],
    );
    await client.query(
      `INSERT INTO booking_deliverables (booking_id, milestone_id, submitted_by_user_id, deliverable_type)
       VALUES ($1, $2, $3, 'endorsement_asset')`,
      [booking.id, milestone.id, talentUser.id],
    );
    await client.query(
      `INSERT INTO booking_deliverables (booking_id, milestone_id, submitted_by_user_id, deliverable_type)
       VALUES ($1, NULL, $2, 'endorsement_asset')`,
      [booking.id, talentUser.id],
    );
    console.log('  PASS: booking_deliverables accepts both milestone_id and NULL milestone_id');

    await client.query(
      `INSERT INTO disputes (booking_id, opened_by_user_id, opened_by_side, reason_code, description)
       VALUES ($1, $2, 'customer', 'NON_DELIVERY', 'Test active dispute')`,
      [booking.id, custUser.id],
    );
    await client.query('SAVEPOINT sp_disp');
    await expectError(
      () =>
        client.query(
          `INSERT INTO disputes (booking_id, opened_by_user_id, opened_by_side, reason_code, description)
           VALUES ($1, $2, 'talent', 'OTHER', 'Second active dispute')`,
          [booking.id, talentUser.id],
        ),
      '23505',
      'Second active dispute for same booking rejected',
    );
    await client.query('ROLLBACK TO SAVEPOINT sp_disp');

    console.log('\nALL CONSTRAINT VERIFICATION TESTS PASSED.');
  } finally {
    await client.query('ROLLBACK');
    await client.end();
  }
}

run().catch((err) => {
  console.error('Constraint verification FAILED:', err);
  process.exit(1);
});
