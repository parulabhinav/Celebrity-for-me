import { Router } from 'express';
import * as controller from './webhook.controller.js';

export function createWebhooksRouter(): Router {
  const router = Router();

  // No JWT auth middleware and no standard rate limit on webhook routes (API_DESIGN §2I.1)
  router.post('/payments/:provider', controller.receivePaymentWebhook);

  return router;
}
