import { closePool, withTransaction } from '../../backend/src/config/database.js';
import { env } from '../../backend/src/config/env.js';
import { hashPassword } from '../../backend/src/shared/security/crypto.js';

async function main(): Promise<void> {
  if (env.NODE_ENV !== 'development') {
    throw new Error('database/seeds/dev-verify-talent.ts may only run when NODE_ENV=development');
  }

  const email = 'verified-talent-dev@example.com';
  const passwordHash = await hashPassword('DevTalentPass123!');

  await withTransaction(async (client) => {
    const existingUser = await client.query<{ id: string }>(
      'SELECT id FROM users WHERE primary_email = $1 LIMIT 1',
      [email],
    );

    let userId = existingUser.rows[0]?.id;
    if (!userId) {
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO users (primary_email, email_verified_at, password_hash, name, account_status)
         VALUES ($1, now(), $2, 'Dev Verified Celebrity', 'active')
         RETURNING id`,
        [email, passwordHash],
      );
      userId = inserted.rows[0]!.id;

      await client.query(
        `INSERT INTO user_roles (user_id, role_id, granted_by_user_id)
         SELECT $1, id, $1 FROM roles WHERE code = 'talent'`,
        [userId],
      );
    }

    const acctRes = await client.query<{ id: string }>(
      `INSERT INTO talent_accounts (user_id, legal_name, verification_status, verified_at)
       VALUES ($1, 'Dev Verified Celebrity Legal', 'verified', now())
       ON CONFLICT (user_id) DO UPDATE
       SET verification_status = 'verified', verified_at = COALESCE(talent_accounts.verified_at, now())
       RETURNING id`,
      [userId],
    );
    const talentAccountId = acctRes.rows[0]!.id;

    await client.query(
      `INSERT INTO talent_profiles (
         talent_account_id, slug, display_name, headline, bio, is_primary, is_discoverable
       ) VALUES (
         $1, 'dev-verified-star', 'Dev Verified Star', 'Film & Stage Artist',
         'Development-seeded verified talent profile for discovery testing.', true, true
       )
       ON CONFLICT (slug) DO UPDATE SET is_discoverable = true`,
      [talentAccountId],
    );
  });

  console.log('Seeded verified dev talent: verified-talent-dev@example.com (slug: dev-verified-star)');
}

main()
  .catch((err: unknown) => {
    console.error('Dev seed failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
