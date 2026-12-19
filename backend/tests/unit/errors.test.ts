import { describe, expect, it } from 'vitest';
import {
  AppError,
  AuthError,
  BusinessRuleError,
  ConfigValidationError,
  ConflictError,
  ErrorCodes,
  ForbiddenError,
  InternalError,
  NotFoundError,
  ProviderUnconfiguredError,
  RateLimitError,
  ValidationError,
} from '../../src/shared/errors/index.js';

describe('AppError hierarchy', () => {
  it('constructs base AppError with code, httpStatus, message, and details', () => {
    const err = new AppError('CUSTOM_CODE', 418, 'Teapot', [{ field: 'x', issue: 'bad' }]);
    expect(err).toBeInstanceOf(Error);
    expect(err).toBeInstanceOf(AppError);
    expect(err.code).toBe('CUSTOM_CODE');
    expect(err.httpStatus).toBe(418);
    expect(err.message).toBe('Teapot');
    expect(err.details).toEqual([{ field: 'x', issue: 'bad' }]);
  });

  it('creates ValidationError (400) with VALIDATION_ERROR default code', () => {
    const err = new ValidationError('Invalid payload', [{ field: 'email', issue: 'required' }]);
    expect(err).toBeInstanceOf(AppError);
    expect(err.httpStatus).toBe(400);
    expect(err.code).toBe(ErrorCodes.VALIDATION_ERROR);
  });

  it('creates AuthError (401) and ForbiddenError (403)', () => {
    const authErr = new AuthError();
    const forbiddenErr = new ForbiddenError();
    expect(authErr.httpStatus).toBe(401);
    expect(authErr.code).toBe(ErrorCodes.AUTH_UNAUTHORIZED);
    expect(forbiddenErr.httpStatus).toBe(403);
    expect(forbiddenErr.code).toBe(ErrorCodes.AUTH_FORBIDDEN);
  });

  it('creates NotFoundError (404), ConflictError (409), and BusinessRuleError (422)', () => {
    const notFound = new NotFoundError('Missing booking');
    const conflict = new ConflictError('Duplicate key');
    const ruleErr = new BusinessRuleError('Payment required');
    expect(notFound.httpStatus).toBe(404);
    expect(notFound.code).toBe(ErrorCodes.RESOURCE_NOT_FOUND);
    expect(conflict.httpStatus).toBe(409);
    expect(conflict.code).toBe(ErrorCodes.IDEMPOTENCY_CONFLICT);
    expect(ruleErr.httpStatus).toBe(422);
    expect(ruleErr.code).toBe(ErrorCodes.PAYMENT_REQUIRED);
  });

  it('creates RateLimitError (429), ProviderUnconfiguredError (501), InternalError (500), and ConfigValidationError (500)', () => {
    const rateErr = new RateLimitError();
    const providerErr = new ProviderUnconfiguredError();
    const internalErr = new InternalError();
    const configErr = new ConfigValidationError('Bad config');

    expect(rateErr.httpStatus).toBe(429);
    expect(rateErr.code).toBe(ErrorCodes.RATE_LIMIT_EXCEEDED);
    expect(providerErr.httpStatus).toBe(501);
    expect(providerErr.code).toBe(ErrorCodes.PAYMENT_PROVIDER_UNCONFIGURED);
    expect(internalErr.httpStatus).toBe(500);
    expect(internalErr.code).toBe(ErrorCodes.INTERNAL_ERROR);
    expect(configErr).toBeInstanceOf(InternalError);
    expect(configErr.httpStatus).toBe(500);
    expect(configErr.code).toBe(ErrorCodes.CONFIG_VALIDATION_ERROR);
  });

  it('exposes stable API_DESIGN error codes', () => {
    expect(ErrorCodes.BOOKING_INVALID_TRANSITION).toBe('BOOKING_INVALID_TRANSITION');
    expect(ErrorCodes.PAYMENT_PROVIDER_UNCONFIGURED).toBe('PAYMENT_PROVIDER_UNCONFIGURED');
  });
});
