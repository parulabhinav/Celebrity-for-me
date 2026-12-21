import { Router } from 'express';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { validateBody, validateQuery } from '../../shared/middleware/validate.js';
import * as controller from './catalog.controller.js';
import {
  createAvailabilityBlockSchema,
  createAvailabilityRuleSchema,
  createPortfolioItemSchema,
  discoveryQuerySchema,
  publishWeekSchema,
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
  router.get('/profiles/:id/availability', controller.getPortalAvailability);
  router.post(
    '/profiles/:id/availability/rules',
    validateBody(createAvailabilityRuleSchema),
    controller.createAvailabilityRule,
  );
  router.post(
    '/profiles/:id/availability/publish-week',
    validateBody(publishWeekSchema),
    controller.publishNextWeek,
  );
  router.delete('/profiles/:id/availability/rules/:ruleId', controller.removeAvailabilityRule);
  router.post(
    '/profiles/:id/availability/blocks',
    validateBody(createAvailabilityBlockSchema),
    controller.createAvailabilityBlock,
  );
  router.delete('/profiles/:id/availability/blocks/:blockId', controller.removeAvailabilityBlock);
  router.get('/profiles/:id/portfolio', controller.listPortfolio);
  router.post(
    '/profiles/:id/portfolio',
    validateBody(createPortfolioItemSchema),
    controller.addPortfolio,
  );
  router.delete('/profiles/:id/portfolio/:itemId', controller.removePortfolio);
  return router;
}

export function createDiscoveryRouter(): Router {
  const router = Router();
  router.get('/booking-config', controller.getBookingConfig);
  router.get('/media/:id/public', controller.streamPublicMedia);
  router.get('/talents', validateQuery(discoveryQuerySchema), controller.discoverTalents);
  router.get('/talents/:slug', controller.getPublicProfile);
  router.get('/talents/:id/availability', controller.getPublicAvailability);
  return router;
}
