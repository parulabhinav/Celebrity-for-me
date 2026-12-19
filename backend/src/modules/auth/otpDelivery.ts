import { logger } from '../../shared/logger/index.js';

export type EmailOtpPurpose = 'login' | 'verify_email' | 'password_reset';

export const otpDelivery = {
  async sendEmailOtp(input: {
    email: string;
    purpose: EmailOtpPurpose;
    code: string;
  }): Promise<void> {
    // Phase 4: Log email OTP via Pino (masked in production, logged in dev for local testing).
    // Real email provider integration moves to Phase 5 notifications module.
    logger.info(
      { email: input.email, purpose: input.purpose, code: input.code },
      'Email OTP generated (Phase 4 console/logger delivery)',
    );
  },
};
