import { createHmac, randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, describe, expect, it, vi } from 'vitest';
import app from '../../src/app.js';
import { closePool, pool } from '../../src/config/database.js';
import { env } from '../../src/config/env.js';
import { getBookingLedgerSummary } from '../../src/modules/ledger/ledger.service.js';
import { otpDelivery } from '../../src/modules/auth/otpDelivery.js';
import { emailNotificationProvider } from '../../src/modules/notifications/logNotificationProvider.js';
import { hashPassword } from '../../src/shared/security/crypto.js';
import { generateTotpCode, generateTotpSecretBase32 } from '../../src/shared/security/totp.js';
import { encryptAes256Gcm } from '../../src/shared/security/crypto.js';
import { registerVerifiedViaOtp } from '../helpers/testAuth.js';

async function createSuperAdminAndLogin() {
  const email = `p7-admin-${randomUUID().slice(0, 8)}@example.com`;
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
    `INSERT INTO admin_accounts (user_id, display_name, is_active) VALUES ($1, 'Phase 7 Admin', true)`,
    [user!.id],
  );

  const login = await request(app)
    .post('/api/v1/auth/login')
    .send({ email, password, totpCode: generateTotpCode(totpSecret) });
  expect(login.status).toBe(200);
  return { adminUserId: user!.id, adminToken: login.body.data.accessToken as string };
}

async function captureMockPayment(orderId: string, amountMinor: number): Promise<void> {
  const payload = JSON.stringify({
    eventId: `evt_p7_${randomUUID()}`,
    event: 'payment.captured',
    payload: { orderId, paymentId: `pay_p7_${randomUUID().slice(0, 8)}`, amountMinor, currency: 'INR' },
  });
  const sig = createHmac('sha256', env.MOCK_WEBHOOK_SECRET).update(payload).digest('hex');
  const res = await request(app)
    .post('/api/v1/webhooks/payments/mock')
    .set('Content-Type', 'application/json')
    .set('X-Razorpay-Signature', sig)
    .send(payload);
  expect(res.status).toBe(200);
}

