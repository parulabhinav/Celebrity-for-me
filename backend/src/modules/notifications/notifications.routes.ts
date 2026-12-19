import { Router } from 'express';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { validateQuery } from '../../shared/middleware/validate.js';
import * as controller from './notifications.controller.js';
import { listNotificationsQuerySchema } from './notifications.validation.js';

export function createNotificationsRouter(): Router {
  const router = Router();

  router.use(authenticate);
  router.get('/', validateQuery(listNotificationsQuerySchema), controller.list);
  router.patch('/:id/read', controller.markRead);

  return router;
}
