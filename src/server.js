/**
 * Process bootstrap.
 *
 * Binds the port, connects the optional Redis, and — the part that is usually
 * missing — shuts down properly: stop accepting connections, let in-flight
 * requests finish, close Redis, exit. A process that is killed mid-request is
 * a 502 for someone.
 */
import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { initRedis, closeRedis } from './cache/redisClient.js';

const SHUTDOWN_TIMEOUT_MS = 10_000;

// Redis connects in the background; startup never waits on it.
initRedis();

const app = createApp();

const server = app.listen(env.PORT, env.HOST, () => {
  logger.info(
    { url: `http://${env.HOST}:${env.PORT}`, docs: `http://${env.HOST}:${env.PORT}/docs` },
    `task-api listening in ${env.NODE_ENV} mode`,
  );
});

let shuttingDown = false;

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  app.locals.shuttingDown = true; // /health starts reporting 503 immediately
  logger.info({ signal }, 'shutting down');

  // Hard deadline: a hung keep-alive connection must not block the exit forever.
  const timer = setTimeout(() => {
    logger.error('graceful shutdown timed out, forcing exit');
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);
  timer.unref();

  server.close(async (err) => {
    if (err) logger.error({ err }, 'error while closing the http server');
    await closeRedis();
    logger.info('shutdown complete');
    process.exit(err ? 1 : 0);
  });

  // Node 18.2+: stop keep-alive sockets from holding the server open.
  server.closeIdleConnections?.();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

// A process in an unknown state must not keep serving traffic: log everything
// we know, then leave. The supervisor restarts a clean one.
process.on('unhandledRejection', (reason) => {
  logger.fatal({ err: reason }, 'unhandled promise rejection');
  shutdown('unhandledRejection');
});

process.on('uncaughtException', (err) => {
  logger.fatal({ err }, 'uncaught exception');
  shutdown('uncaughtException');
});

export { server, app };
