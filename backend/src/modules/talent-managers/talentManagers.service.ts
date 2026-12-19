import { z } from 'zod';
import { pool, withTransaction } from '../../config/database.js';
import {
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../../shared/errors/index.js';
import { hashPassword } from '../../shared/security/crypto.js';

export const MANAGER_ASSIGNABLE_PERMISSIONS = new Set([
  'talent_profile:update_permitted',
  'talent_offering:manage',
  'talent_availability:manage',
  'quote:respond_and_negotiate',
  'booking:read_own_scoped',
  'booking:accept_reject',
  'booking:communicate',
  'booking:upload_deliverable',
  'booking:change_order_propose',
  'dispute:open_and_submit_evidence',
]);

export const PROHIBITED_MANAGER_PERMISSIONS = new Set([
  'payout:bank_manage',
  'payout:view_own',
  'talent_manager:authorize',
  'talent_account:transfer_ownership',
  'admin:create',
  'admin:read',
  'config:write',
  'talent:verify',
  'dispute:resolve',
  'refund:execute',
  'payout:authorize',
  'ledger:read',
  'audit:read',
]);

function validateManagerPermissionsBeforeDb(permissions: string[]): void {
  const prohibited = permissions.filter(
    (code) => PROHIBITED_MANAGER_PERMISSIONS.has(code) || code.startsWith('admin:'),
  );
  if (prohibited.length > 0) {
    throw new ForbiddenError(
      `Managers cannot be granted prohibited permissions: ${prohibited.join(', ')}`,
    );
  }

  const unknownOrNonDelegable = permissions.filter(
    (code) => !MANAGER_ASSIGNABLE_PERMISSIONS.has(code),
  );
  if (unknownOrNonDelegable.length > 0) {
    throw new ValidationError('Invalid or non-delegable manager permission(s)', [
      {
        field: 'permissions',
        issue: `Unsupported manager permission(s): ${unknownOrNonDelegable.join(', ')}`,
      },
    ]);
  }
}

export async function authorizeTalentManager(
  ownerUserId: string,
  input: {
    name?: string;
    email: string;
    password?: string;
    talentProfileId?: string;
    permissions: string[];
  },
) {
  const uniquePerms = [...new Set(input.permissions)];
  // Service-layer lockout BEFORE hitting the DB (DB trigger trg_manager_permissions_guard remains as fallback)
  validateManagerPermissionsBeforeDb(uniquePerms);

  const normalizedEmail = input.email.toLowerCase();
  const newUserPasswordHash = input.password ? await hashPassword(input.password) : null;

  return withTransaction(async (client) => {
    const acctRes = await client.query<{ id: string }>(
      `SELECT id FROM talent_accounts WHERE user_id = $1 FOR UPDATE`,
      [ownerUserId],
    );
    const talentAccount = acctRes.rows[0];
    if (!talentAccount) {
      throw new ForbiddenError('Only a talent account owner can authorize talent managers');
    }

    if (input.talentProfileId) {
      const profileRes = await client.query<{ id: string }>(
        `SELECT id FROM talent_profiles
         WHERE id = $1 AND talent_account_id = $2 AND deleted_at IS NULL`,
        [input.talentProfileId, talentAccount.id],
      );
      if (profileRes.rows.length === 0) {
        throw new NotFoundError('Target talent profile does not belong to your talent account');
      }
    }

    const mgrUserRes = await client.query<{ id: string; account_status: string; name: string | null }>(
      `SELECT id, account_status, name FROM users WHERE primary_email = $1 LIMIT 1`,
      [normalizedEmail],
    );
    let mgrUser = mgrUserRes.rows[0];
    let createdNewUser = false;

    if (!mgrUser) {
      if (!newUserPasswordHash) {
        throw new ValidationError(
          `No account exists for ${normalizedEmail}. Provide a temporary password to create the manager account.`,
          [{ field: 'password', issue: 'Required when creating a new manager user' }],
        );
      }

      const createdUserRes = await client.query<{
        id: string;
        account_status: string;
        name: string | null;
      }>(
        `INSERT INTO users (primary_email, email_verified_at, password_hash, name, account_status)
         VALUES ($1, now(), $2, $3, 'active')
         RETURNING id, account_status, name`,
        [normalizedEmail, newUserPasswordHash, input.name?.trim() || null],
      );
      mgrUser = createdUserRes.rows[0]!;
      createdNewUser = true;

      await client.query(
        `INSERT INTO user_identities (user_id, provider, provider_subject, verified_at)
         VALUES ($1, 'email_password', $2, now())`,
        [mgrUser.id, normalizedEmail],
      );
    } else if (input.name?.trim() && !mgrUser.name) {
      await client.query(`UPDATE users SET name = $1 WHERE id = $2`, [
        input.name.trim(),
        mgrUser.id,
      ]);
      mgrUser = { ...mgrUser, name: input.name.trim() };
    }

    if (mgrUser.id === ownerUserId) {
      throw new ValidationError('Talent account owner cannot be added as their own manager');
    }

    const permRows = await client.query<{ id: string; code: string }>(
      `SELECT id, code FROM permissions WHERE code = ANY($1::text[])`,
      [uniquePerms],
    );
    if (permRows.rows.length !== uniquePerms.length) {
      throw new ValidationError('One or more permissions were not found in permission catalog');
    }

    const mgrRole = await client.query<{ id: string }>(
      "SELECT id FROM roles WHERE code = 'talent_manager' LIMIT 1",
    );
    if (mgrRole.rows[0]) {
      await client.query(
        `INSERT INTO user_roles (user_id, role_id, granted_by_user_id)
         VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
        [mgrUser.id, mgrRole.rows[0].id, ownerUserId],
      );
    }

    const tmRes = await client.query<{ id: string; status: string; created_at: Date }>(
      `INSERT INTO talent_managers (
         talent_account_id, talent_profile_id, manager_user_id, status, authorized_by_user_id
       ) VALUES ($1, $2, $3, 'active', $4)
       ON CONFLICT (talent_account_id, manager_user_id) DO UPDATE
       SET talent_profile_id = EXCLUDED.talent_profile_id,
           status = 'active',
           authorized_by_user_id = EXCLUDED.authorized_by_user_id,
           revoked_at = NULL
       RETURNING id, status, created_at`,
      [talentAccount.id, input.talentProfileId ?? null, mgrUser.id, ownerUserId],
    );
    const managerRecord = tmRes.rows[0]!;

    await client.query(
      `DELETE FROM manager_permissions WHERE talent_manager_id = $1`,
      [managerRecord.id],
    );

    for (const perm of permRows.rows) {
      await client.query(
        `INSERT INTO manager_permissions (talent_manager_id, permission_id)
         VALUES ($1, $2)`,
        [managerRecord.id, perm.id],
      );
    }

    await client.query(
      `INSERT INTO audit_logs (
         actor_user_id, actor_role, action, resource_type, resource_id, after_state_json
       ) VALUES ($1, 'talent', 'TALENT_MANAGER_AUTHORIZED', 'talent_manager', $2, $3::jsonb)`,
      [
        ownerUserId,
        managerRecord.id,
        JSON.stringify({ managerEmail: normalizedEmail, permissions: uniquePerms }),
      ],
    );

    return {
      id: managerRecord.id,
      talentAccountId: talentAccount.id,
      talentProfileId: input.talentProfileId ?? null,
      managerUserId: mgrUser.id,
      managerName: mgrUser.name,
      managerEmail: normalizedEmail,
      createdNewUser,
      status: managerRecord.status,
      permissions: uniquePerms,
      createdAt: managerRecord.created_at,
    };
  });
}

export async function listTalentManagers(ownerUserId: string) {
  const res = await pool.query<{
    id: string;
    talent_account_id: string;
    talent_profile_id: string | null;
    manager_user_id: string;
    manager_name: string | null;
    manager_email: string | null;
    status: string;
    created_at: Date;
    permissions: string[];
  }>(
    `SELECT tm.id,
            tm.talent_account_id,
            tm.talent_profile_id,
            tm.manager_user_id,
            u.name AS manager_name,
            u.primary_email AS manager_email,
            tm.status,
            tm.created_at,
            COALESCE(array_agg(p.code ORDER BY p.code) FILTER (WHERE p.code IS NOT NULL), '{}') AS permissions
     FROM talent_managers tm
     JOIN talent_accounts ta ON ta.id = tm.talent_account_id
     JOIN users u ON u.id = tm.manager_user_id
     LEFT JOIN manager_permissions mp ON mp.talent_manager_id = tm.id
     LEFT JOIN permissions p ON p.id = mp.permission_id
     WHERE ta.user_id = $1
     GROUP BY tm.id, u.name, u.primary_email
     ORDER BY tm.created_at DESC`,
    [ownerUserId],
  );

  return res.rows.map((row) => ({
    id: row.id,
    talentAccountId: row.talent_account_id,
    talentProfileId: row.talent_profile_id,
    managerUserId: row.manager_user_id,
    managerName: row.manager_name,
    managerEmail: row.manager_email,
    status: row.status,
    permissions: row.permissions,
    createdAt: row.created_at,
  }));
}

export async function revokeTalentManager(ownerUserId: string, managerId: string) {
  if (!z.string().uuid().safeParse(managerId).success) {
    throw new ValidationError('Invalid managerId format', [
      { field: 'managerId', issue: 'Must be a valid UUID' },
    ]);
  }

  return withTransaction(async (client) => {
    const res = await client.query<{ id: string }>(
      `UPDATE talent_managers tm
       SET status = 'revoked', revoked_at = now()
       FROM talent_accounts ta
       WHERE tm.id = $1
         AND tm.talent_account_id = ta.id
         AND ta.user_id = $2
         AND tm.status <> 'revoked'
       RETURNING tm.id`,
      [managerId, ownerUserId],
    );

    if (res.rows.length === 0) {
      throw new NotFoundError('Active talent manager assignment not found');
    }

    await client.query(
      `INSERT INTO audit_logs (
         actor_user_id, actor_role, action, resource_type, resource_id
       ) VALUES ($1, 'talent', 'TALENT_MANAGER_REVOKED', 'talent_manager', $2)`,
      [ownerUserId, managerId],
    );

    return { revoked: true, id: managerId };
  });
}
