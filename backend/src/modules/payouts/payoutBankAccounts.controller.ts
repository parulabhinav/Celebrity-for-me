import type { NextFunction, Request, Response } from 'express';
import { success } from '../../shared/http/response.js';
import * as service from './payoutBankAccounts.service.js';

export async function create(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const bankAccount = await service.createPayoutBankAccount(
      req.context.actor!.userId,
      req.body,
    );
    res.status(201).json(success({ bankAccount }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function list(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const bankAccounts = await service.listPayoutBankAccounts(req.context.actor!.userId);
    res.status(200).json(success({ bankAccounts }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function setPrimary(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const bankAccount = await service.setPrimaryPayoutBankAccount(
      req.context.actor!.userId,
      String(req.params['id'] ?? ''),
    );
    res.status(200).json(success({ bankAccount }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}
