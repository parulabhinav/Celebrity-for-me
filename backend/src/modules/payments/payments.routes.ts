import { Router } from 'express';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { requireIdempotencyKey } from '../../shared/middleware/idempotency.js';
import { validateBody } from '../../shared/middleware/validate.js';
import * as controller from './payments.controller.js';
import { initiatePaymentSchema } from './payments.validation.js';

export function createPaymentsRouter(): Router {
  const router = Router();

  router.use(authenticate);
  router.post(
    '/initiate',
    requireIdempotencyKey({ ttlHours: 24 }),
    validateBody(initiatePaymentSchema),
    controller.initiate,
  );

  return router;
}
