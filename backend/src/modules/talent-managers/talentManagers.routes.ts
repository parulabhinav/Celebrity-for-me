import { Router } from 'express';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { validateBody } from '../../shared/middleware/validate.js';
import * as controller from './talentManagers.controller.js';
import { inviteManagerSchema } from './talentManagers.validation.js';

export function createTalentManagersRouter(): Router {
  const router = Router();

  router.use(authenticate);
  router.post('/', validateBody(inviteManagerSchema), controller.invite);
  router.get('/', controller.list);
  router.delete('/:managerId', controller.revoke);

  return router;
}
