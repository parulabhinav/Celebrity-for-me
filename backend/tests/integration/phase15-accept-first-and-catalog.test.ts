import { createHmac, randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import app from '../../src/app.js';
import { closePool, pool } from '../../src/config/database.js';
import { env } from '../../src/config/env.js';
import { getNextWeekWindow } from '../../src/modules/catalog/nextWeekWindow.js';
import { runPeriodicSweep } from '../../src/modules/jobs/jobRunner.js';
import { registerVerifiedViaOtp } from '../helpers/testAuth.js';

function signMockWebhook(rawBody: string): string {
  return createHmac('sha256', env.MOCK_WEBHOOK_SECRET).update(rawBody).digest('hex');
}

async function setupVerifiedStarAndCustomer() {
  const tag = randomUUID().slice(0, 8);
  const password = 'Password123!';

  const custEmail = `p15-cust-${tag}@example.com`;
  const custReg = await registerVerifiedViaOtp({ email: custEmail, password, name: `Cust ${tag}` });
  const cpRes = await request(app)
    .post('/api/v1/customer-profiles')
    .set('Authorization', `Bearer ${custReg.accessToken}`)
    .send({ profileType: 'individual', displayName: `Patron ${tag}`, isDefault: true });

  const talEmail = `p15-tal-${tag}@example.com`;
  const talReg = await registerVerifiedViaOtp({ email: talEmail, password, name: `Star ${tag}` });
  const acctRes = await request(app)
    .post('/api/v1/talent/account')
    .set('Authorization', `Bearer ${talReg.accessToken}`)
    .send({ legalName: `Star Legal ${tag}` });
  const talentAccountId = acctRes.body.data.account.id as string;

  await pool.query(
    `UPDATE talent_accounts SET verification_status = 'verified', verified_at = now() WHERE id = $1`,
    [talentAccountId],
  );

  const slug = `p15-star-${tag}`;
  const profRes = await request(app)
    .post('/api/v1/talent/profiles')
    .set('Authorization', `Bearer ${talReg.accessToken}`)
    .send({ slug, displayName: `P15 Star ${tag}`, isPrimary: true, isDiscoverable: true });
  const talentProfileId = profRes.body.data.profile.id as string;

  await request(app)
    .post(`/api/v1/talent/profiles/${talentProfileId}/offerings`)
    .set('Authorization', `Bearer ${talReg.accessToken}`)
    .send({
      serviceCode: 'personal_video_shoutout',
      defaultDeliveryHours: 48,
      pricingTiers: [{ tierType: 'shoutout_personal_base', amountMinor: 250000, currency: 'INR' }],
    });

  return {
    custToken: custReg.accessToken,
    custUserId: custReg.user.id,
    customerProfileId: cpRes.body.data.profile.id as string,
    talToken: talReg.accessToken,
    talUserId: talReg.user.id,
    talentAccountId,
    talentProfileId,
    slug,
  };
}

describe('Phase 15: ACCEPT_FIRST flow, 24h auto-expiry job, calendar availability, and portfolio', () => {
  const initialFlowMode = process.env.BOOKING_FLOW_MODE ?? 'PAY_FIRST';

  afterAll(async () => {
    process.env.BOOKING_FLOW_MODE = initialFlowMode;
    await closePool();
  });

  it('ACCEPT_FIRST flow: booking starts awaiting_talent_response -> talent accepts -> awaiting_payment -> pays -> accepted', async () => {
    const setup = await setupVerifiedStarAndCustomer();
    process.env.BOOKING_FLOW_MODE = 'ACCEPT_FIRST';

    try {
      const cfgRes = await request(app).get('/api/v1/discovery/booking-config');
      expect(cfgRes.status).toBe(200);
      expect(cfgRes.body.data.bookingFlowMode).toBe('ACCEPT_FIRST');

      const createRes = await request(app)
        .post('/api/v1/bookings')
        .set('Authorization', `Bearer ${setup.custToken}`)
        .set('Idempotency-Key', randomUUID())
        .send({
          customerProfileId: setup.customerProfileId,
          talentProfileId: setup.talentProfileId,
          serviceCode: 'personal_video_shoutout',
          shoutoutDetails: {
            recipientName: 'Arvind',
            occasion: 'Birthday',
            messageContext: 'Best wishes!',
            licenseType: 'personal',
            expressDelivery: false,
          },
        });
      expect(createRes.status).toBe(201);
      const booking = createRes.body.data.booking;
      expect(booking.bookingStatus).toBe('awaiting_talent_response');
      expect(booking.paymentOrder).toBeNull();

      // Celebrity sees booking in ?status=awaiting_talent_response
      const pendingList = await request(app)
        .get('/api/v1/bookings?status=awaiting_talent_response')
        .set('Authorization', `Bearer ${setup.talToken}`);
      expect(pendingList.status).toBe(200);
      expect(pendingList.body.data.bookings.some((b: { id: string }) => b.id === booking.id)).toBe(
        true,
      );

      // Talent accepts -> pending_payment (awaiting_payment after acceptance)
      const acceptRes = await request(app)
        .post(`/api/v1/bookings/${booking.id}/accept`)
        .set('Authorization', `Bearer ${setup.talToken}`);
      expect(acceptRes.status).toBe(200);
      expect(acceptRes.body.data.booking.bookingStatus).toBe('pending_payment');
      expect(acceptRes.body.data.booking.awaitingPaymentAfterAccept).toBe(true);
      const orderId = acceptRes.body.data.booking.paymentOrder.providerOrderId as string;
      const amountMinor = acceptRes.body.data.booking.paymentOrder.amountMinor as number;

      // Customer pays via mock webhook -> transitions directly to accepted
      const webhookPayload = JSON.stringify({
        eventId: `evt_p15_${randomUUID()}`,
        event: 'payment.captured',
        payload: { orderId, paymentId: `pay_p15_${randomUUID().slice(0, 8)}`, amountMinor, currency: 'INR' },
      });
      const whRes = await request(app)
        .post('/api/v1/webhooks/payments/mock')
        .set('Content-Type', 'application/json')
        .set('X-Razorpay-Signature', signMockWebhook(webhookPayload))
        .send(webhookPayload);
      expect(whRes.status).toBe(200);

      const finalBooking = await request(app)
        .get(`/api/v1/bookings/${booking.id}`)
        .set('Authorization', `Bearer ${setup.custToken}`);
      expect(finalBooking.status).toBe(200);
      expect(finalBooking.body.data.booking.bookingStatus).toBe('accepted');
      expect(finalBooking.body.data.booking.paymentConfirmedAt).toBeTruthy();
    } finally {
      process.env.BOOKING_FLOW_MODE = 'PAY_FIRST';
    }
  });

  it('24h auto-reject / expiry job transitions overdue awaiting_talent_response to expired and notifies both parties', async () => {
    const setup = await setupVerifiedStarAndCustomer();
    process.env.BOOKING_FLOW_MODE = 'ACCEPT_FIRST';

    try {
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
            occasion: 'Anniversary',
            messageContext: 'Warm congratulations!',
            licenseType: 'personal',
            expressDelivery: false,
          },
        });
      expect(createRes.status).toBe(201);
      const bookingId = createRes.body.data.booking.id as string;

      // Fast-forward 24h deadline into the past
      await pool.query(
        `UPDATE bookings SET talent_response_deadline_at = now() - interval '1 minute' WHERE id = $1`,
        [bookingId],
      );

      const sweep = await runPeriodicSweep();
      expect(sweep.expiredBookings).toBeGreaterThanOrEqual(1);

      const afterRes = await request(app)
        .get(`/api/v1/bookings/${bookingId}`)
        .set('Authorization', `Bearer ${setup.custToken}`);
      expect(afterRes.status).toBe(200);
      expect(afterRes.body.data.booking.bookingStatus).toBe('expired');

      const notifs = await pool.query<{ user_id: string; event_type: string }>(
        `SELECT user_id, event_type FROM notifications
         WHERE payload_json->>'bookingId' = $1 AND event_type = 'BOOKING_EXPIRED'`,
        [bookingId],
      );
      const notifiedUsers = new Set(notifs.rows.map((n) => n.user_id));
      expect(notifiedUsers.has(setup.custUserId)).toBe(true);
      expect(notifiedUsers.has(setup.talUserId)).toBe(true);
    } finally {
      process.env.BOOKING_FLOW_MODE = 'PAY_FIRST';
    }
  });

  it('Calendar availability (online + offline location slots) & portfolio/completed count on public profile', async () => {
    const setup = await setupVerifiedStarAndCustomer();
    const win = getNextWeekWindow();
    const monIso = win.dates[0]!;
    const tueIso = win.dates[1]!;

    // Online date-specific slot (30 min)
    const onlineSlot = await request(app)
      .post(`/api/v1/talent/profiles/${setup.talentProfileId}/availability/rules`)
      .set('Authorization', `Bearer ${setup.talToken}`)
      .send({
        specificDate: monIso,
        startTimeLocal: '18:00',
        endTimeLocal: '20:00',
        timezone: 'Asia/Kolkata',
        slotDurationMinutes: 30,
        appearanceType: 'online',
      });
    expect(onlineSlot.status).toBe(201);
    expect(onlineSlot.body.data.rule.appearanceType).toBe('online');

    // Offline event slot must reject missing location
    const badOffline = await request(app)
      .post(`/api/v1/talent/profiles/${setup.talentProfileId}/availability/rules`)
      .set('Authorization', `Bearer ${setup.talToken}`)
      .send({
        specificDate: tueIso,
        startTimeLocal: '14:00',
        endTimeLocal: '18:00',
        timezone: 'Asia/Kolkata',
        slotDurationMinutes: 180,
        appearanceType: 'offline',
      });
    expect(badOffline.status).toBe(400);

    // Offline event slot with location & 3h duration succeeds
    const goodOffline = await request(app)
      .post(`/api/v1/talent/profiles/${setup.talentProfileId}/availability/rules`)
      .set('Authorization', `Bearer ${setup.talToken}`)
      .send({
        specificDate: tueIso,
        startTimeLocal: '14:00',
        endTimeLocal: '18:00',
        timezone: 'Asia/Kolkata',
        slotDurationMinutes: 180,
        appearanceType: 'offline',
        location: 'HICC Novotel, Hyderabad',
      });
    expect(goodOffline.status).toBe(201);
    expect(goodOffline.body.data.rule.location).toBe('HICC Novotel, Hyderabad');

    // Upload portfolio asset & avatar
    const initMedia = await request(app)
      .post('/api/v1/media/upload-init')
      .set('Authorization', `Bearer ${setup.talToken}`)
      .send({
        purpose: 'portfolio',
        mimeType: 'image/png',
        sizeBytes: 128,
        fileName: 'gala.png',
      });
    expect(initMedia.status).toBe(201);
    const mediaId = initMedia.body.data.media.id as string;

    const completeMedia = await request(app)
      .post(`/api/v1/media/${mediaId}/complete`)
      .set('Authorization', `Bearer ${setup.talToken}`)
      .send({});
    expect(completeMedia.status).toBe(200);

    const addPortfolio = await request(app)
      .post(`/api/v1/talent/profiles/${setup.talentProfileId}/portfolio`)
      .set('Authorization', `Bearer ${setup.talToken}`)
      .send({
        mediaAssetId: mediaId,
        title: 'Filmfare Awards Keynote',
        eventDate: '2026-11-12',
        location: 'Mumbai',
        eventType: 'Live Appearance',
      });
    expect(addPortfolio.status).toBe(201);

    // Public profile reflects portfolio + completedBookingsCount
    const publicRes = await request(app).get(`/api/v1/discovery/talents/${setup.slug}`);
    expect(publicRes.status).toBe(200);
    expect(publicRes.body.data.profile.completedBookingsCount).toBe(0);
    expect(publicRes.body.data.profile.portfolioItems).toHaveLength(1);
    expect(publicRes.body.data.profile.portfolioItems[0].title).toBe('Filmfare Awards Keynote');
  });
});
