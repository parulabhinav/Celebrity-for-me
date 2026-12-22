import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { pool, withTransaction } from '../../config/database.js';
import {
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../../shared/errors/index.js';

export interface PayoutBankAccountRow {
  id: string;
  talent_account_id: string;
  account_holder_name: string;
  bank_name?: string | null;
  ifsc_code: string;
  account_number_last4: string;
  provider_beneficiary_id: string;
  verification_status: string;
  is_primary: boolean;
  created_at: Date;
  updated_at: Date;
}

function mapBankAccount(row: PayoutBankAccountRow) {
  return {
    id: row.id,
    talentAccountId: row.talent_account_id,
    accountHolderName: row.account_holder_name,
    bankName: row.bank_name ?? null,
    ifscCode: row.ifsc_code,
    accountNumberLast4: row.account_number_last4,
    providerBeneficiaryId: row.provider_beneficiary_id,
    verificationStatus: row.verification_status,
    isPrimary: row.is_primary,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function getOwnedTalentAccount(client: PoolClient, actorUserId: string): Promise<string> {
  const res = await client.query<{ id: string }>(
    `SELECT id FROM talent_accounts WHERE user_id = $1 FOR UPDATE`,
    [actorUserId],
  );
  const account = res.rows[0];
  if (!account) {
    throw new ForbiddenError('Only a talent account owner can manage payout bank accounts');
  }
  return account.id;
}

export async function createPayoutBankAccount(
  actorUserId: string,
  input: {
    accountHolderName: string;
    bankName?: string;
    ifscCode: string;
    accountNumber: string;
    isPrimary?: boolean;
  },
) {
  const last4 = input.accountNumber.slice(-4);
  const providerBeneficiaryId = `bene_mock_${randomUUID().replace(/-/g, '').slice(0, 14)}`;

  return withTransaction(async (client) => {
    const talentAccountId = await getOwnedTalentAccount(client, actorUserId);

    const existingCountRes = await client.query<{ total: string }>(
      `SELECT COUNT(*)::text AS total FROM payout_bank_accounts WHERE talent_account_id = $1`,
      [talentAccountId],
    );
    const hasExisting = Number(existingCountRes.rows[0]?.total ?? '0') > 0;
    const shouldBePrimary = !hasExisting || (input.isPrimary ?? true);

    if (shouldBePrimary) {
      await client.query(
        `UPDATE payout_bank_accounts
         SET is_primary = false
         WHERE talent_account_id = $1 AND is_primary = true`,
        [talentAccountId],
      );
    }

    const insertRes = await client.query<PayoutBankAccountRow>(
      `INSERT INTO payout_bank_accounts (
         talent_account_id, account_holder_name, bank_name, ifsc_code,
         account_number_last4, provider_beneficiary_id, is_primary
       ) VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [
        talentAccountId,
        input.accountHolderName,
        input.bankName?.trim() || null,
        input.ifscCode.toUpperCase(),
        last4,
        providerBeneficiaryId,
        shouldBePrimary,
      ],
    );
    const created = insertRes.rows[0]!;

    await client.query(
      `INSERT INTO audit_logs (
         actor_user_id, actor_role, action, resource_type, resource_id, after_state_json
       ) VALUES ($1, 'talent', 'payout_bank_account.created', 'payout_bank_account', $2, $3::jsonb)`,
      [
        actorUserId,
        created.id,
        JSON.stringify({
          ifscCode: created.ifsc_code,
          last4: created.account_number_last4,
          isPrimary: created.is_primary,
        }),
      ],
    );

    return mapBankAccount(created);
  });
}

export async function listPayoutBankAccounts(actorUserId: string) {
  const accRes = await pool.query<{ id: string }>(
    `SELECT id FROM talent_accounts WHERE user_id = $1`,
    [actorUserId],
  );
  const account = accRes.rows[0];
  if (!account) {
    throw new ForbiddenError('Only a talent account owner can view payout bank accounts');
  }

  const res = await pool.query<PayoutBankAccountRow>(
    `SELECT * FROM payout_bank_accounts
     WHERE talent_account_id = $1
     ORDER BY is_primary DESC, created_at DESC`,
    [account.id],
  );
  return res.rows.map(mapBankAccount);
}

export async function setPrimaryPayoutBankAccount(actorUserId: string, accountId: string) {
  if (!z.string().uuid().safeParse(accountId).success) {
    throw new ValidationError('Invalid bank account id format', [
      { field: 'id', issue: 'Must be a valid UUID' },
    ]);
  }

  return withTransaction(async (client) => {
    const talentAccountId = await getOwnedTalentAccount(client, actorUserId);

    const targetRes = await client.query<PayoutBankAccountRow>(
      `SELECT * FROM payout_bank_accounts
       WHERE id = $1 AND talent_account_id = $2
       FOR UPDATE`,
      [accountId, talentAccountId],
    );
    const target = targetRes.rows[0];
    if (!target) {
      throw new NotFoundError('Payout bank account not found');
    }

    await client.query(
      `UPDATE payout_bank_accounts
       SET is_primary = false
       WHERE talent_account_id = $1 AND is_primary = true AND id <> $2`,
      [talentAccountId, accountId],
    );

    const updatedRes = await client.query<PayoutBankAccountRow>(
      `UPDATE payout_bank_accounts
       SET is_primary = true
       WHERE id = $1
       RETURNING *`,
      [accountId],
    );
    const updated = updatedRes.rows[0]!;

    await client.query(
      `INSERT INTO audit_logs (
         actor_user_id, actor_role, action, resource_type, resource_id, after_state_json
       ) VALUES ($1, 'talent', 'payout_bank_account.primary_updated', 'payout_bank_account', $2, $3::jsonb)`,
      [actorUserId, updated.id, JSON.stringify({ isPrimary: true })],
    );

    return mapBankAccount(updated);
  });
}
