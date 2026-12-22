import dotenv from 'dotenv';
import { z } from 'zod';

const rawNodeEnv = process.env.NODE_ENV ?? 'development';
if (rawNodeEnv === 'development' || rawNodeEnv === 'test') {
  dotenv.config();
}

const booleanFromEnv = z
  .union([z.boolean(), z.string()])
  .transform((val, ctx) => {
    if (typeof val === 'boolean') return val;
    const normalized = val.trim().toLowerCase();
    if (normalized === 'true' || normalized === '1') return true;
    if (normalized === 'false' || normalized === '0' || normalized === '') return false;
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: `Invalid boolean value: ${val}` });
    return z.NEVER;
  });

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'staging', 'production']).default('development'),
    APP_NAME: z.string().min(1).default('celebrityforme-api'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    ALLOWED_ORIGINS: z.string().default(''),

    DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
    TEST_DATABASE_URL: z.string().optional(),
    MIGRATION_DATABASE_URL: z.string().optional(),
    DATABASE_SSL: booleanFromEnv.default(false),
    DATABASE_SSL_REJECT_UNAUTHORIZED: booleanFromEnv.default(true),
    DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(20),

    JWT_ACCESS_SECRET: z.string().min(1, 'JWT_ACCESS_SECRET is required'),
    JWT_ACCESS_TTL: z.string().min(1).default('15m'),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),
    OTP_HMAC_SECRET: z.string().min(1, 'OTP_HMAC_SECRET is required'),
    ADMIN_BOOTSTRAP_SECRET: z.string().optional().default(''),
    ENCRYPTION_KEY_32_BYTES: z
      .string()
      .regex(/^[0-9a-fA-F]{64}$/, 'ENCRYPTION_KEY_32_BYTES must be a 64-character hex string (32 bytes)')
      .optional(),

    PAYMENT_PROVIDER_MODE: z.enum(['mock', 'razorpay']).default('mock'),
    MOCK_WEBHOOK_SECRET: z.string().min(1).default('mock_webhook_secret_dev_only'),
    RAZORPAY_KEY_ID: z.string().optional().default(''),
    RAZORPAY_KEY_SECRET: z.string().optional().default(''),
    RAZORPAY_WEBHOOK_SECRET: z.string().optional().default(''),

    RESEND_API_KEY: z.string().optional().default(''),
    RESEND_FROM_EMAIL: z.string().trim().min(1).default('onboarding@resend.dev'),

    BOOKING_FLOW_MODE: z.enum(['PAY_FIRST', 'ACCEPT_FIRST']).default('ACCEPT_FIRST'),
    AVAILABILITY_WINDOW_MODE: z.enum(['ROLLING_7_DAYS', 'NEXT_MON_SUN']).default('ROLLING_7_DAYS'),

    STORAGE_PROVIDER: z.enum(['local', 'dbbyte']).default('local'),
    DBBYTE_ENDPOINT: z.string().trim().default('https://s3.dbbyte.com'),
    DBBYTE_REGION: z.string().trim().default('auto'),
    DBBYTE_ACCESS_KEY_ID: z.string().optional().default(''),
    DBBYTE_SECRET_ACCESS_KEY: z.string().optional().default(''),
    DBBYTE_BUCKET: z.string().optional().default(''),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === 'test' && (!data.TEST_DATABASE_URL || data.TEST_DATABASE_URL.trim() === '')) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['TEST_DATABASE_URL'],
        message: 'TEST_DATABASE_URL is required when NODE_ENV=test',
      });
    }

    if (
      (data.NODE_ENV === 'staging' || data.NODE_ENV === 'production') &&
      !data.ENCRYPTION_KEY_32_BYTES
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['ENCRYPTION_KEY_32_BYTES'],
        message: 'ENCRYPTION_KEY_32_BYTES is required in staging/production',
      });
    }

    if (data.PAYMENT_PROVIDER_MODE === 'razorpay') {
      if (!data.RAZORPAY_KEY_ID.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['RAZORPAY_KEY_ID'],
          message: 'RAZORPAY_KEY_ID is required when PAYMENT_PROVIDER_MODE=razorpay',
        });
      }
      if (!data.RAZORPAY_KEY_SECRET.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['RAZORPAY_KEY_SECRET'],
          message: 'RAZORPAY_KEY_SECRET is required when PAYMENT_PROVIDER_MODE=razorpay',
        });
      }
      if (!data.RAZORPAY_WEBHOOK_SECRET.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['RAZORPAY_WEBHOOK_SECRET'],
          message: 'RAZORPAY_WEBHOOK_SECRET is required when PAYMENT_PROVIDER_MODE=razorpay',
        });
      }
    }
  });

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues
    .map((issue) => `  - ${issue.path.join('.') || 'env'}: ${issue.message}`)
    .join('\n');
  console.error(`Invalid environment configuration:\n${issues}`);
  process.exit(1);
}

const data = parsed.data;

export const env = {
  ...data,
  RAZORPAY_ENABLED: data.PAYMENT_PROVIDER_MODE === 'razorpay',
  ALLOWED_ORIGINS_LIST: data.ALLOWED_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0),
} as const;

export type AppEnv = typeof env;
