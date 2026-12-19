import { z } from 'zod';

export const registerSchema = z.object({
  email: z.string().trim().email('Valid email is required'),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  name: z.string().trim().min(1).max(120).optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required'),
  password: z.string().min(1, 'Password is required'),
  expectedRole: z
    .enum(['customer', 'user', 'celebrity', 'talent', 'manager', 'talent_manager', 'admin'])
    .optional(),
  totpCode: z.string().regex(/^\d{6}$/, 'TOTP code must be 6 digits').optional(),
  deviceName: z.string().trim().max(120).optional(),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(1, 'refreshToken is required'),
});

export const logoutSchema = z.object({
  refreshToken: z.string().min(1).optional(),
});

// Email-only OTP enforcement for Phase 4; phone/SMS OTP is explicitly out of scope.
export const otpRequestSchema = z
  .object({
    email: z.string().trim().email('Valid email address is required for OTP'),
    purpose: z.enum(['login', 'verify_email', 'password_reset']),
  })
  .strict();

export const otpVerifySchema = z
  .object({
    email: z.string().trim().email('Valid email address is required'),
    purpose: z.enum(['login', 'verify_email', 'password_reset']),
    code: z.string().regex(/^\d{6}$/, 'OTP code must be 6 digits'),
    totpCode: z.string().regex(/^\d{6}$/, 'TOTP code must be 6 digits').optional(),
    deviceName: z.string().trim().max(120).optional(),
  })
  .strict();

export const passwordResetSchema = z
  .object({
    email: z.string().trim().email('Valid email address is required'),
    resetToken: z.string().min(1, 'resetToken is required'),
    newPassword: z.string().min(8, 'New password must be at least 8 characters').max(128),
  })
  .strict();
