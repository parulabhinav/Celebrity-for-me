import { describe, expect, it, vi } from 'vitest';
import {
  ResendEmailProvider,
  isResendConfigured,
} from '../../src/modules/notifications/resendProvider.js';

describe('ResendEmailProvider unit tests', () => {
  it('recognizes placeholder and empty API keys as unconfigured', () => {
    expect(isResendConfigured('')).toBe(false);
    expect(isResendConfigured('   ')).toBe(false);
    expect(isResendConfigured('re_xxxxxxxxx')).toBe(false);
    expect(isResendConfigured('CHANGE_ME')).toBe(false);
    expect(isResendConfigured('re_live_123456789')).toBe(true);
  });

  it('dispatches 6-digit OTP code via Resend SDK client with configured from address', async () => {
    const sendMock = vi.fn().mockResolvedValue({ data: { id: 'msg_123' }, error: null });
    const fakeClient = { emails: { send: sendMock } } as unknown as ConstructorParameters<
      typeof ResendEmailProvider
    >[0]['client'];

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
    expect(payload.text).toContain('482910');
    expect(payload.html).toContain('482910');
  });
});
