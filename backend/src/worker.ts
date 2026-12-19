import { closePool } from './config/database.js';
import { env } from './config/env.js';
import { runPeriodicSweep } from './modules/jobs/jobRunner.js';
import { logger } from './shared/logger/index.js';

const POLL_INTERVAL_MS = 60_000;

let running = false;
let shuttingDown = false;

async function tick(): Promise<void> {
  if (running || shuttingDown) return;
  running = true;
  try {
    const result = await runPeriodicSweep();
    if (
      result.expiredBookings > 0 ||
      result.expiredQuotes > 0 ||
      result.autoClearedInspections > 0 ||
      result.jobsProcessed > 0 ||
      result.jobsFailed > 0
    ) {
      logger.info(result, 'Worker sweep completed');
    }
  } catch (err) {
    logger.error({ err }, 'Worker sweep failed');
  } finally {
    running = false;
  }
}

logger.info(
  { env: env.NODE_ENV, pollIntervalMs: POLL_INTERVAL_MS },
  'CelebrityForMe background worker starting',
);

void tick();
const timer = setInterval(() => {
  void tick();
}, POLL_INTERVAL_MS);

async function shutdown(signal: NodeJS.Signals): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'Worker shutdown signal received');
  clearInterval(timer);

  while (running) {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  await closePool();
  logger.info('Worker pool drained; exiting cleanly');
  process.exit(0);
}

process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});
process.on('SIGINT', () => {
  void shutdown('SIGINT');
});
