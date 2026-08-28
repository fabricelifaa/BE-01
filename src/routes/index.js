/**
 * Route composition.
 *
 * One place that answers "what URLs does this service expose?".
 *
 * The versioned tree (`/api/v1/...`) is the real contract. The un-versioned
 * aliases exist because the assignment's checkpoint commands call `/tasks`
 * directly, and a spec that breaks its own acceptance tests is a bad spec.
 */
import { Router } from 'express';
import swaggerUi from 'swagger-ui-express';
import { systemRouter } from './system.routes.js';
import { taskRouter, taskExtrasRouter } from '../modules/tasks/task.routes.js';
import { openapiDocument } from '../docs/openapi.js';
import { docsSecurityHeaders } from '../middleware/security.js';
import { docsLimiter, globalLimiter } from '../middleware/rateLimit.js';
import { HTTP } from '../utils/httpStatus.js';

export const rootRouter = Router();

// --- documentation -------------------------------------------------------
rootRouter.get('/openapi.json', docsLimiter, (_req, res) => {
  res.status(HTTP.OK).json(openapiDocument);
});

rootRouter.use(
  '/docs',
  docsLimiter,
  docsSecurityHeaders, // Swagger UI needs its own inline assets; scoped here only
  swaggerUi.serve,
  swaggerUi.setup(openapiDocument, {
    customSiteTitle: 'Task API — Swagger UI',
    swaggerOptions: { displayRequestDuration: true, tryItOutEnabled: true },
  }),
);

// --- service endpoints ---------------------------------------------------
rootRouter.use('/', systemRouter);

// --- API v1 --------------------------------------------------------------
const v1Router = Router();
v1Router.use('/tasks', taskRouter);
v1Router.use('/', taskExtrasRouter);

rootRouter.use('/api/v1', globalLimiter, v1Router);

// --- un-versioned aliases (assignment compatibility) ---------------------
rootRouter.use('/tasks', globalLimiter, taskRouter);
rootRouter.use('/', globalLimiter, taskExtrasRouter);

export default rootRouter;
