import type { IncomingMessage, ServerResponse } from 'node:http';
import pino from 'pino';
import { pinoHttp, type HttpLogger } from 'pino-http';
import { env } from '../../config/env.js';

const REDACT_PATHS = [
  'authorization',
  'cookie',
  'password',
  'token',
  'refreshToken',
  'otp',
  'razorpay_signature',
  'razorpay_key_secret',
  'req.headers.authorization',
  'req.headers.cookie',
  'req.body.password',
  'req.body.token',
  'req.body.refreshToken',
  'req.body.otp',
  'req.body.razorpay_signature',
  'req.body.razorpay_key_secret',
  '*.password',
  '*.token',
  '*.refreshToken',
  '*.otp',
  '*.razorpay_signature',
  '*.razorpay_key_secret',
];

export const logger = pino({
  name: env.APP_NAME,
  level: env.NODE_ENV === 'test' ? 'silent' : env.LOG_LEVEL,
  redact: {
    paths: REDACT_PATHS,
    censor: '[REDACTED]',
  },
});

export function createHttpLogger(): HttpLogger<IncomingMessage, ServerResponse> {
  return pinoHttp({
    logger,
    genReqId: (req) => {
      const ctx = (req as IncomingMessage & { context?: { requestId?: string } }).context;
      return ctx?.requestId ?? req.headers['x-request-id'] ?? 'unknown';
    },
    customProps: (req) => {
      const ctx = (req as IncomingMessage & { context?: { requestId?: string } }).context;
      return { requestId: ctx?.requestId };
    },
  });
}
