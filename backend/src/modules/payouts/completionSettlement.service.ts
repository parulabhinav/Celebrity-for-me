import type { PoolClient } from 'pg';
import { z } from 'zod';
import { postJournalEntries } from '../ledger/ledger.service.js';
import { getOptionalConfigJson } from '../platform-config/config_schema.js';
import {
  evaluatePayoutEligibilityInTx,
  type PayoutEligibilityResult,
} from './payoutEligibility.service.js';

export interface CompletionSettlementResult {
  grossAmountMinor: number;
  commissionPercent: number;
  commissionMinor: number;
  gstPercentOnCommission: number;
  gstOnCommissionMinor: number;
  netPayoutMinor: number;
  ledgerJournalId: string | null;
  eligibility: PayoutEligibilityResult;
}

/**
 * Computes platform commission + GST on commission at booking completion,
 * posts balanced double-entry ledger lines releasing escrow_holding into
 * talent_payable (net), platform_fee_revenue (commission), and tax_payable (GST),
 * persists breakdown columns on bookings, and triggers PayoutEligibilityService.
 */
export async function settleBookingCompletionInTx(
  client: PoolClient,
  bookingId: string,
): Promise<CompletionSettlementResult> {
  const bookingRes = await client.query<{
    id: string;
    booking_reference: string;
    total_amount_minor: string;
    platform_fee_minor: string;
    tax_amount_minor: string;
    net_payout_minor: string;
    commission_percent: string;
    gst_percent_on_commission: string;
    currency: string;
    payment_confirmed_at: Date | null;
  }>(
    `SELECT id, booking_reference, total_amount_minor::text,
            platform_fee_minor::text, tax_amount_minor::text, net_payout_minor::text,
            commission_percent::text, gst_percent_on_commission::text,
            currency, payment_confirmed_at
     FROM bookings
     WHERE id = $1
     FOR UPDATE`,
    [bookingId],
  );
  const booking = bookingRes.rows[0];
  if (!booking) {
    throw new Error(`Booking '${bookingId}' not found for completion settlement`);
  }

  const commissionPercent = await getOptionalConfigJson(
    'platform_commission_percent',
    z.number().min(0).max(50),
    10,
    client,
  );
  const gstPercentOnCommission = await getOptionalConfigJson(
    'gst_percent_on_commission',
    z.number().min(0).max(50),
    18,
    client,
  );

  const grossAmountMinor = Number(booking.total_amount_minor);
  const commissionMinor = Math.round((grossAmountMinor * commissionPercent) / 100);
  const gstOnCommissionMinor = Math.round((commissionMinor * gstPercentOnCommission) / 100);
  const netPayoutMinor = Math.max(0, grossAmountMinor - commissionMinor - gstOnCommissionMinor);

  const alreadySettledRes = await client.query<{ id: string; journal_id: string }>(
    `SELECT id, journal_id
     FROM financial_ledger_entries
     WHERE booking_id = $1 AND entry_type = 'completion_escrow_release'
     LIMIT 1`,
    [bookingId],
  );

  let ledgerJournalId: string | null = alreadySettledRes.rows[0]?.journal_id ?? null;

  const capPayRes = await client.query<{ id: string }>(
    `SELECT id FROM payments WHERE booking_id = $1 AND status = 'captured' ORDER BY created_at DESC LIMIT 1`,
    [bookingId],
  );
  const paymentId = capPayRes.rows[0]?.id;

  if (!ledgerJournalId && grossAmountMinor > 0 && (booking.payment_confirmed_at !== null || paymentId)) {
    const entries = [
      {
        accountCode: 'escrow_holding' as const,
        entryType: 'completion_escrow_release',
        debitMinor: grossAmountMinor,
        creditMinor: 0,
        description: `Escrow released at completion (${booking.booking_reference})`,
      },
      ...(netPayoutMinor > 0
        ? [
            {
              accountCode: 'talent_payable' as const,
              entryType: 'completion_talent_net_payout',
              debitMinor: 0,
              creditMinor: netPayoutMinor,
              description: `Talent net payout after ${commissionPercent}% commission + ${gstPercentOnCommission}% GST (${booking.booking_reference})`,
            },
          ]
        : []),
      ...(commissionMinor > 0
        ? [
            {
              accountCode: 'platform_fee_revenue' as const,
              entryType: 'completion_platform_commission',
              debitMinor: 0,
              creditMinor: commissionMinor,
              description: `Platform commission ${commissionPercent}% (${booking.booking_reference})`,
            },
          ]
        : []),
      ...(gstOnCommissionMinor > 0
        ? [
            {
              accountCode: 'tax_payable' as const,
              entryType: 'completion_gst_on_commission',
              debitMinor: 0,
              creditMinor: gstOnCommissionMinor,
              description: `GST ${gstPercentOnCommission}% on platform commission (${booking.booking_reference})`,
            },
          ]
        : []),
    ];

    const journal = await postJournalEntries(client, {
      bookingId,
      paymentId,
      currency: booking.currency,
      entries,
    });
    ledgerJournalId = journal.journalId;
  }

  await client.query(
    `UPDATE bookings
     SET platform_fee_minor = $2,
         tax_amount_minor = $3,
         net_payout_minor = $4,
         commission_percent = $5,
         gst_percent_on_commission = $6
     WHERE id = $1`,
    [
      bookingId,
      commissionMinor,
      gstOnCommissionMinor,
      netPayoutMinor,
      commissionPercent,
      gstPercentOnCommission,
    ],
  );

  const eligibility = await evaluatePayoutEligibilityInTx(client, bookingId);

  return {
    grossAmountMinor,
    commissionPercent,
    commissionMinor,
    gstPercentOnCommission,
    gstOnCommissionMinor,
    netPayoutMinor,
    ledgerJournalId,
    eligibility,
  };
}
