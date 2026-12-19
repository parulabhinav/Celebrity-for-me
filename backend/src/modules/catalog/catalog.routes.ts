import { Router } from 'express';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { validateBody, validateQuery } from '../../shared/middleware/validate.js';
import * as controller from './catalog.controller.js';
import {
  createAvailabilityBlockSchema,
  createAvailabilityRuleSchema,
  discoveryQuerySchema,
  upsertOfferingSchema,
} from './catalog.validation.js';

export function createServicesRouter(): Router {
  const router = Router();
  router.get('/', controller.getServices);
  return router;
}

export function createTalentCatalogRouter(): Router {
  const router = Router();
  router.use(authenticate);
  router.post(
    '/profiles/:id/offerings',
    validateBody(upsertOfferingSchema),
    controller.upsertOffering,
  );
  router.post(
    '/profiles/:id/availability/rules',
    validateBody(createAvailabilityRuleSchema),
    controller.createAvailabilityRule,
  );
  router.post(
    '/profiles/:id/availability/blocks',
    validateBody(createAvailabilityBlockSchema),
    controller.createAvailabilityBlock,
  );
  return router;
}

export function createDiscoveryRouter(): Router {
  const router = Router();
  router.get('/talents', validateQuery(discoveryQuerySchema), controller.discoverTalents);
  router.get('/talents/:slug', controller.getPublicProfile);
  router.get('/talents/:id/availability', controller.getPublicAvailability);
  return router;
}
