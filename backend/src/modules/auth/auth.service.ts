import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { pool, withTransaction } from '../../config/database.js';
import { env } from '../../config/env.js';
import {
  AppError,
  AuthError,
  ConflictError,
  ErrorCodes,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../../shared/errors/index.js';
import {
  decryptAes256Gcm,
  generateNumericOtp,
  generateOpaqueToken,
  hashIp,
  hashPassword,
  hmacSha256Hex,
  sha256Hex,
  timingSafeEqualHex,
  verifyPassword,
} from '../../shared/security/crypto.js';
import { signAccessToken } from '../../shared/security/jwt.js';
import { verifyTotpCode } from '../../shared/security/totp.js';
import * as repo from './auth.repository.js';
import { otpDelivery, type EmailOtpPurpose } from './otpDelivery.js';

const MAX_FAILED_LOGIN_ATTEMPTS = 5;
const ACCOUNT_LOCK_MINUTES = 15;
const OTP_TTL_MINUTES = 10;
const REGISTRATION_TOKEN_TTL_MINUTES = 15;

export interface RequestMeta {
  ip?: string;
  userAgent?: string;
  requestId?: string;
}

function refreshTokenExpiryDate(): Date {
  return new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);
}

function validateUserActive(user: repo.UserAuthRow): void {
  if (user.locked_until && user.locked_until.getTime() > Date.now()) {
    throw new AppError(
      ErrorCodes.AUTH_ACCOUNT_LOCKED,
      423,
      'Account is temporarily locked due to failed login attempts',
    );
  }
  if (user.account_status !== 'active') {
    throw new AuthError('Account is not active', ErrorCodes.AUTH_UNAUTHORIZED);
  }
}

function validateUserEmailVerified(user: repo.UserAuthRow): void {
  if (!user.email_verified_at) {
    throw new ForbiddenError(
      'Email verification is required before signing in. Please verify your email first.',
    );
  }
}

function verifyOptionalTotpIfProvided(user: repo.UserAuthRow, totpCode?: string): void {
  if (!totpCode) {
    return;
  }
  if (!user.totp_secret_ciphertext || !user.totp_secret_iv || !user.totp_secret_auth_tag) {
    return;
  }

  const secretBase32 = decryptAes256Gcm({
    ciphertext: user.totp_secret_ciphertext,
    iv: user.totp_secret_iv,
    authTag: user.totp_secret_auth_tag,
  });

  if (!verifyTotpCode(secretBase32, totpCode)) {
    throw new AuthError('Invalid TOTP code', ErrorCodes.AUTH_UNAUTHORIZED);
  }
}

export async function registerUser(
  input: { email: string; password: string; name?: string },
  meta: RequestMeta,
) {
  const email = input.email.toLowerCase();
  const existing = await repo.findUserByEmail(email);
  if (existing) {
    throw new ConflictError('An account with this email already exists', ErrorCodes.IDEMPOTENCY_CONFLICT);
  }

  const passwordHash = await hashPassword(input.password);

  try {
    return await withTransaction(async (client) => {
      const user = await repo.createCustomerUser(client, {
        email,
        passwordHash,
        name: input.name,
        verified: false,
      });

      await repo.insertAuditLog(client, {
        actorUserId: user.id,
        actorRole: 'customer',
        action: 'USER_REGISTERED',
        resourceType: 'user',
        resourceId: user.id,
        afterState: { email: user.email, emailVerified: false },
        ipHash: hashIp(meta.ip),
        requestId: meta.requestId ?? null,
      });

      return {
        user: {
          ...user,
          roles: ['customer'],
        },
      };
    });
  } catch (err: unknown) {
    if (typeof err === 'object' && err !== null && 'code' in err && err.code === '23505') {
      throw new ConflictError('An account with this email already exists', ErrorCodes.IDEMPOTENCY_CONFLICT);
    }
    throw err;
  }
}

