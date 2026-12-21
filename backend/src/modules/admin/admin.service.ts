import { z } from 'zod';
import { pool, withTransaction } from '../../config/database.js';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../../shared/errors/index.js';
import { clearConfigCache } from '../platform-config/config_schema.js';

export async function listAuditLogs(input: { page: number; limit: number }) {
  const offset = (input.page - 1) * input.limit;

  const [countRes, itemsRes] = await Promise.all([
    pool.query<{ total: string }>('SELECT COUNT(*)::text AS total FROM audit_logs'),
    pool.query<{
      id: string;
      actor_user_id: string | null;
      actor_role: string | null;
      action: string;
      resource_type: string;
      resource_id: string;
      created_at: Date;
    }>(
      `SELECT id, actor_user_id, actor_role, action, resource_type, resource_id, created_at
       FROM audit_logs
       ORDER BY created_at DESC
       LIMIT $1 OFFSET $2`,
      [input.limit, offset],
    ),
  ]);

  return {
    items: itemsRes.rows.map((row) => ({
      id: row.id,
      actorUserId: row.actor_user_id,
      actorRole: row.actor_role,
      action: row.action,
      resourceType: row.resource_type,
      resourceId: row.resource_id,
      createdAt: row.created_at,
    })),
    totalItems: Number(countRes.rows[0]?.total ?? '0'),
  };
}

