import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { pool } from '../../config/database.js';
import { InternalError, ValidationError } from '../../shared/errors/index.js';

export type LedgerAccountCode =
  | 'customer_clearing'
  | 'escrow_holding'
  | 'platform_fee_revenue'
  | 'tax_payable'
  | 'talent_payable'
  | 'refund_liability'
  | 'payout_clearing';

export interface LedgerPostingLine {
  accountCode: LedgerAccountCode;
  entryType: string;
  debitMinor: number;
  creditMinor: number;
  description: string;
}

export interface PostJournalInput {
  journalId?: string;
  bookingId?: string;
  paymentId?: string;
  refundId?: string;
  payoutId?: string;
  currency?: string;
  entries: LedgerPostingLine[];
}

export async function postJournalEntries(
  client: PoolClient,
  input: PostJournalInput,
): Promise<{ journalId: string; totalDebitMinor: number; totalCreditMinor: number }> {
  if (input.entries.length < 2) {
    throw new ValidationError('Double-entry journal requires at least 2 posting lines');
  }

  let totalDebitMinor = 0;
  let totalCreditMinor = 0;

  for (const line of input.entries) {
    if (!Number.isInteger(line.debitMinor) || !Number.isInteger(line.creditMinor)) {
      throw new ValidationError('Ledger amounts must be integer minor units');
    }
    if (line.debitMinor < 0 || line.creditMinor < 0) {
      throw new ValidationError('Ledger debit/credit amounts cannot be negative');
    }
    const hasDebit = line.debitMinor > 0;
    const hasCredit = line.creditMinor > 0;
    if (hasDebit === hasCredit) {
      throw new ValidationError(
        `Ledger line for '${line.accountCode}' must have exactly one of debitMinor > 0 or creditMinor > 0`,
      );
    }
    totalDebitMinor += line.debitMinor;
    totalCreditMinor += line.creditMinor;
  }

  if (totalDebitMinor === 0 || totalDebitMinor !== totalCreditMinor) {
    throw new InternalError(
      `Double-entry ledger imbalance: SUM(debit)=${totalDebitMinor} != SUM(credit)=${totalCreditMinor}`,
    );
  }

  const uniqueCodes = [...new Set(input.entries.map((e) => e.accountCode))];
  const acctRes = await client.query<{ id: string; code: LedgerAccountCode }>(
    `SELECT id, code FROM ledger_accounts WHERE code = ANY($1::text[])`,
    [uniqueCodes],
  );
  const accountIdMap = new Map(acctRes.rows.map((r) => [r.code, r.id]));

  for (const code of uniqueCodes) {
    if (!accountIdMap.has(code)) {
      throw new InternalError(`Missing ledger_accounts row for code '${code}'`);
    }
  }

  const journalId = input.journalId ?? randomUUID();
  const currency = (input.currency ?? 'INR').toUpperCase();

  for (const line of input.entries) {
    await client.query(
      `INSERT INTO financial_ledger_entries (
         journal_id, ledger_account_id, booking_id, payment_id, refund_id, payout_id,
         entry_type, debit_minor, credit_minor, currency, description
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        journalId,
        accountIdMap.get(line.accountCode)!,
        input.bookingId ?? null,
        input.paymentId ?? null,
        input.refundId ?? null,
        input.payoutId ?? null,
        line.entryType,
        line.debitMinor,
        line.creditMinor,
        currency,
        line.description,
      ],
    );
  }

  return { journalId, totalDebitMinor, totalCreditMinor };
}

export async function getBookingLedgerSummary(bookingId: string) {
  const [entriesRes, totalsRes] = await Promise.all([
    pool.query<{
      id: string;
      journal_id: string;
      account_code: string;
      entry_type: string;
      debit_minor: string;
      credit_minor: string;
      currency: string;
      description: string;
      created_at: Date;
    }>(
      `SELECT fle.id, fle.journal_id, la.code AS account_code, fle.entry_type,
              fle.debit_minor::text, fle.credit_minor::text, fle.currency,
              fle.description, fle.created_at
       FROM financial_ledger_entries fle
       JOIN ledger_accounts la ON la.id = fle.ledger_account_id
       WHERE fle.booking_id = $1
       ORDER BY fle.created_at ASC, fle.id ASC`,
      [bookingId],
    ),
    pool.query<{ total_debit: string; total_credit: string }>(
      `SELECT COALESCE(SUM(debit_minor), 0)::text AS total_debit,
              COALESCE(SUM(credit_minor), 0)::text AS total_credit
       FROM financial_ledger_entries
       WHERE booking_id = $1`,
      [bookingId],
    ),
  ]);

  const totalDebitMinor = Number(totalsRes.rows[0]?.total_debit ?? '0');
  const totalCreditMinor = Number(totalsRes.rows[0]?.total_credit ?? '0');

  return {
    bookingId,
    totalDebitMinor,
    totalCreditMinor,
    balanced: totalDebitMinor === totalCreditMinor,
    entries: entriesRes.rows.map((r) => ({
      id: r.id,
      journalId: r.journal_id,
      accountCode: r.account_code,
      entryType: r.entry_type,
      debitMinor: Number(r.debit_minor),
      creditMinor: Number(r.credit_minor),
      currency: r.currency,
      description: r.description,
      createdAt: r.created_at,
    })),
  };
}