export async function requestRegistrationOtp(
  input: { email: string },
  meta: RequestMeta,
): Promise<{ sent: true; message: string }> {
  const email = input.email.toLowerCase();
  const existing = await repo.findUserByEmail(email);
  if (existing) {
    throw new ConflictError('An account with this email already exists', ErrorCodes.IDEMPOTENCY_CONFLICT);
  }

  const code = generateNumericOtp(6);
  const codeHash = hmacSha256Hex(env.OTP_HMAC_SECRET, code);
  const expiresAt = new Date(Date.now() + OTP_TTL_MINUTES * 60 * 1000);

  await withTransaction(async (client) => {
    await repo.consumePriorActiveOtps(client, email, 'verify_email');
    await repo.insertOtpChallenge(client, {
      userId: null,
      purpose: 'verify_email',
      targetIdentity: email,
      codeHash,
      expiresAt,
    });

    await repo.insertAuditLog(client, {
      actorUserId: null,
      actorRole: null,
      action: 'REGISTRATION_OTP_REQUESTED',
      resourceType: 'otp_challenge',
      resourceId: email,
      afterState: { purpose: 'verify_email' },
      ipHash: hashIp(meta.ip),
      requestId: meta.requestId ?? null,
    });
  });

  await otpDelivery.sendEmailOtp({ email, purpose: 'verify_email', code });

  return {
    sent: true,
    message: 'A 6-digit verification code has been sent to your email.',
  };
}

export async function verifyRegistrationOtp(input: {
  email: string;
  otp: string;
}): Promise<{ verified: true; registrationToken: string }> {
  const email = input.email.toLowerCase();
  const candidateHash = hmacSha256Hex(env.OTP_HMAC_SECRET, input.otp);

  const outcome = await withTransaction(async (client) => {
    const challenge = await repo.findActiveOtpForUpdate(client, email, 'verify_email');
    if (!challenge) {
      throw new AuthError('Invalid or expired verification code', ErrorCodes.AUTH_UNAUTHORIZED);
    }

    if (!timingSafeEqualHex(challenge.code_hash, candidateHash)) {
      const exhausted = challenge.attempts + 1 >= challenge.max_attempts;
      await repo.incrementOtpAttempt(client, challenge.id, exhausted);
      return { valid: false as const };
    }

    const registrationToken = generateOpaqueToken(32);
    const registrationTokenHash = sha256Hex(registrationToken);
    const tokenExpiry = new Date(Date.now() + REGISTRATION_TOKEN_TTL_MINUTES * 60 * 1000);
    await repo.markRegistrationOtpVerified(client, challenge.id, registrationTokenHash, tokenExpiry);

    return { valid: true as const, registrationToken };
  });

  if (!outcome.valid) {
    throw new AuthError('Invalid or expired verification code', ErrorCodes.AUTH_UNAUTHORIZED);
  }

  return {
    verified: true,
    registrationToken: outcome.registrationToken,
  };
}

export async function completeRegistration(
  input: {
    email: string;
    registrationToken: string;
    password: string;
    confirmPassword: string;
    name?: string;
    deviceName?: string;
  },
  meta: RequestMeta,
) {
  const email = input.email.toLowerCase();
  const tokenHash = sha256Hex(input.registrationToken);
  const passwordHash = await hashPassword(input.password);
  const refreshToken = generateOpaqueToken(32);
  const refreshTokenHash = sha256Hex(refreshToken);
  const tokenFamilyId = randomUUID();

  try {
    return await withTransaction(async (client) => {
      const challenge = await repo.findVerifiedRegistrationChallengeForUpdate(
        client,
        email,
        tokenHash,
      );
      if (!challenge) {
        throw new AuthError(
          'Invalid or expired registration verification token',
          ErrorCodes.AUTH_UNAUTHORIZED,
        );
      }

      const existing = await repo.findUserByEmail(email, client);
      if (existing) {
        throw new ConflictError(
          'An account with this email already exists',
          ErrorCodes.IDEMPOTENCY_CONFLICT,
        );
      }

      await repo.markRegistrationTokenUsed(client, challenge.id);

      const user = await repo.createCustomerUser(client, {
        email,
        passwordHash,
        name: input.name,
        verified: true,
      });

      await repo.recordSuccessfulLogin(user.id, client);
      const session = await repo.createSession(client, {
        userId: user.id,
        refreshTokenHash,
        tokenFamilyId,
        deviceName: input.deviceName,
        userAgent: meta.userAgent,
        ipHash: hashIp(meta.ip),
        expiresAt: refreshTokenExpiryDate(),
      });

      await repo.insertAuditLog(client, {
        actorUserId: user.id,
        actorRole: 'customer',
        action: 'USER_REGISTERED',
        resourceType: 'user',
        resourceId: user.id,
        afterState: { email: user.email, emailVerified: true },
        ipHash: hashIp(meta.ip),
        requestId: meta.requestId ?? null,
      });

      const roles = ['customer'];
      const accessToken = signAccessToken({
        userId: user.id,
        sessionId: session.id,
        roles,
      });

      return {
        accessToken,
        refreshToken,
        tokenType: 'Bearer' as const,
        expiresIn: env.JWT_ACCESS_TTL,
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          roles,
        },
      };
    });
  } catch (err: unknown) {
    if (typeof err === 'object' && err !== null && 'code' in err && err.code === '23505') {
      throw new ConflictError('An account with this email already exists', ErrorCodes.IDEMPOTENCY_CONFLICT);
    }
    throw err;
  }
}

