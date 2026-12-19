import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { env } from '../../config/env.js';
import { ValidationError } from '../../shared/errors/index.js';
import type {
  CapturePaymentInput,
  CreatePaymentOrderInput,
  InitiateRefundInput,
  NormalizedWebhookEvent,
  PaymentProvider,
  ProviderCaptureResult,
  ProviderOrderResult,
  ProviderPaymentStatus,
  ProviderRefundResult,
} from './paymentProvider.port.js';

export class MockPaymentProvider implements PaymentProvider {
  public readonly providerName = 'mock';

  public async createPaymentOrder(input: CreatePaymentOrderInput): Promise<ProviderOrderResult> {
    const providerOrderId = `order_mock_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
    return {
      providerName: this.providerName,
      providerOrderId,
      status: 'initiated',
      clientPayload: {
        mode: 'mock',
        orderId: providerOrderId,
        amountMinor: input.amountMinor,
        currency: input.currency,
        receipt: input.receipt,
      },
    };
  }

  public async fetchPaymentStatus(orderId: string): Promise<ProviderPaymentStatus> {
    return {
      providerOrderId: orderId,
      providerPaymentId: null,
      status: 'initiated',
      amountMinor: 0,
    };
  }

  public async capturePayment(input: CapturePaymentInput): Promise<ProviderCaptureResult> {
    return {
      providerPaymentId: input.providerPaymentId,
      status: 'captured',
    };
  }

  public async initiateRefund(_input: InitiateRefundInput): Promise<ProviderRefundResult> {
    return {
      providerRefundId: `rfnd_mock_${randomUUID().replace(/-/g, '').slice(0, 16)}`,
      status: 'succeeded',
    };
  }

  public verifyWebhookSignature(rawBody: Buffer, signatureHeader: string): boolean {
    if (!signatureHeader || signatureHeader.trim().length === 0) {
      return false;
    }
    const expectedHex = createHmac('sha256', env.MOCK_WEBHOOK_SECRET)
      .update(rawBody)
      .digest('hex');

    const expectedBuf = Buffer.from(expectedHex, 'hex');
    let providedBuf: Buffer;
    try {
      providedBuf = Buffer.from(signatureHeader.trim(), 'hex');
    } catch {
      return false;
    }

    if (providedBuf.length !== expectedBuf.length || expectedBuf.length === 0) {
      return false;
    }
    return timingSafeEqual(expectedBuf, providedBuf);
  }

  public parseWebhookEvent(rawBody: Buffer): NormalizedWebhookEvent {
    let parsedRaw: unknown;
    try {
      parsedRaw = JSON.parse(rawBody.toString('utf8'));
    } catch {
      throw new ValidationError('Malformed webhook JSON payload');
    }

    if (!parsedRaw || typeof parsedRaw !== 'object' || Array.isArray(parsedRaw)) {
      throw new ValidationError('Webhook JSON payload must be a JSON object');
    }

    const parsed = parsedRaw as Record<string, unknown>;
    const providerEventId = String(parsed['eventId'] ?? parsed['id'] ?? '');
    const rawEventType = String(parsed['event'] ?? 'unknown');

    const eventType =
      rawEventType === 'payment.captured' ||
      rawEventType === 'payment.failed' ||
      rawEventType === 'refund.succeeded'
        ? rawEventType
        : 'unknown';

    const payload = (parsed['payload'] as Record<string, unknown> | undefined) ?? parsed;

    return {
      providerEventId,
      eventType,
      providerOrderId: typeof payload['orderId'] === 'string' ? payload['orderId'] : null,
      providerPaymentId: typeof payload['paymentId'] === 'string' ? payload['paymentId'] : null,
      providerRefundId: typeof payload['refundId'] === 'string' ? payload['refundId'] : null,
      amountMinor: typeof payload['amountMinor'] === 'number' ? payload['amountMinor'] : null,
      currency: typeof payload['currency'] === 'string' ? payload['currency'] : null,
      parsedBody: parsed,
    };
  }
}
