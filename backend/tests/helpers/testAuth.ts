import request from 'supertest';
import { vi } from 'vitest';
import app from '../../src/app.js';
import { otpDelivery } from '../../src/modules/auth/otpDelivery.js';

export async function registerVerifiedViaOtp(input: {
  email: string;
  password: string;
  name?: string;
  deviceName?: string;
}): Promise<{
  user: { id: string; email: string; name: string | null; roles: string[] };
  accessToken: string;
  refreshToken: string;
}> {
  let capturedOtp = '';
  const spy = vi.spyOn(otpDelivery, 'sendEmailOtp').mockImplementationOnce(async (payload) => {
    capturedOtp = payload.code;
  });

  try {
    const reqOtpRes = await request(app)
      .post('/api/v1/auth/register/request-otp')
      .send({ email: input.email });
    if (reqOtpRes.status !== 200) {
      throw new Error(
        `register/request-otp failed (${reqOtpRes.status}): ${JSON.stringify(reqOtpRes.body)}`,
      );
    }
  } finally {
    spy.mockRestore();
  }

  const verifyRes = await request(app)
    .post('/api/v1/auth/register/verify-otp')
    .send({ email: input.email, otp: capturedOtp });
  if (verifyRes.status !== 200) {
    throw new Error(
      `register/verify-otp failed (${verifyRes.status}): ${JSON.stringify(verifyRes.body)}`,
    );
  }

  const completeRes = await request(app)
    .post('/api/v1/auth/register/complete')
    .send({
      email: input.email,
      registrationToken: verifyRes.body.data.registrationToken,
      password: input.password,
      confirmPassword: input.password,
      ...(input.name ? { name: input.name } : {}),
      ...(input.deviceName ? { deviceName: input.deviceName } : {}),
    });
  if (completeRes.status !== 201) {
    throw new Error(
      `register/complete failed (${completeRes.status}): ${JSON.stringify(completeRes.body)}`,
    );
  }

  return completeRes.body.data as {
    user: { id: string; email: string; name: string | null; roles: string[] };
    accessToken: string;
    refreshToken: string;
  };
}
