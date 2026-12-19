import type { NextFunction, Request, Response } from 'express';
import { success } from '../../shared/http/response.js';
import * as service from './talentManagers.service.js';

export async function invite(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const manager = await service.authorizeTalentManager(req.context.actor!.userId, req.body);
    res.status(201).json(success({ manager }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function list(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const managers = await service.listTalentManagers(req.context.actor!.userId);
    res.status(200).json(success({ managers }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function revoke(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await service.revokeTalentManager(
      req.context.actor!.userId,
      String(req.params['managerId'] ?? ''),
    );
    res.status(200).json(success(result, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}