export async function listUserAccounts(input: { page: number; limit: number }) {
  const offset = (input.page - 1) * input.limit;

  const [countRes, itemsRes] = await Promise.all([
    pool.query<{ total: string }>('SELECT COUNT(*)::text AS total FROM users'),
    pool.query<{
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
       GROUP BY u.id
       ORDER BY u.created_at DESC
       LIMIT $1 OFFSET $2`,
      [input.limit, offset],
    ),
  ]);

  return {
    items: itemsRes.rows.map((row) => ({
      id: row.id,
      email: row.primary_email,
      name: row.name,
      accountStatus: row.account_status,
      emailVerifiedAt: row.email_verified_at,
      roles: row.roles,
      createdAt: row.created_at,
    })),
    totalItems: Number(countRes.rows[0]?.total ?? '0'),
  };
}

export async function listTalentVerifications(input: {
  page: number;
  limit: number;
  status?: string;
}) {
  const offset = (input.page - 1) * input.limit;
  const params: unknown[] = [];
  const where = input.status ? `WHERE tv.status = $1` : '';
  if (input.status) params.push(input.status);

  const countRes = await pool.query<{ total: string }>(
    `SELECT COUNT(*)::text AS total FROM talent_verifications tv ${where}`,
    params,
  );

  const listParams = [...params, input.limit, offset];
  const rowsRes = await pool.query<{
    id: string;
    talent_account_id: string;
    legal_name: string;
    user_email: string | null;
    status: string;
    submitted_payload_json: Record<string, unknown>;
    document_asset_ids: string[];
    review_notes: string | null;
    rejection_reason: string | null;
    submitted_at: Date;
    reviewed_at: Date | null;
  }>(
    `SELECT tv.id, tv.talent_account_id, ta.legal_name, u.primary_email AS user_email,
            tv.status, tv.submitted_payload_json, tv.document_asset_ids,
            tv.review_notes, tv.rejection_reason, tv.submitted_at, tv.reviewed_at
     FROM talent_verifications tv
     JOIN talent_accounts ta ON ta.id = tv.talent_account_id
     JOIN users u ON u.id = ta.user_id
     ${where}
     ORDER BY tv.submitted_at DESC
     LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
    listParams,
  );

  return {
    items: rowsRes.rows.map((r) => ({
      id: r.id,
      talentAccountId: r.talent_account_id,
      legalName: r.legal_name,
      userEmail: r.user_email,
      status: r.status,
      submittedPayload: r.submitted_payload_json,
      documentAssetIds: r.document_asset_ids,
      reviewNotes: r.review_notes,
      rejectionReason: r.rejection_reason,
      submittedAt: r.submitted_at,
      reviewedAt: r.reviewed_at,
    })),
    totalItems: Number(countRes.rows[0]?.total ?? '0'),
  };
}

export async function decideTalentVerification(
  adminUserId: string,
  verificationId: string,
  input: { decision: 'approve' | 'reject'; notes?: string; rejectionReason?: string },
) {
  if (!z.string().uuid().safeParse(verificationId).success) {
    throw new ValidationError('Invalid verificationId format', [
      { field: 'id', issue: 'Must be a valid UUID' },
    ]);
  }

  return withTransaction(async (client) => {
    const adminAcct = await client.query<{ id: string }>(
      `SELECT id FROM admin_accounts WHERE user_id = $1 AND is_active = true LIMIT 1`,
      [adminUserId],
    );
    const admin = adminAcct.rows[0];
    if (!admin) {
      throw new ForbiddenError('Active admin account required to review verifications');
    }

    const verRes = await client.query<{
      id: string;
      talent_account_id: string;
      status: string;
    }>(`SELECT id, talent_account_id, status FROM talent_verifications WHERE id = $1 FOR UPDATE`, [
      verificationId,
    ]);
    const ver = verRes.rows[0];
    if (!ver) {
      throw new NotFoundError('Talent verification submission not found');
    }
    if (!['submitted', 'under_review'].includes(ver.status)) {
      throw new ConflictError(`Verification already decided (status: ${ver.status})`);
    }

    const nextVerStatus = input.decision === 'approve' ? 'approved' : 'rejected';
    const nextAcctStatus = input.decision === 'approve' ? 'verified' : 'rejected';

    await client.query(
      `UPDATE talent_verifications
       SET status = $2,
           reviewed_by_admin_id = $3,
           review_notes = $4,
           rejection_reason = $5,
           reviewed_at = now()
       WHERE id = $1`,
      [
        ver.id,
        nextVerStatus,
        admin.id,
        input.notes ?? null,
        input.decision === 'reject' ? (input.rejectionReason ?? input.notes ?? 'Rejected') : null,
      ],
    );

    await client.query(
      `UPDATE talent_accounts
       SET verification_status = $2,
           verified_at = CASE WHEN $2 = 'verified' THEN now() ELSE verified_at END
       WHERE id = $1`,
      [ver.talent_account_id, nextAcctStatus],
    );

    await client.query(
      `INSERT INTO audit_logs (
         actor_user_id, actor_role, action, resource_type, resource_id, after_state_json
       ) VALUES ($1, 'admin', 'TALENT_VERIFICATION_DECIDED', 'talent_verification', $2, $3::jsonb)`,
      [
        adminUserId,
        ver.id,
        JSON.stringify({ decision: input.decision, talentAccountId: ver.talent_account_id }),
      ],
    );

    return {
      id: ver.id,
      talentAccountId: ver.talent_account_id,
      status: nextVerStatus,
      accountVerificationStatus: nextAcctStatus,
    };
  });
}

export async function updatePlatformConfig(
  adminUserId: string,
  key: string,
  value: unknown,
) {
  if (key === 'talent_response_ttl_hours') {
    const parsed = z.number().int().min(1).max(168).safeParse(value);
    if (!parsed.success) {
      throw new ValidationError('talent_response_ttl_hours must be an integer between 1 and 168');
    }
  } else if (key === 'talent_response_deadline_hours') {
    const parsed = z.number().int().min(24).max(48).safeParse(value);
    if (!parsed.success) {
      throw new ValidationError('talent_response_deadline_hours must be an integer between 24 and 48');
    }
  } else if (key === 'default_currency') {
    const parsed = z.string().length(3).safeParse(value);
    if (!parsed.success) {
      throw new ValidationError('default_currency must be a 3-letter currency code string');
    }
  }

  // Single-statement UPDATE setting updated_by_user_id so trg_system_configurations_log_change
  // records changed_by_user_id accurately (IMPLEMENTATION_ROADMAP Phase 3 Check B).
  const res = await pool.query<{
    key: string;
    value_json: unknown;
    updated_by_user_id: string | null;
    updated_at: Date;
  }>(
    `UPDATE system_configurations
     SET value_json = $1::jsonb,
         updated_by_user_id = $2
     WHERE key = $3
     RETURNING key, value_json, updated_by_user_id, updated_at`,
    [JSON.stringify(value), adminUserId, key],
  );

  const row = res.rows[0];
  if (!row) {
    throw new NotFoundError(`Configuration key '${key}' not found`);
  }

  clearConfigCache();

  return {
    key: row.key,
    value: row.value_json,
    updatedByUserId: row.updated_by_user_id,
    updatedAt: row.updated_at,
  };
}
