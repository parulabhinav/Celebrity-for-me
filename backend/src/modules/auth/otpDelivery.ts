import { env } from '../../config/env.js';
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
    if (env.NODE_ENV !== 'test' && isResendConfigured(env.RESEND_API_KEY)) {
      const provider = new ResendEmailProvider({
        apiKey: env.RESEND_API_KEY,
        fromEmail: env.RESEND_FROM_EMAIL,
      });
      await provider.sendOtpEmail({
        to: input.email,
        purpose: input.purpose,
        code: input.code,
      });
      return;
    }

    logger.info(
      { email: input.email, purpose: input.purpose, code: input.code },
      'Email OTP generated (dev console/logger fallback)',
    );
    if (env.NODE_ENV === 'development') {
      console.info(`[DEV OTP] purpose=${input.purpose} email=${input.email} code=${input.code}`);
    }
  },
};
