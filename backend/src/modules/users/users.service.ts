import { pool } from '../../config/database.js';
import { NotFoundError } from '../../shared/errors/index.js';

export interface UserMeProfile {
  id: string;
  email: string | null;
  name: string | null;
  accountStatus: string;
  emailVerifiedAt: Date | null;
  roles: string[];
  createdAt: Date;
}

export async function getUserProfile(userId: string): Promise<UserMeProfile> {
  const res = await pool.query<{
    id: string;
    primary_email: string | null;
    name: string | null;
    account_status: string;
    email_verified_at: Date | null;
    created_at: Date;
    roles: string[];
  }>(
    `SELECT u.id,
            u.primary_email,
            u.name,
            u.account_status,
            u.email_verified_at,
            u.created_at,
            COALESCE(array_agg(r.code ORDER BY r.code) FILTER (WHERE r.code IS NOT NULL), '{}') AS roles
     FROM users u
     LEFT JOIN user_roles ur ON ur.user_id = u.id
     LEFT JOIN roles r ON r.id = ur.role_id
     WHERE u.id = $1
     GROUP BY u.id`,
    [userId],
  );

  const row = res.rows[0];
  if (!row) {
    throw new NotFoundError('User account not found');
  }

  return {
    id: row.id,
    email: row.primary_email,
    name: row.name,
    accountStatus: row.account_status,
    emailVerifiedAt: row.email_verified_at,
    roles: row.roles,
    createdAt: row.created_at,
  };
}

export async function updateUserName(userId: string, name: string): Promise<UserMeProfile> {
  const res = await pool.query(
    `UPDATE users SET name = $2 WHERE id = $1`,
    [userId, name],
  );
  if ((res.rowCount ?? 0) === 0) {
    throw new NotFoundError('User account not found');
  }
  return getUserProfile(userId);
}