export type ExpectedLoginRole =
  | 'customer'
  | 'user'
  | 'celebrity'
  | 'talent'
  | 'manager'
  | 'talent_manager'
  | 'admin';

const ADMIN_ROLE_SET = new Set([
  'super_admin',
  'ops_admin',
  'trust_admin',
  'finance_admin',
  'support_admin',
]);

async function assertExpectedLoginRole(
  userId: string,
  roles: string[],
  expectedRole?: ExpectedLoginRole,
): Promise<void> {
  if (!expectedRole) return;

  const deny = () => {
    throw new ForbiddenError(
      'This account role is not allowed on this login endpoint. Please use the appropriate portal login.',
    );
  };

  const hasAdmin = roles.some((r) => ADMIN_ROLE_SET.has(r));
  const hasTalent = roles.includes('talent');
  const hasManager = roles.includes('talent_manager');
  const hasCustomer = roles.includes('customer');

  if (expectedRole === 'customer' || expectedRole === 'user') {
    if (!hasCustomer || hasTalent || hasManager || hasAdmin) {
      deny();
    }
    return;
  }

  if (expectedRole === 'celebrity' || expectedRole === 'talent') {
    if (!hasTalent) {
      deny();
    }
    return;
  }

  if (expectedRole === 'manager' || expectedRole === 'talent_manager') {
    if (!hasManager) {
      deny();
    }
    const linkRes = await pool.query<{ id: string }>(
      `SELECT id FROM talent_managers WHERE manager_user_id = $1 AND status = 'active' LIMIT 1`,
      [userId],
    );
    if (linkRes.rows.length === 0) {
      throw new ForbiddenError(
        'No active celebrity assignment was found for this manager account. Contact your celebrity owner.',
      );
    }
    return;
  }

  if (expectedRole === 'admin') {
    if (!hasAdmin) {
      deny();
    }
  }
}

export async function loginWithPassword(
  input: {
    email: string;
    password: string;
    expectedRole?: ExpectedLoginRole;
    totpCode?: string;
    deviceName?: string;
  },
  meta: RequestMeta,
) {
  const email = input.email.toLowerCase();
  const user = await repo.findUserByEmail(email);
  if (!user || !user.password_hash) {
    throw new AuthError('Invalid email or password', ErrorCodes.AUTH_UNAUTHORIZED);
  }

  validateUserActive(user);

  const passwordValid = await verifyPassword(user.password_hash, input.password);
  if (!passwordValid) {
    await repo.recordFailedLogin(user.id, MAX_FAILED_LOGIN_ATTEMPTS, ACCOUNT_LOCK_MINUTES);
    throw new AuthError('Invalid email or password', ErrorCodes.AUTH_UNAUTHORIZED);
  }

  validateUserEmailVerified(user);
  verifyOptionalTotpIfProvided(user, input.totpCode);

  const roles = await repo.getUserRoles(user.id);
  await assertExpectedLoginRole(user.id, roles, input.expectedRole);
  const refreshToken = generateOpaqueToken(32);
  const refreshTokenHash = sha256Hex(refreshToken);
  const tokenFamilyId = randomUUID();

  const session = await withTransaction(async (client) => {
    await repo.recordSuccessfulLogin(user.id, client);
    const created = await repo.createSession(client, {
      userId: user.id,
      refreshTokenHash,
      tokenFamilyId,
      deviceName: input.deviceName,
      userAgent: meta.userAgent,
      ipHash: hashIp(meta.ip),
      expiresAt: refreshTokenExpiryDate(),
    });

    await repo.insertAuditLog(client, {
      actorUserId: user.id,
      actorRole: roles[0] ?? 'customer',
      action: 'USER_LOGIN_PASSWORD',
      resourceType: 'session',
      resourceId: created.id,
      ipHash: hashIp(meta.ip),
      requestId: meta.requestId ?? null,
    });

    return created;
  });

  const accessToken = signAccessToken({
    userId: user.id,
    sessionId: session.id,
    roles,
  });

  return {
    accessToken,
    refreshToken,
    tokenType: 'Bearer',
    expiresIn: env.JWT_ACCESS_TTL,
    user: {
      id: user.id,
      email: user.primary_email,
      name: user.name,
      roles,
    },
  };
}

