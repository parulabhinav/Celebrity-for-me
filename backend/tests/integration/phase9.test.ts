import { createHmac, randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import app from '../../src/app.js';
import { closePool, pool } from '../../src/config/database.js';
import { env } from '../../src/config/env.js';
import { runPeriodicSweep } from '../../src/modules/jobs/jobRunner.js';
import { getBookingLedgerSummary } from '../../src/modules/ledger/ledger.service.js';
import { clearConfigCache } from '../../src/modules/platform-config/config_schema.js';
import { hashPassword, encryptAes256Gcm } from '../../src/shared/security/crypto.js';
import { generateTotpCode, generateTotpSecretBase32 } from '../../src/shared/security/totp.js';

function signMockWebhook(rawBody: string): string {
  return createHmac('sha256', env.MOCK_WEBHOOK_SECRET).update(rawBody).digest('hex');
}

async function captureMockPayment(orderId: string, amountMinor: number): Promise<void> {
  const payload = JSON.stringify({
    eventId: `evt_p9_${randomUUID()}`,
    event: 'payment.captured',
    payload: {
      orderId,
      paymentId: `pay_p9_${randomUUID().slice(0, 8)}`,
      amountMinor,
      currency: 'INR',
    },
  });
  const res = await request(app)
    .post('/api/v1/webhooks/payments/mock')
    .set('Content-Type', 'application/json')
    .set('X-Razorpay-Signature', signMockWebhook(payload))
    .send(payload);
  expect(res.status).toBe(200);
}

async function setupVerifiedTalentAndCustomer() {
  const tag = randomUUID().slice(0, 8);
  const custEmail = `p9-cust-${tag}@example.com`;
  const talEmail = `p9-tal-${tag}@example.com`;
  const mgrEmail = `p9-mgr-${tag}@example.com`;

  await request(app).post('/api/v1/auth/register').send({ email: custEmail, password: 'Password123!' });
  const cLogin = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: custEmail, password: 'Password123!' });
  const custToken = cLogin.body.data.accessToken as string;
  const custUserId = cLogin.body.data.user.id as string;

  const cpRes = await request(app)
    .post('/api/v1/customer-profiles')
    .set('Authorization', `Bearer ${custToken}`)
    .send({ profileType: 'individual', displayName: `P9 Customer ${tag}` });
  const customerProfileId = cpRes.body.data.profile.id as string;

  await request(app).post('/api/v1/auth/register').send({ email: talEmail, password: 'Password123!' });
  const tLogin = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: talEmail, password: 'Password123!' });
  const talentToken = tLogin.body.data.accessToken as string;

  const accRes = await request(app)
    .post('/api/v1/talent/account')
    .set('Authorization', `Bearer ${talentToken}`)
    .send({ legalName: `P9 Talent ${tag}` });
  const talentAccountId = accRes.body.data.account.id as string;

  await pool.query(
    `UPDATE talent_accounts SET verification_status = 'verified', verified_at = now() WHERE id = $1`,
    [talentAccountId],
  );

  const profRes = await request(app)
    .post('/api/v1/talent/profiles')
    .set('Authorization', `Bearer ${talentToken}`)
    .send({
      slug: `p9-star-${tag}`,
      displayName: `P9 Star ${tag}`,
      isPrimary: true,
      isDiscoverable: true,
    });
  const talentProfileId = profRes.body.data.profile.id as string;

  await request(app)
    .post(`/api/v1/talent/profiles/${talentProfileId}/offerings`)
    .set('Authorization', `Bearer ${talentToken}`)
    .send({
      serviceCode: 'personal_video_shoutout',
      defaultDeliveryHours: 48,
      pricingTiers: [{ tierType: 'shoutout_personal_base', amountMinor: 400000, currency: 'INR' }],
    });

  await request(app).post('/api/v1/auth/register').send({ email: mgrEmail, password: 'Password123!' });
  const mLogin = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: mgrEmail, password: 'Password123!' });
  const managerToken = mLogin.body.data.accessToken as string;

  await request(app)
    .post('/api/v1/talent/managers')
    .set('Authorization', `Bearer ${talentToken}`)
    .send({
      email: mgrEmail,
      talentProfileId,
      permissions: ['booking:read_own_scoped', 'booking:accept_reject', 'booking:upload_deliverable'],
    });

  return {
    custToken,
    custUserId,
    customerProfileId,
    talentToken,
    talentAccountId,
    talentProfileId,
    managerToken,
  };
}

