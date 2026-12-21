import { describe, expect, it, vi } from 'vitest';
import {
  OTP_EMAIL_SUBJECT,
  ResendEmailProvider,
  buildOtpEmailHtml,
  isResendConfigured,
} from '../../src/modules/notifications/resendProvider.js';
import { logger } from '../../src/shared/logger/index.js';

describe('ResendEmailProvider unit tests', () => {
  it('recognizes placeholder and empty API keys as unconfigured', () => {
    expect(isResendConfigured('')).toBe(false);
    expect(isResendConfigured('   ')).toBe(false);
    expect(isResendConfigured('re_xxxxxxxxx')).toBe(false);
    expect(isResendConfigured('CHANGE_ME')).toBe(false);
    expect(isResendConfigured('re_live_123456789')).toBe(true);
  });

  it('builds formal Golden Hour Luminescence HTML template with inline CSS', () => {
    const html = buildOtpEmailHtml('482910', 'verify_email');
    expect(html).toContain('#FBF8F5');
    expect(html).toContain('#0F5244');
    expect(html).toContain('#1A1B1F');
    expect(html).toContain('Dear Valued Patron,');
    expect(html).toContain('482910');
    expect(html).toContain('This code is valid for 10 minutes');
    expect(html).toContain('never share this code with anyone');
    expect(html).toContain("India's Premier Celebrity Booking Marketplace");
  });

  it('dispatches 6-digit OTP code via Resend SDK client with configured from address and formal subject', async () => {
    const sendMock = vi.fn().mockResolvedValue({ data: { id: 'msg_123' }, error: null });
    const fakeClient = { emails: { send: sendMock } } as unknown as NonNullable<
      ConstructorParameters<typeof ResendEmailProvider>[0]
    >['client'];

    const provider = new ResendEmailProvider({
      fromEmail: 'onboarding@resend.dev',
      client: fakeClient,
    });

    await provider.sendOtpEmail({
      to: 'patron@example.com',
      purpose: 'verify_email',
      code: '482910',
    });

    expect(sendMock).toHaveBeenCalledTimes(1);
    const payload = sendMock.mock.calls[0]?.[0];
    expect(payload.from).toBe('onboarding@resend.dev');
    expect(payload.to).toBe('patron@example.com');
    expect(payload.subject).toBe(OTP_EMAIL_SUBJECT);
    expect(payload.text).toContain('482910');
    expect(payload.html).toContain('482910');
  });

  it('logs error.name, error.message, error.statusCode and sandbox hint on 403 errors', async () => {
    const errorSpy = vi.spyOn(logger, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(logger, 'warn').mockImplementation(() => {});
    const sendMock = vi.fn().mockResolvedValue({
      data: null,
      error: {
        name: 'validation_error',
        message: 'You can only send testing emails to your own email address.',
        statusCode: 403,
      },
    });
    const fakeClient = { emails: { send: sendMock } } as unknown as NonNullable<
      ConstructorParameters<typeof ResendEmailProvider>[0]
    >['client'];

    const provider = new ResendEmailProvider({
      fromEmail: 'onboarding@resend.dev',
      client: fakeClient,
    });

    await expect(
      provider.sendOtpEmail({
        to: 'other-user@example.com',
        purpose: 'verify_email',
        code: '482910',
      }),
    ).rejects.toThrow('OTP email delivery failed');

    expect(errorSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        errorName: 'validation_error',
        errorMessage: 'You can only send testing emails to your own email address.',
        statusCode: 403,
      }),
      'Resend email delivery failed',
    );
    expect(warnSpy).toHaveBeenCalledWith(
      expect.objectContaining({ statusCode: 403 }),
      'Resend sandbox: verify a domain or send to your Resend account email.',
    );

    errorSpy.mockRestore();
    warnSpy.mockRestore();
  });
});
