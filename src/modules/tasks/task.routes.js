/**
 * Route wiring for the task resource.
 *
 * Each line reads as the contract: path, method, rate-limit tier, validation
 * schema, controller. Anything a reviewer needs to check about an endpoint is
 * visible without opening another file.
 */
import { Router } from 'express';
import * as controller from './task.controller.js';
import { validate } from '../../middleware/validate.js';
import { methodNotAllowed } from '../../middleware/notFound.js';
import { writeLimiter, expensiveLimiter } from '../../middleware/rateLimit.js';
import {
  createTaskSchema,
  replaceTaskSchema,
  patchTaskSchema,
  taskIdParamSchema,
  listTasksQuerySchema,
  emptyQuerySchema,
} from './task.schema.js';

/** Mounted at `/tasks` — so `req.baseUrl` is the collection URL for `Location`. */
export const taskRouter = Router();

taskRouter
  .route('/')
  .get(validate({ query: listTasksQuerySchema }), controller.listTasks)
  .post(writeLimiter, validate({ body: createTaskSchema }), controller.createTask)
  .all(methodNotAllowed(['GET', 'POST']));

taskRouter
  .route('/:id')
  .get(
    validate({ params: taskIdParamSchema, query: emptyQuerySchema }),
    controller.getTask,
  )
  .put(
    writeLimiter,
    validate({ params: taskIdParamSchema, body: replaceTaskSchema }),
    controller.replaceTask,
  )
  .patch(
    writeLimiter,
    validate({ params: taskIdParamSchema, body: patchTaskSchema }),
    controller.patchTask,
  )
  .delete(
    writeLimiter,
    validate({ params: taskIdParamSchema }),
    controller.deleteTask,
  )
  .all(methodNotAllowed(['GET', 'PUT', 'PATCH', 'DELETE']));

/** Collection-level extras that are not sub-resources of a single task. */
export const taskExtrasRouter = Router();

taskExtrasRouter
  .route('/stats')
  .get(validate({ query: emptyQuerySchema }), controller.getStats)
  .all(methodNotAllowed(['GET']));

taskExtrasRouter
  .route('/reset')
  // Destructive: its own, much tighter budget so it cannot be scripted.
  .post(expensiveLimiter, controller.resetTasks)
  .all(methodNotAllowed(['POST']));

export default taskRouter;
