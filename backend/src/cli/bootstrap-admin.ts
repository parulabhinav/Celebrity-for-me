import argon2 from 'argon2';
import { z } from 'zod';
import { closePool, withTransaction } from '../config/database.js';
import { env } from '../config/env.js';

const cliArgsSchema = z.object({
  email: z.string().email('Valid --email=<email> is required'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
});

function parseCliArgs(argv: string[]): { email?: string; password?: string } {
  const result: { email?: string; password?: string } = {};
  for (const arg of argv) {
    if (arg.startsWith('--email=')) {
      result.email = arg.slice('--email='.length).trim();
    } else if (arg.startsWith('--password=')) {
      result.password = arg.slice('--password='.length);
    }
  }
  return result;
}

async function main(): Promise<void> {
  if (!env.ADMIN_BOOTSTRAP_SECRET || env.ADMIN_BOOTSTRAP_SECRET.trim().length === 0) {
    console.error('ERROR: ADMIN_BOOTSTRAP_SECRET must be set and non-empty to bootstrap an admin.');
    process.exit(1);
  }

  const parsed = cliArgsSchema.safeParse(parseCliArgs(process.argv.slice(2)));
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => i.message).join('; ');
    console.error(`ERROR: Invalid arguments: ${details}`);
    console.error('Usage: npm run cli:bootstrap-admin -- --email=<email> --password=<pw>');
    process.exit(1);
  }

  const { email, password } = parsed.data;
  const normalizedEmail = email.toLowerCase();

  // TODO (Phase 4): TOTP secret generation & enrollment will be handled by a dedicated
  // `npm run cli:setup-totp -- --email=<email>` command in the auth module.
  const passwordHash = await argon2.hash(password, {
    type: argon2.argon2id,
  });

  await withTransaction(async (client) => {
    const existingAdmins = await client.query<{ id: string }>(
      'SELECT id FROM admin_accounts LIMIT 1 FOR UPDATE',
    );
    if (existingAdmins.rows.length > 0) {
      throw new Error('Refusing bootstrap: an admin_accounts record already exists.');
    }

    const roleResult = await client.query<{ id: string }>(
      "SELECT id FROM roles WHERE code = 'super_admin' LIMIT 1",
    );
    const superAdminRole = roleResult.rows[0];
    if (!superAdminRole) {
      throw new Error("Required role 'super_admin' was not found. Run database migrations first.");
    }

    const userResult = await client.query<{ id: string }>(
      `INSERT INTO users (primary_email, email_verified_at, password_hash, account_status)
       VALUES ($1, now(), $2, 'active')
       RETURNING id`,
      [normalizedEmail, passwordHash],
    );
    const userId = userResult.rows[0]?.id;
    if (!userId) {
      throw new Error('Failed to create bootstrap user record.');
    }

    await client.query(
      `INSERT INTO user_identities (user_id, provider, provider_subject, verified_at)
       VALUES ($1, 'email_password', $2, now())`,
      [userId, normalizedEmail],
    );

    await client.query(
      `INSERT INTO user_roles (user_id, role_id, granted_by_user_id)
       VALUES ($1, $2, $1)`,
      [userId, superAdminRole.id],
    );

    const adminResult = await client.query<{ id: string }>(
      `INSERT INTO admin_accounts (user_id, display_name, is_active)
       VALUES ($1, $2, true)
       RETURNING id`,
      [userId, 'Initial Super Admin'],
    );
    const adminId = adminResult.rows[0]?.id;

    await client.query(
      `INSERT INTO audit_logs (actor_user_id, actor_role, action, resource_type, resource_id, after_state_json)
       VALUES ($1, 'super_admin', 'ADMIN_BOOTSTRAPPED', 'admin_account', $2, $3::jsonb)`,
      [userId, adminId ?? userId, JSON.stringify({ email: normalizedEmail })],
    );
  });

  console.log(
    `Admin created: ${normalizedEmail}. Log in via POST /api/v1/auth/login with email and password.`,
  );
}

main()
  .catch((err: unknown) => {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`Bootstrap failed: ${message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
