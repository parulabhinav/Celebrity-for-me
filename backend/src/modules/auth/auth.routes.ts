import { Router } from 'express';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { validateBody } from '../../shared/middleware/validate.js';
import * as controller from './auth.controller.js';
import {
  loginSchema,
  logoutSchema,
  otpRequestSchema,
  otpVerifySchema,
  passwordResetSchema,
  refreshSchema,
  registerSchema,
} from './auth.validation.js';

export function createAuthRouter(): Router {
  const router = Router();

  router.post('/register', validateBody(registerSchema), controller.register);
  router.post('/login', validateBody(loginSchema), controller.login);
  router.post('/token/refresh', validateBody(refreshSchema), controller.refresh);
  router.post('/logout', authenticate, validateBody(logoutSchema), controller.logout);
  router.post('/logout-all', authenticate, controller.logoutAll);
  router.post('/otp/request', validateBody(otpRequestSchema), controller.requestOtp);
  router.post('/otp/verify', validateBody(otpVerifySchema), controller.verifyOtp);
  router.post('/password/reset', validateBody(passwordResetSchema), controller.resetPassword);
  router.get('/sessions', authenticate, controller.listSessions);
  router.delete('/sessions/:sessionId', authenticate, controller.revokeSession);

  return router;
}
