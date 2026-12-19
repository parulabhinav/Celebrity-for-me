import express, { Router } from 'express';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { validateBody } from '../../shared/middleware/validate.js';
import * as controller from './media.controller.js';
import { uploadCompleteSchema, uploadInitSchema } from './media.validation.js';

export function createMediaRouter(): Router {
  const router = Router();

  router.use(authenticate);
  router.post('/upload-init', validateBody(uploadInitSchema), controller.uploadInit);
  router.put(
    '/:id/upload',
    express.raw({ type: '*/*', limit: '25mb' }),
    controller.uploadBytes,
  );
  router.post('/:id/complete', validateBody(uploadCompleteSchema), controller.uploadComplete);
  router.get('/:id/download', controller.download);

  return router;
}
