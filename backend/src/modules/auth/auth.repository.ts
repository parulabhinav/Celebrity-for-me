import type { PoolClient } from 'pg';
import { pool, type QueryRunner } from '../../config/database.js';

export interface UserAuthRow {
  id: string;
  primary_email: string | null;
  name: string | null;
  password_hash: string | null;
  account_status: string;
  failed_login_attempts: number;
  locked_until: Date | null;
  email_verified_at: Date | null;
  totp_secret_ciphertext: Buffer | null;
  totp_secret_iv: Buffer | null;
  totp_secret_auth_tag: Buffer | null;
  totp_enabled_at: Date | null;
}

export interface SessionRow {
  id: string;
  user_id: string;
  refresh_token_hash: string;
  token_family_id: string;
  device_name: string | null;
  user_agent: string | null;
  expires_at: Date;
  revoked_at: Date | null;
  revoke_reason: string | null;
  reuse_detected_at: Date | null;
  last_used_at: Date | null;
  created_at: Date;
}

export interface OtpChallengeRow {
  id: string;
  user_id: string | null;
  purpose: string;
  target_identity: string;
  code_hash: string;
  attempts: number;
  max_attempts: number;
  expires_at: Date;
  consumed_at: Date | null;
  reset_token_hash: string | null;
  reset_token_used_at: Date | null;
}

export async function findUserByEmail(
  email: string,
  runner: QueryRunner = pool,
): Promise<UserAuthRow | null> {
  const res = await runner.query<UserAuthRow>(
    `SELECT id, primary_email, name, password_hash, account_status,
            failed_login_attempts, locked_until, email_verified_at,
            totp_secret_ciphertext, totp_secret_iv, totp_secret_auth_tag, totp_enabled_at
     FROM users
     WHERE primary_email = $1
     LIMIT 1`,
    [email],
  );
  return res.rows[0] ?? null;
}

export async function findUserById(
  userId: string,
  runner: QueryRunner = pool,
): Promise<UserAuthRow | null> {
  const res = await runner.query<UserAuthRow>(
    `SELECT id, primary_email, name, password_hash, account_status,
            failed_login_attempts, locked_until, email_verified_at,
            totp_secret_ciphertext, totp_secret_iv, totp_secret_auth_tag, totp_enabled_at
     FROM users
     WHERE id = $1
     LIMIT 1`,
    [userId],
  );
  return res.rows[0] ?? null;
}

export async function getUserRoles(
  userId: string,
  runner: QueryRunner = pool,
): Promise<string[]> {
  const res = await runner.query<{ code: string }>(
    `SELECT r.code
     FROM user_roles ur
     JOIN roles r ON r.id = ur.role_id
     WHERE ur.user_id = $1
     ORDER BY r.code ASC`,
    [userId],
  );
  return res.rows.map((r) => r.code);
}

export async function createCustomerUser(
  client: PoolClient,
  input: { email: string; passwordHash: string; name?: string; verified?: boolean },
): Promise<{
  id: string;
  email: string;
  name: string | null;
  accountStatus: string;
  emailVerifiedAt: Date | null;
}> {
  const verified = input.verified === true;
  const userRes = await client.query<{
    id: string;
    primary_email: string;
    name: string | null;
    account_status: string;
    email_verified_at: Date | null;
  }>(
    `INSERT INTO users (primary_email, email_verified_at, password_hash, name, account_status)
     VALUES ($1, CASE WHEN $4 THEN now() ELSE NULL END, $2, $3, 'active')
     RETURNING id, primary_email, name, account_status, email_verified_at`,
    [input.email, input.passwordHash, input.name ?? null, verified],
  );
  const user = userRes.rows[0]!;

  await client.query(
    `INSERT INTO user_identities (user_id, provider, provider_subject, verified_at)
     VALUES ($1, 'email_password', $2, CASE WHEN $3 THEN now() ELSE NULL END)`,
    [user.id, input.email, verified],
  );

  const roleRes = await client.query<{ id: string }>(
    "SELECT id FROM roles WHERE code = 'customer' LIMIT 1",
  );
  const customerRole = roleRes.rows[0];
  if (!customerRole) {
    throw new Error("Role 'customer' not found in database");
  }

  await client.query(
    `INSERT INTO user_roles (user_id, role_id, granted_by_user_id)
     VALUES ($1, $2, $1)`,
    [user.id, customerRole.id],
  );

  return {
    id: user.id,
    email: user.primary_email,
    name: user.name,
    accountStatus: user.account_status,
    emailVerifiedAt: user.email_verified_at,
  };
}

export async function recordFailedLogin(
  userId: string,
  maxAttempts: number,
  lockMinutes: number,
  runner: QueryRunner = pool,
): Promise<void> {
  await runner.query(
    `UPDATE users
     SET failed_login_attempts = failed_login_attempts + 1,
         locked_until = CASE
             WHEN failed_login_attempts + 1 >= $2 THEN now() + make_interval(mins => $3)
             ELSE locked_until
         END
     WHERE id = $1`,
    [userId, maxAttempts, lockMinutes],
  );
}

