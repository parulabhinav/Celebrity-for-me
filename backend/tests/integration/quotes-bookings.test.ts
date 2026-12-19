import { createHmac, randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import app from '../../src/app.js';
import { closePool, pool } from '../../src/config/database.js';
import { env } from '../../src/config/env.js';
import { transitionBookingState } from '../../src/modules/bookings/bookings.service.js';
import { BookingState } from '../../src/modules/bookings/bookingStateMachine.js';
import { registerVerifiedViaOtp } from '../helpers/testAuth.js';

async function captureMockPaymentViaWebhook(orderId: string, amountMinor: number): Promise<void> {
  const payload = JSON.stringify({
    eventId: `evt_test_${randomUUID()}`,
    event: 'payment.captured',
    payload: { orderId, paymentId: `pay_test_${randomUUID().slice(0, 8)}`, amountMinor, currency: 'INR' },
  });
  const sig = createHmac('sha256', env.MOCK_WEBHOOK_SECRET).update(payload).digest('hex');
  const res = await request(app)
    .post('/api/v1/webhooks/payments/mock')
    .set('Content-Type', 'application/json')
    .set('X-Razorpay-Signature', sig)
    .send(payload);
  expect(res.status).toBe(200);
}

async function setupCustomerAndVerifiedTalent() {
  const tag = randomUUID().slice(0, 8);
  const custEmail = `b-cust-${tag}@example.com`;
  const talentEmail = `b-talent-${tag}@example.com`;
  const password = 'Password123!';

  await registerVerifiedViaOtp({ email: custEmail, password, name: 'Cust' });
  const custLogin = await request(app).post('/api/v1/auth/login').send({ email: custEmail, password });
  const custToken = custLogin.body.data.accessToken as string;

  const custProf = await request(app)
    .post('/api/v1/customer-profiles')
    .set('Authorization', `Bearer ${custToken}`)
    .send({ profileType: 'business', displayName: `Brand ${tag}`, isDefault: true });
  const customerProfileId = custProf.body.data.profile.id as string;

  await registerVerifiedViaOtp({ email: talentEmail, password, name: 'Talent' });
  const talentLogin = await request(app).post('/api/v1/auth/login').send({ email: talentEmail, password });
  const talentToken = talentLogin.body.data.accessToken as string;

  const acct = await request(app)
    .post('/api/v1/talent/account')
    .set('Authorization', `Bearer ${talentToken}`)
    .send({ legalName: `Legal ${tag}` });
  await pool.query(
    `UPDATE talent_accounts SET verification_status = 'verified', verified_at = now() WHERE id = $1`,
    [acct.body.data.account.id],
  );

  const tProf = await request(app)
    .post('/api/v1/talent/profiles')
    .set('Authorization', `Bearer ${talentToken}`)
    .send({ slug: `star-${tag}`, displayName: `Star ${tag}`, isPrimary: true });
  const talentProfileId = tProf.body.data.profile.id as string;

  // Enable all 4 services
  await request(app)
    .post(`/api/v1/talent/profiles/${talentProfileId}/offerings`)
    .set('Authorization', `Bearer ${talentToken}`)
    .send({
      serviceCode: 'personal_video_shoutout',
      defaultDeliveryHours: 48,
      pricingTiers: [{ tierType: 'shoutout_personal_base', amountMinor: 500000, currency: 'INR' }],
    });

  for (const svc of ['social_media_promotion', 'brand_endorsement', 'live_appearance_event'] as const) {
    await request(app)
      .post(`/api/v1/talent/profiles/${talentProfileId}/offerings`)
      .set('Authorization', `Bearer ${talentToken}`)
      .send({
        serviceCode: svc,
        pricingTiers: [{ tierType: 'quote_starting_guide', amountMinor: 5000000, currency: 'INR' }],
      });
  }

  return { custToken, customerProfileId, talentToken, talentProfileId };
}

describe('Phase 5B: Quotes, Booking State Machine & Service Rules', () => {
  afterAll(async () => {
    await closePool();
  });

  it('State machine transitions: accept -> deliver -> inspect/approve, invalid IN_FULFILMENT -> PENDING_TALENT_DECISION, and customer accept 403', async () => {
    const { custToken, customerProfileId, talentToken, talentProfileId } =
      await setupCustomerAndVerifiedTalent();

    const createRes = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${custToken}`)
      .set('Idempotency-Key', randomUUID())
      .send({
        customerProfileId,
        talentProfileId,
        serviceCode: 'personal_video_shoutout',
        shoutoutDetails: {
          recipientName: 'Aarav',
          occasion: 'Birthday',
          messageContext: 'Happy 25th Birthday!',
        },
      });
    expect(createRes.status).toBe(201);
    const bookingId = createRes.body.data.booking.id as string;
    const orderId = createRes.body.data.booking.paymentOrder.providerOrderId as string;
    expect(createRes.body.data.booking.bookingStatus).toBe('pending_payment');
    expect(createRes.body.data.booking.totalAmountMinor).toBe(500000);
    expect(createRes.body.data.booking.talentResponseDeadlineAt).toBeNull();

    // Capture payment via signed mock webhook -> moves booking to awaiting_talent_response with 24h deadline
    await captureMockPaymentViaWebhook(orderId, 500000);

    const afterPay = await request(app)
      .get(`/api/v1/bookings/${bookingId}`)
      .set('Authorization', `Bearer ${custToken}`);
    expect(afterPay.body.data.booking.bookingStatus).toBe('awaiting_talent_response');
    expect(afterPay.body.data.booking.talentResponseDeadlineAt).toBeTruthy();

    // Customer attempting to accept MUST fail 403
    const custAccept = await request(app)
      .post(`/api/v1/bookings/${bookingId}/accept`)
      .set('Authorization', `Bearer ${custToken}`);
    expect(custAccept.status).toBe(403);

    // Talent accepts
    const talentAccept = await request(app)
      .post(`/api/v1/bookings/${bookingId}/accept`)
      .set('Authorization', `Bearer ${talentToken}`);
    expect(talentAccept.status).toBe(200);
    expect(talentAccept.body.data.booking.bookingStatus).toBe('accepted');

    // Move to IN_FULFILMENT and assert invalid IN_FULFILMENT -> PENDING_TALENT_DECISION throws
    await transitionBookingState(bookingId, BookingState.IN_FULFILMENT, {
      userId: null,
      role: 'talent',
      reason: 'Recording started',
    });
    await expect(
      transitionBookingState(bookingId, BookingState.PENDING_TALENT_DECISION, {
        userId: null,
        role: 'talent',
      }),
    ).rejects.toMatchObject({ code: 'BOOKING_INVALID_TRANSITION' });

    // Deliver -> Inspection -> Approve -> Completed
    const deliverRes = await request(app)
      .post(`/api/v1/bookings/${bookingId}/deliver`)
      .set('Authorization', `Bearer ${talentToken}`)
      .send({ deliverableType: 'video_shoutout', externalUrl: 'https://private.example.invalid/vid.mp4' });
    expect(deliverRes.status).toBe(200);
    expect(deliverRes.body.data.booking.bookingStatus).toBe('under_inspection');

    const approveRes = await request(app)
      .post(`/api/v1/bookings/${bookingId}/inspect/approve`)
      .set('Authorization', `Bearer ${custToken}`)
      .send({ notes: 'Looks great!' });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.booking.bookingStatus).toBe('completed');
    expect(approveRes.body.data.booking.statusHistory.length).toBeGreaterThanOrEqual(6);
  });

  it('24-hour expiry guard & lazy expiration: past deadline rejects accept with 422 and lazily transitions on GET', async () => {
    const { custToken, customerProfileId, talentToken, talentProfileId } =
      await setupCustomerAndVerifiedTalent();

    const b1 = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${custToken}`)
      .set('Idempotency-Key', randomUUID())
      .send({
        customerProfileId,
        talentProfileId,
        serviceCode: 'personal_video_shoutout',
        shoutoutDetails: { recipientName: 'Riya', occasion: 'Graduation', messageContext: 'Congrats!' },
      });
    const b1Id = b1.body.data.booking.id as string;
    await captureMockPaymentViaWebhook(
      b1.body.data.booking.paymentOrder.providerOrderId as string,
      500000,
    );

    await pool.query(
      `UPDATE bookings SET talent_response_deadline_at = now() - interval '1 hour' WHERE id = $1`,
      [b1Id],
    );

    // Attempting to accept past deadline MUST throw 422 BOOKING_EXPIRED
    const acceptExpired = await request(app)
      .post(`/api/v1/bookings/${b1Id}/accept`)
      .set('Authorization', `Bearer ${talentToken}`);
    expect(acceptExpired.status).toBe(422);
    expect(acceptExpired.body.error.code).toBe('BOOKING_EXPIRED');

    // Lazy expiration on GET /bookings/:id
    const b2 = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${custToken}`)
      .set('Idempotency-Key', randomUUID())
      .send({
        customerProfileId,
        talentProfileId,
        serviceCode: 'personal_video_shoutout',
        shoutoutDetails: { recipientName: 'Kabir', occasion: 'Anniversary', messageContext: 'Cheers!' },
      });
    const b2Id = b2.body.data.booking.id as string;
    await captureMockPaymentViaWebhook(
      b2.body.data.booking.paymentOrder.providerOrderId as string,
      500000,
    );
    await pool.query(
      `UPDATE bookings SET talent_response_deadline_at = now() - interval '5 minutes' WHERE id = $1`,
      [b2Id],
    );

    const getExpired = await request(app)
      .get(`/api/v1/bookings/${b2Id}`)
      .set('Authorization', `Bearer ${custToken}`);
    expect(getExpired.status).toBe(200);
    expect(getExpired.body.data.booking.bookingStatus).toBe('expired');
  });

  it('Quote versioning & promotions no-guarantee enforcement', async () => {
    const { custToken, customerProfileId, talentToken, talentProfileId } =
      await setupCustomerAndVerifiedTalent();

    const qReq = await request(app)
      .post('/api/v1/quotes')
      .set('Authorization', `Bearer ${custToken}`)
      .send({
        customerProfileId,
        talentProfileId,
        serviceCode: 'social_media_promotion',
        proposedAmountMinor: 3000000,
        brief: { campaign: 'Summer Launch' },
      });
    expect(qReq.status).toBe(201);
    const quoteId = qReq.body.data.quote.id as string;

    // Talent proposes revision 2 -> revision 1 is superseded
    const rev2 = await request(app)
      .post(`/api/v1/quotes/${quoteId}/revisions`)
      .set('Authorization', `Bearer ${talentToken}`)
      .send({ proposedAmountMinor: 4500000, notes: 'Includes 2 reels + 3 stories' });
    expect(rev2.status).toBe(201);
    expect(rev2.body.data.quote.activeRevisionNumber).toBe(2);
    expect(rev2.body.data.quote.revisions[0].superseded).toBe(true);
    expect(rev2.body.data.quote.revisions[1].isActive).toBe(true);

    // Customer accepts active revision
    const acceptQ = await request(app)
      .post(`/api/v1/quotes/${quoteId}/accept`)
      .set('Authorization', `Bearer ${custToken}`);
    expect(acceptQ.status).toBe(200);
    expect(acceptQ.body.data.quote.status).toBe('quote_accepted');

    // Accepted quote cannot be revised
    const reviseAfterAccept = await request(app)
      .post(`/api/v1/quotes/${quoteId}/revisions`)
      .set('Authorization', `Bearer ${talentToken}`)
      .send({ proposedAmountMinor: 5000000 });
    expect(reviseAfterAccept.status).toBe(422);
    expect(reviseAfterAccept.body.error.code).toBe('QUOTE_IMMUTABLE');

    // Promotion booking without noPerformanceGuaranteeAcknowledged=true fails
    const badPromo = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${custToken}`)
      .set('Idempotency-Key', randomUUID())
      .send({
        customerProfileId,
        talentProfileId,
        serviceCode: 'social_media_promotion',
        quoteId,
        promotionDetails: {
          targetPlatform: 'instagram',
          deliverableFormat: '2 Reels',
          campaignRequirements: 'Tag @brand',
          noPerformanceGuaranteeAcknowledged: false,
        },
      });
    expect(badPromo.status).toBe(400);
  });

  it('Live Event immutability after acceptance (throws 422 BOOKING_SCOPE_LOCKED) & formal Change Order', async () => {
    const { custToken, customerProfileId, talentToken, talentProfileId } =
      await setupCustomerAndVerifiedTalent();

    const qRes = await request(app)
      .post('/api/v1/quotes')
      .set('Authorization', `Bearer ${custToken}`)
      .send({
        customerProfileId,
        talentProfileId,
        serviceCode: 'live_appearance_event',
        brief: { city: 'Mumbai', event: 'Product Keynote' },
      });
    const quoteId = qRes.body.data.quote.id as string;

    await request(app)
      .post(`/api/v1/quotes/${quoteId}/revisions`)
      .set('Authorization', `Bearer ${talentToken}`)
      .send({ proposedAmountMinor: 10000000 });

    await request(app)
      .post(`/api/v1/quotes/${quoteId}/accept`)
      .set('Authorization', `Bearer ${custToken}`);

    const start = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const end = new Date(start.getTime() + 2 * 60 * 60 * 1000);

    const bRes = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${custToken}`)
      .set('Idempotency-Key', randomUUID())
      .send({
        customerProfileId,
        talentProfileId,
        serviceCode: 'live_appearance_event',
        quoteId,
        eventDetails: {
          venueName: 'Jio World Convention Centre',
          locationAddress: 'BKC, Mumbai',
          eventStartAt: start.toISOString(),
          eventEndAt: end.toISOString(),
          eventTimezone: 'Asia/Kolkata',
          durationMinutes: 120,
          agreedDeliverables: 'Keynote speech + 30 min meet & greet',
        },
      });
    expect(bRes.status).toBe(201);
    const bookingId = bRes.body.data.booking.id as string;
    await captureMockPaymentViaWebhook(
      bRes.body.data.booking.paymentOrder.providerOrderId as string,
      10000000,
    );

    // Talent accepts
    await request(app)
      .post(`/api/v1/bookings/${bookingId}/accept`)
      .set('Authorization', `Bearer ${talentToken}`);

    // Direct attempt to change event date MUST fail with 422 BOOKING_SCOPE_LOCKED
    const newStart = new Date(start.getTime() + 24 * 60 * 60 * 1000);
    const newEnd = new Date(newStart.getTime() + 2 * 60 * 60 * 1000);
    const illegalDateEdit = await request(app)
      .patch(`/api/v1/bookings/${bookingId}/event-details`)
      .set('Authorization', `Bearer ${custToken}`)
      .send({
        eventStartAt: newStart.toISOString(),
        eventEndAt: newEnd.toISOString(),
      });
    expect(illegalDateEdit.status).toBe(422);
    expect(illegalDateEdit.body.error.code).toBe('BOOKING_SCOPE_LOCKED');

    // Formal Change Order works
    const coRes = await request(app)
      .post(`/api/v1/bookings/${bookingId}/change-orders`)
      .set('Authorization', `Bearer ${custToken}`)
      .send({
        changeSummary: 'Shift event date by 1 day',
        proposedChanges: { eventStartAt: newStart.toISOString(), eventEndAt: newEnd.toISOString() },
        priceDeltaMinor: 0,
      });
    expect(coRes.status).toBe(201);
    const coId = coRes.body.data.changeOrder.id as string;

    const coApprove = await request(app)
      .post(`/api/v1/bookings/${bookingId}/change-orders/${coId}/respond`)
      .set('Authorization', `Bearer ${talentToken}`)
      .send({ decision: 'approve' });
    expect(coApprove.status).toBe(200);
    expect(coApprove.body.data.changeOrder.status).toBe('active');
  });
});
