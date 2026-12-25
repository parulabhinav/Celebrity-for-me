import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import app from '../../src/app.js';
import { closePool, pool } from '../../src/config/database.js';
import { getNextWeekWindow } from '../../src/modules/catalog/nextWeekWindow.js';
import { clearConfigCache } from '../../src/modules/platform-config/config_schema.js';
import { registerVerifiedViaOtp } from '../helpers/testAuth.js';

describe('Phase 19 Integration: 4-Service Public Discovery, Dynamic Shoutout Pricing & Quote Flows', () => {
  const initialFlowMode = process.env.BOOKING_FLOW_MODE ?? 'PAY_FIRST';

  afterAll(async () => {
    process.env.BOOKING_FLOW_MODE = initialFlowMode;
    clearConfigCache();
    await closePool();
  });

  it('Discovery returns all 4 configured offerings with configJson & tiers, and dynamic Shoutout + Quote submissions succeed', async () => {
    process.env.BOOKING_FLOW_MODE = 'ACCEPT_FIRST';
    clearConfigCache();

    const tag = randomUUID().slice(0, 8);
    const password = 'Password123!';

    const cust = await registerVerifiedViaOtp({
      email: `p19-cust-${tag}@example.com`,
      password,
      name: `Patron ${tag}`,
    });
    const custProfRes = await request(app)
      .post('/api/v1/customer-profiles')
      .set('Authorization', `Bearer ${cust.accessToken}`)
      .send({ profileType: 'business', displayName: `Brand ${tag}`, isDefault: true });
    expect(custProfRes.status).toBe(201);
    const customerProfileId = custProfRes.body.data.profile.id as string;

    const tal = await registerVerifiedViaOtp({
      email: `p19-tal-${tag}@example.com`,
      password,
      name: `Star ${tag}`,
    });
    const acctRes = await request(app)
      .post('/api/v1/talent/account')
      .set('Authorization', `Bearer ${tal.accessToken}`)
      .send({ legalName: `Star Legal ${tag}` });
    expect(acctRes.status).toBe(201);
    const talentAccountId = acctRes.body.data.account.id as string;

    await pool.query(
      `UPDATE talent_accounts SET verification_status = 'verified', verified_at = now() WHERE id = $1`,
      [talentAccountId],
    );

    const slug = `p19-star-${tag}`;
    const profRes = await request(app)
      .post('/api/v1/talent/profiles')
      .set('Authorization', `Bearer ${tal.accessToken}`)
      .send({ slug, displayName: `P19 Star ${tag}`, isPrimary: true, isDiscoverable: true });
    expect(profRes.status).toBe(201);
    const talentProfileId = profRes.body.data.profile.id as string;

    // 1. Configure all 4 service offerings including Express/Commercial and configJson
    const o1 = await request(app)
      .post(`/api/v1/talent/profiles/${talentProfileId}/offerings`)
      .set('Authorization', `Bearer ${tal.accessToken}`)
      .send({
        serviceCode: 'personal_video_shoutout',
        isEnabled: true,
        defaultDeliveryHours: 72,
        expressEnabled: true,
        expressDeliveryHours: 24,
        commercialLicenseEnabled: true,
        pricingTiers: [
          { tierType: 'shoutout_personal_base', amountMinor: 15000000, currency: 'INR' },
          { tierType: 'shoutout_express_surcharge', amountMinor: 5000000, currency: 'INR' },
          { tierType: 'shoutout_commercial_base', amountMinor: 35000000, currency: 'INR' },
        ],
      });
    expect([200, 201]).toContain(o1.status);

    const o2 = await request(app)
      .post(`/api/v1/talent/profiles/${talentProfileId}/offerings`)
      .set('Authorization', `Bearer ${tal.accessToken}`)
      .send({
        serviceCode: 'social_media_promotion',
        isEnabled: true,
        pricingTiers: [{ tierType: 'quote_starting_guide', amountMinor: 40000000, currency: 'INR' }],
      });
    expect([200, 201]).toContain(o2.status);

    const o3 = await request(app)
      .post(`/api/v1/talent/profiles/${talentProfileId}/offerings`)
      .set('Authorization', `Bearer ${tal.accessToken}`)
      .send({
        serviceCode: 'brand_endorsement',
        isEnabled: true,
        configJson: { milestoneTemplate: '30% Signing • 40% Shoot • 30% Launch' },
        pricingTiers: [{ tierType: 'quote_starting_guide', amountMinor: 250000000, currency: 'INR' }],
      });
    expect([200, 201]).toContain(o3.status);

    const o4 = await request(app)
      .post(`/api/v1/talent/profiles/${talentProfileId}/offerings`)
      .set('Authorization', `Bearer ${tal.accessToken}`)
      .send({
        serviceCode: 'live_appearance_event',
        isEnabled: true,
        configJson: { eventTimezone: 'Asia/Kolkata (IST)', guideDurationMinutes: 90 },
        pricingTiers: [{ tierType: 'quote_starting_guide', amountMinor: 150000000, currency: 'INR' }],
      });
    expect([200, 201]).toContain(o4.status);

    // 2. Fetch public discovery profile and verify all 4 offerings + metadata
    const discRes = await request(app).get(`/api/v1/discovery/talents/${slug}`);
    expect(discRes.status).toBe(200);
    const offerings = discRes.body.data.profile.offerings as Array<{
      serviceCode: string;
      expressEnabled: boolean;
      expressDeliveryHours: number | null;
      commercialLicenseEnabled: boolean;
      configJson: Record<string, unknown>;
      pricingTiers: Array<{ tierType: string; amountMinor: number }>;
    }>;

    expect(offerings).toHaveLength(4);
    const shoutout = offerings.find((o) => o.serviceCode === 'personal_video_shoutout')!;
    expect(shoutout.expressEnabled).toBe(true);
    expect(shoutout.expressDeliveryHours).toBe(24);
    expect(shoutout.commercialLicenseEnabled).toBe(true);
    expect(shoutout.pricingTiers).toHaveLength(3);

    const endorsement = offerings.find((o) => o.serviceCode === 'brand_endorsement')!;
    expect(endorsement.configJson.milestoneTemplate).toBe(
      '30% Signing • 40% Shoot • 30% Launch',
    );

    const liveEvent = offerings.find((o) => o.serviceCode === 'live_appearance_event')!;
    expect(liveEvent.configJson.eventTimezone).toBe('Asia/Kolkata (IST)');
    expect(liveEvent.configJson.guideDurationMinutes).toBe(90);

    // 3. Publish rolling next-week slot and create Commercial + Express Shoutout booking
    const win = getNextWeekWindow(new Date(), 'Asia/Kolkata', 'ROLLING_7_DAYS');
    const slotDate = win.dates[0]!;
    await request(app)
      .post(`/api/v1/talent/profiles/${talentProfileId}/availability/rules`)
      .set('Authorization', `Bearer ${tal.accessToken}`)
      .send({
        specificDate: slotDate,
        startTimeLocal: '17:00',
        endTimeLocal: '17:30',
        timezone: 'Asia/Kolkata',
        slotDurationMinutes: 30,
        appearanceType: 'online',
      });
    await request(app)
      .post(`/api/v1/talent/profiles/${talentProfileId}/availability/publish-week`)
      .set('Authorization', `Bearer ${tal.accessToken}`)
      .send({ weekStartDate: win.weekStartDate });

    const shoutoutBookingRes = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${cust.accessToken}`)
      .set('Idempotency-Key', randomUUID())
      .send({
        customerProfileId,
        talentProfileId,
        serviceCode: 'personal_video_shoutout',
        requestedDate: slotDate,
        requestedSlotStart: '17:00',
        requestedSlotEnd: '17:30',
        shoutoutDetails: {
          recipientName: `Brand ${tag}`,
          occasion: 'Product Launch',
          messageContext: 'Launch shoutout for commercial digital ad',
          licenseType: 'commercial',
          commercialBrief: 'Digital campaign across Instagram + YouTube for 90 days',
          expressDelivery: true,
        },
      });
    expect(shoutoutBookingRes.status).toBe(201);
    expect(shoutoutBookingRes.body.data.booking.bookingStatus).toBe('awaiting_talent_response');
    // commercialBase (35,000,000) + expressSurcharge (5,000,000) = 40,000,000 minor paise (₹4,00,000)
    expect(shoutoutBookingRes.body.data.booking.totalAmountMinor).toBe(40000000);

    // 4. Submit formal quotes for Social Media Promotion, Brand Endorsement, and Live Event
    const qPromo = await request(app)
      .post('/api/v1/quotes')
      .set('Authorization', `Bearer ${cust.accessToken}`)
      .send({
        customerProfileId,
        talentProfileId,
        serviceCode: 'social_media_promotion',
        proposedAmountMinor: 42000000,
        currency: 'INR',
        brief: { platform: 'Instagram', format: 'Reel / Short', noGuaranteeAcknowledged: true },
      });
    expect(qPromo.status).toBe(201);
    expect(qPromo.body.data.quote.status).toBe('quote_requested');
    expect(qPromo.body.data.quote.quoteReference).toMatch(/^QTE-/);

    const qEndorse = await request(app)
      .post('/api/v1/quotes')
      .set('Authorization', `Bearer ${cust.accessToken}`)
      .send({
        customerProfileId,
        talentProfileId,
        serviceCode: 'brand_endorsement',
        proposedAmountMinor: 250000000,
        currency: 'INR',
        brief: { campaignScope: '6-Month Omnichannel', usageRights: 'India Digital' },
      });
    expect(qEndorse.status).toBe(201);
    expect(qEndorse.body.data.quote.status).toBe('quote_requested');

    const qLive = await request(app)
      .post('/api/v1/quotes')
      .set('Authorization', `Bearer ${cust.accessToken}`)
      .send({
        customerProfileId,
        talentProfileId,
        serviceCode: 'live_appearance_event',
        proposedAmountMinor: 187500000,
        currency: 'INR',
        brief: {
          appearanceMode: 'offline',
          durationMinutes: 180,
          location: 'Taj Krishna, Hyderabad',
          eventTimezone: 'Asia/Kolkata (IST)',
        },
      });
    expect(qLive.status).toBe(201);
    expect(qLive.body.data.quote.status).toBe('quote_requested');

    const listQuotesRes = await request(app)
      .get('/api/v1/quotes')
      .set('Authorization', `Bearer ${cust.accessToken}`);
    expect(listQuotesRes.status).toBe(200);
    expect(listQuotesRes.body.data.quotes).toHaveLength(3);
  });
});
