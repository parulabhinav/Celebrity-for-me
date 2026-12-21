import { logger } from '../../shared/logger/index.js';
import {
  ResendEmailProvider,
  isResendConfigured,
  type OtpEmailPurpose,
} from '../notifications/resendProvider.js';

export type EmailOtpPurpose = OtpEmailPurpose;

export const otpDelivery = {
  async sendEmailOtp(input: {
    email: string;
    purpose: EmailOtpPurpose;
    code: string;
  }): Promise<void> {
    const apiKey = (process.env.RESEND_API_KEY ?? '').trim();
    const fromEmail = (process.env.RESEND_FROM_EMAIL ?? '').trim() || 'onboarding@resend.dev';

    if (process.env.NODE_ENV !== 'test' && isResendConfigured(apiKey)) {
      const provider = new ResendEmailProvider({
        apiKey,
        fromEmail,
      });
      await provider.sendOtpEmail({
        to: input.email,
        purpose: input.purpose,
        code: input.code,
      });
      return;
    }

    if (!isResendConfigured(apiKey)) {
      logger.warn(
        { email: input.email, purpose: input.purpose },
        'RESEND_API_KEY not set — OTP printed to console only.',
      );
    }

    logger.info(
      { email: input.email, purpose: input.purpose, code: input.code },
      'Email OTP generated (console fallback)',
    );
    if (process.env.NODE_ENV !== 'production') {
      console.info(`[DEV OTP] purpose=${input.purpose} email=${input.email} code=${input.code}`);
    }
  },
};
