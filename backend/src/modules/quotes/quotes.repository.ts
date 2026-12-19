import type { PoolClient } from 'pg';
import { pool, type QueryRunner } from '../../config/database.js';

export interface QuoteRow {
  id: string;
  quote_reference: string;
  customer_profile_id: string;
  talent_profile_id: string;
  offering_id: string;
  service_code: string;
  status: string;
  last_actor_role: 'customer' | 'talent';
  current_amount_minor: string | null;
  currency: string;
  brief_json: Record<string, unknown>;
  expires_at: Date | null;
  accepted_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export interface QuoteRevisionRow {
  id: string;
  quote_id: string;
  revision_number: number;
  proposed_by_user_id: string;
  proposed_by_side: 'customer' | 'talent';
  proposed_amount_minor: string;
  currency: string;
  terms_json: Record<string, unknown>;
  notes: string | null;
  created_at: Date;
}

export async function findQuoteByIdForUpdate(
  client: PoolClient,
  quoteId: string,
): Promise<QuoteRow | null> {
  const res = await client.query<QuoteRow>(
    `SELECT * FROM quotes WHERE id = $1 FOR UPDATE`,
    [quoteId],
  );
  return res.rows[0] ?? null;
}

export async function findQuoteById(
  quoteId: string,
  runner: QueryRunner = pool,
): Promise<QuoteRow | null> {
  const res = await runner.query<QuoteRow>(`SELECT * FROM quotes WHERE id = $1`, [quoteId]);
  return res.rows[0] ?? null;
}

export async function listQuoteRevisions(
  quoteId: string,
  runner: QueryRunner = pool,
): Promise<QuoteRevisionRow[]> {
  const res = await runner.query<QuoteRevisionRow>(
    `SELECT * FROM quote_revisions WHERE quote_id = $1 ORDER BY revision_number ASC`,
    [quoteId],
  );
  return res.rows;
}