export async function recordSuccessfulLogin(
  userId: string,
  runner: QueryRunner = pool,
): Promise<void> {
  await runner.query(
    `UPDATE users
     SET failed_login_attempts = 0,
         locked_until = NULL,
         last_login_at = now()
     WHERE id = $1`,
    [userId],
  );
}

export async function createSession(
  client: PoolClient,
  input: {
    userId: string;
    refreshTokenHash: string;
    tokenFamilyId: string;
    deviceName?: string;
    userAgent?: string;
    ipHash: string | null;
    expiresAt: Date;
  },
): Promise<{ id: string }> {
  const res = await client.query<{ id: string }>(
    `INSERT INTO sessions (
       user_id, refresh_token_hash, token_family_id,
       device_name, user_agent, ip_hash, expires_at, last_used_at
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, now())
     RETURNING id`,
    [
      input.userId,
      input.refreshTokenHash,
      input.tokenFamilyId,
      input.deviceName ?? null,
      input.userAgent ?? null,
      input.ipHash,
      input.expiresAt,
    ],
  );
  return res.rows[0]!;
}

export async function findSessionForUpdateByHash(
  client: PoolClient,
  refreshTokenHash: string,
): Promise<SessionRow | null> {
  const res = await client.query<SessionRow>(
    `SELECT id, user_id, refresh_token_hash, token_family_id, device_name, user_agent,
            expires_at, revoked_at, revoke_reason, reuse_detected_at, last_used_at, created_at
     FROM sessions
     WHERE refresh_token_hash = $1
     FOR UPDATE`,
    [refreshTokenHash],
  );
  return res.rows[0] ?? null;
}

export async function revokeSessionById(
  sessionId: string,
  reason: string,
  runner: QueryRunner = pool,
): Promise<boolean> {
  const res = await runner.query(
    `UPDATE sessions
     SET revoked_at = now(),
         revoke_reason = $2
     WHERE id = $1 AND revoked_at IS NULL`,
    [sessionId, reason],
  );
  return (res.rowCount ?? 0) > 0;
}

export async function revokeSessionForUser(
  sessionId: string,
  userId: string,
  reason: string,
  runner: QueryRunner = pool,
): Promise<boolean> {
  const res = await runner.query(
    `UPDATE sessions
     SET revoked_at = now(),
         revoke_reason = $3
     WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL`,
    [sessionId, userId, reason],
  );
  return (res.rowCount ?? 0) > 0;
}

export async function revokeAllUserSessions(
  userId: string,
  reason: string,
  runner: QueryRunner = pool,
): Promise<number> {
  const res = await runner.query(
    `UPDATE sessions
     SET revoked_at = now(),
         revoke_reason = $2
     WHERE user_id = $1 AND revoked_at IS NULL`,
    [userId, reason],
  );
  return res.rowCount ?? 0;
}

export async function markSessionReuseDetected(
  sessionId: string,
  runner: QueryRunner = pool,
): Promise<void> {
  await runner.query(
    `UPDATE sessions
     SET reuse_detected_at = COALESCE(reuse_detected_at, now())
     WHERE id = $1`,
    [sessionId],
  );
}

export async function listActiveSessions(
  userId: string,
  runner: QueryRunner = pool,
): Promise<Array<Omit<SessionRow, 'refresh_token_hash' | 'revoke_reason' | 'reuse_detected_at' | 'revoked_at'>>> {
  const res = await runner.query<
    Omit<SessionRow, 'refresh_token_hash' | 'revoke_reason' | 'reuse_detected_at' | 'revoked_at'>
  >(
    `SELECT id, user_id, token_family_id, device_name, user_agent,
            expires_at, last_used_at, created_at
     FROM sessions
     WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > now()
     ORDER BY created_at DESC`,
    [userId],
  );
  return res.rows;
}

export async function insertAuditLog(
  runner: QueryRunner,
  input: {
    actorUserId: string | null;
    actorRole: string | null;
    action: string;
    resourceType: string;
    resourceId: string;
    afterState?: Record<string, unknown>;
    ipHash?: string | null;
    requestId?: string | null;
  },
): Promise<void> {
  await runner.query(
    `INSERT INTO audit_logs (
       actor_user_id, actor_role, action, resource_type, resource_id,
       after_state_json, ip_hash, request_id
     ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8)`,
    [
      input.actorUserId,
      input.actorRole,
      input.action,
      input.resourceType,
      input.resourceId,
      input.afterState ? JSON.stringify(input.afterState) : null,
      input.ipHash ?? null,
      input.requestId ?? null,
    ],
  );
}

export async function consumePriorActiveOtps(
  client: PoolClient,
  targetIdentity: string,
  purpose: string,
): Promise<void> {
  await client.query(
    `UPDATE otp_challenges
     SET consumed_at = now()
     WHERE target_identity = $1 AND purpose = $2 AND consumed_at IS NULL`,
    [targetIdentity, purpose],
  );
}

