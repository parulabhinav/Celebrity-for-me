import { Resend } from 'resend';
import { AppError } from '../../shared/errors/index.js';
import { logger } from '../../shared/logger/index.js';
import type {
  EmailNotificationPayload,
  NotificationProvider,
} from './notificationProvider.port.js';

export type OtpEmailPurpose = 'login' | 'verify_email' | 'password_reset';

export const OTP_EMAIL_SUBJECT = 'Your CelebrityForMe Verification Code';

export function isResendConfigured(
  apiKey: string | undefined = process.env.RESEND_API_KEY,
): boolean {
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

function formatPurposeLabel(purpose: string): string {
  if (purpose === 'password_reset') return 'Password Reset Request';
  if (purpose === 'verify_email') return 'Email Verification';
  if (purpose === 'login') return 'Sign-In Verification';
  return 'Account Verification';
}

export function buildOtpEmailHtml(otp: string, purpose: string): string {
  const safeOtp = escapeHtml(otp);
  const safePurpose = escapeHtml(formatPurposeLabel(purpose));

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${OTP_EMAIL_SUBJECT}</title>
</head>
<body style="margin:0;padding:0;background-color:#FBF8F5;color:#1A1B1F;font-family:'Plus Jakarta Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#FBF8F5;padding:36px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:560px;background-color:#FFFFFF;border:1px solid #E5DEC9;border-radius:16px;overflow:hidden;">
          <tr>
            <td style="background-color:#0F5244;padding:28px 32px;text-align:left;">
              <p style="margin:0 0 6px 0;font-family:'Outfit','Plus Jakarta Sans',Arial,sans-serif;font-size:11px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:#F3D8A2;">
                Haute Concierge · ${safePurpose}
              </p>
              <h1 style="margin:0;font-family:'Outfit','Plus Jakarta Sans',Arial,sans-serif;font-size:24px;font-weight:700;letter-spacing:-0.01em;color:#FFFFFF;">
                CelebrityForMe
              </h1>
            </td>
          </tr>
          <tr>
            <td style="padding:32px;color:#1A1B1F;">
              <p style="margin:0 0 16px 0;font-size:15px;line-height:1.6;color:#1A1B1F;font-weight:600;">
                Dear Valued Patron,
              </p>
              <p style="margin:0 0 24px 0;font-size:14px;line-height:1.65;color:#1A1B1F;">
                Thank you for choosing CelebrityForMe. Your verification code is:
              </p>
              <div style="background-color:#FBF8F5;border:2px solid #0F5244;border-radius:12px;padding:20px 16px;text-align:center;margin:0 0 24px 0;">
                <span style="font-family:'Outfit','Plus Jakarta Sans',monospace;font-size:28px;font-weight:800;letter-spacing:8px;color:#0F5244;">
                  ${safeOtp}
                </span>
              </div>
              <p style="margin:0 0 12px 0;font-size:13px;line-height:1.6;color:#1A1B1F;">
                This code is valid for 10 minutes. If you did not request this code, please ignore this email.
              </p>
              <p style="margin:0;padding:12px 14px;background-color:#FBF8F5;border-left:3px solid #0F5244;border-radius:6px;font-size:12px;line-height:1.5;color:#1A1B1F;">
                <strong>Security Note:</strong> For your security, never share this code with anyone.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:20px 32px;background-color:#FBF8F5;border-top:1px solid #EAE2D3;text-align:center;">
              <p style="margin:0 0 6px 0;font-family:'Outfit','Plus Jakarta Sans',Arial,sans-serif;font-size:12px;font-weight:600;color:#0F5244;">
                CelebrityForMe — India's Premier Celebrity Booking Marketplace
              </p>
              <p style="margin:0;font-size:11px;color:#575A63;">
                Concierge Support: support@celebrityforme.com
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`.trim();
}

interface ResendErrorLike {
  name?: string;
  message?: string;
  statusCode?: number | null;
}

function logResendError(
  context: { to: string; from: string; eventType?: string; purpose?: string },
  error: ResendErrorLike,
): void {
  const statusCode = error.statusCode ?? null;
  logger.error(
    {
      provider: 'resend',
      to: context.to,
      from: context.from,
      eventType: context.eventType,
      purpose: context.purpose,
      errorName: error.name,
      errorMessage: error.message,
      statusCode,
    },
    'Resend email delivery failed',
  );

  if (statusCode === 403) {
    logger.warn(
      {
        provider: 'resend',
        to: context.to,
        from: context.from,
        statusCode,
      },
      'Resend sandbox: verify a domain or send to your Resend account email.',
    );
  }
}

export class ResendEmailProvider implements NotificationProvider {
  public readonly providerName = 'resend';
  private readonly client: Resend;
  private readonly fromEmail: string;

  constructor(options?: { apiKey?: string; fromEmail?: string; client?: Resend }) {
    const apiKey = (options?.apiKey ?? process.env.RESEND_API_KEY ?? '').trim();
    if (!options?.client && !isResendConfigured(apiKey)) {
      throw new Error('RESEND_API_KEY must be configured to instantiate ResendEmailProvider');
    }
    this.client = options?.client ?? new Resend(apiKey);
    const configuredFrom = (options?.fromEmail ?? process.env.RESEND_FROM_EMAIL ?? '').trim();
    this.fromEmail = configuredFrom || 'onboarding@resend.dev';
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
      logResendError(
        { to: input.to, from: this.fromEmail, eventType: input.eventType },
        error as ResendErrorLike,
      );
      throw new AppError('EMAIL_DELIVERY_FAILED', 502, `Email delivery failed: ${error.message}`);
    }

    logger.info(
      {
        provider: this.providerName,
        to: input.to,
        from: this.fromEmail,
        eventType: input.eventType,
        messageId: data?.id,
      },
      'Transactional email dispatched via Resend',
    );
  }

  public async sendOtpEmail(input: {
    to: string;
    purpose: OtpEmailPurpose;
    code: string;
  }): Promise<void> {
    const subject = OTP_EMAIL_SUBJECT;
    const text = `Dear Valued Patron,\n\nThank you for choosing CelebrityForMe. Your verification code is: ${input.code}\n\nThis code is valid for 10 minutes. For your security, never share this code with anyone.`;
    const html = buildOtpEmailHtml(input.code, input.purpose);

    const { data, error } = await this.client.emails.send({
      from: this.fromEmail,
      to: input.to,
      subject,
      text,
      html,
    });

    if (error) {
      logResendError(
        { to: input.to, from: this.fromEmail, purpose: input.purpose },
        error as ResendErrorLike,
      );
      throw new AppError('EMAIL_DELIVERY_FAILED', 502, `OTP email delivery failed: ${error.message}`);
    }

    logger.info(
      {
        provider: this.providerName,
        to: input.to,
        from: this.fromEmail,
        purpose: input.purpose,
        messageId: data?.id,
      },
      'Email OTP sent via Resend',
    );
  }
}
