import { ProviderUnconfiguredError } from '../../shared/errors/index.js';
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
} from '../payments/paymentProvider.port.js';

/**
 * Isolated Razorpay adapter boundary.
 * Live API calls remain disabled until the 8-point Razorpay Escrow verification gate
 * in docs/PAYMENT_AND_RAZORPAY_INTEGRATION.md is completed and verified.
 */
export class RazorpayDisabledAdapter implements PaymentProvider {
  public readonly providerName = 'razorpay';

  private unconfigured(): never {
    throw new ProviderUnconfiguredError(
      'Razorpay Escrow live integration is pending provider onboarding and 8-point verification.',
    );
  }

  public async createPaymentOrder(_input: CreatePaymentOrderInput): Promise<ProviderOrderResult> {
    this.unconfigured();
  }

  public async fetchPaymentStatus(_orderId: string): Promise<ProviderPaymentStatus> {
    this.unconfigured();
  }

  public async capturePayment(_input: CapturePaymentInput): Promise<ProviderCaptureResult> {
    this.unconfigured();
  }

  public async initiateRefund(_input: InitiateRefundInput): Promise<ProviderRefundResult> {
    this.unconfigured();
  }

  public verifyWebhookSignature(_rawBody: Buffer, _signatureHeader: string): boolean {
    return false;
  }

  public parseWebhookEvent(_rawBody: Buffer): NormalizedWebhookEvent {
    this.unconfigured();
  }
}
