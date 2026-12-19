import express, { Router } from 'express';
import { healthCheck } from './config/database.js';
import { createAdminRouter } from './modules/admin/admin.routes.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { createBookingsRouter } from './modules/bookings/bookings.routes.js';
import {
  createDiscoveryRouter,
  createServicesRouter,
  createTalentCatalogRouter,
} from './modules/catalog/catalog.routes.js';
import { createCustomerProfilesRouter } from './modules/customer-profiles/customerProfiles.routes.js';
import { createMediaRouter } from './modules/media/media.routes.js';
import { createNotificationsRouter } from './modules/notifications/notifications.routes.js';
import { createPaymentsRouter } from './modules/payments/payments.routes.js';
import { createWebhooksRouter } from './modules/payments/webhook.routes.js';
import { createPayoutBankAccountsRouter } from './modules/payouts/payoutBankAccounts.routes.js';
import { createQuotesRouter } from './modules/quotes/quotes.routes.js';
import { createTalentRouter } from './modules/talent/talent.routes.js';
import { createTalentManagersRouter } from './modules/talent-managers/talentManagers.routes.js';
import { createUsersRouter } from './modules/users/users.routes.js';
import { success } from './shared/http/response.js';
import { requestIdMiddleware } from './shared/http/response.js';
import { createHttpLogger } from './shared/logger/index.js';
import { getOpenApiSpec } from './shared/openapi.js';
import { errorHandler, notFoundHandler } from './shared/middleware/errorHandler.js';
import {
  authRateLimiter,
  corsMiddleware,
  globalRateLimiter,
  helmetMiddleware,
} from './shared/middleware/security.js';

export function createApp(): express.Express {
  const app = express();

  // Trust Render / reverse-proxy X-Forwarded-For header so express-rate-limit works accurately
  app.set('trust proxy', 1);

  app.use(requestIdMiddleware);
  app.use(createHttpLogger());
  app.use(helmetMiddleware);
  app.use(corsMiddleware);

  // Mount raw body parser BEFORE express.json() and globalRateLimiter so webhook
  // HMAC-SHA256 verification operates on exact untouched request bytes (API_DESIGN §2I.1).
  app.use(
    '/api/v1/webhooks',
    express.raw({ type: 'application/json', limit: '1mb' }),
    createWebhooksRouter(),
  );
  app.use(express.json({ limit: '100kb' }));

  app.use(globalRateLimiter);
  app.use('/api/v1/auth', authRateLimiter);

  const v1Router = Router();

  v1Router.get('/health/live', (req, res) => {
    res.status(200).json(
      success({ status: 'ok' }, { requestId: req.context.requestId }),
    );
  });

  v1Router.get('/health/ready', async (req, res) => {
    const dbReady = await healthCheck();
    if (!dbReady) {
      res.status(503).json({
        success: false,
        error: {
          code: 'SERVICE_UNAVAILABLE',
          message: 'Database connectivity check failed',
          requestId: req.context.requestId,
        },
      });
      return;
    }

    res.status(200).json(
      success(
        { status: 'ready', database: 'connected' },
        { requestId: req.context.requestId },
      ),
    );
  });

  v1Router.get('/openapi.json', (_req, res) => {
    res.status(200).json(getOpenApiSpec());
  });

  v1Router.use('/auth', createAuthRouter());
  v1Router.use('/users', createUsersRouter());
  v1Router.use('/admin', createAdminRouter());
  v1Router.use('/customer-profiles', createCustomerProfilesRouter());
  v1Router.use('/talent/managers', createTalentManagersRouter());
  v1Router.use('/talent/payout-bank-accounts', createPayoutBankAccountsRouter());
  v1Router.use('/talent', createTalentRouter());
  v1Router.use('/talent', createTalentCatalogRouter());
  v1Router.use('/services', createServicesRouter());
  v1Router.use('/discovery', createDiscoveryRouter());
  v1Router.use('/quotes', createQuotesRouter());
  v1Router.use('/bookings', createBookingsRouter());
  v1Router.use('/payments', createPaymentsRouter());
  v1Router.use('/media', createMediaRouter());
  v1Router.use('/notifications', createNotificationsRouter());

  app.use('/api/v1', v1Router);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

const app = createApp();
export default app;
