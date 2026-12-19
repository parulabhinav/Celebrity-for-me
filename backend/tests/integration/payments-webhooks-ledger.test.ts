import { createHmac, randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import app from '../../src/app.js';
import { closePool, pool } from '../../src/config/database.js';
import { env } from '../../src/config/env.js';
import { runPeriodicSweep } from '../../src/modules/jobs/jobRunner.js';
import { getBookingLedgerSummary } from '../../src/modules/ledger/ledger.service.js';
import { evaluatePayoutEligibility } from '../../src/modules/payouts/payoutEligibility.service.js';
import { registerVerifiedViaOtp } from '../helpers/testAuth.js';

function signMockWebhook(body: string): string {
  return createHmac('sha256', env.MOCK_WEBHOOK_SECRET).update(body).digest('hex');
}

async function setupVerifiedTalentAndCustomer() {
  const tag = randomUUID().slice(0, 8);
  const password = 'Password123!';

  const cEmail = `p6-cust-${tag}@example.com`;
  await registerVerifiedViaOtp({ email: cEmail, password, name: 'Cust' });
  const cLogin = await request(app).post('/api/v1/auth/login').send({ email: cEmail, password });
  const custToken = cLogin.body.data.accessToken as string;
  const custUserId = cLogin.body.data.user.id as string;

  const cProf = await request(app)
    .post('/api/v1/customer-profiles')
    .set('Authorization', `Bearer ${custToken}`)
    .send({ profileType: 'individual', displayName: `Fan ${tag}`, isDefault: true });
  const customerProfileId = cProf.body.data.profile.id as string;

  const tEmail = `p6-tal-${tag}@example.com`;
  await registerVerifiedViaOtp({ email: tEmail, password, name: 'Talent' });
  const tLogin = await request(app).post('/api/v1/auth/login').send({ email: tEmail, password });
  const talentToken = tLogin.body.data.accessToken as string;

  const acct = await request(app)
    .post('/api/v1/talent/account')
    .set('Authorization', `Bearer ${talentToken}`)
    .send({ legalName: `Talent Legal ${tag}` });
  const talentAccountId = acct.body.data.account.id as string;

  await pool.query(
    `UPDATE talent_accounts SET verification_status = 'verified', verified_at = now() WHERE id = $1`,
    [talentAccountId],
  );

  const tProf = await request(app)
    .post('/api/v1/talent/profiles')
    .set('Authorization', `Bearer ${talentToken}`)
    .send({ slug: `p6-star-${tag}`, displayName: `Star ${tag}`, isPrimary: true });
  const talentProfileId = tProf.body.data.profile.id as string;

  await request(app)
    .post(`/api/v1/talent/profiles/${talentProfileId}/offerings`)
    .set('Authorization', `Bearer ${talentToken}`)
    .send({
      serviceCode: 'personal_video_shoutout',
      defaultDeliveryHours: 48,
      pricingTiers: [{ tierType: 'shoutout_personal_base', amountMinor: 500000, currency: 'INR' }],
    });

  return {
    custToken,
    custUserId,
    customerProfileId,
    talentToken,
    talentAccountId,
    talentProfileId,
  };
}

describe('Phase 6: Payments, Webhooks, Ledger, Refunds, Worker & Payout Eligibility', () => {
  afterAll(async () => {
    await closePool();
  });

  it('Webhook signature tampering returns 401 with empty body', async () => {
    const body = JSON.stringify({
      eventId: `evt_tampered_${randomUUID()}`,
      event: 'payment.captured',
      payload: { orderId: 'order_mock_fake' },
    });

    const res = await request(app)
      .post('/api/v1/webhooks/payments/mock')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', 'deadbeef'.repeat(8))
      .send(body);

    expect(res.status).toBe(401);
    expect(res.text).toBe('');
  });

  it('Pre-payment flow, webhook idempotency & balanced ledger entries', async () => {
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
        shoutoutDetails: {
          recipientName: 'Neha',
          occasion: 'Birthday',
          messageContext: 'Happy Birthday Neha!',
        },
      });
    expect(createRes.status).toBe(201);
    const bookingId = createRes.body.data.booking.id as string;
    const orderId = createRes.body.data.booking.paymentOrder.providerOrderId as string;

    // Assert booking starts in pending_payment with no deadline
    expect(createRes.body.data.booking.bookingStatus).toBe('pending_payment');
    expect(createRes.body.data.booking.talentResponseDeadlineAt).toBeNull();

    // Fire mock webhook once -> transitions to awaiting_talent_response + creates balanced ledger
    const eventId = `evt_cap_${randomUUID()}`;
    const webhookBody = JSON.stringify({
      eventId,
      event: 'payment.captured',
      payload: {
        orderId,
        paymentId: `pay_mock_${randomUUID().slice(0, 8)}`,
        amountMinor: 500000,
        currency: 'INR',
      },
    });
    const sig = signMockWebhook(webhookBody);

    const wh1 = await request(app)
      .post('/api/v1/webhooks/payments/mock')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', sig)
      .send(webhookBody);
    expect(wh1.status).toBe(200);
    expect(wh1.body.data.outcome).toBe('processed');

    // Replay exact same webhook -> returns 200 empty body & does NOT double-credit ledger
    const wh2 = await request(app)
      .post('/api/v1/webhooks/payments/mock')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', sig)
      .send(webhookBody);
    expect(wh2.status).toBe(200);
    expect(wh2.text).toBe('');

    const detail = await request(app)
      .get(`/api/v1/bookings/${bookingId}`)
      .set('Authorization', `Bearer ${custToken}`);
    expect(detail.status).toBe(200);
    expect(detail.body.data.booking.bookingStatus).toBe('awaiting_talent_response');
    expect(detail.body.data.booking.talentResponseDeadlineAt).toBeTruthy();

    const ledger = await getBookingLedgerSummary(bookingId);
    expect(ledger.totalDebitMinor).toBe(500000);
    expect(ledger.totalCreditMinor).toBe(500000);
    expect(ledger.balanced).toBe(true);
    expect(ledger.entries).toHaveLength(2);
  });

  it('Refund test: rejecting a paid booking triggers refund and keeps ledger balanced', async () => {
    const { custToken, customerProfileId, talentToken, talentProfileId } =
      await setupVerifiedTalentAndCustomer();

    const createRes = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${custToken}`)
      .set('Idempotency-Key', randomUUID())
      .send({
        customerProfileId,
        talentProfileId,
        serviceCode: 'personal_video_shoutout',
        shoutoutDetails: {
          recipientName: 'Rohan',
          occasion: 'Congrats',
          messageContext: 'Best wishes!',
        },
      });
    const bookingId = createRes.body.data.booking.id as string;
    const orderId = createRes.body.data.booking.paymentOrder.providerOrderId as string;

    const webhookBody = JSON.stringify({
      eventId: `evt_rej_${randomUUID()}`,
      event: 'payment.captured',
      payload: { orderId, amountMinor: 500000, currency: 'INR' },
    });
    await request(app)
      .post('/api/v1/webhooks/payments/mock')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', signMockWebhook(webhookBody))
      .send(webhookBody);

    const rejectRes = await request(app)
      .post(`/api/v1/bookings/${bookingId}/reject`)
      .set('Authorization', `Bearer ${talentToken}`)
      .send({ reason: 'Schedule conflict' });
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.data.booking.bookingStatus).toBe('rejected');
    expect(rejectRes.body.data.booking.refund.amountMinor).toBe(500000);

    const payRes = await pool.query<{ status: string; refunded_amount_minor: string }>(
      `SELECT status, refunded_amount_minor::text FROM payments WHERE booking_id = $1`,
      [bookingId],
    );
    expect(payRes.rows[0]?.status).toBe('refunded');
    expect(Number(payRes.rows[0]?.refunded_amount_minor)).toBe(500000);

    const ledger = await getBookingLedgerSummary(bookingId);
    expect(ledger.totalDebitMinor).toBe(1000000);
    expect(ledger.totalCreditMinor).toBe(1000000);
    expect(ledger.balanced).toBe(true);
  });

  it('Background worker sweep expires overdue bookings (triggering refund) and overdue quotes', async () => {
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
        shoutoutDetails: {
          recipientName: 'Tara',
          occasion: 'Birthday',
          messageContext: 'Have a great year!',
        },
      });
    const bookingId = createRes.body.data.booking.id as string;
    const orderId = createRes.body.data.booking.paymentOrder.providerOrderId as string;

    const webhookBody = JSON.stringify({
      eventId: `evt_exp_${randomUUID()}`,
      event: 'payment.captured',
      payload: { orderId, amountMinor: 500000, currency: 'INR' },
    });
    await request(app)
      .post('/api/v1/webhooks/payments/mock')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', signMockWebhook(webhookBody))
      .send(webhookBody);

    // Backdate booking deadline and job run_at so worker picks it up
    await pool.query(
      `UPDATE bookings SET talent_response_deadline_at = now() - interval '2 hours' WHERE id = $1`,
      [bookingId],
    );
    await pool.query(
      `UPDATE background_jobs SET run_at = now() - interval '1 hour' WHERE idempotency_key = $1`,
      [`booking_expiry:${bookingId}`],
    );

    const sweep = await runPeriodicSweep();
    expect(sweep.jobsProcessed).toBeGreaterThanOrEqual(1);

    const bRes = await pool.query<{ booking_status: string }>(
      `SELECT booking_status FROM bookings WHERE id = $1`,
      [bookingId],
    );
    expect(bRes.rows[0]?.booking_status).toBe('expired');

    const rRes = await pool.query<{ status: string }>(
      `SELECT status FROM refunds WHERE booking_id = $1`,
      [bookingId],
    );
    expect(rRes.rows[0]?.status).toBe('succeeded');
  });

  it('PayoutEligibilityService: 7-point clearance marks eligible when clear, blocked_by_dispute if open dispute exists', async () => {
    const { custToken, custUserId, customerProfileId, talentToken, talentAccountId, talentProfileId } =
      await setupVerifiedTalentAndCustomer();

    // Seed verified payout bank account (Option A tokenized beneficiary)
    await pool.query(
      `INSERT INTO payout_bank_accounts (
         talent_account_id, account_holder_name, ifsc_code, account_number_last4,
         provider_beneficiary_id, verification_status, is_primary
       ) VALUES ($1, 'Star Legal', 'HDFC0000001', '4321', $2, 'verified', true)`,
      [talentAccountId, `fa_mock_${randomUUID().slice(0, 8)}`],
    );

    const createRes = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${custToken}`)
      .set('Idempotency-Key', randomUUID())
      .send({
        customerProfileId,
        talentProfileId,
        serviceCode: 'personal_video_shoutout',
        shoutoutDetails: {
          recipientName: 'Vikram',
          occasion: 'Birthday',
          messageContext: 'Happy Birthday Vikram!',
        },
      });
    const bookingId = createRes.body.data.booking.id as string;
    const orderId = createRes.body.data.booking.paymentOrder.providerOrderId as string;

    const webhookBody = JSON.stringify({
      eventId: `evt_pay_${randomUUID()}`,
      event: 'payment.captured',
      payload: { orderId, amountMinor: 500000, currency: 'INR' },
    });
    await request(app)
      .post('/api/v1/webhooks/payments/mock')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', signMockWebhook(webhookBody))
      .send(webhookBody);

    await request(app)
      .post(`/api/v1/bookings/${bookingId}/accept`)
      .set('Authorization', `Bearer ${talentToken}`);

    await request(app)
      .post(`/api/v1/bookings/${bookingId}/deliver`)
      .set('Authorization', `Bearer ${talentToken}`)
      .send({ deliverableType: 'video_shoutout', externalUrl: 'https://private.example.invalid/v.mp4' });

    await request(app)
      .post(`/api/v1/bookings/${bookingId}/inspect/approve`)
      .set('Authorization', `Bearer ${custToken}`)
      .send({ notes: 'Approved' });

    const eligibleRes = await evaluatePayoutEligibility(bookingId);
    expect(eligibleRes.eligible).toBe(true);
    expect(eligibleRes.payoutEligibilityStatus).toBe('eligible');
    expect(eligibleRes.failedChecks).toEqual([]);

    // Open a dispute -> blocks payout eligibility
    await pool.query(
      `INSERT INTO disputes (booking_id, opened_by_user_id, opened_by_side, reason_code, description)
       VALUES ($1, $2, 'customer', 'QUALITY', 'Audio issue')`,
      [bookingId, custUserId],
    );

    const blockedRes = await evaluatePayoutEligibility(bookingId);
    expect(blockedRes.eligible).toBe(false);
    expect(blockedRes.payoutEligibilityStatus).toBe('blocked_by_dispute');
    expect(blockedRes.failedChecks).toContain('OPEN_DISPUTE_ACTIVE');
  });
});
