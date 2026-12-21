import { randomBytes } from 'node:crypto';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { pool, withTransaction } from '../../config/database.js';
import {
  ConflictError,
  ErrorCodes,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../../shared/errors/index.js';
import { resolvePublicAssetUrl } from '../media/media.service.js';

export interface TalentAccountRow {
  id: string;
  user_id: string;
  legal_name: string;
  verification_status: string;
  payout_account_status: string;
  verified_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export interface TalentProfileRow {
  id: string;
  talent_account_id: string;
  slug: string;
  display_name: string;
  bio: string | null;
  headline: string | null;
  is_primary: boolean;
  is_discoverable: boolean;
  profile_image_asset_id: string | null;
  cover_image_asset_id: string | null;
  social_links_json: Record<string, string>;
  created_at: Date;
  updated_at: Date;
  deleted_at: Date | null;
}

function assertUuid(id: string, field = 'id'): void {
  if (!z.string().uuid().safeParse(id).success) {
    throw new ValidationError(`Invalid ${field} format`, [
      { field, issue: 'Must be a valid UUID' },
    ]);
  }
}

function slugifyDisplayName(displayName: string): string {
  const base = displayName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const suffix = randomBytes(3).toString('hex');
  return `${base || 'talent'}-${suffix}`;
}

function mapTalentAccount(row: TalentAccountRow) {
  return {
    id: row.id,
    userId: row.user_id,
    legalName: row.legal_name,
    verificationStatus: row.verification_status,
    payoutAccountStatus: row.payout_account_status,
    verifiedAt: row.verified_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapTalentProfile(
  row: TalentProfileRow,
  urls?: { profileImageUrl: string | null; coverImageUrl: string | null },
) {
  return {
    id: row.id,
    talentAccountId: row.talent_account_id,
    slug: row.slug,
    displayName: row.display_name,
    bio: row.bio,
    headline: row.headline,
    isPrimary: row.is_primary,
    isDiscoverable: row.is_discoverable,
    profileImageAssetId: row.profile_image_asset_id ?? null,
    coverImageAssetId: row.cover_image_asset_id ?? null,
    profileImageUrl: urls?.profileImageUrl ?? null,
    coverImageUrl: urls?.coverImageUrl ?? null,
    socialLinks: row.social_links_json,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function assertActorCanManageTalentProfile(
  actorUserId: string,
  talentProfileId: string,
  requiredManagerPermission: string,
  runner: PoolClient | typeof pool = pool,
): Promise<{ profile: TalentProfileRow; isOwner: boolean }> {
  assertUuid(talentProfileId, 'talentProfileId');

  const profileRes = await runner.query<TalentProfileRow & { owner_user_id: string }>(
    `SELECT tp.*, ta.user_id AS owner_user_id
     FROM talent_profiles tp
     JOIN talent_accounts ta ON ta.id = tp.talent_account_id
     WHERE tp.id = $1 AND tp.deleted_at IS NULL`,
    [talentProfileId],
  );
  const row = profileRes.rows[0];
  if (!row) {
    throw new NotFoundError('Talent profile not found');
  }

  if (row.owner_user_id === actorUserId) {
    return { profile: row, isOwner: true };
  }

  const mgrRes = await runner.query<{ id: string }>(
    `SELECT tm.id
     FROM talent_managers tm
     JOIN manager_permissions mp ON mp.talent_manager_id = tm.id
     JOIN permissions p ON p.id = mp.permission_id
     WHERE tm.talent_account_id = $1
       AND tm.manager_user_id = $2
       AND tm.status = 'active'
       AND (tm.talent_profile_id IS NULL OR tm.talent_profile_id = $3)
       AND p.code = $4
     LIMIT 1`,
    [row.talent_account_id, actorUserId, talentProfileId, requiredManagerPermission],
  );

  if (mgrRes.rows.length === 0) {
    throw new ForbiddenError(
      `You are not authorized (${requiredManagerPermission}) for this talent profile`,
    );
  }

  return { profile: row, isOwner: false };
}

async function syncCategoriesAndLanguages(
  client: PoolClient,
  talentProfileId: string,
  categoryIds?: string[],
  languageIds?: string[],
): Promise<void> {
  if (categoryIds !== undefined) {
    await client.query(
      `DELETE FROM talent_profile_categories WHERE talent_profile_id = $1`,
      [talentProfileId],
    );
    for (const catId of categoryIds) {
      await client.query(
        `INSERT INTO talent_profile_categories (talent_profile_id, category_id)
         VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [talentProfileId, catId],
      );
    }
  }

  if (languageIds !== undefined) {
    await client.query(
      `DELETE FROM talent_profile_languages WHERE talent_profile_id = $1`,
      [talentProfileId],
    );
    for (const langId of languageIds) {
      await client.query(
        `INSERT INTO talent_profile_languages (talent_profile_id, language_id)
         VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [talentProfileId, langId],
      );
    }
  }
}

export async function initializeTalentAccount(userId: string, legalName: string) {
  return withTransaction(async (client) => {
    const existing = await client.query<TalentAccountRow>(
      `SELECT * FROM talent_accounts WHERE user_id = $1 FOR UPDATE`,
      [userId],
    );
    if (existing.rows.length > 0) {
      throw new ConflictError('Talent account already exists for this user', ErrorCodes.IDEMPOTENCY_CONFLICT);
    }

    const res = await client.query<TalentAccountRow>(
      `INSERT INTO talent_accounts (user_id, legal_name)
       VALUES ($1, $2)
       RETURNING *`,
      [userId, legalName],
    );

    const talentRole = await client.query<{ id: string }>(
      "SELECT id FROM roles WHERE code = 'talent' LIMIT 1",
    );
    if (talentRole.rows[0]) {
      await client.query(
        `INSERT INTO user_roles (user_id, role_id, granted_by_user_id)
         VALUES ($1, $2, $1) ON CONFLICT DO NOTHING`,
        [userId, talentRole.rows[0].id],
      );
    }

    return mapTalentAccount(res.rows[0]!);
  });
}

export async function getOwnTalentAccount(userId: string) {
  const res = await pool.query<TalentAccountRow>(
    `SELECT * FROM talent_accounts WHERE user_id = $1`,
    [userId],
  );
  const row = res.rows[0];
  if (!row) {
    throw new NotFoundError('Talent account not initialized for this user');
  }
  return mapTalentAccount(row);
}

export async function createTalentProfile(
  userId: string,
  input: {
    slug?: string;
    displayName: string;
    bio?: string;
    headline?: string;
    isPrimary: boolean;
    isDiscoverable: boolean;
    profileImageAssetId?: string | null;
    coverImageAssetId?: string | null;
    socialLinks: Record<string, string>;
    categoryIds?: string[];
    languageIds?: string[];
  },
) {
  const slug = input.slug ?? slugifyDisplayName(input.displayName);

  try {
    const result = await withTransaction(async (client) => {
      const acctRes = await client.query<TalentAccountRow>(
        `SELECT * FROM talent_accounts WHERE user_id = $1 FOR UPDATE`,
        [userId],
      );
      const account = acctRes.rows[0];
      if (!account) {
        throw new ForbiddenError('Initialize your talent account before creating a talent profile');
      }

      // Enforce single primary profile invariant: un-mark previous primary in the same transaction
      if (input.isPrimary) {
        await client.query(
          `UPDATE talent_profiles
           SET is_primary = false
           WHERE talent_account_id = $1 AND is_primary = true AND deleted_at IS NULL`,
          [account.id],
        );
      }

      const res = await client.query<TalentProfileRow>(
        `INSERT INTO talent_profiles (
           talent_account_id, slug, display_name, bio, headline,
           is_primary, is_discoverable, profile_image_asset_id, cover_image_asset_id,
           social_links_json
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)
         RETURNING *`,
        [
          account.id,
          slug,
          input.displayName,
          input.bio ?? null,
          input.headline ?? null,
          input.isPrimary,
          input.isDiscoverable,
          input.profileImageAssetId ?? null,
          input.coverImageAssetId ?? null,
          JSON.stringify(input.socialLinks),
        ],
      );
      const created = res.rows[0]!;

      await syncCategoriesAndLanguages(client, created.id, input.categoryIds, input.languageIds);

      return { created, verificationStatus: account.verification_status };
    });

    const [profileImageUrl, coverImageUrl] = await Promise.all([
      resolvePublicAssetUrl(result.created.profile_image_asset_id),
      resolvePublicAssetUrl(result.created.cover_image_asset_id),
    ]);

    return {
      ...mapTalentProfile(result.created, { profileImageUrl, coverImageUrl }),
      verificationStatus: result.verificationStatus,
    };
  } catch (err: unknown) {
    if (typeof err === 'object' && err !== null && 'code' in err) {
      if (err.code === '23505') {
        throw new ConflictError('A talent profile with that slug already exists', ErrorCodes.IDEMPOTENCY_CONFLICT);
      }
      if (err.code === '23503') {
        throw new ValidationError('Invalid categoryId, languageId, or mediaAssetId supplied');
      }
    }
    throw err;
  }
}

export async function listAccessibleTalentProfiles(userId: string) {
  const res = await pool.query<TalentProfileRow & { verification_status: string; access_role: string }>(
    `SELECT tp.*, ta.verification_status, 'owner' AS access_role
     FROM talent_profiles tp
     JOIN talent_accounts ta ON ta.id = tp.talent_account_id
     WHERE ta.user_id = $1 AND tp.deleted_at IS NULL
     UNION
     SELECT tp.*, ta.verification_status, 'manager' AS access_role
     FROM talent_profiles tp
     JOIN talent_accounts ta ON ta.id = tp.talent_account_id
     JOIN talent_managers tm ON tm.talent_account_id = ta.id
     WHERE tm.manager_user_id = $1
       AND tm.status = 'active'
       AND (tm.talent_profile_id IS NULL OR tm.talent_profile_id = tp.id)
       AND tp.deleted_at IS NULL
     ORDER BY is_primary DESC, created_at ASC`,
    [userId],
  );

  return Promise.all(
    res.rows.map(async (row) => {
      const [profileImageUrl, coverImageUrl] = await Promise.all([
        resolvePublicAssetUrl(row.profile_image_asset_id),
        resolvePublicAssetUrl(row.cover_image_asset_id),
      ]);
      return {
        ...mapTalentProfile(row, { profileImageUrl, coverImageUrl }),
        verificationStatus: row.verification_status,
        accessRole: row.access_role,
      };
    }),
  );
}

export async function updateTalentProfile(
  actorUserId: string,
  talentProfileId: string,
  input: {
    displayName?: string;
    bio?: string | null;
    headline?: string | null;
    isPrimary?: boolean;
    isDiscoverable?: boolean;
    profileImageAssetId?: string | null;
    coverImageAssetId?: string | null;
    socialLinks?: Record<string, string>;
    categoryIds?: string[];
    languageIds?: string[];
  },
) {
  try {
    const updatedRow = await withTransaction(async (client) => {
      const { profile, isOwner } = await assertActorCanManageTalentProfile(
        actorUserId,
        talentProfileId,
        'talent_profile:update_permitted',
        client,
      );

      if (!isOwner && (input.isPrimary !== undefined || input.isDiscoverable !== undefined)) {
        throw new ForbiddenError(
          'Only the talent account owner can change primary or discoverability flags',
        );
      }

      if (input.isPrimary === true) {
        await client.query(
          `UPDATE talent_profiles
           SET is_primary = false
           WHERE talent_account_id = $1 AND id <> $2 AND is_primary = true AND deleted_at IS NULL`,
          [profile.talent_account_id, talentProfileId],
        );
      }

      const updatedRes = await client.query<TalentProfileRow>(
        `UPDATE talent_profiles
         SET display_name = $2,
             bio = $3,
             headline = $4,
             is_primary = $5,
             is_discoverable = $6,
             profile_image_asset_id = $7,
             cover_image_asset_id = $8,
             social_links_json = $9::jsonb
         WHERE id = $1
         RETURNING *`,
        [
          talentProfileId,
          input.displayName ?? profile.display_name,
          input.bio !== undefined ? input.bio : profile.bio,
          input.headline !== undefined ? input.headline : profile.headline,
          input.isPrimary !== undefined ? input.isPrimary : profile.is_primary,
          input.isDiscoverable !== undefined ? input.isDiscoverable : profile.is_discoverable,
          input.profileImageAssetId !== undefined
            ? input.profileImageAssetId
            : profile.profile_image_asset_id,
          input.coverImageAssetId !== undefined
            ? input.coverImageAssetId
            : profile.cover_image_asset_id,
          JSON.stringify(input.socialLinks ?? profile.social_links_json),
        ],
      );

      await syncCategoriesAndLanguages(
        client,
        talentProfileId,
        input.categoryIds,
        input.languageIds,
      );

      return updatedRes.rows[0]!;
    });

    const [profileImageUrl, coverImageUrl] = await Promise.all([
      resolvePublicAssetUrl(updatedRow.profile_image_asset_id),
      resolvePublicAssetUrl(updatedRow.cover_image_asset_id),
    ]);
    return mapTalentProfile(updatedRow, { profileImageUrl, coverImageUrl });
  } catch (err: unknown) {
    if (typeof err === 'object' && err !== null && 'code' in err && err.code === '23503') {
      throw new ValidationError('Invalid categoryId, languageId, or mediaAssetId supplied');
    }
    throw err;
  }
}

export async function submitTalentVerification(
  userId: string,
  input: { submittedPayload: Record<string, unknown>; documentAssetIds: string[] },
) {
  return withTransaction(async (client) => {
    const acctRes = await client.query<TalentAccountRow>(
      `SELECT * FROM talent_accounts WHERE user_id = $1 FOR UPDATE`,
      [userId],
    );
    const account = acctRes.rows[0];
    if (!account) {
      throw new ForbiddenError('Initialize your talent account before submitting verification');
    }
    if (account.verification_status === 'verified') {
      throw new ConflictError('Talent account is already verified');
    }

    const verRes = await client.query<{
      id: string;
      talent_account_id: string;
      status: string;
      submitted_at: Date;
    }>(
      `INSERT INTO talent_verifications (
         talent_account_id, status, submitted_payload_json, document_asset_ids
       ) VALUES ($1, 'submitted', $2::jsonb, $3::uuid[])
       RETURNING id, talent_account_id, status, submitted_at`,
      [account.id, JSON.stringify(input.submittedPayload), input.documentAssetIds],
    );

    await client.query(
      `UPDATE talent_accounts SET verification_status = 'pending_review' WHERE id = $1`,
      [account.id],
    );

    const row = verRes.rows[0]!;
    return {
      id: row.id,
      talentAccountId: row.talent_account_id,
      status: row.status,
      submittedAt: row.submitted_at,
    };
  });
}
