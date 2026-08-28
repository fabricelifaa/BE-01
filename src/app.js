/**
 * Express application assembly.
 *
 * Exports an app but never calls `listen` — binding a port is the process's
 * job, not the application's. That separation is what lets the whole suite run
 * against the real app without a socket.
 *
 * Middleware order below is the security model. Read it top to bottom: identity
 * before logging, headers before routing, limits before parsing, parsing before
 * validation, and the error funnel last.
 */
import express from 'express';
import compression from 'compression';
import { env } from './config/env.js';
import { httpLogger } from './config/logger.js';
import { requestContext } from './middleware/requestContext.js';
import {
  apiSecurityHeaders,
  corsMiddleware,
  enforceJsonContentType,
} from './middleware/security.js';
import { rootRouter } from './routes/index.js';
import { notFound } from './middleware/notFound.js';
import { errorHandler } from './middleware/errorHandler.js';

export function createApp() {
  const app = express();

  // Without this, a client behind a proxy could spoof X-Forwarded-For and each
  // request would look like a new IP — defeating the rate limiter entirely.
  app.set('trust proxy', env.TRUST_PROXY);
  app.set('x-powered-by', false); // do not advertise the framework
  app.set('etag', false); // the X-Cache header is the caching story here
  app.locals.shuttingDown = false;

  // 1. identity, so every later log line and error body can be correlated
  app.use(requestContext);
  app.use(httpLogger);

  // 2. transport hardening
  app.use(apiSecurityHeaders);
  app.use(corsMiddleware);
  app.use(compression({ threshold: 1024 }));

  // 3. body parsing, bounded. `strict` rejects a JSON root that is not an
  //    object or array; the limit turns a 100 MB body into a 413, not a heap.
  app.use(enforceJsonContentType);
  app.use(express.json({ limit: env.BODY_LIMIT, strict: true }));

  // 4. routing (rate limiters are attached per route tier inside the router)
  app.use(rootRouter);

  // 5. nothing matched
  app.use(notFound);

  // 6. the single exit for every failure
  app.use(errorHandler);

  return app;
}

export default createApp;
