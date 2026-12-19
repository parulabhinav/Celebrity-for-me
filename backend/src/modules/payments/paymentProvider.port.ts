export interface CreatePaymentOrderInput {
  bookingId: string;
  amountMinor: number;
  currency: string;
  receipt: string;
}

export interface ProviderOrderResult {
  providerName: string;
  providerOrderId: string;
  status: 'initiated' | 'requires_action';
  clientPayload: Record<string, unknown>;
}

export interface ProviderPaymentStatus {
  providerOrderId: string;
  providerPaymentId: string | null;
  status: 'initiated' | 'authorized' | 'captured' | 'failed';
  amountMinor: number;
}

export interface CapturePaymentInput {
  providerOrderId: string;
  providerPaymentId: string;
  amountMinor: number;
  currency: string;
}

export interface ProviderCaptureResult {
  providerPaymentId: string;
  status: 'captured';
}

export interface InitiateRefundInput {
  providerPaymentId: string;
  amountMinor: number;
  currency: string;
  reasonCode: string;
}

export interface ProviderRefundResult {
  providerRefundId: string;
  status: 'pending' | 'succeeded';
}

export interface NormalizedWebhookEvent {
  providerEventId: string;
  eventType: 'payment.captured' | 'payment.failed' | 'refund.succeeded' | 'unknown';
  providerOrderId: string | null;
  providerPaymentId: string | null;
  providerRefundId: string | null;
  amountMinor: number | null;
  currency: string | null;
  parsedBody: Record<string, unknown>;
}

export interface PaymentProvider {
  readonly providerName: string;
  createPaymentOrder(input: CreatePaymentOrderInput): Promise<ProviderOrderResult>;
  fetchPaymentStatus(orderId: string): Promise<ProviderPaymentStatus>;
  capturePayment(input: CapturePaymentInput): Promise<ProviderCaptureResult>;
  initiateRefund(input: InitiateRefundInput): Promise<ProviderRefundResult>;
  verifyWebhookSignature(rawBody: Buffer, signatureHeader: string): boolean;
  parseWebhookEvent(rawBody: Buffer): NormalizedWebhookEvent;
}