export async function insertOtpChallenge(
  client: PoolClient,
  input: {
    userId: string | null;
    purpose: string;
    targetIdentity: string;
    codeHash: string;
    expiresAt: Date;
  },
): Promise<{ id: string }> {
  const res = await client.query<{ id: string }>(
    `INSERT INTO otp_challenges (user_id, purpose, target_identity, code_hash, expires_at)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id`,
    [input.userId, input.purpose, input.targetIdentity, input.codeHash, input.expiresAt],
  );
  return res.rows[0]!;
}

export async function findActiveOtpForUpdate(
  client: PoolClient,
  targetIdentity: string,
  purpose: string,
): Promise<OtpChallengeRow | null> {
  const res = await client.query<OtpChallengeRow>(
    `SELECT id, user_id, purpose, target_identity, code_hash, attempts, max_attempts,
            expires_at, consumed_at, reset_token_hash, reset_token_used_at
     FROM otp_challenges
     WHERE target_identity = $1
       AND purpose = $2
       AND consumed_at IS NULL
       AND expires_at > now()
     FOR UPDATE`,
    [targetIdentity, purpose],
  );
  return res.rows[0] ?? null;
}

export async function incrementOtpAttempt(
  client: PoolClient,
  otpId: string,
  exhausted: boolean,
): Promise<void> {
  await client.query(
    `UPDATE otp_challenges
     SET attempts = attempts + 1,
         consumed_at = CASE WHEN $2 THEN now() ELSE consumed_at END
     WHERE id = $1`,
    [otpId, exhausted],
  );
}

export async function markOtpConsumed(
  client: PoolClient,
  otpId: string,
  resetTokenHash: string | null = null,
): Promise<void> {
  await client.query(
    `UPDATE otp_challenges
     SET consumed_at = now(),
         reset_token_hash = COALESCE($2, reset_token_hash)
     WHERE id = $1`,
    [otpId, resetTokenHash],
  );
}

export async function markRegistrationOtpVerified(
  client: PoolClient,
  otpId: string,
  registrationTokenHash: string,
  expiresAt: Date,
): Promise<void> {
  await client.query(
    `UPDATE otp_challenges
     SET consumed_at = now(),
         reset_token_hash = $2,
         expires_at = GREATEST(expires_at, $3)
     WHERE id = $1`,
    [otpId, registrationTokenHash, expiresAt],
  );
}

export async function findVerifiedRegistrationChallengeForUpdate(
  client: PoolClient,
  email: string,
  registrationTokenHash: string,
): Promise<OtpChallengeRow | null> {
  const res = await client.query<OtpChallengeRow>(
    `SELECT id, user_id, purpose, target_identity, code_hash, attempts, max_attempts,
            expires_at, consumed_at, reset_token_hash, reset_token_used_at
     FROM otp_challenges
     WHERE target_identity = $1
       AND purpose = 'verify_email'
       AND user_id IS NULL
       AND reset_token_hash = $2
       AND reset_token_used_at IS NULL
       AND expires_at > now()
     FOR UPDATE`,
    [email, registrationTokenHash],
  );
  return res.rows[0] ?? null;
}

export async function markRegistrationTokenUsed(
  client: PoolClient,
  challengeId: string,
): Promise<void> {
  await client.query(
    `UPDATE otp_challenges
     SET reset_token_used_at = now()
     WHERE id = $1`,
    [challengeId],
  );
}

export async function findResetChallengeForUpdate(
  client: PoolClient,
  email: string,
  resetTokenHash: string,
): Promise<OtpChallengeRow | null> {
  const res = await client.query<OtpChallengeRow>(
    `SELECT id, user_id, purpose, target_identity, code_hash, attempts, max_attempts,
            expires_at, consumed_at, reset_token_hash, reset_token_used_at
     FROM otp_challenges
     WHERE target_identity = $1
       AND purpose = 'password_reset'
       AND reset_token_hash = $2
       AND reset_token_used_at IS NULL
       AND expires_at > now()
     FOR UPDATE`,
    [email, resetTokenHash],
  );
  return res.rows[0] ?? null;
}

export async function completePasswordResetInTx(
  client: PoolClient,
  input: { challengeId: string; userId: string; passwordHash: string },
): Promise<void> {
  await client.query(
    `UPDATE otp_challenges
     SET reset_token_used_at = now()
     WHERE id = $1`,
    [input.challengeId],
  );

  await client.query(
    `UPDATE users
     SET password_hash = $2,
         failed_login_attempts = 0,
         locked_until = NULL
     WHERE id = $1`,
    [input.userId, input.passwordHash],
  );

  await client.query(
    `UPDATE sessions
     SET revoked_at = now(),
         revoke_reason = 'password_reset'
     WHERE user_id = $1 AND revoked_at IS NULL`,
    [input.userId],
  );
}
