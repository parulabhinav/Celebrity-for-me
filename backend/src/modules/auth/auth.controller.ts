import type { NextFunction, Request, Response } from 'express';
import { success } from '../../shared/http/response.js';
import * as authService from './auth.service.js';

function extractMeta(req: Request): authService.RequestMeta {
  return {
    ip: req.ip,
    userAgent: req.header('user-agent'),
    requestId: req.context.requestId,
  };
}

export async function register(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await authService.registerUser(req.body, extractMeta(req));
    res.status(201).json(success(result, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function login(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await authService.loginWithPassword(req.body, extractMeta(req));
    res.status(200).json(success(result, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function refresh(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await authService.rotateRefreshToken(req.body, extractMeta(req));
    res.status(200).json(success(result, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function logout(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await authService.logoutCurrentSession(
      req.context.actor!,
      req.body?.refreshToken,
    );
    res.status(200).json(success(result, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function logoutAll(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await authService.logoutAllSessions(req.context.actor!.userId);
    res.status(200).json(success(result, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function listSessions(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const sessions = await authService.getActiveSessions(req.context.actor!.userId);
    res.status(200).json(success({ sessions }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function revokeSession(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const sessionId = String(req.params['sessionId'] ?? '');
    await authService.revokeDeviceSession(req.context.actor!.userId, sessionId);
    res.status(200).json(success({ revoked: true }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function requestOtp(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await authService.requestEmailOtp(req.body, extractMeta(req));
    res.status(200).json(success(result, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function verifyOtp(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await authService.verifyEmailOtp(req.body, extractMeta(req));
    res.status(200).json(success(result, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function resetPassword(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const result = await authService.resetPassword(req.body, extractMeta(req));
    res.status(200).json(success(result, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}
