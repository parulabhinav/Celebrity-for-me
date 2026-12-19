import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, describe, expect, it, vi } from 'vitest';
import app from '../../src/app.js';
import { closePool, pool } from '../../src/config/database.js';
import { otpDelivery } from '../../src/modules/auth/otpDelivery.js';
import { encryptAes256Gcm, hashPassword } from '../../src/shared/security/crypto.js';
import { signAccessToken } from '../../src/shared/security/jwt.js';
import { generateTotpCode, generateTotpSecretBase32 } from '../../src/shared/security/totp.js';
import { registerVerifiedViaOtp } from '../helpers/testAuth.js';

function uniqueEmail(prefix: string): string {
  return `${prefix}-${randomUUID()}@example.com`;
}

describe('Phase 4 Authentication, Users & RBAC integration', () => {
  afterAll(async () => {
    await closePool();
  });

  it('Auth flow: Register (3-step OTP) -> Login -> GET/PATCH /users/me -> Refresh -> Sessions -> Logout', async () => {
    const email = uniqueEmail('flow');
    const password = 'Password123!';

    const regData = await registerVerifiedViaOtp({
      email,
      password,
      name: 'Test Customer',
      deviceName: 'Initial Client',
    });
    expect(regData.user.roles).toEqual(['customer']);

    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password, deviceName: 'Vitest Client' });
    expect(loginRes.status).toBe(200);
    const { accessToken, refreshToken } = loginRes.body.data;
    expect(accessToken).toBeTruthy();
    expect(refreshToken).toBeTruthy();

    // Ensure plaintext refresh token is NOT stored in sessions
    const sessRows = await pool.query<{ refresh_token_hash: string }>(
      `SELECT s.refresh_token_hash FROM sessions s JOIN users u ON u.id = s.user_id WHERE u.primary_email = $1`,
      [email],
    );
    expect(sessRows.rows[0]?.refresh_token_hash).not.toBe(refreshToken);

    const meRes = await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.email).toBe(email);
    expect(meRes.body.data.user.roles).toEqual(['customer']);

    const patchMeRes = await request(app)
      .patch('/api/v1/users/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: 'Updated Customer' });
    expect(patchMeRes.status).toBe(200);
    expect(patchMeRes.body.data.user.name).toBe('Updated Customer');

    const refreshRes = await request(app)
      .post('/api/v1/auth/token/refresh')
      .send({ refreshToken });
    expect(refreshRes.status).toBe(200);
    const { accessToken: newAccessToken, refreshToken: newRefreshToken } = refreshRes.body.data;
    expect(newRefreshToken).not.toBe(refreshToken);

    const sessionsRes = await request(app)
      .get('/api/v1/auth/sessions')
      .set('Authorization', `Bearer ${newAccessToken}`);
    expect(sessionsRes.status).toBe(200);
    expect(sessionsRes.body.data.sessions.length).toBeGreaterThanOrEqual(1);

    const logoutRes = await request(app)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${newAccessToken}`)
      .send({});
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.body.data.revoked).toBe(true);

    // Revoked session's access token is rejected immediately
    const postLogoutMe = await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${newAccessToken}`);
    expect(postLogoutMe.status).toBe(401);
  });

  it('Email verification gate & 3-step forgot-password OTP flow', async () => {
    const email = uniqueEmail('unverified');
    const password = 'Password123!';

    // Legacy register leaves email_verified_at NULL -> login is rejected with 403 until verified
    const regRes = await request(app).post('/api/v1/auth/register').send({ email, password });
    expect(regRes.status).toBe(201);

    const blockedLogin = await request(app).post('/api/v1/auth/login').send({ email, password });
    expect(blockedLogin.status).toBe(403);
    expect(blockedLogin.body.error.code).toBe('AUTH_FORBIDDEN');

    let capturedCode = '';
    const spy = vi.spyOn(otpDelivery, 'sendEmailOtp').mockImplementation(async (payload) => {
      capturedCode = payload.code;
    });

    await request(app).post('/api/v1/auth/otp/request').send({ email, purpose: 'verify_email' });
    const verified = await request(app)
      .post('/api/v1/auth/otp/verify')
      .send({ email, purpose: 'verify_email', code: capturedCode });
    expect(verified.status).toBe(200);

    // Now login succeeds
    const allowedLogin = await request(app).post('/api/v1/auth/login').send({ email, password });
    expect(allowedLogin.status).toBe(200);

    // 3-step password-reset endpoints
    const resetReq = await request(app)
      .post('/api/v1/auth/password-reset/request-otp')
      .send({ email });
    expect(resetReq.status).toBe(200);
    expect(capturedCode).toMatch(/^\d{6}$/);

    const resetVer = await request(app)
      .post('/api/v1/auth/password-reset/verify-otp')
      .send({ email, otp: capturedCode });
    expect(resetVer.status).toBe(200);
    expect(resetVer.body.data.resetToken).toBeTruthy();

    // Mismatched confirmPassword fails validation
    const mismatchRes = await request(app)
      .post('/api/v1/auth/password-reset/complete')
      .send({
        email,
        resetToken: resetVer.body.data.resetToken,
        password: 'BrandNewPassword123!',
        confirmPassword: 'DifferentPassword123!',
      });
    expect(mismatchRes.status).toBe(400);

    const completeReset = await request(app)
      .post('/api/v1/auth/password-reset/complete')
      .send({
        email,
        resetToken: resetVer.body.data.resetToken,
        password: 'BrandNewPassword123!',
        confirmPassword: 'BrandNewPassword123!',
      });
    expect(completeReset.status).toBe(200);

    const loginWithNewPw = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password: 'BrandNewPassword123!' });
    expect(loginWithNewPw.status).toBe(200);

    spy.mockRestore();
  });

  it('Refresh token reuse detection: reusing rotated refresh token revokes ALL user sessions', async () => {
    const email = uniqueEmail('reuse');
    const password = 'Password123!';
    await registerVerifiedViaOtp({ email, password });

    const login1 = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password, deviceName: 'Device 1' });
    const login2 = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password, deviceName: 'Device 2' });

    const oldRefresh1 = login1.body.data.refreshToken;
    const access2 = login2.body.data.accessToken;
    const refresh2 = login2.body.data.refreshToken;

    // Rotate session 1 legitimately
    const rotated1 = await request(app)
      .post('/api/v1/auth/token/refresh')
      .send({ refreshToken: oldRefresh1 });
    expect(rotated1.status).toBe(200);
    const newRefresh1 = rotated1.body.data.refreshToken;

    // Replay oldRefresh1 -> must fail 401 AND revoke ALL sessions (including Device 2 and newRefresh1)
    const replayRes = await request(app)
      .post('/api/v1/auth/token/refresh')
      .send({ refreshToken: oldRefresh1 });
    expect(replayRes.status).toBe(401);

    const device2Me = await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${access2}`);
    expect(device2Me.status).toBe(401);

    const refresh2Res = await request(app)
      .post('/api/v1/auth/token/refresh')
      .send({ refreshToken: refresh2 });
    expect(refresh2Res.status).toBe(401);

    const refresh1NewRes = await request(app)
      .post('/api/v1/auth/token/refresh')
      .send({ refreshToken: newRefresh1 });
    expect(refresh1NewRes.status).toBe(401);
  });

  it('OTP replay prevention & password reset single-use flow', async () => {
    const email = uniqueEmail('otp');
    const password = 'Password123!';
    await request(app).post('/api/v1/auth/register').send({ email, password });

    let capturedCode = '';
    const spy = vi.spyOn(otpDelivery, 'sendEmailOtp').mockImplementation(async (payload) => {
      capturedCode = payload.code;
    });

    const reqOtpRes = await request(app)
      .post('/api/v1/auth/otp/request')
      .send({ email, purpose: 'verify_email' });
    expect(reqOtpRes.status).toBe(200);
    expect(capturedCode).toMatch(/^\d{6}$/);

    // Verify once succeeds
    const verify1 = await request(app)
      .post('/api/v1/auth/otp/verify')
      .send({ email, purpose: 'verify_email', code: capturedCode });
    expect(verify1.status).toBe(200);
    expect(verify1.body.data.verified).toBe(true);

    // Replay same OTP fails with 401
    const verify2 = await request(app)
      .post('/api/v1/auth/otp/verify')
      .send({ email, purpose: 'verify_email', code: capturedCode });
    expect(verify2.status).toBe(401);

    // Password reset via OTP -> resetToken -> single use
    const reqResetOtp = await request(app)
      .post('/api/v1/auth/otp/request')
      .send({ email, purpose: 'password_reset' });
    expect(reqResetOtp.status).toBe(200);

    const verifyResetOtp = await request(app)
      .post('/api/v1/auth/otp/verify')
      .send({ email, purpose: 'password_reset', code: capturedCode });
    expect(verifyResetOtp.status).toBe(200);
    const { resetToken } = verifyResetOtp.body.data;
    expect(resetToken).toBeTruthy();

    const resetRes = await request(app)
      .post('/api/v1/auth/password/reset')
      .send({ email, resetToken, newPassword: 'NewPassword456!' });
    expect(resetRes.status).toBe(200);

    // Reusing resetToken fails
    const resetReplay = await request(app)
      .post('/api/v1/auth/password/reset')
      .send({ email, resetToken, newPassword: 'AnotherPassword789!' });
    expect(resetReplay.status).toBe(401);

    // New password works for login
    const loginNew = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password: 'NewPassword456!' });
    expect(loginNew.status).toBe(200);

    spy.mockRestore();
  });

  it('OTP email restriction: rejects phone numbers and phone OTP purpose with 400 VALIDATION_ERROR', async () => {
    const phoneBodyRes = await request(app)
      .post('/api/v1/auth/otp/request')
      .send({ phone: '+919876543210', purpose: 'verify_phone' });
    expect(phoneBodyRes.status).toBe(400);
    expect(phoneBodyRes.body.error.code).toBe('VALIDATION_ERROR');

    const phoneInEmailRes = await request(app)
      .post('/api/v1/auth/otp/request')
      .send({ email: '+919876543210', purpose: 'login' });
    expect(phoneInEmailRes.status).toBe(400);
    expect(phoneInEmailRes.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('RBAC & optional TOTP: customer gets 403 on admin routes; super_admin logs in with email+password only (TOTP optional)', async () => {
    // Customer 403 check
    const custEmail = uniqueEmail('cust-rbac');
    await registerVerifiedViaOtp({ email: custEmail, password: 'Password123!' });
    const custLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: custEmail, password: 'Password123!' });
    const custToken = custLogin.body.data.accessToken;

    const custAuditRes = await request(app)
      .get('/api/v1/admin/audit-logs')
      .set('Authorization', `Bearer ${custToken}`);
    expect(custAuditRes.status).toBe(403);
    expect(custAuditRes.body.error.code).toBe('AUTH_FORBIDDEN');

    const custAccountsRes = await request(app)
      .get('/api/v1/admin/accounts')
      .set('Authorization', `Bearer ${custToken}`);
    expect(custAccountsRes.status).toBe(403);

    // Create super_admin with encrypted TOTP directly in test DB
    const adminEmail = uniqueEmail('superadmin');
    const adminPassword = 'AdminPassword123!';
    const pwHash = await hashPassword(adminPassword);
    const totpSecret = generateTotpSecretBase32();
    const enc = encryptAes256Gcm(totpSecret);

    const { rows: [adminUser] } = await pool.query<{ id: string }>(
      `INSERT INTO users (
         primary_email, email_verified_at, password_hash, account_status,
         totp_secret_ciphertext, totp_secret_iv, totp_secret_auth_tag, totp_enabled_at
       ) VALUES ($1, now(), $2, 'active', $3, $4, $5, now())
       RETURNING id`,
      [adminEmail, pwHash, enc.ciphertext, enc.iv, enc.authTag],
    );
    await pool.query(
      `INSERT INTO user_roles (user_id, role_id, granted_by_user_id)
       SELECT $1, id, $1 FROM roles WHERE code = 'super_admin'`,
      [adminUser!.id],
    );
    await pool.query(
      `INSERT INTO admin_accounts (user_id, display_name, is_active) VALUES ($1, 'Test Super Admin', true)`,
      [adminUser!.id],
    );

    // Admin login WITHOUT TOTP succeeds 200 (TOTP is optional for all roles)
    const adminNoTotp = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: adminEmail, password: adminPassword });
    expect(adminNoTotp.status).toBe(200);
    expect(adminNoTotp.body.data.accessToken).toBeTruthy();

    // Admin login WITH an invalid optional TOTP code fails 401
    const adminBadTotp = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: adminEmail, password: adminPassword, totpCode: '000000' });
    expect(adminBadTotp.status).toBe(401);

    // Admin login WITH valid optional TOTP succeeds 200
    const totpCode = generateTotpCode(totpSecret);
    const adminLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: adminEmail, password: adminPassword, totpCode });
    expect(adminLogin.status).toBe(200);
    const adminToken = adminLogin.body.data.accessToken;

    const adminAuditRes = await request(app)
      .get('/api/v1/admin/audit-logs')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminAuditRes.status).toBe(200);
    expect(Array.isArray(adminAuditRes.body.data)).toBe(true);

    const adminAccountsRes = await request(app)
      .get('/api/v1/admin/accounts')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminAccountsRes.status).toBe(200);
    expect(Array.isArray(adminAccountsRes.body.data)).toBe(true);
  });

  it('JWT tests: tampered and expired tokens return 401', async () => {
    const valid = signAccessToken({
      userId: randomUUID(),
      sessionId: randomUUID(),
      roles: ['customer'],
    });
    const parts = valid.split('.');
    const tampered = `${parts[0]}.${parts[1]}.invalidsignature`;

    const tamperedRes = await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${tampered}`);
    expect(tamperedRes.status).toBe(401);

    const expired = signAccessToken({
      userId: randomUUID(),
      sessionId: randomUUID(),
      roles: ['customer'],
      expiresIn: '-5s',
    });
    const expiredRes = await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${expired}`);
    expect(expiredRes.status).toBe(401);
    expect(expiredRes.body.error.code).toBe('AUTH_TOKEN_EXPIRED');
  });
});
