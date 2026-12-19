export const ErrorCodes = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  AUTH_UNAUTHORIZED: 'AUTH_UNAUTHORIZED',
  AUTH_TOKEN_EXPIRED: 'AUTH_TOKEN_EXPIRED',
  AUTH_ACCOUNT_LOCKED: 'AUTH_ACCOUNT_LOCKED',
  AUTH_FORBIDDEN: 'AUTH_FORBIDDEN',
  RESOURCE_NOT_FOUND: 'RESOURCE_NOT_FOUND',
  IDEMPOTENCY_CONFLICT: 'IDEMPOTENCY_CONFLICT',
  BOOKING_INVALID_TRANSITION: 'BOOKING_INVALID_TRANSITION',
  PAYMENT_REQUIRED: 'PAYMENT_REQUIRED',
  PAYMENT_PROVIDER_UNCONFIGURED: 'PAYMENT_PROVIDER_UNCONFIGURED',
  RATE_LIMIT_EXCEEDED: 'RATE_LIMIT_EXCEEDED',
  CONFIG_VALIDATION_ERROR: 'CONFIG_VALIDATION_ERROR',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;

export type ErrorCode = (typeof ErrorCodes)[keyof typeof ErrorCodes] | string;

export interface ErrorDetail {
  field?: string;
  issue: string;
}

export class AppError extends Error {
  public readonly code: ErrorCode;
  public readonly httpStatus: number;
  public readonly details?: ErrorDetail[];

  constructor(
    code: ErrorCode,
    httpStatus: number,
    message: string,
    details?: ErrorDetail[],
  ) {
    super(message);
    this.name = new.target.name;
    this.code = code;
    this.httpStatus = httpStatus;
    if (details !== undefined) {
      this.details = details;
    }
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class ValidationError extends AppError {
  constructor(
    message = 'Request validation failed',
    details?: ErrorDetail[],
    code: ErrorCode = ErrorCodes.VALIDATION_ERROR,
  ) {
    super(code, 400, message, details);
  }
}

export class AuthError extends AppError {
  constructor(
    message = 'Authentication required',
    code: ErrorCode = ErrorCodes.AUTH_UNAUTHORIZED,
    details?: ErrorDetail[],
  ) {
    super(code, 401, message, details);
  }
}

export class ForbiddenError extends AppError {
  constructor(
    message = 'Access forbidden',
    code: ErrorCode = ErrorCodes.AUTH_FORBIDDEN,
    details?: ErrorDetail[],
  ) {
    super(code, 403, message, details);
  }
}

export class NotFoundError extends AppError {
  constructor(
    message = 'Resource not found',
    code: ErrorCode = ErrorCodes.RESOURCE_NOT_FOUND,
    details?: ErrorDetail[],
  ) {
    super(code, 404, message, details);
  }
}

export class ConflictError extends AppError {
  constructor(
    message = 'Resource state conflict',
    code: ErrorCode = ErrorCodes.IDEMPOTENCY_CONFLICT,
    details?: ErrorDetail[],
  ) {
    super(code, 409, message, details);
  }
}

export class BusinessRuleError extends AppError {
  constructor(
    message = 'Business rule violation',
    code: ErrorCode = ErrorCodes.PAYMENT_REQUIRED,
    details?: ErrorDetail[],
  ) {
    super(code, 422, message, details);
  }
}

export class RateLimitError extends AppError {
  constructor(
    message = 'Too many requests, please try again later',
    code: ErrorCode = ErrorCodes.RATE_LIMIT_EXCEEDED,
    details?: ErrorDetail[],
  ) {
    super(code, 429, message, details);
  }
}

export class ProviderUnconfiguredError extends AppError {
  constructor(
    message = 'Payment provider is not configured',
    code: ErrorCode = ErrorCodes.PAYMENT_PROVIDER_UNCONFIGURED,
    details?: ErrorDetail[],
  ) {
    super(code, 501, message, details);
  }
}

export class InternalError extends AppError {
  constructor(
    message = 'An unexpected internal error occurred',
    code: ErrorCode = ErrorCodes.INTERNAL_ERROR,
    details?: ErrorDetail[],
  ) {
    super(code, 500, message, details);
  }
}

export class ConfigValidationError extends InternalError {
  constructor(message: string, details?: ErrorDetail[]) {
    super(message, ErrorCodes.CONFIG_VALIDATION_ERROR, details);
  }
}
