import request from 'supertest';
import { afterAll, describe, expect, it, vi } from 'vitest';
import app, { createApp } from '../../src/app.js';
import * as database from '../../src/config/database.js';
import { AppError } from '../../src/shared/errors/index.js';
import { errorHandler, notFoundHandler } from '../../src/shared/middleware/errorHandler.js';
import { requestIdMiddleware } from '../../src/shared/http/response.js';
import express from 'express';

describe('Health endpoints, 404 handler, and centralized error handler', () => {
  afterAll(async () => {
    await database.closePool();
  });

  it('GET /api/v1/health/live returns 200 with success envelope and X-Request-Id', async () => {
    const res = await request(app).get('/api/v1/health/live');

    expect(res.status).toBe(200);
    expect(res.headers['x-request-id']).toBeTruthy();
    expect(res.body.success).toBe(true);
    expect(res.body.data).toEqual({ status: 'ok' });
    expect(res.body.meta.requestId).toBe(res.headers['x-request-id']);
  });

  it('echoes caller-supplied X-Request-Id header', async () => {
    const res = await request(app)
      .get('/api/v1/health/live')
      .set('X-Request-Id', 'req-custom-123');

    expect(res.status).toBe(200);
    expect(res.headers['x-request-id']).toBe('req-custom-123');
    expect(res.body.meta.requestId).toBe('req-custom-123');
  });

  it('GET /api/v1/health/ready returns 200 when database SELECT 1 succeeds', async () => {
    const res = await request(app).get('/api/v1/health/ready');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toEqual({ status: 'ready', database: 'connected' });
  });

  it('GET /api/v1/health/ready returns 503 when database check fails', async () => {
    const spy = vi.spyOn(database, 'healthCheck').mockResolvedValueOnce(false);
    const localApp = createApp();

    const res = await request(localApp).get('/api/v1/health/ready');

    expect(res.status).toBe(503);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('SERVICE_UNAVAILABLE');
    spy.mockRestore();
  });

  it('unknown route returns 404 RESOURCE_NOT_FOUND with attempted path in message', async () => {
    const res = await request(app).get('/api/v1/nonexistent');

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('RESOURCE_NOT_FOUND');
    expect(res.body.error.message).toContain('/api/v1/nonexistent');
    expect(res.body.error.requestId).toBeTruthy();
  });

  it('centralized error handler formats AppError and masks unexpected errors without leaking stack', async () => {
    const testApp = express();
    testApp.use(requestIdMiddleware);
    testApp.get('/app-err', (_req, _res, next) => {
      next(new AppError('BOOKING_INVALID_TRANSITION', 409, 'Cannot accept expired booking'));
    });
    testApp.get('/boom', () => {
      throw new Error('Sensitive SQL connection detail');
    });
    testApp.use(notFoundHandler);
    testApp.use(errorHandler);

    const appErrRes = await request(testApp).get('/app-err');
    expect(appErrRes.status).toBe(409);
    expect(appErrRes.body).toMatchObject({
      success: false,
      error: {
        code: 'BOOKING_INVALID_TRANSITION',
        message: 'Cannot accept expired booking',
      },
    });

    const boomRes = await request(testApp).get('/boom');
    expect(boomRes.status).toBe(500);
    expect(boomRes.body.success).toBe(false);
    expect(boomRes.body.error.code).toBe('INTERNAL_ERROR');
    expect(boomRes.body.error.message).not.toContain('Sensitive SQL');
    expect(JSON.stringify(boomRes.body)).not.toContain('at ');
  });
});
