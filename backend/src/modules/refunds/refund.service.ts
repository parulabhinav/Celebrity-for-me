import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { postJournalEntries } from '../ledger/ledger.service.js';
import type { PaymentProvider } from '../payments/paymentProvider.port.js';

export async function initiatePartialRefundForBookingInTx(
  client: PoolClient,
  provider: PaymentProvider,
  input: {
    bookingId: string;
    amountMinor: number;
    reasonCode: string;
    initiatedByUserId: string | null;
  },
): Promise<{ refundId: string; amountMinor: number }> {
  const payRes = await client.query<{
    id: string;
    provider_payment_id: string | null;
    status: string;
    captured_amount_minor: string;
    refunded_amount_minor: string;
    currency: string;
  }>(
    `SELECT id, provider_payment_id, status, captured_amount_minor::text,
            refunded_amount_minor::text, currency
     FROM payments
     WHERE booking_id = $1 AND status IN ('captured', 'partially_refunded')
     ORDER BY created_at DESC
     LIMIT 1
     FOR UPDATE`,
    [input.bookingId],
  );

  const payment = payRes.rows[0];
  if (!payment) {
    throw new Error('No refundable captured payment found for booking');
  }

  const remainingRefundable =
    Number(payment.captured_amount_minor) - Number(payment.refunded_amount_minor);
  if (input.amountMinor <= 0 || input.amountMinor > remainingRefundable) {
    throw new Error(
      `Invalid partial refund amount ${input.amountMinor}; remaining refundable is ${remainingRefundable}`,
    );
  }

  const bookingRes = await client.query<{
    platform_fee_minor: string;
    tax_amount_minor: string;
    total_amount_minor: string;
  }>(
    `SELECT platform_fee_minor::text, tax_amount_minor::text, total_amount_minor::text FROM bookings WHERE id = $1`,
    [input.bookingId],
  );
  const bookingRow = bookingRes.rows[0];
  const totalFeeMinor = Number(bookingRow?.platform_fee_minor ?? '0');
  const totalTaxMinor = Number(bookingRow?.tax_amount_minor ?? '0');
  const totalAmountMinor = Number(bookingRow?.total_amount_minor ?? String(remainingRefundable));

  const providerResult = await provider.initiateRefund({
    providerPaymentId: payment.provider_payment_id ?? payment.id,
    amountMinor: input.amountMinor,
    currency: payment.currency,
    reasonCode: input.reasonCode,
  });

  const idempotencyKey = `partial_refund:${payment.id}:${input.reasonCode}:${randomUUID()}`;
  const refundRes = await client.query<{ id: string }>(
    `INSERT INTO refunds (
       payment_id, booking_id, idempotency_key, provider_refund_id,
       reason_code, status, amount_minor, currency, initiated_by_user_id, processed_at
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, CASE WHEN $6 = 'succeeded' THEN now() ELSE NULL END)
     RETURNING id`,
    [
      payment.id,
      input.bookingId,
      idempotencyKey,
      providerResult.providerRefundId,
      input.reasonCode,
      providerResult.status,
      input.amountMinor,
      payment.currency,
      input.initiatedByUserId,
    ],
  );
  const refundId = refundRes.rows[0]!.id;

  const newRefundedTotal = Number(payment.refunded_amount_minor) + input.amountMinor;
  const nextPayStatus =
    newRefundedTotal >= Number(payment.captured_amount_minor) ? 'refunded' : 'partially_refunded';

  await client.query(
    `UPDATE payments
     SET refunded_amount_minor = $2,
         status = $3
     WHERE id = $1`,
    [payment.id, newRefundedTotal, nextPayStatus],
  );

  await client.query(
    `UPDATE bookings SET payment_status = $2 WHERE id = $1`,
    [input.bookingId, nextPayStatus === 'refunded' ? 'refunded' : 'partially_refunded'],
  );

  const settledCheck = await client.query<{ id: string }>(
    `SELECT id FROM financial_ledger_entries
     WHERE booking_id = $1 AND entry_type = 'completion_escrow_release'
     LIMIT 1`,
    [input.bookingId],
  );

  let entries;
  if (settledCheck.rows.length === 0) {
    entries = [
      {
        accountCode: 'escrow_holding' as const,
        entryType: 'partial_refund_reversal',
        debitMinor: input.amountMinor,
        creditMinor: 0,
        description: `Release escrow for partial refund (${input.reasonCode})`,
      },
      {
        accountCode: 'refund_liability' as const,
        entryType: 'partial_refund_issued',
        debitMinor: 0,
        creditMinor: input.amountMinor,
        description: `Partial refund liability recorded for ${input.reasonCode}`,
      },
    ];
  } else {
    const proratedFeeReversal =
      totalFeeMinor > 0 && totalAmountMinor > 0
        ? Math.round((input.amountMinor * totalFeeMinor) / totalAmountMinor)
        : 0;
    const talentReversal = input.amountMinor - proratedFeeReversal;

    entries = [
      ...(talentReversal > 0
        ? [
            {
              accountCode: 'talent_payable' as const,
              entryType: 'partial_refund_reversal',
              debitMinor: talentReversal,
              creditMinor: 0,
              description: `Reverse talent payable on partial refund (${input.reasonCode})`,
            },
          ]
        : []),
      ...(proratedFeeReversal > 0
        ? [
            {
              accountCode: 'platform_fee_revenue' as const,
              entryType: 'partial_commission_reversal',
              debitMinor: proratedFeeReversal,
              creditMinor: 0,
              description: `Prorated platform fee reversal on ${input.reasonCode}`,
            },
          ]
        : []),
      {
        accountCode: 'refund_liability' as const,
        entryType: 'partial_refund_issued',
        debitMinor: 0,
        creditMinor: input.amountMinor,
        description: `Partial refund liability recorded for ${input.reasonCode}`,
      },
    ];
  }

  await postJournalEntries(client, {
    bookingId: input.bookingId,
    paymentId: payment.id,
    refundId,
    currency: payment.currency,
    entries,
  });

  return { refundId, amountMinor: input.amountMinor };
}

