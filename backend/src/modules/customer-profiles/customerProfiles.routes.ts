import { Router } from 'express';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { validateBody } from '../../shared/middleware/validate.js';
import * as controller from './customerProfiles.controller.js';
import {
  createCustomerProfileSchema,
  updateCustomerProfileSchema,
} from './customerProfiles.validation.js';

export function createCustomerProfilesRouter(): Router {
  const router = Router();

  router.use(authenticate);
  router.post('/', validateBody(createCustomerProfileSchema), controller.create);
  router.get('/', controller.list);
  router.get('/:profileId', controller.getOne);
  router.patch('/:profileId', validateBody(updateCustomerProfileSchema), controller.update);
  router.delete('/:profileId', controller.remove);

  return router;
}