export async function rotateRefreshToken(
  input: { refreshToken: string; deviceName?: string },
  meta: RequestMeta,
) {
  const tokenHash = sha256Hex(input.refreshToken);

  const outcome = await withTransaction(async (client) => {
    const existing = await repo.findSessionForUpdateByHash(client, tokenHash);
    if (!existing) {
      return { status: 'not_found' as const };
    }

    // Reuse detection: if an already-revoked refresh token is replayed, revoke ALL user sessions
    // and COMMIT the revocation + audit log before throwing AuthError.
    if (existing.revoked_at !== null) {
      await repo.markSessionReuseDetected(existing.id, client);
      const revokedCount = await repo.revokeAllUserSessions(
        existing.user_id,
        'refresh_token_reuse_detected',
        client,
      );
      await repo.insertAuditLog(client, {
        actorUserId: existing.user_id,
        actorRole: null,
        action: 'REFRESH_TOKEN_REUSE_DETECTED',
        resourceType: 'user',
        resourceId: existing.user_id,
        afterState: { replayedSessionId: existing.id, revokedSessions: revokedCount },
        ipHash: hashIp(meta.ip),
        requestId: meta.requestId ?? null,
      });
      return { status: 'reuse_detected' as const };
    }

    if (existing.expires_at.getTime() <= Date.now()) {
      await repo.revokeSessionById(existing.id, 'expired', client);
      return { status: 'expired' as const };
    }

    const user = await repo.findUserById(existing.user_id, client);
    if (!user || user.account_status !== 'active') {
      await repo.revokeSessionById(existing.id, 'account_inactive', client);
      return { status: 'inactive' as const };
    }

    await repo.revokeSessionById(existing.id, 'rotated', client);

    const newRefreshToken = generateOpaqueToken(32);
    const newRefreshTokenHash = sha256Hex(newRefreshToken);
    const newSession = await repo.createSession(client, {
      userId: existing.user_id,
      refreshTokenHash: newRefreshTokenHash,
      tokenFamilyId: existing.token_family_id,
      deviceName: input.deviceName ?? existing.device_name ?? undefined,
      userAgent: meta.userAgent ?? existing.user_agent ?? undefined,
      ipHash: hashIp(meta.ip),
      expiresAt: refreshTokenExpiryDate(),
    });

    const roles = await repo.getUserRoles(existing.user_id, client);
    const accessToken = signAccessToken({
      userId: existing.user_id,
      sessionId: newSession.id,
      roles,
    });

    return {
      status: 'ok' as const,
      accessToken,
      refreshToken: newRefreshToken,
      tokenType: 'Bearer' as const,
      expiresIn: env.JWT_ACCESS_TTL,
    };
  });

  if (outcome.status === 'not_found') {
    throw new AuthError('Invalid refresh token', ErrorCodes.AUTH_UNAUTHORIZED);
  }
  if (outcome.status === 'reuse_detected') {
    throw new AuthError(
      'Refresh token reuse detected; all sessions revoked',
      ErrorCodes.AUTH_UNAUTHORIZED,
    );
  }
  if (outcome.status === 'expired') {
    throw new AuthError('Refresh token expired', ErrorCodes.AUTH_TOKEN_EXPIRED);
  }
  if (outcome.status === 'inactive') {
    throw new AuthError('Account is not active', ErrorCodes.AUTH_UNAUTHORIZED);
  }

  return {
    accessToken: outcome.accessToken,
    refreshToken: outcome.refreshToken,
    tokenType: outcome.tokenType,
    expiresIn: outcome.expiresIn,
  };
}

