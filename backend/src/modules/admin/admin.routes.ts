import { Router } from 'express';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { authorize } from '../../shared/middleware/authorize.js';
import { validateBody, validateQuery } from '../../shared/middleware/validate.js';
import { resolveDisputeSchema } from '../disputes/disputes.validation.js';
import * as controller from './admin.controller.js';
import {
  ledgerQuerySchema,
  paginationQuerySchema,
  payoutBankDecisionSchema,
  payoutBanksQuerySchema,
  updateConfigSchema,
  verificationDecisionSchema,
  verificationsQuerySchema,
} from './admin.validation.js';

export function createAdminRouter(): Router {
  const router = Router();

  router.use(authenticate);
  router.get(
    '/audit-logs',
    authorize(['audit:read']),
    validateQuery(paginationQuerySchema),
    controller.getAuditLogs,
  );
  router.get(
    '/accounts',
    authorize(['admin:read']),
    validateQuery(paginationQuerySchema),
    controller.getAccounts,
  );
  router.get(
    '/ledger',
    authorize(['ledger:read']),
    validateQuery(ledgerQuerySchema),
    controller.getBookingLedger,
  );
  router.get(
    '/verifications',
    authorize(['talent:verify']),
    validateQuery(verificationsQuerySchema),
    controller.getVerifications,
  );
  router.post(
    '/verifications/:id/decision',
    authorize(['talent:verify']),
    validateBody(verificationDecisionSchema),
    controller.decideVerification,
  );
  router.post(
    '/disputes/:id/resolve',
    authorize(['dispute:resolve']),
    validateBody(resolveDisputeSchema),
    controller.resolveDispute,
  );
  router.get(
    '/config',
    authorize(['admin:read']),
    controller.getConfig,
  );
  router.get(
    '/payout-banks',
    authorize(['admin:read']),
    validateQuery(payoutBanksQuerySchema),
    controller.getPayoutBanks,
  );
  router.post(
    '/payout-banks/:id/decision',
    authorize(['talent:verify']),
    validateBody(payoutBankDecisionSchema),
    controller.decidePayoutBank,
  );
  router.patch(
    '/config/:key',
    authorize(['config:write']),
    validateBody(updateConfigSchema),
    controller.patchConfig,
  );

  return router;
}