async function createSuperAdminToken() {
  const email = `p9-admin-${randomUUID().slice(0, 8)}@example.com`;
  const password = 'AdminPassword123!';
  const pwHash = await hashPassword(password);
  const totpSecret = generateTotpSecretBase32();
  const enc = encryptAes256Gcm(totpSecret);

  const { rows: [user] } = await pool.query<{ id: string }>(
    `INSERT INTO users (
       primary_email, email_verified_at, password_hash, account_status,
       totp_secret_ciphertext, totp_secret_iv, totp_secret_auth_tag, totp_enabled_at
     ) VALUES ($1, now(), $2, 'active', $3, $4, $5, now())
     RETURNING id`,
    [email, pwHash, enc.ciphertext, enc.iv, enc.authTag],
  );
  await pool.query(
    `INSERT INTO user_roles (user_id, role_id, granted_by_user_id)
     SELECT $1, id, $1 FROM roles WHERE code = 'super_admin'`,
    [user!.id],
  );
  await pool.query(
    `INSERT INTO admin_accounts (user_id, display_name, is_active) VALUES ($1, 'P9 Admin', true)`,
    [user!.id],
  );

  const login = await request(app)
    .post('/api/v1/auth/login')
    .send({ email, password, totpCode: generateTotpCode(totpSecret) });
  expect(login.status).toBe(200);
  return login.body.data.accessToken as string;
}

