import type { NextFunction, Request, Response } from 'express';
import { paginated, success } from '../../shared/http/response.js';
import { resolveDisputeAsAdmin } from '../disputes/disputes.service.js';
import { getBookingLedgerSummary } from '../ledger/ledger.service.js';
import * as adminService from './admin.service.js';

export async function getAuditLogs(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const page = Number(req.query['page'] ?? 1);
    const limit = Number(req.query['limit'] ?? 20);
    const result = await adminService.listAuditLogs({ page, limit });
    res.status(200).json(
      paginated(result.items, { page, limit, totalItems: result.totalItems }, req.context.requestId),
    );
  } catch (err) {
    next(err);
  }
}

export async function getAccounts(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const page = Number(req.query['page'] ?? 1);
    const limit = Number(req.query['limit'] ?? 20);
    const result = await adminService.listUserAccounts({ page, limit });
    res.status(200).json(
      paginated(result.items, { page, limit, totalItems: result.totalItems }, req.context.requestId),
    );
  } catch (err) {
    next(err);
  }
}

export async function getBookingLedger(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const bookingId = String(req.query['bookingId'] ?? '');
    const summary = await getBookingLedgerSummary(bookingId);
    res.status(200).json(success({ ledger: summary }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function getVerifications(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const page = Number(req.query['page'] ?? 1);
    const limit = Number(req.query['limit'] ?? 20);
    const status = typeof req.query['status'] === 'string' ? req.query['status'] : undefined;
    const result = await adminService.listTalentVerifications({ page, limit, status });
    res.status(200).json(
      paginated(result.items, { page, limit, totalItems: result.totalItems }, req.context.requestId),
    );
  } catch (err) {
    next(err);
  }
}

export async function decideVerification(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const result = await adminService.decideTalentVerification(
      req.context.actor!.userId,
      String(req.params['id'] ?? ''),
      req.body,
    );
    res.status(200).json(success({ verification: result }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function resolveDispute(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const dispute = await resolveDisputeAsAdmin(
      req.context.actor!.userId,
      String(req.params['id'] ?? ''),
      req.body,
    );
    res.status(200).json(success({ dispute }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function getConfig(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const configs = await adminService.listPlatformConfigs();
    res.status(200).json(success({ configs }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function getPayoutBanks(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const page = Number(req.query['page'] ?? 1);
    const limit = Number(req.query['limit'] ?? 20);
    const status = typeof req.query['status'] === 'string' ? req.query['status'] : undefined;
    const result = await adminService.listPayoutBankAccountsAdmin({ page, limit, status });
    res.status(200).json(
      paginated(result.items, { page, limit, totalItems: result.totalItems }, req.context.requestId),
    );
  } catch (err) {
    next(err);
  }
}

export async function decidePayoutBank(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const bankAccount = await adminService.decidePayoutBankAccount(
      req.context.actor!.userId,
      String(req.params['id'] ?? ''),
      req.body,
    );
    res.status(200).json(success({ bankAccount }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}

export async function patchConfig(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const config = await adminService.updatePlatformConfig(
      req.context.actor!.userId,
      String(req.params['key'] ?? ''),
      req.body.value,
    );
    res.status(200).json(success({ config }, { requestId: req.context.requestId }));
  } catch (err) {
    next(err);
  }
}
