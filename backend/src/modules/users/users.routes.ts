import { Router } from 'express';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { validateBody } from '../../shared/middleware/validate.js';
import * as controller from './users.controller.js';
import { updateMeSchema } from './users.validation.js';

export function createUsersRouter(): Router {
  const router = Router();

  router.use(authenticate);
  router.get('/me', controller.getMe);
  router.patch('/me', validateBody(updateMeSchema), controller.patchMe);

  return router;
}
