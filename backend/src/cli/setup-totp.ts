import { createInterface } from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { z } from 'zod';
import { closePool, withTransaction } from '../config/database.js';
import { env } from '../config/env.js';
import { encryptAes256Gcm } from '../shared/security/crypto.js';
import { buildOtpAuthUri, generateTotpSecretBase32 } from '../shared/security/totp.js';

function parseEmailArg(argv: string[]): string | undefined {
  for (const arg of argv) {
    if (arg.startsWith('--email=')) {
      return arg.slice('--email='.length).trim();
    }
  }
  return undefined;
}

async function resolveEmail(): Promise<string> {
  const fromArg = parseEmailArg(process.argv.slice(2));
  if (fromArg) {
    return fromArg;
  }

  const rl = createInterface({ input, output });
  try {
    const answer = await rl.question('Admin email: ');
    return answer.trim();
  } finally {
    rl.close();
  }
}

async function main(): Promise<void> {
  if (!env.ENCRYPTION_KEY_32_BYTES) {
    throw new Error(
      'ENCRYPTION_KEY_32_BYTES (64-char hex) must be set in environment to encrypt the TOTP secret.',
    );
  }

  const rawEmail = await resolveEmail();
  const email = z.string().email('Valid admin email is required').parse(rawEmail).toLowerCase();

  const secretBase32 = generateTotpSecretBase32();
  const encrypted = encryptAes256Gcm(secretBase32);

  await withTransaction(async (client) => {
    const adminRes = await client.query<{ user_id: string }>(
      `SELECT u.id AS user_id
       FROM users u
       JOIN admin_accounts aa ON aa.user_id = u.id
       WHERE u.primary_email = $1 AND aa.is_active = true
       FOR UPDATE`,
      [email],
    );

    const row = adminRes.rows[0];
    if (!row) {
      throw new Error(`No active admin account found for email: ${email}`);
    }

    await client.query(
      `UPDATE users
       SET totp_secret_ciphertext = $1,
           totp_secret_iv = $2,
           totp_secret_auth_tag = $3,
           totp_enabled_at = now()
       WHERE id = $4`,
      [encrypted.ciphertext, encrypted.iv, encrypted.authTag, row.user_id],
    );

    await client.query(
      `INSERT INTO audit_logs (actor_user_id, actor_role, action, resource_type, resource_id)
       VALUES ($1, 'super_admin', 'ADMIN_TOTP_CONFIGURED', 'user', $2)`,
      [row.user_id, row.user_id],
    );
  });

  const otpAuthUri = buildOtpAuthUri({ email, secretBase32 });
  console.log(`TOTP configured for ${email}.`);
  console.log(`QR Code URI: ${otpAuthUri}`);
}

main()
  .catch((err: unknown) => {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`TOTP setup failed: ${message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
