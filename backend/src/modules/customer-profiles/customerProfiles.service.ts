import { z } from 'zod';
import { pool, withTransaction } from '../../config/database.js';
import { ForbiddenError, NotFoundError, ValidationError } from '../../shared/errors/index.js';

export interface CustomerProfileRow {
  id: string;
  user_id: string;
  profile_type: string;
  display_name: string;
  organization_name: string | null;
  tax_identifier: string | null;
  billing_address_json: Record<string, unknown> | null;
  is_default: boolean;
  created_at: Date;
  updated_at: Date;
  deleted_at: Date | null;
}

function mapProfile(row: CustomerProfileRow) {
  return {
    id: row.id,
    userId: row.user_id,
    profileType: row.profile_type,
    displayName: row.display_name,
    organizationName: row.organization_name,
    taxIdentifier: row.tax_identifier,
    billingAddress: row.billing_address_json,
    isDefault: row.is_default,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function assertUuid(id: string, field = 'profileId'): void {
  if (!z.string().uuid().safeParse(id).success) {
    throw new ValidationError(`Invalid ${field} format`, [
      { field, issue: 'Must be a valid UUID' },
    ]);
  }
}

export async function createCustomerProfile(
  userId: string,
  input: {
    profileType: string;
    displayName: string;
    organizationName?: string;
    taxIdentifier?: string;
    billingAddress?: Record<string, unknown>;
    isDefault: boolean;
  },
) {
  return withTransaction(async (client) => {
    if (input.isDefault) {
      await client.query(
        `UPDATE customer_profiles
         SET is_default = false
         WHERE user_id = $1 AND deleted_at IS NULL AND is_default = true`,
        [userId],
      );
    }

    const res = await client.query<CustomerProfileRow>(
      `INSERT INTO customer_profiles (
         user_id, profile_type, display_name, organization_name,
         tax_identifier, billing_address_json, is_default
       ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)
       RETURNING *`,
      [
        userId,
        input.profileType,
        input.displayName,
        input.organizationName ?? null,
        input.taxIdentifier ?? null,
        input.billingAddress ? JSON.stringify(input.billingAddress) : null,
        input.isDefault,
      ],
    );

    return mapProfile(res.rows[0]!);
  });
}

export async function listCustomerProfiles(userId: string) {
  const res = await pool.query<CustomerProfileRow>(
    `SELECT *
     FROM customer_profiles
     WHERE user_id = $1 AND deleted_at IS NULL
     ORDER BY is_default DESC, created_at ASC`,
    [userId],
  );
  return res.rows.map(mapProfile);
}

export async function getCustomerProfileById(userId: string, profileId: string) {
  assertUuid(profileId);

  const res = await pool.query<CustomerProfileRow>(
    `SELECT * FROM customer_profiles WHERE id = $1 AND deleted_at IS NULL`,
    [profileId],
  );
  const row = res.rows[0];
  if (!row) {
    throw new NotFoundError('Customer profile not found');
  }
  if (row.user_id !== userId) {
    throw new ForbiddenError('You do not have access to this customer profile');
  }
  return mapProfile(row);
}

export async function updateCustomerProfile(
  userId: string,
  profileId: string,
  input: {
    displayName?: string;
    organizationName?: string | null;
    taxIdentifier?: string | null;
    billingAddress?: Record<string, unknown> | null;
    isDefault?: boolean;
  },
) {
  assertUuid(profileId);

  return withTransaction(async (client) => {
    const existingRes = await client.query<CustomerProfileRow>(
      `SELECT * FROM customer_profiles WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`,
      [profileId],
    );
    const existing = existingRes.rows[0];
    if (!existing) {
      throw new NotFoundError('Customer profile not found');
    }
    if (existing.user_id !== userId) {
      throw new ForbiddenError('You do not have permission to update this customer profile');
    }

    if (input.isDefault === true) {
      await client.query(
        `UPDATE customer_profiles
         SET is_default = false
         WHERE user_id = $1 AND deleted_at IS NULL AND id <> $2 AND is_default = true`,
        [userId, profileId],
      );
    }

    const updatedRes = await client.query<CustomerProfileRow>(
      `UPDATE customer_profiles
       SET display_name = $2,
           organization_name = $3,
           tax_identifier = $4,
           billing_address_json = $5::jsonb,
           is_default = $6
       WHERE id = $1
       RETURNING *`,
      [
        profileId,
        input.displayName ?? existing.display_name,
        input.organizationName !== undefined ? input.organizationName : existing.organization_name,
        input.taxIdentifier !== undefined ? input.taxIdentifier : existing.tax_identifier,
        input.billingAddress !== undefined
          ? (input.billingAddress ? JSON.stringify(input.billingAddress) : null)
          : (existing.billing_address_json ? JSON.stringify(existing.billing_address_json) : null),
        input.isDefault !== undefined ? input.isDefault : existing.is_default,
      ],
    );

    return mapProfile(updatedRes.rows[0]!);
  });
}

export async function softDeleteCustomerProfile(
  userId: string,
  profileId: string,
): Promise<{ deleted: true; id: string }> {
  assertUuid(profileId);

  return withTransaction(async (client) => {
    const existingRes = await client.query<CustomerProfileRow>(
      `SELECT * FROM customer_profiles WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`,
      [profileId],
    );
    const existing = existingRes.rows[0];
    if (!existing) {
      throw new NotFoundError('Customer profile not found');
    }
    if (existing.user_id !== userId) {
      throw new ForbiddenError('You do not have permission to delete this customer profile');
    }

    // TODO (Phase 5B): Refuse soft deletion if this customer_profile has active bookings.

    await client.query(
      `UPDATE customer_profiles SET deleted_at = now(), is_default = false WHERE id = $1`,
      [profileId],
    );

    return { deleted: true, id: profileId };
  });
}
