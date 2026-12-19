import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { AppError, ErrorDetail } from '../errors/index.js';

export interface SuccessEnvelope<T> {
  success: true;
  data: T;
  meta: {
    requestId?: string;
    timestamp: string;
    [key: string]: unknown;
  };
}

export interface PaginationInput {
  page: number;
  limit: number;
  totalItems: number;
}

export interface PaginatedEnvelope<T> {
  success: true;
  data: T[];
  meta: {
    requestId?: string;
    timestamp: string;
    pagination: {
      page: number;
      limit: number;
      totalItems: number;
      totalPages: number;
    };
  };
}

export interface ErrorEnvelope {
  success: false;
  error: {
    code: string;
    message: string;
    details?: ErrorDetail[];
    requestId?: string;
  };
}

export function success<T>(
  data: T,
  meta?: Record<string, unknown>,
): SuccessEnvelope<T> {
  return {
    success: true,
    data,
    meta: {
      timestamp: new Date().toISOString(),
      ...(meta ?? {}),
    },
  };
}

export function paginated<T>(
  data: T[],
  pagination: PaginationInput,
  requestId?: string,
): PaginatedEnvelope<T> {
  const safeLimit = Math.max(1, pagination.limit);
  const totalPages = Math.max(0, Math.ceil(pagination.totalItems / safeLimit));

  return {
    success: true,
    data,
    meta: {
      ...(requestId !== undefined ? { requestId } : {}),
      timestamp: new Date().toISOString(),
      pagination: {
        page: pagination.page,
        limit: pagination.limit,
        totalItems: pagination.totalItems,
        totalPages,
      },
    },
  };
}

export function error(appError: AppError, requestId?: string): ErrorEnvelope {
  return {
    success: false,
    error: {
      code: appError.code,
      message: appError.message,
      ...(appError.details !== undefined ? { details: appError.details } : {}),
      ...(requestId !== undefined ? { requestId } : {}),
    },
  };
}

export function requestIdMiddleware(req: Request, res: Response, next: NextFunction): void {
  const incomingHeader = req.header('x-request-id');
  const requestId =
    incomingHeader && incomingHeader.trim().length > 0
      ? incomingHeader.trim()
      : randomUUID();

  req.context = { requestId };
  res.setHeader('X-Request-Id', requestId);
  next();
}