describe('Phase 7: Media, Disputes, Reviews, Admin Queues & Notifications', () => {
  afterAll(async () => {
    await closePool();
  });

  it('Admin verification queue: unverified talent submits KYC -> admin approves -> talent appears in Discovery; config update auto-logs', async () => {
    const { adminUserId, adminToken } = await createSuperAdminAndLogin();

    const tag = randomUUID().slice(0, 8);
    const tEmail = `p7-tal-${tag}@example.com`;
    await registerVerifiedViaOtp({ email: tEmail, password: 'Password123!' });
    const tLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: tEmail, password: 'Password123!' });
    const talentToken = tLogin.body.data.accessToken as string;

    await request(app)
      .post('/api/v1/talent/account')
      .set('Authorization', `Bearer ${talentToken}`)
      .send({ legalName: `Talent ${tag}` });

    const slug = `p7-star-${tag}`;
    await request(app)
      .post('/api/v1/talent/profiles')
      .set('Authorization', `Bearer ${talentToken}`)
      .send({ slug, displayName: `P7 Star ${tag}`, isPrimary: true, isDiscoverable: true });

    // Before approval: NOT in discovery
    const beforeDisc = await request(app).get(`/api/v1/discovery/talents?q=${tag}`);
    expect(beforeDisc.body.data).toHaveLength(0);

    // Submit KYC verification
    const verSub = await request(app)
      .post('/api/v1/talent/verifications')
      .set('Authorization', `Bearer ${talentToken}`)
      .send({ submittedPayload: { idType: 'PAN' } });
    expect(verSub.status).toBe(201);
    const verificationId = verSub.body.data.verification.id as string;

    // Admin lists queue and approves
    const queue = await request(app)
      .get('/api/v1/admin/verifications?status=submitted')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(queue.status).toBe(200);
    expect(queue.body.data.some((v: { id: string }) => v.id === verificationId)).toBe(true);

    const decision = await request(app)
      .post(`/api/v1/admin/verifications/${verificationId}/decision`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'approve', notes: 'KYC verified' });
    expect(decision.status).toBe(200);
    expect(decision.body.data.verification.accountVerificationStatus).toBe('verified');

    // After approval: appears in discovery
    const afterDisc = await request(app).get(`/api/v1/discovery/talents?q=${tag}`);
    expect(afterDisc.body.data).toHaveLength(1);
    expect(afterDisc.body.data[0].slug).toBe(slug);

    // Admin PATCH config auto-logs changed_by_user_id
    const cfgPatch = await request(app)
      .patch('/api/v1/admin/config/talent_response_ttl_hours')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ value: 24 });
    expect(cfgPatch.status).toBe(200);
    const histRes = await pool.query<{ changed_by_user_id: string }>(
      `SELECT changed_by_user_id FROM config_change_history
       WHERE config_key = 'talent_response_ttl_hours'
       ORDER BY changed_at DESC LIMIT 1`,
    );
    expect(histRes.rows[0]?.changed_by_user_id).toBe(adminUserId);
  });

  it('Celebrity Portal E2E onboarding: 3-step OTP -> account -> profile -> KYC with documentAssetIds: [] -> pending_review & visible in admin queue', async () => {
    const { adminToken } = await createSuperAdminAndLogin();
    const tag = randomUUID().slice(0, 8);
    const email = `celeb-e2e-${tag}@example.com`;
    const password = 'CelebPassword123!';

    let capturedOtp = '';
    const otpSpy = vi.spyOn(otpDelivery, 'sendEmailOtp').mockImplementationOnce(async (payload) => {
      capturedOtp = payload.code;
    });

    const reqOtp = await request(app).post('/api/v1/auth/register/request-otp').send({ email });
    otpSpy.mockRestore();
    expect(reqOtp.status).toBe(200);
    expect(capturedOtp).toMatch(/^\d{6}$/);

    const verOtp = await request(app)
      .post('/api/v1/auth/register/verify-otp')
      .send({ email, otp: capturedOtp });
    expect(verOtp.status).toBe(200);

    const completeReg = await request(app).post('/api/v1/auth/register/complete').send({
      email,
      registrationToken: verOtp.body.data.registrationToken,
      password,
      confirmPassword: password,
      name: `Celeb E2E ${tag}`,
    });
    expect(completeReg.status).toBe(201);
    const celebToken = completeReg.body.data.accessToken as string;

    const acctRes = await request(app)
      .post('/api/v1/talent/account')
      .set('Authorization', `Bearer ${celebToken}`)
      .send({ legalName: `Celeb Legal ${tag}` });
    expect(acctRes.status).toBe(201);
    const talentAccountId = acctRes.body.data.account.id as string;

    const profRes = await request(app)
      .post('/api/v1/talent/profiles')
      .set('Authorization', `Bearer ${celebToken}`)
      .send({
        displayName: `Celeb Star ${tag}`,
        headline: 'Actor & Creator',
        bio: 'E2E KYC verification test',
        isPrimary: true,
        isDiscoverable: true,
      });
    expect(profRes.status).toBe(201);

    const kycRes = await request(app)
      .post('/api/v1/talent/verifications')
      .set('Authorization', `Bearer ${celebToken}`)
      .send({
        submittedPayload: {
          legalName: `Celeb Legal ${tag}`,
          stageName: `Celeb Star ${tag}`,
          agencyName: 'Independent Representation',
          panOrIdentityRef: 'FBOPD4567G',
          mandateNotes: 'Direct talent onboarding submission',
        },
        documentAssetIds: [],
      });
    expect(kycRes.status).toBe(201);
    expect(kycRes.body.data.verification.status).toBe('submitted');

    const getAcct = await request(app)
      .get('/api/v1/talent/account')
      .set('Authorization', `Bearer ${celebToken}`);
    expect(getAcct.status).toBe(200);
    expect(getAcct.body.data.account.verificationStatus).toBe('pending_review');

    const adminQueue = await request(app)
      .get('/api/v1/admin/verifications?status=submitted')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminQueue.status).toBe(200);
    expect(
      adminQueue.body.data.some(
        (v: { talentAccountId: string; status: string }) =>
          v.talentAccountId === talentAccountId && v.status === 'submitted',
      ),
    ).toBe(true);
  });

  it('Media upload, Notifications on accept, Reviews (400 pre-complete, 201 post-complete) & Disputes with RefundService', async () => {
    const { adminToken } = await createSuperAdminAndLogin();
    const notifySpy = vi.spyOn(emailNotificationProvider, 'sendEmail');

    const tag = randomUUID().slice(0, 8);
    const password = 'Password123!';

    // Customer + Stranger
    const cEmail = `p7-cust-${tag}@example.com`;
    await registerVerifiedViaOtp({ email: cEmail, password });
    const cLogin = await request(app).post('/api/v1/auth/login').send({ email: cEmail, password });
    const custToken = cLogin.body.data.accessToken as string;
    const cProf = await request(app)
      .post('/api/v1/customer-profiles')
      .set('Authorization', `Bearer ${custToken}`)
      .send({ profileType: 'individual', displayName: 'Fan', isDefault: true });
    const customerProfileId = cProf.body.data.profile.id as string;

    const sEmail = `p7-stranger-${tag}@example.com`;
    await registerVerifiedViaOtp({ email: sEmail, password });
    const sLogin = await request(app).post('/api/v1/auth/login').send({ email: sEmail, password });
    const strangerToken = sLogin.body.data.accessToken as string;

    // Verified talent + offering
    const tEmail = `p7-tal2-${tag}@example.com`;
    await registerVerifiedViaOtp({ email: tEmail, password });
    const tLogin = await request(app).post('/api/v1/auth/login').send({ email: tEmail, password });
    const talentToken = tLogin.body.data.accessToken as string;
    const acct = await request(app)
      .post('/api/v1/talent/account')
      .set('Authorization', `Bearer ${talentToken}`)
      .send({ legalName: 'Tal2' });
    await pool.query(
      `UPDATE talent_accounts SET verification_status = 'verified', verified_at = now() WHERE id = $1`,
      [acct.body.data.account.id],
    );
    const tProf = await request(app)
      .post('/api/v1/talent/profiles')
      .set('Authorization', `Bearer ${talentToken}`)
      .send({ slug: `p7-tal2-${tag}`, displayName: 'Tal2', isPrimary: true });
    const talentProfileId = tProf.body.data.profile.id as string;

    await request(app)
      .post(`/api/v1/talent/profiles/${talentProfileId}/offerings`)
      .set('Authorization', `Bearer ${talentToken}`)
      .send({
        serviceCode: 'personal_video_shoutout',
        defaultDeliveryHours: 48,
        pricingTiers: [{ tierType: 'shoutout_personal_base', amountMinor: 500000, currency: 'INR' }],
      });

    // Booking 1: Media upload -> accept (LogProvider called) -> deliver with mediaAssetId -> review
    const b1Res = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${custToken}`)
      .set('Idempotency-Key', randomUUID())
      .send({
        customerProfileId,
        talentProfileId,
        serviceCode: 'personal_video_shoutout',
        shoutoutDetails: { recipientName: 'A', occasion: 'B', messageContext: 'C' },
      });
    const b1Id = b1Res.body.data.booking.id as string;
    await captureMockPayment(b1Res.body.data.booking.paymentOrder.providerOrderId as string, 500000);

    notifySpy.mockClear();
    const accept1 = await request(app)
      .post(`/api/v1/bookings/${b1Id}/accept`)
      .set('Authorization', `Bearer ${talentToken}`);
    expect(accept1.status).toBe(200);
    expect(notifySpy).toHaveBeenCalledWith(
      expect.objectContaining({
        to: cEmail,
        eventType: 'BOOKING_ACCEPTED',
      }),
    );

    // Review on non-completed booking MUST fail 400
    const earlyReview = await request(app)
      .post(`/api/v1/bookings/${b1Id}/reviews`)
      .set('Authorization', `Bearer ${custToken}`)
      .send({ rating: 5, comment: 'Too early' });
    expect(earlyReview.status).toBe(400);

    // Media upload-init -> PUT bytes -> complete -> clean -> deliver
    const initRes = await request(app)
      .post('/api/v1/media/upload-init')
      .set('Authorization', `Bearer ${talentToken}`)
      .send({
        purpose: 'shoutout_deliverable',
        mimeType: 'video/mp4',
        sizeBytes: 1024,
        fileName: 'shoutout.mp4',
      });
    expect(initRes.status).toBe(201);
    const mediaId = initRes.body.data.media.id as string;

    const putRes = await request(app)
      .put(`/api/v1/media/${mediaId}/upload`)
      .set('Authorization', `Bearer ${talentToken}`)
      .set('Content-Type', 'video/mp4')
      .send(Buffer.from('fake-mp4-video-bytes'));
    expect(putRes.status).toBe(200);

    const completeRes = await request(app)
      .post(`/api/v1/media/${mediaId}/complete`)
      .set('Authorization', `Bearer ${talentToken}`)
      .send({});
    expect(completeRes.status).toBe(200);
    expect(completeRes.body.data.media.scanStatus).toBe('clean');

    const deliverRes = await request(app)
      .post(`/api/v1/bookings/${b1Id}/deliver`)
      .set('Authorization', `Bearer ${talentToken}`)
      .send({ deliverableType: 'video_shoutout', mediaAssetId: mediaId });
    expect(deliverRes.status).toBe(200);
    expect(deliverRes.body.data.booking.deliverable.media_asset_id).toBe(mediaId);

    // Customer can download private deliverable; stranger gets 403
    const custDownload = await request(app)
      .get(`/api/v1/media/${mediaId}/download`)
      .set('Authorization', `Bearer ${custToken}`);
    expect(custDownload.status).toBe(200);
    expect(custDownload.body.data.downloadUrl).toContain(mediaId);

    const strangerDownload = await request(app)
      .get(`/api/v1/media/${mediaId}/download`)
      .set('Authorization', `Bearer ${strangerToken}`);
    expect(strangerDownload.status).toBe(403);

    // Approve inspection -> completed -> submit review (201) -> duplicate review (409)
    await request(app)
      .post(`/api/v1/bookings/${b1Id}/inspect/approve`)
      .set('Authorization', `Bearer ${custToken}`)
      .send({});

    const revRes = await request(app)
      .post(`/api/v1/bookings/${b1Id}/reviews`)
      .set('Authorization', `Bearer ${custToken}`)
      .send({ rating: 5, comment: 'Amazing video!' });
    expect(revRes.status).toBe(201);
    expect(revRes.body.data.review.rating).toBe(5);

    const dupRev = await request(app)
      .post(`/api/v1/bookings/${b1Id}/reviews`)
      .set('Authorization', `Bearer ${custToken}`)
      .send({ rating: 4 });
    expect(dupRev.status).toBe(409);

    // Booking 2: Dispute freezes payout -> Admin resolves with full_refund -> RefundService + balanced ledger
    const b2Res = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${custToken}`)
      .set('Idempotency-Key', randomUUID())
      .send({
        customerProfileId,
        talentProfileId,
        serviceCode: 'personal_video_shoutout',
        shoutoutDetails: { recipientName: 'X', occasion: 'Y', messageContext: 'Z' },
      });
    const b2Id = b2Res.body.data.booking.id as string;
    await captureMockPayment(b2Res.body.data.booking.paymentOrder.providerOrderId as string, 500000);
    await request(app)
      .post(`/api/v1/bookings/${b2Id}/accept`)
      .set('Authorization', `Bearer ${talentToken}`);

    const dispRes = await request(app)
      .post(`/api/v1/bookings/${b2Id}/disputes`)
      .set('Authorization', `Bearer ${custToken}`)
      .send({ reasonCode: 'NON_DELIVERY', description: 'Delivered past agreed date' });
    expect(dispRes.status).toBe(201);
    expect(dispRes.body.data.dispute.payoutEligibilityStatus).toBe('blocked_by_dispute');
    const disputeId = dispRes.body.data.dispute.id as string;

    const resolveRes = await request(app)
      .post(`/api/v1/admin/disputes/${disputeId}/resolve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ outcome: 'full_refund', notes: 'Refund approved due to missed SLA' });
    expect(resolveRes.status).toBe(200);
    expect(resolveRes.body.data.dispute.bookingStatus).toBe('cancelled');
    expect(resolveRes.body.data.dispute.refund.amountMinor).toBe(500000);

    const ledger = await getBookingLedgerSummary(b2Id);
    expect(ledger.totalDebitMinor).toBe(1000000);
    expect(ledger.totalCreditMinor).toBe(1000000);
    expect(ledger.balanced).toBe(true);
  });
});
