import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { withTransaction } from '../../config/database.js';
import { env } from '../../config/env.js';
import {
  BusinessRuleError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../../shared/errors/index.js';
import {
  findBookingByIdForUpdate,
  insertBookingStatusHistory,
} from '../bookings/bookings.repository.js';
import { BookingState, fromDbBookingStatus, validateBookingTransition } from '../bookings/bookingStateMachine.js';
import { enqueueJob } from '../jobs/jobRunner.js';
import { postJournalEntries } from '../ledger/ledger.service.js';
import { notifyUserEmail } from '../notifications/notification.service.js';
import { getConfigInt, getConfigJson } from '../platform-config/config_schema.js';
import { RazorpayDisabledAdapter } from '../razorpay/razorpayProviderAdapter.js';
import { MockPaymentProvider } from './mockPaymentProvider.js';
import type { PaymentProvider } from './paymentProvider.port.js';

const platformFeeSchema = z.object({
  default: z.number().int().min(0).max(10000),
});

export function getActivePaymentProvider(): PaymentProvider {
  if (env.PAYMENT_PROVIDER_MODE === 'razorpay') {
    return new RazorpayDisabledAdapter();
  }
  return new MockPaymentProvider();
}

export function getPaymentProviderByName(providerName: string): PaymentProvider {
  if (providerName === 'mock' && env.PAYMENT_PROVIDER_MODE === 'mock') {
    return new MockPaymentProvider();
  }
  if (providerName === 'razorpay') {
    return new RazorpayDisabledAdapter();
  }
  throw new ValidationError(`Unsupported or inactive payment provider: '${providerName}'`);
}

export async function createOrderForBookingInTx(
  client: PoolClient,
  input: {
    bookingId: string;
    bookingReference: string;
    amountMinor: number;
    currency: string;
  },
) {
  const provider = getActivePaymentProvider();
  const order = await provider.createPaymentOrder({
    bookingId: input.bookingId,
    amountMinor: input.amountMinor,
    currency: input.currency,
    receipt: input.bookingReference,
  });

  const idempotencyKey = `pay_order:${input.bookingId}:${randomUUID()}`;
  const payRes = await client.query<{
    id: string;
    provider_name: string;
    provider_order_id: string;
    status: string;
    amount_minor: string;
    currency: string;
  }>(
    `INSERT INTO payments (
       booking_id, idempotency_key, provider_name, provider_order_id,
       status, amount_minor, currency
     ) VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id, provider_name, provider_order_id, status, amount_minor::text, currency`,
    [
      input.bookingId,
      idempotencyKey,
      order.providerName,
      order.providerOrderId,
      order.status,
      input.amountMinor,
      input.currency.toUpperCase(),
    ],
  );

  const row = payRes.rows[0]!;
  return {
    paymentId: row.id,
    providerName: row.provider_name,
    providerOrderId: row.provider_order_id,
    status: row.status,
    amountMinor: Number(row.amount_minor),
    currency: row.currency,
    clientPayload: order.clientPayload,
  };
}

export async function initiatePaymentForBooking(actorUserId: string, bookingId: string) {
  if (!z.string().uuid().safeParse(bookingId).success) {
    throw new ValidationError('Invalid bookingId format', [
      { field: 'bookingId', issue: 'Must be a valid UUID' },
    ]);
  }

  return withTransaction(async (client) => {
    const bookingRes = await client.query<{
      id: string;
      booking_reference: string;
      booking_status: string;
      total_amount_minor: string;
      currency: string;
      customer_user_id: string;
    }>(
      `SELECT b.id, b.booking_reference, b.booking_status,
              b.total_amount_minor::text, b.currency,
              cp.user_id AS customer_user_id
       FROM bookings b
       JOIN customer_profiles cp ON cp.id = b.customer_profile_id
       WHERE b.id = $1
       FOR UPDATE OF b`,
      [bookingId],
    );

    const booking = bookingRes.rows[0];
    if (!booking) {
      throw new NotFoundError('Booking not found');
    }
    if (booking.customer_user_id !== actorUserId) {
      throw new ForbiddenError('Only the booking customer can initiate payment');
    }
    if (booking.booking_status !== 'pending_payment') {
      throw new BusinessRuleError(
        `Cannot initiate payment for booking in status '${booking.booking_status}'`,
        'PAYMENT_INVALID_BOOKING_STATUS',
      );
    }

    const existingPayRes = await client.query<{
      id: string;
      provider_name: string;
      provider_order_id: string;
      status: string;
      amount_minor: string;
      currency: string;
    }>(
      `SELECT id, provider_name, provider_order_id, status, amount_minor::text, currency
       FROM payments
       WHERE booking_id = $1 AND status = 'initiated'
       ORDER BY created_at DESC
       LIMIT 1`,
      [booking.id],
    );

    const existing = existingPayRes.rows[0];
    if (existing) {
      return {
        created: false,
        paymentOrder: {
          paymentId: existing.id,
          providerName: existing.provider_name,
          providerOrderId: existing.provider_order_id,
          status: existing.status,
          amountMinor: Number(existing.amount_minor),
          currency: existing.currency,
          clientPayload: {
            mode: existing.provider_name,
            orderId: existing.provider_order_id,
            amountMinor: Number(existing.amount_minor),
            currency: existing.currency,
            receipt: booking.booking_reference,
          },
        },
      };
    }

    const paymentOrder = await createOrderForBookingInTx(client, {
      bookingId: booking.id,
      bookingReference: booking.booking_reference,
      amountMinor: Number(booking.total_amount_minor),
      currency: booking.currency,
    });

    return { created: true, paymentOrder };
  });
}

export async function processPaymentWebhook(input: {
  providerName: string;
  rawBody: Buffer;
  signatureHeader: string;
}): Promise<
  | { outcome: 'invalid_signature' }
  | { outcome: 'duplicate' }
  | { outcome: 'processed'; eventId: string; eventType: string }
> {
  const provider = getPaymentProviderByName(input.providerName);

  const signatureValid = provider.verifyWebhookSignature(input.rawBody, input.signatureHeader);
  if (!signatureValid) {
    return { outcome: 'invalid_signature' };
  }

  const event = provider.parseWebhookEvent(input.rawBody);
  if (!event.providerEventId) {
    throw new ValidationError('Webhook payload must include eventId');
  }

  const ttlHours = await getConfigInt('talent_response_ttl_hours');
  const feeConfig = await getConfigJson('platform_fee_bps', platformFeeSchema);

  return withTransaction(async (client) => {
    const insertEventRes = await client.query<{ id: string }>(
      `INSERT INTO provider_webhook_events (
         provider_name, provider_event_id, event_type, raw_body, parsed_body,
         signature_header, signature_valid, processing_status
       ) VALUES ($1, $2, $3, $4, $5::jsonb, $6, true, 'received')
       ON CONFLICT (provider_name, provider_event_id) DO NOTHING
       RETURNING id`,
      [
        provider.providerName,
        event.providerEventId,
        event.eventType,
        input.rawBody,
        JSON.stringify(event.parsedBody),
        input.signatureHeader,
      ],
    );

    if (insertEventRes.rows.length === 0) {
      return { outcome: 'duplicate' as const };
    }

    const webhookRowId = insertEventRes.rows[0]!.id;

    await client.query(
      `UPDATE provider_webhook_events
       SET processing_status = 'processing', attempts = attempts + 1
       WHERE id = $1`,
      [webhookRowId],
    );

    if (event.eventType === 'payment.captured') {
      if (!event.providerOrderId) {
        throw new ValidationError('payment.captured webhook requires orderId');
      }

      const payRes = await client.query<{
        id: string;
        booking_id: string;
        status: string;
        amount_minor: string;
        currency: string;
      }>(
        `SELECT id, booking_id, status, amount_minor::text, currency
         FROM payments
         WHERE provider_name = $1 AND provider_order_id = $2
         FOR UPDATE`,
        [provider.providerName, event.providerOrderId],
      );

      const payment = payRes.rows[0];
      if (!payment) {
        throw new NotFoundError(`Payment not found for order '${event.providerOrderId}'`);
      }

      if (payment.status !== 'captured') {
        const capturedAmount = Number(payment.amount_minor);
        const providerPaymentId =
          event.providerPaymentId ?? `pay_mock_${randomUUID().replace(/-/g, '').slice(0, 14)}`;

        await client.query(
          `UPDATE payments
           SET status = 'captured',
               provider_payment_id = $2,
               captured_amount_minor = $3,
               captured_at = now()
           WHERE id = $1`,
          [payment.id, providerPaymentId, capturedAmount],
        );

        await client.query(
          `INSERT INTO payment_attempts (payment_id, provider_payment_id, status, raw_meta_json)
           VALUES ($1, $2, 'captured', $3::jsonb)`,
          [payment.id, providerPaymentId, JSON.stringify(event.parsedBody)],
        );

        const platformFeeMinor = Math.round((capturedAmount * feeConfig.default) / 10000);
        const talentPayableMinor = capturedAmount - platformFeeMinor;

        const journalLines = [
          {
            accountCode: 'customer_clearing' as const,
            entryType: 'payment_capture',
            debitMinor: capturedAmount,
            creditMinor: 0,
            description: `Customer payment captured (${event.providerOrderId})`,
          },
          ...(talentPayableMinor > 0
            ? [
                {
                  accountCode: 'talent_payable' as const,
                  entryType: 'talent_payable_accrual',
                  debitMinor: 0,
                  creditMinor: talentPayableMinor,
                  description: `Talent payable allocated from payment (${event.providerOrderId})`,
                },
              ]
            : []),
          ...(platformFeeMinor > 0
            ? [
                {
                  accountCode: 'platform_fee_revenue' as const,
                  entryType: 'platform_fee_allocation',
                  debitMinor: 0,
                  creditMinor: platformFeeMinor,
                  description: `Platform commission allocated (${feeConfig.default} bps)`,
                },
              ]
            : []),
        ];

        await postJournalEntries(client, {
          bookingId: payment.booking_id,
          paymentId: payment.id,
          currency: payment.currency,
          entries: journalLines,
        });

        const booking = await findBookingByIdForUpdate(client, payment.booking_id);
        if (booking && booking.booking_status === 'pending_payment') {
          const alreadyAcceptedByTalent = booking.talent_responded_at !== null;
          const targetState = alreadyAcceptedByTalent
            ? BookingState.ACCEPTED
            : BookingState.PENDING_TALENT_DECISION;

          const { nextDbStatus } = validateBookingTransition({
            fromState: fromDbBookingStatus(booking.booking_status),
            toState: targetState,
            actorRole: 'system',
          });

          const deadlineAt = alreadyAcceptedByTalent
            ? booking.talent_response_deadline_at
            : new Date(Date.now() + ttlHours * 60 * 60 * 1000);

          await client.query(
            `UPDATE bookings
             SET booking_status = $2,
                 platform_fee_minor = $3,
                 payment_confirmed_at = now(),
                 talent_response_deadline_at = $4
             WHERE id = $1`,
            [booking.id, nextDbStatus, platformFeeMinor, deadlineAt],
          );

          await insertBookingStatusHistory(client, {
            bookingId: booking.id,
            fromStatus: booking.booking_status,
            toStatus: nextDbStatus,
            actorUserId: null,
            actorType: 'system',
            reason: alreadyAcceptedByTalent
              ? `Payment captured via ${provider.providerName} webhook; accepted booking confirmed`
              : `Payment captured via ${provider.providerName} webhook; 24h talent decision window opened`,
            metadata: { providerEventId: event.providerEventId },
          });

          if (!alreadyAcceptedByTalent && deadlineAt) {
            await enqueueJob(client, {
              jobType: 'booking_expiry',
              idempotencyKey: `booking_expiry:${booking.id}`,
              payload: { bookingId: booking.id },
              runAt: deadlineAt,
            });
          }

          const parties = await client.query<{ cust_user_id: string; talent_user_id: string }>(
            `SELECT cp.user_id AS cust_user_id, ta.user_id AS talent_user_id
             FROM bookings b
             JOIN customer_profiles cp ON cp.id = b.customer_profile_id
             JOIN talent_accounts ta ON ta.id = b.talent_account_id
             WHERE b.id = $1`,
            [booking.id],
          );
          const party = parties.rows[0];
          if (party) {
            await notifyUserEmail(
              {
                userId: party.cust_user_id,
                eventType: 'PAYMENT_CAPTURED',
                title: `Payment confirmed for booking ${booking.booking_reference}`,
                body: alreadyAcceptedByTalent
                  ? `Your payment for booking ${booking.booking_reference} has been captured and your accepted session is now confirmed.`
                  : `Your payment for booking ${booking.booking_reference} has been captured. The talent has 24 hours to respond.`,
                payload: { bookingId: booking.id },
              },
              client,
            );
            await notifyUserEmail(
              {
                userId: party.talent_user_id,
                eventType: alreadyAcceptedByTalent
                  ? 'BOOKING_CONFIRMED_PAID'
                  : 'BOOKING_NEW_PAID_REQUEST',
                title: alreadyAcceptedByTalent
                  ? `Payment completed for accepted booking ${booking.booking_reference}`
                  : `New paid booking request ${booking.booking_reference}`,
                body: alreadyAcceptedByTalent
                  ? `Patron completed escrow payment for ${booking.booking_reference}. You can now proceed with fulfilment.`
                  : `You have a new paid booking request (${booking.booking_reference}). Please accept or reject within 24 hours.`,
                payload: { bookingId: booking.id },
              },
              client,
            );
          }
        }
      }
    } else if (event.eventType === 'payment.failed' && event.providerOrderId) {
      await client.query(
        `UPDATE payments
         SET status = 'failed'
         WHERE provider_name = $1 AND provider_order_id = $2 AND status = 'initiated'`,
        [provider.providerName, event.providerOrderId],
      );
    } else if (event.eventType === 'refund.succeeded' && event.providerRefundId) {
      await client.query(
        `UPDATE refunds
         SET status = 'succeeded', processed_at = COALESCE(processed_at, now())
         WHERE provider_refund_id = $1 AND status <> 'succeeded'`,
        [event.providerRefundId],
      );
    }

    await client.query(
      `UPDATE provider_webhook_events
       SET processing_status = 'processed', processed_at = now()
       WHERE id = $1`,
      [webhookRowId],
    );

    return {
      outcome: 'processed' as const,
      eventId: event.providerEventId,
      eventType: event.eventType,
    };
  });
}