describe('Phase 9: Final Backend Logic & Polish', () => {
  afterAll(async () => {
    await pool
      .query(
        `INSERT INTO system_configurations (key, value_json, description)
         VALUES ('cancellation_policy', '{"defaultRefundPercent": 100}'::jsonb, 'Refund percent on cancel')
         ON CONFLICT (key) DO UPDATE SET value_json = EXCLUDED.value_json`,
      )
      .catch(() => undefined);
    clearConfigCache();
    await closePool();
  });

  it('9.1 Malformed JSON sent to webhook with valid signature returns 400 VALIDATION_ERROR (not 500)', async () => {
    const malformed = '{"eventId": "evt_bad", "payload": ';
    const res = await request(app)
      .post('/api/v1/webhooks/payments/mock')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', signMockWebhook(malformed))
      .send(malformed);

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('9.2 Cancelling a paid booking triggers a refund and keeps ledger entries balanced (configurable cancellation_policy)', async () => {
    await pool.query(
      `INSERT INTO system_configurations (key, value_json, description)
       VALUES ('cancellation_policy', '{"defaultRefundPercent": 100}'::jsonb, 'Refund percent on cancel')
       ON CONFLICT (key) DO UPDATE SET value_json = EXCLUDED.value_json`,
    );
    clearConfigCache();

    const { custToken, customerProfileId, talentProfileId } =
      await setupVerifiedTalentAndCustomer();

    const createRes = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${custToken}`)
      .set('Idempotency-Key', randomUUID())
      .send({
        customerProfileId,
        talentProfileId,
        serviceCode: 'personal_video_shoutout',
        shoutoutDetails: { recipientName: 'Ananya', occasion: 'Birthday', messageContext: 'Cheers!' },
      });
    expect(createRes.status).toBe(201);
    const bookingId = createRes.body.data.booking.id as string;
    const orderId = createRes.body.data.booking.paymentOrder.providerOrderId as string;

    await captureMockPayment(orderId, 400000);

    const cancelRes = await request(app)
      .post(`/api/v1/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${custToken}`)
      .send({ reason: 'Changed my mind' });

    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.booking.bookingStatus).toBe('cancelled');
    expect(cancelRes.body.data.booking.refund).toBeTruthy();
    expect(cancelRes.body.data.booking.refund.amountMinor).toBe(400000);

    const ledger = await getBookingLedgerSummary(bookingId);
    expect(ledger.totalDebitMinor).toBe(800000);
    expect(ledger.totalCreditMinor).toBe(800000);
    expect(ledger.balanced).toBe(true);

    // Also verify configurable partial cancellation_policy via admin config endpoint
    const adminToken = await createSuperAdminToken();
    const cfgRes = await request(app)
      .patch('/api/v1/admin/config/cancellation_policy')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ value: { defaultRefundPercent: 50 } });
    expect(cfgRes.status).toBe(200);

    const b2Res = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${custToken}`)
      .set('Idempotency-Key', randomUUID())
      .send({
        customerProfileId,
        talentProfileId,
        serviceCode: 'personal_video_shoutout',
        shoutoutDetails: { recipientName: 'Dev', occasion: 'Congrats', messageContext: 'Way to go!' },
      });
    const b2Id = b2Res.body.data.booking.id as string;
    await captureMockPayment(b2Res.body.data.booking.paymentOrder.providerOrderId as string, 400000);

    const cancelPartial = await request(app)
      .post(`/api/v1/bookings/${b2Id}/cancel`)
      .set('Authorization', `Bearer ${custToken}`)
      .send({ reason: 'Partial policy test' });
    expect(cancelPartial.status).toBe(200);
    expect(cancelPartial.body.data.booking.refund.amountMinor).toBe(200000);

    const ledger2 = await getBookingLedgerSummary(b2Id);
    expect(ledger2.totalDebitMinor).toBe(600000);
    expect(ledger2.totalCreditMinor).toBe(600000);
    expect(ledger2.balanced).toBe(true);
  });

  it('9.3 Payout bank accounts: talent creates/lists/switches primary, manager gets 403', async () => {
    const { talentToken, managerToken } = await setupVerifiedTalentAndCustomer();

    // Manager MUST be blocked with 403
    const mgrCreate = await request(app)
      .post('/api/v1/talent/payout-bank-accounts')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        accountHolderName: 'Manager Try',
        ifscCode: 'HDFC0000123',
        accountNumber: '123456789012',
      });
    expect(mgrCreate.status).toBe(403);

    const mgrList = await request(app)
      .get('/api/v1/talent/payout-bank-accounts')
      .set('Authorization', `Bearer ${managerToken}`);
    expect(mgrList.status).toBe(403);

    // Talent creates first bank account -> tokenized mock beneficiary, last4 only, primary = true
    const create1 = await request(app)
      .post('/api/v1/talent/payout-bank-accounts')
      .set('Authorization', `Bearer ${talentToken}`)
      .send({
        accountHolderName: 'Star Legal Name',
        ifscCode: 'HDFC0000123',
        accountNumber: '98765432104321',
        isPrimary: true,
      });
    expect(create1.status).toBe(201);
    const bank1 = create1.body.data.bankAccount;
    expect(bank1.accountNumberLast4).toBe('4321');
    expect(bank1.providerBeneficiaryId).toMatch(/^bene_mock_/);
    expect(bank1.isPrimary).toBe(true);

    // Create second non-primary bank account, then set it primary via PATCH
    const create2 = await request(app)
      .post('/api/v1/talent/payout-bank-accounts')
      .set('Authorization', `Bearer ${talentToken}`)
      .send({
        accountHolderName: 'Star Legal Name',
        ifscCode: 'ICIC0000456',
        accountNumber: '1111222233339999',
        isPrimary: false,
      });
    expect(create2.status).toBe(201);
    const bank2Id = create2.body.data.bankAccount.id as string;
    expect(create2.body.data.bankAccount.isPrimary).toBe(false);

    const setPrim = await request(app)
      .patch(`/api/v1/talent/payout-bank-accounts/${bank2Id}/primary`)
      .set('Authorization', `Bearer ${talentToken}`);
    expect(setPrim.status).toBe(200);
    expect(setPrim.body.data.bankAccount.isPrimary).toBe(true);

    const listRes = await request(app)
      .get('/api/v1/talent/payout-bank-accounts')
      .set('Authorization', `Bearer ${talentToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.bankAccounts).toHaveLength(2);
    expect(listRes.body.data.bankAccounts[0].id).toBe(bank2Id);
    expect(listRes.body.data.bankAccounts[0].isPrimary).toBe(true);
    expect(listRes.body.data.bankAccounts[1].isPrimary).toBe(false);
  });

  it('9.4 & 9.5 Inspection auto-clearance job completes booking & evaluates payout eligibility; Notifications list and mark read work', async () => {
    const {
      custToken,
      customerProfileId,
      talentToken,
      talentAccountId,
      talentProfileId,
    } = await setupVerifiedTalentAndCustomer();

    // Verify a primary bank account for full payout eligibility clearance
    const bankCreate = await request(app)
      .post('/api/v1/talent/payout-bank-accounts')
      .set('Authorization', `Bearer ${talentToken}`)
      .send({
        accountHolderName: 'P9 Talent',
        ifscCode: 'SBIN0000100',
        accountNumber: '5555666677778888',
      });
    expect(bankCreate.status).toBe(201);
    await pool.query(
      `UPDATE payout_bank_accounts SET verification_status = 'verified' WHERE talent_account_id = $1`,
      [talentAccountId],
    );

    const bRes = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${custToken}`)
      .set('Idempotency-Key', randomUUID())
      .send({
        customerProfileId,
        talentProfileId,
        serviceCode: 'personal_video_shoutout',
        shoutoutDetails: { recipientName: 'Zara', occasion: 'Birthday', messageContext: 'Enjoy!' },
      });
    const bookingId = bRes.body.data.booking.id as string;
    await captureMockPayment(bRes.body.data.booking.paymentOrder.providerOrderId as string, 400000);

    await request(app)
      .post(`/api/v1/bookings/${bookingId}/accept`)
      .set('Authorization', `Bearer ${talentToken}`);

    // Verify 9.5 notifications endpoints for customer (who received PAYMENT_CAPTURED & BOOKING_ACCEPTED)
    const notifList = await request(app)
      .get('/api/v1/notifications?unreadOnly=true')
      .set('Authorization', `Bearer ${custToken}`);
    expect(notifList.status).toBe(200);
    expect(notifList.body.data.length).toBeGreaterThanOrEqual(2);
    const notifId = notifList.body.data[0].id as string;

    // Cross-user mark read rejected 403
    const crossRead = await request(app)
      .patch(`/api/v1/notifications/${notifId}/read`)
      .set('Authorization', `Bearer ${talentToken}`);
    expect(crossRead.status).toBe(403);

    const markRead = await request(app)
      .patch(`/api/v1/notifications/${notifId}/read`)
      .set('Authorization', `Bearer ${custToken}`);
    expect(markRead.status).toBe(200);
    expect(markRead.body.data.notification.status).toBe('read');
    expect(markRead.body.data.notification.readAt).toBeTruthy();

    // Deliver -> creates pending inspection with deadline -> backdate deadline -> run worker sweep
    const delivRes = await request(app)
      .post(`/api/v1/bookings/${bookingId}/deliver`)
      .set('Authorization', `Bearer ${talentToken}`)
      .send({ deliverableType: 'video_shoutout', externalUrl: 'https://private.example.invalid/zara.mp4' });
    expect(delivRes.status).toBe(200);
    expect(delivRes.body.data.booking.inspection.inspection_deadline_at).toBeTruthy();

    await pool.query(
      `UPDATE inspections SET inspection_deadline_at = now() - interval '2 hours' WHERE booking_id = $1`,
      [bookingId],
    );

    const sweep = await runPeriodicSweep();
    expect(sweep.autoClearedInspections).toBeGreaterThanOrEqual(1);

    const bookingAfter = await pool.query<{
      booking_status: string;
      payout_eligibility_status: string;
    }>(
      `SELECT booking_status, payout_eligibility_status FROM bookings WHERE id = $1`,
      [bookingId],
    );
    expect(bookingAfter.rows[0]?.booking_status).toBe('completed');
    expect(bookingAfter.rows[0]?.payout_eligibility_status).toBe('eligible');

    const inspAfter = await pool.query<{ status: string }>(
      `SELECT status FROM inspections WHERE booking_id = $1`,
      [bookingId],
    );
    expect(inspAfter.rows[0]?.status).toBe('auto_cleared');
  });

  it('9.6 Idempotency middleware deduplicates POST /bookings and POST /payments/initiate & rejects payload mismatches', async () => {
    const { custToken, custUserId, customerProfileId, talentProfileId } =
      await setupVerifiedTalentAndCustomer();

    // Missing Idempotency-Key returns 400
    const missingKeyRes = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${custToken}`)
      .send({
        customerProfileId,
        talentProfileId,
        serviceCode: 'personal_video_shoutout',
        shoutoutDetails: { recipientName: 'A', occasion: 'B', messageContext: 'C' },
      });
    expect(missingKeyRes.status).toBe(400);

    const idemKey = randomUUID();
    const bookingPayload = {
      customerProfileId,
      talentProfileId,
      serviceCode: 'personal_video_shoutout',
      shoutoutDetails: {
        recipientName: 'Sameer',
        occasion: 'Anniversary',
        messageContext: 'Happy Anniversary Sameer!',
      },
    };

    const first = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${custToken}`)
      .set('Idempotency-Key', idemKey)
      .send(bookingPayload);
    expect(first.status).toBe(201);
    const createdBookingId = first.body.data.booking.id as string;

    // Replay with exact same key + payload -> returns cached 201 and does NOT create second booking
    const second = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${custToken}`)
      .set('Idempotency-Key', idemKey)
      .send(bookingPayload);
    expect(second.status).toBe(201);
    expect(second.headers['idempotency-replayed']).toBe('true');
    expect(second.body.data.booking.id).toBe(createdBookingId);

    const countRes = await pool.query<{ total: string }>(
      `SELECT COUNT(*)::text AS total FROM bookings WHERE customer_profile_id = $1`,
      [customerProfileId],
    );
    expect(Number(countRes.rows[0]?.total ?? '0')).toBe(1);

    // Reusing same Idempotency-Key with different payload -> 409 IDEMPOTENCY_CONFLICT
    const mismatch = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${custToken}`)
      .set('Idempotency-Key', idemKey)
      .send({
        ...bookingPayload,
        shoutoutDetails: {
          recipientName: 'Different Person',
          occasion: 'Anniversary',
          messageContext: 'Different!',
        },
      });
    expect(mismatch.status).toBe(409);
    expect(mismatch.body.error.code).toBe('IDEMPOTENCY_CONFLICT');

    // Verify POST /api/v1/payments/initiate idempotency
    const payKey = randomUUID();
    const p1 = await request(app)
      .post('/api/v1/payments/initiate')
      .set('Authorization', `Bearer ${custToken}`)
      .set('Idempotency-Key', payKey)
      .send({ bookingId: createdBookingId });
    expect(p1.status).toBe(200);

    const p2 = await request(app)
      .post('/api/v1/payments/initiate')
      .set('Authorization', `Bearer ${custToken}`)
      .set('Idempotency-Key', payKey)
      .send({ bookingId: createdBookingId });
    expect(p2.status).toBe(200);
    expect(p2.headers['idempotency-replayed']).toBe('true');
    expect(p2.body.data.paymentOrder.providerOrderId).toBe(
      p1.body.data.paymentOrder.providerOrderId,
    );

    const idemRows = await pool.query<{ status: string }>(
      `SELECT status FROM idempotency_keys WHERE user_id = $1 AND idempotency_key IN ($2, $3)`,
      [custUserId, idemKey, payKey],
    );
    expect(idemRows.rows.every((r) => r.status === 'completed')).toBe(true);
  });
});
