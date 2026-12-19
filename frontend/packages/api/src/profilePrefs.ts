import { apiClient } from './apiClient';

const PHONE_KEY_PREFIX = 'cfm_user_phone_';

export function getStoredPhone(userId: string | undefined): string {
  if (typeof window === 'undefined' || !userId) return '';
  return window.localStorage.getItem(`${PHONE_KEY_PREFIX}${userId}`) ?? '';
}

export function setStoredPhone(userId: string | undefined, phone: string): void {
  if (typeof window === 'undefined' || !userId) return;
  const trimmed = phone.trim();
  if (trimmed) {
    window.localStorage.setItem(`${PHONE_KEY_PREFIX}${userId}`, trimmed);
  } else {
    window.localStorage.removeItem(`${PHONE_KEY_PREFIX}${userId}`);
  }
}

export async function updateMyDisplayName(name: string) {
  const res = await apiClient.patch<{
    user: {
      id: string;
      email: string;
      name: string | null;
      roles: string[];
    };
  }>('/api/v1/users/me', { name });
  return res.data.user;
}

export async function requestPasswordResetOtp(email: string) {
  const res = await apiClient.post<{ sent: boolean; message: string }>(
    '/api/v1/auth/otp/request',
    { email, purpose: 'password_reset' },
    { skipAuth: true },
  );
  return res.data;
}

export async function verifyPasswordResetOtp(email: string, code: string) {
  const res = await apiClient.post<{ resetToken: string }>(
    '/api/v1/auth/otp/verify',
    { email, purpose: 'password_reset', code },
    { skipAuth: true },
  );
  return res.data.resetToken;
}

export async function completePasswordReset(input: {
  email: string;
  resetToken: string;
  newPassword: string;
}) {
  const res = await apiClient.post<{ reset: boolean }>(
    '/api/v1/auth/password/reset',
    input,
    { skipAuth: true },
  );
  return res.data;
}
