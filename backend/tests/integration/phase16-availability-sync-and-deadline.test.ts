import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import app from '../../src/app.js';
import { closePool, pool } from '../../src/config/database.js';
import { getNextWeekWindow } from '../../src/modules/catalog/nextWeekWindow.js';
import { runPeriodicSweep } from '../../src/modules/jobs/jobRunner.js';
import { clearConfigCache } from '../../src/modules/platform-config/config_schema.js';
import { registerVerifiedViaOtp } from '../helpers/testAuth.js';

async function setupVerifiedTalentAndCustomer() {
  const tag = randomUUID().slice(0, 8);
  const password = 'Password123!';

  const cust = await registerVerifiedViaOtp({
    email: `p16-cust-${tag}@example.com`,
    password,
    name: `Patron ${tag}`,
  });
  const cpRes = await request(app)
    .post('/api/v1/customer-profiles')
    .set('Authorization', `Bearer ${cust.accessToken}`)
    .send({ profileType: 'individual', displayName: `Patron ${tag}`, isDefault: true });

  const tal = await registerVerifiedViaOtp({
    email: `p16-tal-${tag}@example.com`,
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

  const profRes = await request(app)
    .post('/api/v1/talent/profiles')
    .set('Authorization', `Bearer ${tal.accessToken}`)
    .send({ slug: `p16-star-${tag}`, displayName: `P16 Star ${tag}`, isPrimary: true, isDiscoverable: true });
  const talentProfileId = profRes.body.data.profile.id as string;

  await request(app)
    .post(`/api/v1/talent/profiles/${talentProfileId}/offerings`)
    .set('Authorization', `Bearer ${tal.accessToken}`)
    .send({
      serviceCode: 'personal_video_shoutout',
      defaultDeliveryHours: 48,
      pricingTiers: [{ tierType: 'shoutout_personal_base', amountMinor: 500000, currency: 'INR' }],
    });

  return {
    custToken: cust.accessToken,
    custUserId: cust.user.id,
    customerProfileId: cpRes.body.data.profile.id as string,
    talToken: tal.accessToken,
    talUserId: tal.user.id,
    talentProfileId,
  };
}

describe('Phase 16 Integration: Next-week availability sync, blackout 422 validation, and 48h auto-expiry', () => {
  const initialFlowMode = process.env.BOOKING_FLOW_MODE ?? 'PAY_FIRST';

  afterAll(async () => {
    process.env.BOOKING_FLOW_MODE = initialFlowMode;
    clearConfigCache();
    await closePool();
  });

  it('rejects blackout/unpublished/past bookings with 422, allows published next-week slot in ACCEPT_FIRST, and expires overdue booking via worker', async () => {
    const setup = await setupVerifiedTalentAndCustomer();
    const win = getNextWeekWindow();
    const nextMon = win.dates[0]!;
    const nextTue = win.dates[1]!;

    process.env.BOOKING_FLOW_MODE = 'ACCEPT_FIRST';
    clearConfigCache();

    try {
      // 1. Before celebrity publishes next week, public availability shows unpublished & 0 slots
      const preAvail = await request(app).get(
        `/api/v1/discovery/talents/${setup.talentProfileId}/availability?date=${nextMon}`,
      );
      expect(preAvail.status).toBe(200);
      expect(preAvail.body.data.published).toBe(false);
      expect(preAvail.body.data.emptyReason).toBe('No slots published for next week yet.');
      expect(preAvail.body.data.requestedDate.slots).toEqual([]);
      expect(preAvail.body.data.requestedDate.reason).toBe('No availability published for this date');

      // Booking an unpublished date fails with 422
      const unpublishedBook = await request(app)
        .post('/api/v1/bookings')
        .set('Authorization', `Bearer ${setup.custToken}`)
        .set('Idempotency-Key', randomUUID())
        .send({
          customerProfileId: setup.customerProfileId,
          talentProfileId: setup.talentProfileId,
          serviceCode: 'personal_video_shoutout',
          requestedDate: nextMon,
          requestedSlotStart: '18:00',
          requestedSlotEnd: '18:30',
          shoutoutDetails: {
            recipientName: 'Kalyan',
            occasion: 'Birthday',
            messageContext: 'Happy birthday!',
            licenseType: 'personal',
            expressDelivery: false,
          },
        });
      expect(unpublishedBook.status).toBe(422);

      // 2. Celebrity creates draft rules & publishes Next Week
      const addMon = await request(app)
        .post(`/api/v1/talent/profiles/${setup.talentProfileId}/availability/rules`)
        .set('Authorization', `Bearer ${setup.talToken}`)
        .send({
          specificDate: nextMon,
          startTimeLocal: '18:00',
          endTimeLocal: '19:00',
          timezone: 'Asia/Kolkata',
          slotDurationMinutes: 30,
          appearanceType: 'online',
          isPublished: false,
        });
      expect(addMon.status).toBe(201);

      const addTue = await request(app)
        .post(`/api/v1/talent/profiles/${setup.talentProfileId}/availability/rules`)
        .set('Authorization', `Bearer ${setup.talToken}`)
        .send({
          specificDate: nextTue,
          startTimeLocal: '19:00',
          endTimeLocal: '20:00',
          timezone: 'Asia/Kolkata',
          slotDurationMinutes: 30,
          appearanceType: 'online',
          isPublished: false,
        });
      expect(addTue.status).toBe(201);

      const publishRes = await request(app)
        .post(`/api/v1/talent/profiles/${setup.talentProfileId}/availability/publish-week`)
        .set('Authorization', `Bearer ${setup.talToken}`)
        .send({ weekStartDate: win.weekStartDate });
      expect(publishRes.status).toBe(200);
      expect(publishRes.body.data.published).toBe(true);

      // Before blackout: both Mon & Tue show open slots
      const liveBeforeBlock = await request(app).get(
        `/api/v1/discovery/talents/${setup.talentProfileId}/availability?date=${nextMon}`,
      );
      expect(liveBeforeBlock.status).toBe(200);
      expect(liveBeforeBlock.body.data.published).toBe(true);
      expect(liveBeforeBlock.body.data.requestedDate.isBlocked).toBe(false);
      expect(liveBeforeBlock.body.data.requestedDate.slots).toHaveLength(2);

      // 3. Celebrity adds blackout covering nextMon completely -> immediately removes slots
      const blockRes = await request(app)
        .post(`/api/v1/talent/profiles/${setup.talentProfileId}/availability/blocks`)
        .set('Authorization', `Bearer ${setup.talToken}`)
        .send({
          startAt: `${nextMon}T00:00:00+05:30`,
          endAt: `${nextMon}T23:59:59+05:30`,
          reason: 'Private Film Schedule',
        });
      expect(blockRes.status).toBe(201);

      const liveAfterBlock = await request(app).get(
        `/api/v1/discovery/talents/${setup.talentProfileId}/availability?date=${nextMon}`,
      );
      expect(liveAfterBlock.status).toBe(200);
      expect(liveAfterBlock.body.data.requestedDate.isBlocked).toBe(true);
      expect(liveAfterBlock.body.data.requestedDate.slots).toEqual([]);
      expect(liveAfterBlock.body.data.requestedDate.reason).toBe('Date is blocked by celebrity');

      // 4. Create booking on blackout date -> rejected with 422
      const blockedBookingRes = await request(app)
        .post('/api/v1/bookings')
        .set('Authorization', `Bearer ${setup.custToken}`)
        .set('Idempotency-Key', randomUUID())
        .send({
          customerProfileId: setup.customerProfileId,
          talentProfileId: setup.talentProfileId,
          serviceCode: 'personal_video_shoutout',
          requestedDate: nextMon,
          requestedSlotStart: '18:00',
          requestedSlotEnd: '18:30',
          shoutoutDetails: {
            recipientName: 'Kalyan',
            occasion: 'Birthday',
            messageContext: 'Try blocked day',
            licenseType: 'personal',
            expressDelivery: false,
          },
        });
      expect(blockedBookingRes.status).toBe(422);
      expect(blockedBookingRes.body.error.code).toBe('DATE_BLOCKED_BY_CELEBRITY');

      // Create booking for today -> rejected with 422
      const todayBookingRes = await request(app)
        .post('/api/v1/bookings')
        .set('Authorization', `Bearer ${setup.custToken}`)
        .set('Idempotency-Key', randomUUID())
        .send({
          customerProfileId: setup.customerProfileId,
          talentProfileId: setup.talentProfileId,
          serviceCode: 'personal_video_shoutout',
          requestedDate: win.todayIso,
          requestedSlotStart: '18:00',
          shoutoutDetails: {
            recipientName: 'Kalyan',
            occasion: 'Birthday',
            messageContext: 'Try today',
            licenseType: 'personal',
            expressDelivery: false,
          },
        });
      expect(todayBookingRes.status).toBe(422);

      // 5. Create booking for valid published unblocked slot (nextTue 19:00-19:30)
      const validBookRes = await request(app)
        .post('/api/v1/bookings')
        .set('Authorization', `Bearer ${setup.custToken}`)
        .set('Idempotency-Key', randomUUID())
        .send({
          customerProfileId: setup.customerProfileId,
          talentProfileId: setup.talentProfileId,
          serviceCode: 'personal_video_shoutout',
          requestedDate: nextTue,
          requestedSlotStart: '19:00',
          requestedSlotEnd: '19:30',
          shoutoutDetails: {
            recipientName: 'Kalyan',
            occasion: 'Anniversary',
            messageContext: 'Valid next week booking!',
            licenseType: 'personal',
            expressDelivery: false,
          },
        });
      expect(validBookRes.status).toBe(201);
      const validBooking = validBookRes.body.data.booking;
      expect(validBooking.bookingStatus).toBe('awaiting_talent_response');
      expect(validBooking.requestedDate).toBe(nextTue);
      expect(validBooking.requestedSlotStart).toBe('19:00');

      // Confirm deadline defaults to 48 hours from created_at
      const createdMs = new Date(validBooking.createdAt).getTime();
      const deadlineMs = new Date(validBooking.talentResponseDeadlineAt).getTime();
      const diffHours = Math.round((deadlineMs - createdMs) / (60 * 60 * 1000));
      expect(diffHours).toBe(48);

      // 6. Set deadline to past, run worker -> booking transitions to expired & notifies both parties
      await pool.query(
        `UPDATE bookings SET talent_response_deadline_at = now() - interval '2 minutes' WHERE id = $1`,
        [validBooking.id],
      );

      const sweep = await runPeriodicSweep();
      expect(sweep.expiredBookings).toBeGreaterThanOrEqual(1);

      const expiredAfter = await request(app)
        .get(`/api/v1/bookings/${validBooking.id}`)
        .set('Authorization', `Bearer ${setup.custToken}`);
      expect(expiredAfter.status).toBe(200);
      expect(expiredAfter.body.data.booking.bookingStatus).toBe('expired');

      const notifRows = await pool.query<{ user_id: string }>(
        `SELECT user_id FROM notifications WHERE payload_json->>'bookingId' = $1 AND event_type = 'BOOKING_EXPIRED'`,
        [validBooking.id],
      );
      const notifiedSet = new Set(notifRows.rows.map((r) => r.user_id));
      expect(notifiedSet.has(setup.custUserId)).toBe(true);
      expect(notifiedSet.has(setup.talUserId)).toBe(true);
    } finally {
      process.env.BOOKING_FLOW_MODE = 'PAY_FIRST';
      clearConfigCache();
    }
  });
});
