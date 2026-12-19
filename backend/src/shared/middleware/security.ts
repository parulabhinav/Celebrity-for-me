import cors, { type CorsOptions } from 'cors';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { env } from '../../config/env.js';
import { RateLimitError } from '../errors/index.js';

export const helmetMiddleware = helmet();

const corsOptions: CorsOptions = {
  origin: env.ALLOWED_ORIGINS_LIST.length > 0 ? env.ALLOWED_ORIGINS_LIST : false,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key', 'X-Request-Id'],
};

export const corsMiddleware = cors(corsOptions);

export const globalRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 100,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: () => env.NODE_ENV === 'test',
  handler: (_req, _res, next) => {
    next(new RateLimitError('Global rate limit exceeded (100 requests per minute)'));
  },
});

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: () => env.NODE_ENV === 'test',
  handler: (_req, _res, next) => {
    next(new RateLimitError('Authentication rate limit exceeded (20 requests per 15 minutes)'));
  },
});
