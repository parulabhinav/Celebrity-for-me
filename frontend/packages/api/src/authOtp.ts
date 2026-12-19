import { apiClient } from './apiClient';
import type { AuthUser } from './AuthContext';

export interface CompleteRegistrationInput {
  email: string;
  registrationToken: string;
  password: string;
  confirmPassword: string;
  name?: string;
  deviceName?: string;
}

export interface CompleteRegistrationResponseData {
  accessToken: string;
  refreshToken: string;
  tokenType: string;
  expiresIn: string;
  user: AuthUser;
}

export async function requestRegistrationOtp(email: string): Promise<{ sent: boolean; message: string }> {
  const res = await apiClient.post<{ sent: boolean; message: string }>(
    '/api/v1/auth/register/request-otp',
    { email },
    { skipAuth: true },
  );
  return res.data;
}

export async function verifyRegistrationOtp(
  email: string,
  otp: string,
): Promise<{ verified: boolean; registrationToken: string }> {
  const res = await apiClient.post<{ verified: boolean; registrationToken: string }>(
    '/api/v1/auth/register/verify-otp',
    { email, otp },
    { skipAuth: true },
  );
  return res.data;
}

export async function completeRegistrationWithOtp(
  input: CompleteRegistrationInput,
): Promise<CompleteRegistrationResponseData> {
  const res = await apiClient.post<CompleteRegistrationResponseData>(
    '/api/v1/auth/register/complete',
    input,
    { skipAuth: true },
  );
  return res.data;
}

export async function requestPasswordResetOtp(
  email: string,
): Promise<{ sent: boolean; message: string }> {
  const res = await apiClient.post<{ sent: boolean; message: string }>(
    '/api/v1/auth/password-reset/request-otp',
    { email },
    { skipAuth: true },
  );
  return res.data;
}

export async function verifyPasswordResetOtp(
  email: string,
  otp: string,
): Promise<{ verified: boolean; resetToken: string }> {
  const res = await apiClient.post<{ verified: boolean; resetToken: string }>(
    '/api/v1/auth/password-reset/verify-otp',
    { email, otp },
    { skipAuth: true },
  );
  return res.data;
}

export async function completePasswordResetWithOtp(input: {
  email: string;
  resetToken: string;
  password: string;
  confirmPassword: string;
}): Promise<{ reset: boolean }> {
  const res = await apiClient.post<{ reset: boolean }>(
    '/api/v1/auth/password-reset/complete',
    input,
    { skipAuth: true },
  );
  return res.data;
}