export async function logoutCurrentSession(
  actor: { userId: string; sessionId: string },
  refreshToken?: string,
): Promise<{ revoked: boolean }> {
  if (refreshToken) {
    const hash = sha256Hex(refreshToken);
    const res = await pool.query(
      `UPDATE sessions
       SET revoked_at = now(), revoke_reason = 'logout'
       WHERE refresh_token_hash = $1 AND user_id = $2 AND revoked_at IS NULL`,
      [hash, actor.userId],
    );
    return { revoked: (res.rowCount ?? 0) > 0 };
  }

  const revoked = await repo.revokeSessionForUser(actor.sessionId, actor.userId, 'logout');
  return { revoked };
}

export async function logoutAllSessions(userId: string): Promise<{ revokedCount: number }> {
  const revokedCount = await repo.revokeAllUserSessions(userId, 'logout_all');
  return { revokedCount };
}

export async function getActiveSessions(userId: string) {
  return repo.listActiveSessions(userId);
}

export async function revokeDeviceSession(userId: string, sessionId: string): Promise<void> {
  if (!z.string().uuid().safeParse(sessionId).success) {
    throw new ValidationError('Invalid sessionId format', [
      { field: 'sessionId', issue: 'Must be a valid UUID' },
    ]);
  }
  const revoked = await repo.revokeSessionForUser(sessionId, userId, 'user_revoked');
  if (!revoked) {
    throw new NotFoundError('Active session not found');
  }
}

export async function requestEmailOtp(
  input: { email: string; purpose: EmailOtpPurpose },
  meta: RequestMeta,
): Promise<{ sent: true; message: string }> {
  const email = input.email.toLowerCase();
  const user = await repo.findUserByEmail(email);

  // Do not leak user existence for login/password_reset if email is not registered
  if (!user && (input.purpose === 'login' || input.purpose === 'password_reset')) {
    return { sent: true, message: 'If an account exists for this email, an OTP has been generated.' };
  }

  const code = generateNumericOtp(6);
  const codeHash = hmacSha256Hex(env.OTP_HMAC_SECRET, code);
  const expiresAt = new Date(Date.now() + OTP_TTL_MINUTES * 60 * 1000);

  await withTransaction(async (client) => {
    await repo.consumePriorActiveOtps(client, email, input.purpose);
    await repo.insertOtpChallenge(client, {
      userId: user?.id ?? null,
      purpose: input.purpose,
      targetIdentity: email,
      codeHash,
      expiresAt,
    });
  });

  await otpDelivery.sendEmailOtp({ email, purpose: input.purpose, code });

  if (user) {
    await repo.insertAuditLog(pool, {
      actorUserId: user.id,
      actorRole: null,
      action: 'OTP_REQUESTED',
      resourceType: 'user',
      resourceId: user.id,
      afterState: { purpose: input.purpose },
      ipHash: hashIp(meta.ip),
      requestId: meta.requestId ?? null,
    });
  }

  return { sent: true, message: 'If an account exists for this email, an OTP has been generated.' };
}

