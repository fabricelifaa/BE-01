/**
 * Service-level endpoints: identity and health.
 *
 * `/health` is the endpoint every load balancer, uptime monitor and container
 * orchestrator will call. It is exempt from rate limiting and never cached —
 * a throttled or stale health check reports the wrong thing at the worst time.
 */
import { Router } from 'express';
import { createRequire } from 'node:module';
import { HTTP } from '../utils/httpStatus.js';
import { env } from '../config/env.js';
import { isRedisReady } from '../cache/redisClient.js';
import { methodNotAllowed } from '../middleware/notFound.js';

const require = createRequire(import.meta.url);
const { name, version } = require('../../package.json');

export const systemRouter = Router();

systemRouter
  .route('/')
  .get((_req, res) => {
    res.status(HTTP.OK).json({
      name,
      version,
      description: 'CRUD API for a to-do list',
      documentation: '/docs',
      openapi: '/openapi.json',
      health: '/health',
      endpoints: {
        listTasks: 'GET /api/v1/tasks',
        getTask: 'GET /api/v1/tasks/{id}',
        createTask: 'POST /api/v1/tasks',
        replaceTask: 'PUT /api/v1/tasks/{id}',
        patchTask: 'PATCH /api/v1/tasks/{id}',
        deleteTask: 'DELETE /api/v1/tasks/{id}',
        stats: 'GET /api/v1/stats',
        reset: 'POST /api/v1/reset',
      },
      note: 'Un-versioned aliases (/tasks, /tasks/{id}) are also served.',
    });
  })
  .all(methodNotAllowed(['GET']));

systemRouter
  .route('/health')
  .get((req, res) => {
    // Draining: still answering, but telling the balancer to stop sending work.
    if (req.app.locals.shuttingDown) {
      return res.status(HTTP.SERVICE_UNAVAILABLE).json({
        status: 'shutting_down',
        uptime: process.uptime(),
      });
    }

    // A Redis outage degrades the cache, not the API — so this stays 200.
    return res.status(HTTP.OK).json({
      status: 'ok',
      uptime: process.uptime(),
      environment: env.NODE_ENV,
      cache: env.CACHE_ENABLED ? (isRedisReady() ? 'redis' : 'memory') : 'disabled',
      timestamp: new Date().toISOString(),
    });
  })
  .all(methodNotAllowed(['GET']));

export default systemRouter;