export async function initiateFullRefundForBookingInTx(
  client: PoolClient,
  provider: PaymentProvider,
  input: {
    bookingId: string;
    reasonCode: string;
    initiatedByUserId: string | null;
  },
): Promise<{ refundId: string; amountMinor: number } | null> {
  const payRes = await client.query<{
    id: string;
    provider_payment_id: string | null;
    status: string;
    captured_amount_minor: string;
    refunded_amount_minor: string;
    currency: string;
  }>(
    `SELECT id, provider_payment_id, status, captured_amount_minor::text,
            refunded_amount_minor::text, currency
     FROM payments
     WHERE booking_id = $1 AND status IN ('captured', 'partially_refunded')
     ORDER BY created_at DESC
     LIMIT 1
     FOR UPDATE`,
    [input.bookingId],
  );

  const payment = payRes.rows[0];
  if (!payment) {
    return null;
  }

  const remainingRefundable =
    Number(payment.captured_amount_minor) - Number(payment.refunded_amount_minor);
  if (remainingRefundable <= 0) {
    return null;
  }

  const existingRefund = await client.query<{ id: string }>(
    `SELECT id FROM refunds WHERE payment_id = $1 AND reason_code = $2 LIMIT 1`,
    [payment.id, input.reasonCode],
  );
  if (existingRefund.rows.length > 0) {
    return null;
  }

  const bookingRes = await client.query<{
    platform_fee_minor: string;
    tax_amount_minor: string;
    total_amount_minor: string;
  }>(
    `SELECT platform_fee_minor::text, tax_amount_minor::text, total_amount_minor::text FROM bookings WHERE id = $1`,
    [input.bookingId],
  );
  const bookingRow = bookingRes.rows[0];
  const totalFeeMinor = Number(bookingRow?.platform_fee_minor ?? '0');
  const totalTaxMinor = Number(bookingRow?.tax_amount_minor ?? '0');
  const totalAmountMinor = Number(bookingRow?.total_amount_minor ?? String(remainingRefundable));

  const providerResult = await provider.initiateRefund({
    providerPaymentId: payment.provider_payment_id ?? payment.id,
    amountMinor: remainingRefundable,
    currency: payment.currency,
    reasonCode: input.reasonCode,
  });

  const idempotencyKey = `refund:${payment.id}:${input.reasonCode}:${randomUUID()}`;
  const refundRes = await client.query<{ id: string }>(
    `INSERT INTO refunds (
       payment_id, booking_id, idempotency_key, provider_refund_id,
       reason_code, status, amount_minor, currency, initiated_by_user_id, processed_at
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, CASE WHEN $6 = 'succeeded' THEN now() ELSE NULL END)
     RETURNING id`,
    [
      payment.id,
      input.bookingId,
      idempotencyKey,
      providerResult.providerRefundId,
      input.reasonCode,
      providerResult.status,
      remainingRefundable,
      payment.currency,
      input.initiatedByUserId,
    ],
  );
  const refundId = refundRes.rows[0]!.id;

  const newRefundedTotal = Number(payment.refunded_amount_minor) + remainingRefundable;
  const nextPayStatus =
    newRefundedTotal >= Number(payment.captured_amount_minor) ? 'refunded' : 'partially_refunded';

  await client.query(
    `UPDATE payments
     SET refunded_amount_minor = $2,
         status = $3
     WHERE id = $1`,
    [payment.id, newRefundedTotal, nextPayStatus],
  );

  await client.query(
    `UPDATE bookings SET payment_status = $2 WHERE id = $1`,
    [input.bookingId, nextPayStatus === 'refunded' ? 'refunded' : 'partially_refunded'],
  );

  const settledCheck = await client.query<{ id: string }>(
    `SELECT id FROM financial_ledger_entries
     WHERE booking_id = $1 AND entry_type = 'completion_escrow_release'
     LIMIT 1`,
    [input.bookingId],
  );

  let entries;
  if (settledCheck.rows.length === 0) {
    entries = [
      {
        accountCode: 'escrow_holding' as const,
        entryType: 'refund_reversal',
        debitMinor: remainingRefundable,
        creditMinor: 0,
        description: `Reverse escrow holding on ${input.reasonCode}`,
      },
      {
        accountCode: 'refund_liability' as const,
        entryType: 'refund_issued',
        debitMinor: 0,
        creditMinor: remainingRefundable,
        description: `Refund liability recorded for ${input.reasonCode}`,
      },
    ];
  } else {
    const proratedFeeReversal =
      totalFeeMinor > 0 && totalAmountMinor > 0
        ? Math.round((remainingRefundable * totalFeeMinor) / totalAmountMinor)
        : 0;
    const proratedTaxReversal =
      totalTaxMinor > 0 && totalAmountMinor > 0
        ? Math.round((remainingRefundable * totalTaxMinor) / totalAmountMinor)
        : 0;
    const talentReversal = remainingRefundable - proratedFeeReversal - proratedTaxReversal;

    entries = [
      ...(talentReversal > 0
        ? [
            {
              accountCode: 'talent_payable' as const,
              entryType: 'refund_reversal',
              debitMinor: talentReversal,
              creditMinor: 0,
              description: `Reverse talent payable on ${input.reasonCode}`,
            },
          ]
        : []),
      ...(proratedFeeReversal > 0
        ? [
            {
              accountCode: 'platform_fee_revenue' as const,
              entryType: 'commission_reversal',
              debitMinor: proratedFeeReversal,
              creditMinor: 0,
              description: `Reverse platform fee on ${input.reasonCode}`,
            },
          ]
        : []),
      ...(proratedTaxReversal > 0
        ? [
            {
              accountCode: 'tax_payable' as const,
              entryType: 'gst_reversal',
              debitMinor: proratedTaxReversal,
              creditMinor: 0,
              description: `Reverse GST on ${input.reasonCode}`,
            },
          ]
        : []),
      {
        accountCode: 'refund_liability' as const,
        entryType: 'refund_issued',
        debitMinor: 0,
        creditMinor: remainingRefundable,
        description: `Refund liability recorded for ${input.reasonCode}`,
      },
    ];
  }

  await postJournalEntries(client, {
    bookingId: input.bookingId,
    paymentId: payment.id,
    refundId,
    currency: payment.currency,
    entries,
  });

  return { refundId, amountMinor: remainingRefundable };
}
