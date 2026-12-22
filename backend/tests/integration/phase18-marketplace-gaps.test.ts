import { createHmac, randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import app from '../../src/app.js';
import { closePool, pool } from '../../src/config/database.js';
import { env } from '../../src/config/env.js';
import { getNextWeekWindow } from '../../src/modules/catalog/nextWeekWindow.js';
import { clearConfigCache } from '../../src/modules/platform-config/config_schema.js';
import { hashPassword } from '../../src/shared/security/crypto.js';
import { registerVerifiedViaOtp } from '../helpers/testAuth.js';

function signMockWebhook(rawBody: string): string {
  return createHmac('sha256', env.MOCK_WEBHOOK_SECRET).update(rawBody).digest('hex');
}

async function createSuperAdminToken(): Promise<string> {
  const tag = randomUUID().slice(0, 8);
  const email = `p18-admin-${tag}@example.com`;
  const password = 'AdminPassword123!';
  const pwHash = await hashPassword(password);

  const {
    rows: [user],
  } = await pool.query<{ id: string }>(
    `INSERT INTO users (primary_email, email_verified_at, password_hash, name, account_status)
     VALUES ($1, now(), $2, 'Phase 18 Admin', 'active')
     RETURNING id`,
    [email, pwHash],
  );
  await pool.query(
    `INSERT INTO user_roles (user_id, role_id, granted_by_user_id)
     SELECT $1, id, $1 FROM roles WHERE code = 'super_admin'`,
    [user!.id],
  );
  await pool.query(
    `INSERT INTO admin_accounts (user_id, display_name, is_active) VALUES ($1, 'Phase 18 Admin', true)`,
    [user!.id],
  );

  const loginRes = await request(app)
    .post('/api/v1/auth/login')
    .send({ email, password, expectedRole: 'admin' });
  expect(loginRes.status).toBe(200);
  return loginRes.body.data.accessToken as string;
}

async function setupVerifiedTalentAndCustomers() {
  const tag = randomUUID().slice(0, 8);
  const password = 'Password123!';

  const c1 = await registerVerifiedViaOtp({
    email: `p18-c1-${tag}@example.com`,
    password,
    name: `Patron1 ${tag}`,
  });
  const cp1 = await request(app)
    .post('/api/v1/customer-profiles')
    .set('Authorization', `Bearer ${c1.accessToken}`)
    .send({ profileType: 'individual', displayName: `Patron1 ${tag}`, isDefault: true });

  const c2 = await registerVerifiedViaOtp({
    email: `p18-c2-${tag}@example.com`,
    password,
    name: `Patron2 ${tag}`,
  });
  const cp2 = await request(app)
    .post('/api/v1/customer-profiles')
    .set('Authorization', `Bearer ${c2.accessToken}`)
    .send({ profileType: 'individual', displayName: `Patron2 ${tag}`, isDefault: true });

  const tal = await registerVerifiedViaOtp({
    email: `p18-tal-${tag}@example.com`,
    password,
    name: `Star ${tag}`,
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
    .send({ slug: `p18-star-${tag}`, displayName: `P18 Star ${tag}`, isPrimary: true, isDiscoverable: true });
  const talentProfileId = profRes.body.data.profile.id as string;

  await request(app)
    .post(`/api/v1/talent/profiles/${talentProfileId}/offerings`)
    .set('Authorization', `Bearer ${tal.accessToken}`)
    .send({
      serviceCode: 'personal_video_shoutout',
      defaultDeliveryHours: 48,
      pricingTiers: [{ tierType: 'shoutout_personal_base', amountMinor: 1000000, currency: 'INR' }],
    });

  return {
    c1Token: c1.accessToken,
    c1ProfileId: cp1.body.data.profile.id as string,
    c2Token: c2.accessToken,
    c2ProfileId: cp2.body.data.profile.id as string,
    talToken: tal.accessToken,
    talentAccountId,
    talentProfileId,
  };
}

describe('Phase 18 Integration: 5 Marketplace Gaps', () => {
  const initialFlowMode = process.env.BOOKING_FLOW_MODE ?? 'PAY_FIRST';

  afterAll(async () => {
    process.env.BOOKING_FLOW_MODE = initialFlowMode;
    await pool.query(
      `UPDATE system_configurations SET value_json = '10'::jsonb WHERE key = 'platform_commission_percent'`,
    );
    clearConfigCache();
    await closePool();
  });

  it('Gap 1 & 2: Admin updates commission to 12%, celebrity adds bank -> blocked_by_compliance -> admin verifies -> eligible', async () => {
    const setup = await setupVerifiedTalentAndCustomers();
    const adminToken = await createSuperAdminToken();
    process.env.BOOKING_FLOW_MODE = 'ACCEPT_FIRST';
    clearConfigCache();

    try {
      // 1. Admin reads config and updates commission to 12%
      const getCfg = await request(app)
        .get('/api/v1/admin/config')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(getCfg.status).toBe(200);
      expect(
        getCfg.body.data.configs.some((c: { key: string }) => c.key === 'platform_commission_percent'),
      ).toBe(true);

      const patchComm = await request(app)
        .patch('/api/v1/admin/config/platform_commission_percent')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ value: 12 });
      expect(patchComm.status).toBe(200);

      // Booking flow: request -> accept -> pay -> complete (without bank yet)
      const createRes = await request(app)
        .post('/api/v1/bookings')
        .set('Authorization', `Bearer ${setup.c1Token}`)
        .set('Idempotency-Key', randomUUID())
        .send({
          customerProfileId: setup.c1ProfileId,
          talentProfileId: setup.talentProfileId,
          serviceCode: 'personal_video_shoutout',
          shoutoutDetails: {
            recipientName: 'Aarav',
            occasion: 'Birthday',
            messageContext: 'Best wishes!',
          },
        });
      expect(createRes.status).toBe(201);
      const bookingId = createRes.body.data.booking.id as string;

      const acceptRes = await request(app)
        .post(`/api/v1/bookings/${bookingId}/accept`)
        .set('Authorization', `Bearer ${setup.talToken}`);
      expect(acceptRes.status).toBe(200);

      const payInit = await request(app)
        .post('/api/v1/payments/initiate')
        .set('Authorization', `Bearer ${setup.c1Token}`)
        .set('Idempotency-Key', randomUUID())
        .send({ bookingId });
      const whPayload = JSON.stringify({
        eventId: `evt_p18_${randomUUID()}`,
        event: 'payment.captured',
        payload: {
          orderId: payInit.body.data.paymentOrder.providerOrderId,
          amountMinor: payInit.body.data.paymentOrder.amountMinor,
          currency: 'INR',
        },
      });
      await request(app)
        .post('/api/v1/webhooks/payments/mock')
        .set('Content-Type', 'application/json')
        .set('X-Razorpay-Signature', signMockWebhook(whPayload))
        .send(whPayload);

      const compRes = await request(app)
        .post(`/api/v1/bookings/${bookingId}/complete`)
        .set('Authorization', `Bearer ${setup.talToken}`)
        .send({});
      expect(compRes.status).toBe(200);
      // Gross = 1,000,000 | Commission 12% = 120,000 | GST 18% of 120,000 = 21,600 | Net = 858,400
      expect(compRes.body.data.booking.platformFeeMinor).toBe(120000);
      expect(compRes.body.data.booking.taxAmountMinor).toBe(21600);
      expect(compRes.body.data.booking.netPayoutMinor).toBe(858400);
      // Missing verified bank account -> blocked_by_compliance
      expect(compRes.body.data.booking.payoutEligibilityStatus).toBe('blocked_by_compliance');

      // 2. Celebrity adds bank account (pending) -> Admin approves -> completed booking flips to eligible
      const addBank = await request(app)
        .post('/api/v1/talent/payout-bank-accounts')
        .set('Authorization', `Bearer ${setup.talToken}`)
        .send({
          accountHolderName: 'Star Legal Entity',
          bankName: 'HDFC Bank',
          ifscCode: 'HDFC0000123',
          accountNumber: '50200012345678',
          isPrimary: true,
        });
      expect(addBank.status).toBe(201);
      const bankId = addBank.body.data.bankAccount.id as string;
      expect(addBank.body.data.bankAccount.verificationStatus).toBe('pending');
      expect(addBank.body.data.bankAccount.bankName).toBe('HDFC Bank');

      const pendingBanks = await request(app)
        .get('/api/v1/admin/payout-banks?status=pending')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(pendingBanks.status).toBe(200);
      expect(pendingBanks.body.data.some((b: { id: string }) => b.id === bankId)).toBe(true);

      const verifyBank = await request(app)
        .post(`/api/v1/admin/payout-banks/${bankId}/decision`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ decision: 'approve', notes: 'Penny drop verified' });
      expect(verifyBank.status).toBe(200);
      expect(verifyBank.body.data.bankAccount.verificationStatus).toBe('verified');

      const bookingAfterBank = await request(app)
        .get(`/api/v1/bookings/${bookingId}`)
        .set('Authorization', `Bearer ${setup.talToken}`);
      expect(bookingAfterBank.status).toBe(200);
      expect(bookingAfterBank.body.data.booking.payoutEligibilityStatus).toBe('eligible');
    } finally {
      await pool.query(
        `UPDATE system_configurations SET value_json = '10'::jsonb WHERE key = 'platform_commission_percent'`,
      );
      process.env.BOOKING_FLOW_MODE = initialFlowMode;
      clearConfigCache();
    }
  });

  it('Gap 3, 4 & 5: Rolling window, concurrent double-book 409 lock, slot exclusion on accept, and customer cancel + refund', async () => {
    const setup = await setupVerifiedTalentAndCustomers();
    const win = getNextWeekWindow(new Date(), 'Asia/Kolkata', 'ROLLING_7_DAYS');
    const slotDate = win.dates[0]!; // Tomorrow
    const blackoutDate = win.dates[1]!;

    process.env.BOOKING_FLOW_MODE = 'ACCEPT_FIRST';
    clearConfigCache();

    try {
      // Publish slots for rolling window days 0 & 1, and blackout day 1
      await request(app)
        .post(`/api/v1/talent/profiles/${setup.talentProfileId}/availability/rules`)
        .set('Authorization', `Bearer ${setup.talToken}`)
        .send({
          specificDate: slotDate,
          startTimeLocal: '18:00',
          endTimeLocal: '18:30',
          timezone: 'Asia/Kolkata',
          slotDurationMinutes: 30,
          appearanceType: 'online',
        });

      await request(app)
        .post(`/api/v1/talent/profiles/${setup.talentProfileId}/availability/rules`)
        .set('Authorization', `Bearer ${setup.talToken}`)
        .send({
          specificDate: blackoutDate,
          startTimeLocal: '18:00',
          endTimeLocal: '18:30',
          timezone: 'Asia/Kolkata',
          slotDurationMinutes: 30,
          appearanceType: 'online',
        });

      await request(app)
        .post(`/api/v1/talent/profiles/${setup.talentProfileId}/availability/blocks`)
        .set('Authorization', `Bearer ${setup.talToken}`)
        .send({
          startAt: `${blackoutDate}T00:00:00+05:30`,
          endAt: `${blackoutDate}T23:59:59+05:30`,
          reason: 'Private trip',
        });

      await request(app)
        .post(`/api/v1/talent/profiles/${setup.talentProfileId}/availability/publish-week`)
        .set('Authorization', `Bearer ${setup.talToken}`)
        .send({ weekStartDate: win.weekStartDate });

      // Gap 5 check: public availability excludes today and blackout date
      const availToday = await request(app).get(
        `/api/v1/discovery/talents/${setup.talentProfileId}/availability?date=${win.todayIso}`,
      );
      expect(availToday.status).toBe(200);
      expect(availToday.body.data.requestedDate.slots).toEqual([]);

      const availBlackout = await request(app).get(
        `/api/v1/discovery/talents/${setup.talentProfileId}/availability?date=${blackoutDate}`,
      );
      expect(availBlackout.status).toBe(200);
      expect(availBlackout.body.data.requestedDate.isBlocked).toBe(true);
      expect(availBlackout.body.data.requestedDate.slots).toEqual([]);

      // Gap 4: Two customers concurrently book the exact same slot -> 1 succeeds (201), 1 gets 409 CONFLICT
      const [res1, res2] = await Promise.all([
        request(app)
          .post('/api/v1/bookings')
          .set('Authorization', `Bearer ${setup.c1Token}`)
          .set('Idempotency-Key', randomUUID())
          .send({
            customerProfileId: setup.c1ProfileId,
            talentProfileId: setup.talentProfileId,
            serviceCode: 'personal_video_shoutout',
            requestedDate: slotDate,
            requestedSlotStart: '18:00',
            requestedSlotEnd: '18:30',
            shoutoutDetails: {
              recipientName: 'Patron One',
              occasion: 'Birthday',
              messageContext: 'Concurrent try 1',
            },
          }),
        request(app)
          .post('/api/v1/bookings')
          .set('Authorization', `Bearer ${setup.c2Token}`)
          .set('Idempotency-Key', randomUUID())
          .send({
            customerProfileId: setup.c2ProfileId,
            talentProfileId: setup.talentProfileId,
            serviceCode: 'personal_video_shoutout',
            requestedDate: slotDate,
            requestedSlotStart: '18:00',
            requestedSlotEnd: '18:30',
            shoutoutDetails: {
              recipientName: 'Patron Two',
              occasion: 'Birthday',
              messageContext: 'Concurrent try 2',
            },
          }),
      ]);

      const statuses = [res1.status, res2.status].sort((a, b) => a - b);
      expect(statuses).toEqual([201, 409]);

      const winnerRes = res1.status === 201 ? res1 : res2;
      const winnerToken = res1.status === 201 ? setup.c1Token : setup.c2Token;
      const winnerBookingId = winnerRes.body.data.booking.id as string;

      // Celebrity accepts -> creates booking_hold block in talent_availability_blocks & public slot stays hidden
      const acceptRes = await request(app)
        .post(`/api/v1/bookings/${winnerBookingId}/accept`)
        .set('Authorization', `Bearer ${setup.talToken}`);
      expect(acceptRes.status).toBe(200);

      const lockBlockRes = await pool.query<{ id: string; block_type: string }>(
        `SELECT id, block_type FROM talent_availability_blocks WHERE reference_id = $1`,
        [winnerBookingId],
      );
      expect(lockBlockRes.rows).toHaveLength(1);
      expect(lockBlockRes.rows[0]?.block_type).toBe('booking_hold');

      const availTaken = await request(app).get(
        `/api/v1/discovery/talents/${setup.talentProfileId}/availability?date=${slotDate}`,
      );
      expect(availTaken.body.data.requestedDate.slots).toEqual([]);

      // Customer pays -> accepted
      const payInit = await request(app)
        .post('/api/v1/payments/initiate')
        .set('Authorization', `Bearer ${winnerToken}`)
        .set('Idempotency-Key', randomUUID())
        .send({ bookingId: winnerBookingId });
      const whPayload = JSON.stringify({
        eventId: `evt_p18_c_${randomUUID()}`,
        event: 'payment.captured',
        payload: {
          orderId: payInit.body.data.paymentOrder.providerOrderId,
          amountMinor: payInit.body.data.paymentOrder.amountMinor,
          currency: 'INR',
        },
      });
      await request(app)
        .post('/api/v1/webhooks/payments/mock')
        .set('Content-Type', 'application/json')
        .set('X-Razorpay-Signature', signMockWebhook(whPayload))
        .send(whPayload);

      // Gap 3: Customer cancels accepted paid booking -> status cancelled, refund triggered, slot released, celebrity sees it
      const cancelRes = await request(app)
        .post(`/api/v1/bookings/${winnerBookingId}/cancel`)
        .set('Authorization', `Bearer ${winnerToken}`)
        .send({});
      expect(cancelRes.status).toBe(200);
      expect(cancelRes.body.data.booking.bookingStatus).toBe('cancelled');
      expect(cancelRes.body.data.booking.cancellationReason).toBe('Cancelled by customer');
      expect(cancelRes.body.data.booking.refund.amountMinor).toBe(1000000);

      const celebCancelledList = await request(app)
        .get('/api/v1/bookings?status=cancelled')
        .set('Authorization', `Bearer ${setup.talToken}`);
      expect(celebCancelledList.status).toBe(200);
      expect(
        celebCancelledList.body.data.bookings.some(
          (b: { id: string; cancellationReason: string }) =>
            b.id === winnerBookingId && b.cancellationReason === 'Cancelled by customer',
        ),
      ).toBe(true);

      // Cancelled slot is released and open again on public availability
      const availReleased = await request(app).get(
        `/api/v1/discovery/talents/${setup.talentProfileId}/availability?date=${slotDate}`,
      );
      expect(availReleased.body.data.requestedDate.slots).toHaveLength(1);
    } finally {
      process.env.BOOKING_FLOW_MODE = initialFlowMode;
      clearConfigCache();
    }
  });
});
