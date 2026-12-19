import { randomBytes } from 'node:crypto';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { pool, withTransaction } from '../../config/database.js';
import {
  BusinessRuleError,
  ConflictError,
  ErrorCodes,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../../shared/errors/index.js';
import { assertActorCanManageTalentProfile } from '../talent/talent.service.js';
import * as repo from './quotes.repository.js';

function assertUuid(id: string, field = 'quoteId'): void {
  if (!z.string().uuid().safeParse(id).success) {
    throw new ValidationError(`Invalid ${field} format`, [
      { field, issue: 'Must be a valid UUID' },
    ]);
  }
}

function generateQuoteRef(): string {
  return `QTE-${randomBytes(4).toString('hex').toUpperCase()}`;
}

function mapQuoteWithRevisions(quote: repo.QuoteRow, revisions: repo.QuoteRevisionRow[]) {
  const latestRevisionNumber =
    revisions.length > 0 ? revisions[revisions.length - 1]!.revision_number : null;

  return {
    id: quote.id,
    quoteReference: quote.quote_reference,
    customerProfileId: quote.customer_profile_id,
    talentProfileId: quote.talent_profile_id,
    offeringId: quote.offering_id,
    serviceCode: quote.service_code,
    status: quote.status,
    lastActorRole: quote.last_actor_role,
    currentAmountMinor:
      quote.current_amount_minor !== null ? Number(quote.current_amount_minor) : null,
    currency: quote.currency,
    brief: quote.brief_json,
    expiresAt: quote.expires_at,
    acceptedAt: quote.accepted_at,
    createdAt: quote.created_at,
    updatedAt: quote.updated_at,
    activeRevisionNumber: latestRevisionNumber,
    revisions: revisions.map((rev) => ({
      id: rev.id,
      revisionNumber: rev.revision_number,
      proposedByUserId: rev.proposed_by_user_id,
      proposedBySide: rev.proposed_by_side,
      proposedAmountMinor: Number(rev.proposed_amount_minor),
      currency: rev.currency,
      terms: rev.terms_json,
      notes: rev.notes,
      isActive: rev.revision_number === latestRevisionNumber,
      superseded: rev.revision_number !== latestRevisionNumber,
      createdAt: rev.created_at,
    })),
  };
}

async function resolveQuoteActorSide(
  actorUserId: string,
  quote: repo.QuoteRow,
  client: PoolClient,
): Promise<'customer' | 'talent'> {
  const custRes = await client.query<{ id: string }>(
    `SELECT id FROM customer_profiles
     WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL`,
    [quote.customer_profile_id, actorUserId],
  );
  if (custRes.rows.length > 0) {
    return 'customer';
  }

  await assertActorCanManageTalentProfile(
    actorUserId,
    quote.talent_profile_id,
    'quote:respond_and_negotiate',
    client,
  );
  return 'talent';
}

export async function createQuoteRequest(
  actorUserId: string,
  input: {
    customerProfileId: string;
    talentProfileId: string;
    serviceCode: string;
    proposedAmountMinor?: number;
    currency: string;
    brief: Record<string, unknown>;
    notes?: string;
    expiresInDays: number;
  },
) {
  return withTransaction(async (client) => {
    const custRes = await client.query<{ id: string }>(
      `SELECT id FROM customer_profiles
       WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL`,
      [input.customerProfileId, actorUserId],
    );
    if (custRes.rows.length === 0) {
      throw new ForbiddenError('Customer profile does not belong to the authenticated user');
    }

    const offeringRes = await client.query<{
      offering_id: string;
      verification_status: string;
      talent_user_id: string;
    }>(
      `SELECT tso.id AS offering_id, ta.verification_status, ta.user_id AS talent_user_id
       FROM talent_profiles tp
       JOIN talent_accounts ta ON ta.id = tp.talent_account_id
       JOIN talent_service_offerings tso ON tso.talent_profile_id = tp.id
       JOIN services s ON s.id = tso.service_id
       WHERE tp.id = $1
         AND tp.deleted_at IS NULL
         AND s.code = $2
         AND tso.is_enabled = true
         AND tso.deleted_at IS NULL
       LIMIT 1`,
      [input.talentProfileId, input.serviceCode],
    );
    const offering = offeringRes.rows[0];
    if (!offering) {
      throw new NotFoundError(
        `Enabled offering for service '${input.serviceCode}' not found on this talent profile`,
      );
    }
    if (offering.verification_status !== 'verified') {
      throw new BusinessRuleError(
        'Quotes can only be requested from verified talent accounts',
        'TALENT_UNVERIFIED',
      );
    }
    if (offering.talent_user_id === actorUserId) {
      throw new BusinessRuleError('Cannot request a quote from your own talent account');
    }

    const expiresAt = new Date(Date.now() + input.expiresInDays * 24 * 60 * 60 * 1000);
    const quoteRes = await client.query<repo.QuoteRow>(
      `INSERT INTO quotes (
         quote_reference, customer_profile_id, talent_profile_id, offering_id,
         service_code, status, last_actor_role, current_amount_minor, currency,
         brief_json, expires_at
       ) VALUES ($1, $2, $3, $4, $5, 'quote_requested', 'customer', $6, $7, $8::jsonb, $9)
       RETURNING *`,
      [
        generateQuoteRef(),
        input.customerProfileId,
        input.talentProfileId,
        offering.offering_id,
        input.serviceCode,
        input.proposedAmountMinor ?? null,
        input.currency.toUpperCase(),
        JSON.stringify(input.brief),
        expiresAt,
      ],
    );
    const quote = quoteRes.rows[0]!;

    const revisions: repo.QuoteRevisionRow[] = [];
    if (input.proposedAmountMinor !== undefined) {
      const revRes = await client.query<repo.QuoteRevisionRow>(
        `INSERT INTO quote_revisions (
           quote_id, revision_number, proposed_by_user_id, proposed_by_side,
           proposed_amount_minor, currency, terms_json, notes
         ) VALUES ($1, 1, $2, 'customer', $3, $4, '{}'::jsonb, $5)
         RETURNING *`,
        [
          quote.id,
          actorUserId,
          input.proposedAmountMinor,
          input.currency.toUpperCase(),
          input.notes ?? null,
        ],
      );
      revisions.push(revRes.rows[0]!);
    }

    return mapQuoteWithRevisions(quote, revisions);
  });
}

export async function addQuoteRevision(
  actorUserId: string,
  quoteId: string,
  input: {
    proposedAmountMinor: number;
    currency: string;
    terms: Record<string, unknown>;
    notes?: string;
  },
) {
  assertUuid(quoteId);

  return withTransaction(async (client) => {
    const quote = await repo.findQuoteByIdForUpdate(client, quoteId);
    if (!quote) {
      throw new NotFoundError('Quote not found');
    }

    if (quote.status === 'quote_accepted') {
      throw new BusinessRuleError(
        'Quote is already accepted and immutable; cannot revise',
        'QUOTE_IMMUTABLE',
      );
    }
    if (quote.status === 'quote_declined' || quote.status === 'quote_expired') {
      throw new ConflictError(`Cannot revise quote in status '${quote.status}'`);
    }
    if (quote.expires_at && quote.expires_at.getTime() <= Date.now()) {
      await client.query(`UPDATE quotes SET status = 'quote_expired' WHERE id = $1`, [quote.id]);
      throw new BusinessRuleError('Quote has expired', 'QUOTE_EXPIRED');
    }

    const side = await resolveQuoteActorSide(actorUserId, quote, client);

    const existingRevs = await repo.listQuoteRevisions(quote.id, client);
    const nextRevNumber =
      existingRevs.length > 0
        ? existingRevs[existingRevs.length - 1]!.revision_number + 1
        : 1;

    const revRes = await client.query<repo.QuoteRevisionRow>(
      `INSERT INTO quote_revisions (
         quote_id, revision_number, proposed_by_user_id, proposed_by_side,
         proposed_amount_minor, currency, terms_json, notes
       ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)
       RETURNING *`,
      [
        quote.id,
        nextRevNumber,
        actorUserId,
        side,
        input.proposedAmountMinor,
        input.currency.toUpperCase(),
        JSON.stringify(input.terms),
        input.notes ?? null,
      ],
    );

    const newStatus =
      side === 'talent' && existingRevs.length === 0 ? 'quote_submitted' : 'quote_revised';

    const updatedQuoteRes = await client.query<repo.QuoteRow>(
      `UPDATE quotes
       SET status = $2,
           last_actor_role = $3,
           current_amount_minor = $4,
           currency = $5
       WHERE id = $1
       RETURNING *`,
      [quote.id, newStatus, side, input.proposedAmountMinor, input.currency.toUpperCase()],
    );

    return mapQuoteWithRevisions(updatedQuoteRes.rows[0]!, [...existingRevs, revRes.rows[0]!]);
  });
}

export async function acceptQuote(actorUserId: string, quoteId: string) {
  assertUuid(quoteId);

  return withTransaction(async (client) => {
    const quote = await repo.findQuoteByIdForUpdate(client, quoteId);
    if (!quote) {
      throw new NotFoundError('Quote not found');
    }

    if (quote.status === 'quote_accepted') {
      throw new ConflictError('Quote has already been accepted');
    }
    if (quote.status === 'quote_declined' || quote.status === 'quote_expired') {
      throw new ConflictError(`Cannot accept quote in status '${quote.status}'`);
    }
    if (quote.expires_at && quote.expires_at.getTime() <= Date.now()) {
      await client.query(`UPDATE quotes SET status = 'quote_expired' WHERE id = $1`, [quote.id]);
      throw new BusinessRuleError('Quote has expired', 'QUOTE_EXPIRED');
    }

    const side = await resolveQuoteActorSide(actorUserId, quote, client);
    const revisions = await repo.listQuoteRevisions(quote.id, client);
    const latestRevision = revisions[revisions.length - 1];
    if (!latestRevision || quote.current_amount_minor === null) {
      throw new BusinessRuleError('Cannot accept a quote without an active price revision');
    }

    if (latestRevision.proposed_by_side === side) {
      throw new ForbiddenError('You cannot accept your own quote proposal; counterparty must accept');
    }

    const updatedRes = await client.query<repo.QuoteRow>(
      `UPDATE quotes
       SET status = 'quote_accepted',
           accepted_at = now()
       WHERE id = $1
       RETURNING *`,
      [quote.id],
    );

    return mapQuoteWithRevisions(updatedRes.rows[0]!, revisions);
  });
}

export async function declineQuote(actorUserId: string, quoteId: string) {
  assertUuid(quoteId);

  return withTransaction(async (client) => {
    const quote = await repo.findQuoteByIdForUpdate(client, quoteId);
    if (!quote) {
      throw new NotFoundError('Quote not found');
    }

    if (quote.status === 'quote_accepted') {
      throw new BusinessRuleError(
        'Cannot decline an already accepted quote',
        'QUOTE_IMMUTABLE',
      );
    }
    if (quote.status === 'quote_declined') {
      throw new ConflictError('Quote is already declined');
    }

    await resolveQuoteActorSide(actorUserId, quote, client);

    const updatedRes = await client.query<repo.QuoteRow>(
      `UPDATE quotes SET status = 'quote_declined' WHERE id = $1 RETURNING *`,
      [quote.id],
    );
    const revisions = await repo.listQuoteRevisions(quote.id, client);
    return mapQuoteWithRevisions(updatedRes.rows[0]!, revisions);
  });
}

export async function getQuoteById(actorUserId: string, quoteId: string) {
  assertUuid(quoteId);
  const quote = await repo.findQuoteById(quoteId);
  if (!quote) {
    throw new NotFoundError('Quote not found');
  }

  const client = await pool.connect();
  try {
    await resolveQuoteActorSide(actorUserId, quote, client);
  } finally {
    client.release();
  }

  const revisions = await repo.listQuoteRevisions(quote.id);
  return mapQuoteWithRevisions(quote, revisions);
}

export async function listScopedQuotes(actorUserId: string) {
  const res = await pool.query<repo.QuoteRow>(
    `SELECT DISTINCT q.*
     FROM quotes q
     LEFT JOIN customer_profiles cp ON cp.id = q.customer_profile_id
     LEFT JOIN talent_profiles tp ON tp.id = q.talent_profile_id
     LEFT JOIN talent_accounts ta ON ta.id = tp.talent_account_id
     LEFT JOIN talent_managers tm ON tm.talent_account_id = ta.id
       AND tm.manager_user_id = $1
       AND tm.status = 'active'
       AND (tm.talent_profile_id IS NULL OR tm.talent_profile_id = tp.id)
     WHERE (cp.user_id = $1 AND cp.deleted_at IS NULL)
        OR ta.user_id = $1
        OR tm.id IS NOT NULL
     ORDER BY q.created_at DESC`,
    [actorUserId],
  );

  return res.rows.map((q) => ({
    id: q.id,
    quoteReference: q.quote_reference,
    customerProfileId: q.customer_profile_id,
    talentProfileId: q.talent_profile_id,
    serviceCode: q.service_code,
    status: q.status,
    lastActorRole: q.last_actor_role,
    currentAmountMinor: q.current_amount_minor !== null ? Number(q.current_amount_minor) : null,
    currency: q.currency,
    expiresAt: q.expires_at,
    acceptedAt: q.accepted_at,
    createdAt: q.created_at,
  }));
}
