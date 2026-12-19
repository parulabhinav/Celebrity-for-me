import type { NextFunction, Request, Response } from 'express';
import { AppError, InternalError, NotFoundError, ValidationError } from '../errors/index.js';
import { error as errorEnvelope } from '../http/response.js';
import { logger } from '../logger/index.js';

export function notFoundHandler(req: Request, _res: Response, next: NextFunction): void {
  next(new NotFoundError(`Route not found: ${req.method} ${req.originalUrl}`));
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  const requestId = req.context?.requestId;

  if (err instanceof SyntaxError && 'status' in err && err.status === 400 && 'body' in err) {
    const validationErr = new ValidationError('Malformed JSON request body');
    res.status(validationErr.httpStatus).json(errorEnvelope(validationErr, requestId));
    return;
  }

  if (err instanceof AppError) {
    if (err.httpStatus >= 500) {
      logger.error({ err, requestId, path: req.originalUrl }, err.message);
    }
    res.status(err.httpStatus).json(errorEnvelope(err, requestId));
    return;
  }

  logger.error({ err, requestId, path: req.originalUrl }, 'Unhandled unexpected error');
  const internalErr = new InternalError();
  res.status(internalErr.httpStatus).json(errorEnvelope(internalErr, requestId));
}