export async function verifyEmailOtp(
  input: {
    email: string;
    purpose: EmailOtpPurpose;
    code: string;
    totpCode?: string;
    deviceName?: string;
  },
  meta: RequestMeta,
) {
  const email = input.email.toLowerCase();
  const candidateHash = hmacSha256Hex(env.OTP_HMAC_SECRET, input.code);

  const outcome = await withTransaction(async (client) => {
    const challenge = await repo.findActiveOtpForUpdate(client, email, input.purpose);
    if (!challenge) {
      throw new AuthError('Invalid or expired OTP', ErrorCodes.AUTH_UNAUTHORIZED);
    }

    if (!timingSafeEqualHex(challenge.code_hash, candidateHash)) {
      const exhausted = challenge.attempts + 1 >= challenge.max_attempts;
      await repo.incrementOtpAttempt(client, challenge.id, exhausted);
      return { valid: false as const };
    }

    if (input.purpose === 'password_reset') {
      const resetToken = generateOpaqueToken(32);
      const resetTokenHash = sha256Hex(resetToken);
      await repo.markOtpConsumed(client, challenge.id, resetTokenHash);
      return {
        valid: true as const,
        purpose: 'password_reset' as const,
        resetToken,
        userId: challenge.user_id,
      };
    }

    await repo.markOtpConsumed(client, challenge.id, null);

    if (input.purpose === 'verify_email') {
      if (challenge.user_id) {
        await client.query(
          `UPDATE users SET email_verified_at = COALESCE(email_verified_at, now()) WHERE id = $1`,
          [challenge.user_id],
        );
      } else {
        await client.query(
          `UPDATE users SET email_verified_at = COALESCE(email_verified_at, now()) WHERE primary_email = $1`,
          [email],
        );
      }
      return {
        valid: true as const,
        purpose: 'verify_email' as const,
        userId: challenge.user_id,
      };
    }

    // purpose === 'login'
    const user = challenge.user_id
      ? await repo.findUserById(challenge.user_id, client)
      : await repo.findUserByEmail(email, client);

    if (!user) {
      throw new AuthError('Account not found', ErrorCodes.AUTH_UNAUTHORIZED);
    }

    validateUserActive(user);
    verifyOptionalTotpIfProvided(user, input.totpCode);

    const roles = await repo.getUserRoles(user.id, client);
    const refreshToken = generateOpaqueToken(32);
    const refreshTokenHash = sha256Hex(refreshToken);
    const tokenFamilyId = randomUUID();

    await repo.recordSuccessfulLogin(user.id, client);
    const session = await repo.createSession(client, {
      userId: user.id,
      refreshTokenHash,
      tokenFamilyId,
      deviceName: input.deviceName,
      userAgent: meta.userAgent,
      ipHash: hashIp(meta.ip),
      expiresAt: refreshTokenExpiryDate(),
    });

    const accessToken = signAccessToken({
      userId: user.id,
      sessionId: session.id,
      roles,
    });

    return {
      valid: true as const,
      purpose: 'login' as const,
      accessToken,
      refreshToken,
      roles,
      userId: user.id,
    };
  });

  if (!outcome.valid) {
    throw new AuthError('Invalid or expired OTP', ErrorCodes.AUTH_UNAUTHORIZED);
  }

  if (outcome.purpose === 'password_reset') {
    return { verified: true, resetToken: outcome.resetToken };
  }

  if (outcome.purpose === 'verify_email') {
    return { verified: true };
  }

  return {
    verified: true,
    accessToken: outcome.accessToken,
    refreshToken: outcome.refreshToken,
    tokenType: 'Bearer',
    expiresIn: env.JWT_ACCESS_TTL,
  };
}

export async function resetPassword(
  input: { email: string; resetToken: string; newPassword: string },
  meta: RequestMeta,
): Promise<{ reset: true }> {
  const email = input.email.toLowerCase();
  const resetTokenHash = sha256Hex(input.resetToken);
  const newPasswordHash = await hashPassword(input.newPassword);

  await withTransaction(async (client) => {
    const challenge = await repo.findResetChallengeForUpdate(client, email, resetTokenHash);
    if (!challenge || !challenge.user_id) {
      throw new AuthError('Invalid or expired password reset token', ErrorCodes.AUTH_UNAUTHORIZED);
    }

    await repo.completePasswordResetInTx(client, {
      challengeId: challenge.id,
      userId: challenge.user_id,
      passwordHash: newPasswordHash,
    });

    await repo.insertAuditLog(client, {
      actorUserId: challenge.user_id,
      actorRole: null,
      action: 'PASSWORD_RESET_COMPLETED',
      resourceType: 'user',
      resourceId: challenge.user_id,
      ipHash: hashIp(meta.ip),
      requestId: meta.requestId ?? null,
    });
  });

  return { reset: true };
}

export async function requestPasswordResetOtp(
  input: { email: string },
  meta: RequestMeta,
): Promise<{ sent: true; message: string }> {
  return requestEmailOtp({ email: input.email, purpose: 'password_reset' }, meta);
}

export async function verifyPasswordResetOtp(
  input: { email: string; otp: string },
  meta: RequestMeta,
): Promise<{ verified: true; resetToken: string }> {
  const result = await verifyEmailOtp(
    { email: input.email, purpose: 'password_reset', code: input.otp },
    meta,
  );
  if (!('resetToken' in result) || !result.resetToken) {
    throw new AuthError('Invalid or expired OTP', ErrorCodes.AUTH_UNAUTHORIZED);
  }
  return { verified: true, resetToken: result.resetToken };
}

export async function completePasswordReset(
  input: { email: string; resetToken: string; password: string; confirmPassword: string },
  meta: RequestMeta,
): Promise<{ reset: true }> {
  return resetPassword(
    {
      email: input.email,
      resetToken: input.resetToken,
      newPassword: input.password,
    },
    meta,
  );
}
