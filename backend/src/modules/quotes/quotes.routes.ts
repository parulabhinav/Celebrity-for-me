import { Router } from 'express';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { validateBody } from '../../shared/middleware/validate.js';
import * as controller from './quotes.controller.js';
import {
  createQuoteRequestSchema,
  createQuoteRevisionSchema,
  quoteActionSchema,
} from './quotes.validation.js';

export function createQuotesRouter(): Router {
  const router = Router();

  router.use(authenticate);
  router.post('/', validateBody(createQuoteRequestSchema), controller.create);
  router.get('/', controller.list);
  router.get('/:id', controller.getOne);
  router.post('/:id/revisions', validateBody(createQuoteRevisionSchema), controller.addRevision);
  router.post('/:id/accept', validateBody(quoteActionSchema), controller.accept);
  router.post('/:id/decline', validateBody(quoteActionSchema), controller.decline);

  return router;
}
