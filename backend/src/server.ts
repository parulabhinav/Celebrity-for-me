import app from './app.js';
import { closePool } from './config/database.js';
import { env } from './config/env.js';
import { logger } from './shared/logger/index.js';

const server = app.listen(env.PORT, () => {
  logger.info(
    { port: env.PORT, env: env.NODE_ENV, paymentMode: env.PAYMENT_PROVIDER_MODE },
    'CelebrityForMe API server listening',
  );
});

let shuttingDown = false;

function shutdown(signal: NodeJS.Signals): void {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'Shutdown signal received, draining connections');

  const forceTimer = setTimeout(() => {
    logger.error('Graceful shutdown timed out after 10s; forcing exit');
    process.exit(1);
  }, 10_000);
  forceTimer.unref();

  server.close(async (closeErr) => {
    if (closeErr) {
      logger.error({ err: closeErr }, 'Error closing HTTP server');
      process.exit(1);
    }

    try {
      await closePool();
      clearTimeout(forceTimer);
      logger.info('PostgreSQL pool drained; exiting cleanly');
      process.exit(0);
    } catch (poolErr) {
      logger.error({ err: poolErr }, 'Error draining PostgreSQL pool');
      process.exit(1);
    }
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
