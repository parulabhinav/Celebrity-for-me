import type { NextFunction, Request, Response } from 'express';
import { success } from '../../shared/http/response.js';
import * as service from './talent.service.js';

export async function initAccount(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const account = await service.initializeTalentAccount(
      req.context.actor!.userId,
      req.body.legalName,
    );
    res.status(201).json(success({ account }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function getAccount(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const account = await service.getOwnTalentAccount(req.context.actor!.userId);
    res.status(200).json(success({ account }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function createProfile(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const profile = await service.createTalentProfile(req.context.actor!.userId, req.body);
    res.status(201).json(success({ profile }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function listProfiles(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const profiles = await service.listAccessibleTalentProfiles(req.context.actor!.userId);
    res.status(200).json(success({ profiles }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function updateProfile(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const profile = await service.updateTalentProfile(
      req.context.actor!.userId,
      String(req.params['id'] ?? ''),
      req.body,
    );
    res.status(200).json(success({ profile }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function submitVerification(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const verification = await service.submitTalentVerification(
      req.context.actor!.userId,
      req.body,
    );
    res.status(201).json(success({ verification }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}
