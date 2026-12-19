import { Router } from 'express';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { validateBody } from '../../shared/middleware/validate.js';
import * as controller from './talent.controller.js';
import {
  createTalentProfileSchema,
  initTalentAccountSchema,
  submitTalentVerificationSchema,
  updateTalentProfileSchema,
} from './talent.validation.js';

export function createTalentRouter(): Router {
  const router = Router();

  router.use(authenticate);
  router.post('/account', validateBody(initTalentAccountSchema), controller.initAccount);
  router.get('/account', controller.getAccount);
  router.post(
    '/verifications',
    validateBody(submitTalentVerificationSchema),
    controller.submitVerification,
  );
  router.post('/profiles', validateBody(createTalentProfileSchema), controller.createProfile);
  router.get('/profiles', controller.listProfiles);
  router.patch('/profiles/:id', validateBody(updateTalentProfileSchema), controller.updateProfile);

  return router;
}
