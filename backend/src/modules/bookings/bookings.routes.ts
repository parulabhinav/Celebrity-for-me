import { Router } from 'express';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { requireIdempotencyKey } from '../../shared/middleware/idempotency.js';
import { validateBody } from '../../shared/middleware/validate.js';
import * as disputesController from '../disputes/disputes.controller.js';
import { openDisputeSchema } from '../disputes/disputes.validation.js';
import * as reviewsController from '../reviews/reviews.controller.js';
import { createReviewSchema } from '../reviews/reviews.validation.js';
import * as controller from './bookings.controller.js';
import {
  bookingReasonSchema,
  completeBookingSchema,
  createBookingSchema,
  createChangeOrderSchema,
  deliverBookingSchema,
  inspectDecisionSchema,
  respondChangeOrderSchema,
  updateEventDetailsSchema,
} from './bookings.validation.js';

export function createBookingsRouter(): Router {
  const router = Router();

  router.use(authenticate);
  router.post(
    '/',
    requireIdempotencyKey({ ttlHours: 24 * 7 }),
    validateBody(createBookingSchema),
    controller.create,
  );
  router.get('/', controller.list);
  router.get('/:id', controller.getOne);
  router.post('/:id/accept', controller.accept);
  router.post('/:id/reject', validateBody(bookingReasonSchema), controller.reject);
  router.post('/:id/cancel', validateBody(bookingReasonSchema), controller.cancel);
  router.post('/:id/deliver', validateBody(deliverBookingSchema), controller.deliver);
  router.post('/:id/complete', validateBody(completeBookingSchema), controller.complete);
  router.post(
    '/:id/inspect/approve',
    validateBody(inspectDecisionSchema),
    controller.inspectApprove,
  );
  router.post(
    '/:id/inspect/reject',
    validateBody(inspectDecisionSchema),
    controller.inspectReject,
  );
  router.patch(
    '/:id/event-details',
    validateBody(updateEventDetailsSchema),
    controller.updateEventDetails,
  );
  router.post(
    '/:id/change-orders',
    validateBody(createChangeOrderSchema),
    controller.proposeChangeOrder,
  );
  router.post(
    '/:id/change-orders/:changeOrderId/respond',
    validateBody(respondChangeOrderSchema),
    controller.respondChangeOrder,
  );
  router.post('/:id/disputes', validateBody(openDisputeSchema), disputesController.open);
  router.post('/:id/reviews', validateBody(createReviewSchema), reviewsController.create);

  return router;
}
