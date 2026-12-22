import { createHmac, randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import app from '../../src/app.js';
import { closePool, pool } from '../../src/config/database.js';
import { env } from '../../src/config/env.js';
import { getBookingLedgerSummary } from '../../src/modules/ledger/ledger.service.js';
import { evaluatePayoutEligibility } from '../../src/modules/payouts/payoutEligibility.service.js';
import { clearConfigCache } from '../../src/modules/platform-config/config_schema.js';
import { registerVerifiedViaOtp } from '../helpers/testAuth.js';

function signMockWebhook(rawBody: string): string {
  return createHmac('sha256', env.MOCK_WEBHOOK_SECRET).update(rawBody).digest('hex');
}

async function setupVerifiedTalentAndCustomer() {
  const tag = randomUUID().slice(0, 8);
  const password = 'Password123!';

  const cust = await registerVerifiedViaOtp({
    email: `p17-cust-${tag}@example.com`,
    password,
    name: `Patron ${tag}`,
  });
  const cpRes = await request(app)
    .post('/api/v1/customer-profiles')
    .set('Authorization', `Bearer ${cust.accessToken}`)
    .send({ profileType: 'individual', displayName: `Patron ${tag}`, isDefault: true });

  const tal = await registerVerifiedViaOtp({
    email: `p17-tal-${tag}@example.com`,
    password,
    name: `Celebrity ${tag}`,
  });
  const acctRes = await request(app)
    .post('/api/v1/talent/account')
    .set('Authorization', `Bearer ${tal.accessToken}`)
    .send({ legalName: `Star Legal ${tag}` });
  const talentAccountId = acctRes.body.data.account.id as string;

  await pool.query(
    `UPDATE talent_accounts SET verification_status = 'verified', verified_at = now() WHERE id = $1`,
    [talentAccountId],
  );

  await pool.query(
    `INSERT INTO payout_bank_accounts (
       talent_account_id, account_holder_name, bank_name, ifsc_code, account_number_last4,
       provider_beneficiary_id, verification_status, is_primary
     ) VALUES ($1, $2, 'HDFC Bank', 'HDFC0000123', '4321', $3, 'verified', true)`,
    [talentAccountId, `Star Legal ${tag}`, `bene_mock_${tag}`],
  );

  const profRes = await request(app)
    .post('/api/v1/talent/profiles')
    .set('Authorization', `Bearer ${tal.accessToken}`)
    .send({ slug: `p17-star-${tag}`, displayName: `P17 Star ${tag}`, isPrimary: true, isDiscoverable: true });
  const talentProfileId = profRes.body.data.profile.id as string;

  // ₹10,000 = 1,000,000 paise -> 10% commission = 100,000 paise, 18% GST on commission = 18,000 paise, Net = 882,000 paise
  await request(app)
    .post(`/api/v1/talent/profiles/${talentProfileId}/offerings`)
    .set('Authorization', `Bearer ${tal.accessToken}`)
    .send({
      serviceCode: 'personal_video_shoutout',
      defaultDeliveryHours: 48,
      pricingTiers: [{ tierType: 'shoutout_personal_base', amountMinor: 1000000, currency: 'INR' }],
    });

  return {
    custToken: cust.accessToken,
    custUserId: cust.user.id,
    customerProfileId: cpRes.body.data.profile.id as string,
    talToken: tal.accessToken,
    talUserId: tal.user.id,
    talentAccountId,
    talentProfileId,
  };
}

describe('Phase 17 Integration: Request -> Accept -> Pay -> Complete with Commission + GST Ledger', () => {
  const initialFlowMode = process.env.BOOKING_FLOW_MODE ?? 'PAY_FIRST';

  afterAll(async () => {
    process.env.BOOKING_FLOW_MODE = initialFlowMode;
    clearConfigCache();
    await closePool();
  });

  it('executes full non-blocking flow and calculates 10% commission + 18% GST balanced ledger on completion', async () => {
    const setup = await setupVerifiedTalentAndCustomer();
    process.env.BOOKING_FLOW_MODE = 'ACCEPT_FIRST';
    clearConfigCache();

    try {
      // 1. User requests booking WITHOUT payment
      const createRes = await request(app)
        .post('/api/v1/bookings')
        .set('Authorization', `Bearer ${setup.custToken}`)
        .set('Idempotency-Key', randomUUID())
        .send({
          customerProfileId: setup.customerProfileId,
          talentProfileId: setup.talentProfileId,
          serviceCode: 'personal_video_shoutout',
          shoutoutDetails: {
            recipientName: 'Srinivas',
            occasion: '60th Birthday',
            messageContext: 'Best wishes from our family!',
            licenseType: 'personal',
            expressDelivery: false,
          },
        });
      expect(createRes.status).toBe(201);
      const createdBooking = createRes.body.data.booking;
      const bookingId = createdBooking.id as string;
      expect(createdBooking.bookingStatus).toBe('awaiting_talent_response');
      expect(createdBooking.paymentStatus).toBe('not_required');
      expect(createdBooking.paymentOrder).toBeNull();
      expect(createdBooking.talentResponseDeadlineAt).toBeTruthy();

      // 2. Celebrity accepts -> awaiting payment (pending_payment / AWAITING_PAYMENT) + payment_status='pending'
      const acceptRes = await request(app)
        .post(`/api/v1/bookings/${bookingId}/accept`)
        .set('Authorization', `Bearer ${setup.talToken}`);
      expect(acceptRes.status).toBe(200);
      const acceptedBooking = acceptRes.body.data.booking;
      expect(acceptedBooking.bookingStatus).toBe('pending_payment');
      expect(acceptedBooking.canonicalState).toBe('AWAITING_PAYMENT');
      expect(acceptedBooking.paymentStatus).toBe('pending');
      expect(acceptedBooking.awaitingPaymentAfterAccept).toBe(true);
      expect(acceptedBooking.paymentOrder?.providerOrderId).toBeTruthy();

      // Cannot complete before customer payment
      const prematureComplete = await request(app)
        .post(`/api/v1/bookings/${bookingId}/complete`)
        .set('Authorization', `Bearer ${setup.talToken}`)
        .send({});
      expect(prematureComplete.status).toBe(422);

      // 3. Customer initiates payment + mock payment webhook -> accepted & payment_status='paid'
      const initPayRes = await request(app)
        .post('/api/v1/payments/initiate')
        .set('Authorization', `Bearer ${setup.custToken}`)
        .set('Idempotency-Key', randomUUID())
        .send({ bookingId });
      expect(initPayRes.status).toBe(200);
      const orderId = initPayRes.body.data.paymentOrder.providerOrderId as string;
      const amountMinor = initPayRes.body.data.paymentOrder.amountMinor as number;
      expect(amountMinor).toBe(1000000);

      const whBody = JSON.stringify({
        eventId: `evt_p17_${randomUUID()}`,
        event: 'payment.captured',
        payload: {
          orderId,
          paymentId: `pay_p17_${randomUUID().slice(0, 8)}`,
          amountMinor,
          currency: 'INR',
        },
      });
      const whRes = await request(app)
        .post('/api/v1/webhooks/payments/mock')
        .set('Content-Type', 'application/json')
        .set('X-Razorpay-Signature', signMockWebhook(whBody))
        .send(whBody);
      expect(whRes.status).toBe(200);

      const paidDetail = await request(app)
        .get(`/api/v1/bookings/${bookingId}`)
        .set('Authorization', `Bearer ${setup.custToken}`);
      expect(paidDetail.status).toBe(200);
      expect(paidDetail.body.data.booking.bookingStatus).toBe('accepted');
      expect(paidDetail.body.data.booking.paymentStatus).toBe('paid');

      // 4. Celebrity marks completed -> calculates 10% commission + 18% GST on commission + balanced ledger + eligible payout
      const completeRes = await request(app)
        .post(`/api/v1/bookings/${bookingId}/complete`)
        .set('Authorization', `Bearer ${setup.talToken}`)
        .send({ notes: 'Completed live session cleanly' });
      expect(completeRes.status).toBe(200);

      const completedBooking = completeRes.body.data.booking;
      expect(completedBooking.bookingStatus).toBe('completed');
      expect(completedBooking.totalAmountMinor).toBe(1000000);
      expect(completedBooking.platformFeeMinor).toBe(100000);
      expect(completedBooking.taxAmountMinor).toBe(18000);
      expect(completedBooking.netPayoutMinor).toBe(882000);
      expect(completedBooking.payoutEligibilityStatus).toBe('eligible');

      // 5. Verify ledger entries: customer capture + 3 completion allocation credits balanced against escrow release
      const ledger = await getBookingLedgerSummary(bookingId);
      expect(ledger.balanced).toBe(true);
      expect(ledger.totalDebitMinor).toBe(2000000);
      expect(ledger.totalCreditMinor).toBe(2000000);

      const completionCredits = ledger.entries.filter((e) =>
        [
          'completion_talent_net_payout',
          'completion_platform_commission',
          'completion_gst_on_commission',
        ].includes(e.entryType),
      );
      expect(completionCredits).toHaveLength(3);

      const talentEntry = completionCredits.find((e) => e.accountCode === 'talent_payable');
      const commissionEntry = completionCredits.find((e) => e.accountCode === 'platform_fee_revenue');
      const gstEntry = completionCredits.find((e) => e.accountCode === 'tax_payable');
      expect(talentEntry?.creditMinor).toBe(882000);
      expect(commissionEntry?.creditMinor).toBe(100000);
      expect(gstEntry?.creditMinor).toBe(18000);

      // 6. Opening a dispute blocks payout eligibility cleanly
      await pool.query(
        `INSERT INTO disputes (booking_id, opened_by_user_id, opened_by_side, reason_code, description)
         VALUES ($1, $2, 'customer', 'QUALITY', 'Audio check dispute')`,
        [bookingId, setup.custUserId],
      );
      const disputedEligibility = await evaluatePayoutEligibility(bookingId);
      expect(disputedEligibility.payoutEligibilityStatus).toBe('blocked_by_dispute');
    } finally {
      process.env.BOOKING_FLOW_MODE = initialFlowMode;
      clearConfigCache();
    }
  });
});
