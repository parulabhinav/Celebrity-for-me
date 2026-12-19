import { Resend } from 'resend';
import { env } from '../../config/env.js';
import { AppError } from '../../shared/errors/index.js';
import { logger } from '../../shared/logger/index.js';
import type {
  EmailNotificationPayload,
  NotificationProvider,
} from './notificationProvider.port.js';

export type OtpEmailPurpose = 'login' | 'verify_email' | 'password_reset';

export function isResendConfigured(apiKey: string | undefined = env.RESEND_API_KEY): boolean {
  if (!apiKey) return false;
  const trimmed = apiKey.trim();
  if (!trimmed) return false;
  if (trimmed === 're_xxxxxxxxx' || trimmed.startsWith('CHANGE_ME')) {
    return false;
  }
  return true;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function otpSubjectForPurpose(purpose: OtpEmailPurpose): string {
  if (purpose === 'password_reset') {
    return 'Your CelebrityForMe password reset code';
  }
  if (purpose === 'verify_email') {
    return 'Verify your email for CelebrityForMe';
  }
  return 'Your CelebrityForMe sign-in verification code';
}

function buildOtpHtml(purpose: OtpEmailPurpose, code: string): string {
  const heading =
    purpose === 'password_reset'
      ? 'Reset Your Password'
      : purpose === 'verify_email'
        ? 'Verify Your Email Address'
        : 'Confirm Your Sign In';

  const actionCopy =
    purpose === 'password_reset'
      ? 'Use the 6-digit verification code below to reset your CelebrityForMe password.'
      : 'Use the 6-digit verification code below to complete your CelebrityForMe email verification.';

  return `
    <div style="font-family: 'Plus Jakarta Sans', Arial, sans-serif; background:#FBF8F5; padding:32px; color:#191B20;">
      <div style="max-width:520px; margin:0 auto; background:#FFFFFF; border:1px solid #EBD7C0; border-radius:16px; padding:32px;">
        <p style="font-size:11px; letter-spacing:2px; text-transform:uppercase; color:#B07A2A; font-weight:700; margin:0 0 8px;">
          CelebrityForMe Concierge
        </p>
        <h1 style="font-size:22px; margin:0 0 12px; color:#0F5244;">${heading}</h1>
        <p style="font-size:14px; line-height:1.6; color:#494A51; margin:0 0 24px;">
          ${actionCopy}
        </p>
        <div style="background:#F7F1E8; border:1px solid #E0C79A; border-radius:12px; padding:18px; text-align:center; margin:0 0 24px;">
          <span style="font-size:32px; font-weight:800; letter-spacing:8px; color:#0F5244;">${escapeHtml(code)}</span>
        </div>
        <p style="font-size:12px; line-height:1.5; color:#6D6E76; margin:0;">
          This code expires in 10 minutes and can only be used once. If you did not request this code, you can safely ignore this email.
        </p>
      </div>
    </div>
  `.trim();
}

export class ResendEmailProvider implements NotificationProvider {
  public readonly providerName = 'resend';
  private readonly client: Resend;
  private readonly fromEmail: string;

  constructor(options?: { apiKey?: string; fromEmail?: string; client?: Resend }) {
    const apiKey = (options?.apiKey ?? env.RESEND_API_KEY).trim();
    if (!options?.client && !isResendConfigured(apiKey)) {
      throw new Error('RESEND_API_KEY must be configured to instantiate ResendEmailProvider');
    }
    this.client = options?.client ?? new Resend(apiKey);
    this.fromEmail = (options?.fromEmail ?? env.RESEND_FROM_EMAIL).trim() || 'onboarding@resend.dev';
  }

  public async sendEmail(input: EmailNotificationPayload): Promise<void> {
    const { data, error } = await this.client.emails.send({
      from: this.fromEmail,
      to: input.to,
      subject: input.subject,
      text: input.body,
      html: `<p>${escapeHtml(input.body).replaceAll('\n', '<br />')}</p>`,
    });

    if (error) {
      logger.error(
        { provider: this.providerName, to: input.to, eventType: input.eventType, error },
        'Resend email delivery failed',
      );
      throw new AppError('EMAIL_DELIVERY_FAILED', 502, `Email delivery failed: ${error.message}`);
    }

    logger.info(
      { provider: this.providerName, to: input.to, eventType: input.eventType, messageId: data?.id },
      'Transactional email dispatched via Resend',
    );
  }

  public async sendOtpEmail(input: {
    to: string;
    purpose: OtpEmailPurpose;
    code: string;
  }): Promise<void> {
    const subject = otpSubjectForPurpose(input.purpose);
    const text = `Your CelebrityForMe verification code is: ${input.code}\n\nThis code expires in 10 minutes.`;
    const html = buildOtpHtml(input.purpose, input.code);

    const { data, error } = await this.client.emails.send({
      from: this.fromEmail,
      to: input.to,
      subject,
      text,
      html,
    });

    if (error) {
      logger.error(
        { provider: this.providerName, to: input.to, purpose: input.purpose, error },
        'Resend OTP email delivery failed',
      );
      throw new AppError('EMAIL_DELIVERY_FAILED', 502, `OTP email delivery failed: ${error.message}`);
    }

    logger.info(
      { provider: this.providerName, to: input.to, purpose: input.purpose, messageId: data?.id },
      'Email OTP sent via Resend',
    );
  }
}
