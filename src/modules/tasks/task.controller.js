/**
 * HTTP in, HTTP out.
 *
 * Controllers translate between the transport and the service and do nothing
 * else: no business rules, no storage access, no `try/catch`. Express 5
 * forwards a rejected promise to the error handler on its own, so the absence
 * of error handling here is the design, not an omission.
 */
import * as taskService from './task.service.js';
import { HTTP } from '../../utils/httpStatus.js';
import { asyncHandler } from '../../utils/asyncHandler.js';

/** `Cache-Control: no-cache` from the client means "recompute for me". */
const wantsFresh = (req) => (req.get('cache-control') ?? '').includes('no-cache');

export const listTasks = asyncHandler(async (req, res) => {
  const { value, status } = await taskService.listTasks(req.validated.query, {
    bypass: wantsFresh(req),
  });

  res.setHeader('X-Cache', status);
  res.status(HTTP.OK).json(value);
});

export const getTask = asyncHandler(async (req, res) => {
  const { value, status } = await taskService.getTask(req.validated.params.id, {
    bypass: wantsFresh(req),
  });

  res.setHeader('X-Cache', status);
  res.status(HTTP.OK).json(value);
});

export const createTask = asyncHandler(async (req, res) => {
  const task = await taskService.createTask(req.validated.body);

  // 201 carries a Location header: the client should not have to guess where
  // the thing it just made now lives.
  res.setHeader('Location', `${req.baseUrl}/${task.id}`);
  res.status(HTTP.CREATED).json(task);
});

export const replaceTask = asyncHandler(async (req, res) => {
  const task = await taskService.replaceTask(req.validated.params.id, req.validated.body);
  res.status(HTTP.OK).json(task);
});

export const patchTask = asyncHandler(async (req, res) => {
  const task = await taskService.patchTask(req.validated.params.id, req.validated.body);
  res.status(HTTP.OK).json(task);
});

export const deleteTask = asyncHandler(async (req, res) => {
  await taskService.deleteTask(req.validated.params.id);
  // 204: success, and deliberately nothing to say about it.
  res.status(HTTP.NO_CONTENT).end();
});

export const getStats = asyncHandler(async (req, res) => {
  const { value, status } = await taskService.getStats({ bypass: wantsFresh(req) });

  res.setHeader('X-Cache', status);
  res.status(HTTP.OK).json(value);
});

export const resetTasks = asyncHandler(async (_req, res) => {
  const tasks = await taskService.resetTasks();
  res.status(HTTP.OK).json({ message: 'Task list restored to the seed data', data: tasks });
});

export default {
  listTasks,
  getTask,
  createTask,
  replaceTask,
  patchTask,
  deleteTask,
  getStats,
  resetTasks,
};
