import { Router } from 'express';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { authorize } from '../../shared/middleware/authorize.js';
import { validateBody } from '../../shared/middleware/validate.js';
import * as controller from './payoutBankAccounts.controller.js';
import { createBankAccountSchema } from './payoutBankAccounts.validation.js';

export function createPayoutBankAccountsRouter(): Router {
  const router = Router();

  router.use(authenticate);
  router.post(
    '/',
    authorize(['payout:bank_manage']),
    validateBody(createBankAccountSchema),
    controller.create,
  );
  router.get('/', authorize(['payout:view_own']), controller.list);
  router.patch('/:id/primary', authorize(['payout:bank_manage']), controller.setPrimary);

  return router;
}
