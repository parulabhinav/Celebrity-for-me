import type { NextFunction, Request, Response } from 'express';
import { success } from '../../shared/http/response.js';
import * as usersService from './users.service.js';

export async function getMe(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const profile = await usersService.getUserProfile(req.context.actor!.userId);
    res.status(200).json(success({ user: profile }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function patchMe(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const profile = await usersService.updateUserName(
      req.context.actor!.userId,
      req.body.name,
    );
    res.status(200).json(success({ user: profile }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}
