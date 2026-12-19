import type { NextFunction, Request, Response } from 'express';
import { success } from '../../shared/http/response.js';
import * as service from './disputes.service.js';

export async function open(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const dispute = await service.openDispute(
      req.context.actor!.userId,
      String(req.params['id'] ?? ''),
      req.body,
    );
    res.status(201).json(success({ dispute }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}
