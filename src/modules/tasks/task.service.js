/**
 * Task business rules.
 *
 * This layer knows nothing about HTTP — no `req`, no `res`, no status codes
 * beyond the typed errors it throws. That is what lets the same rules be reused
 * from a queue worker, a CLI, or a test, and what makes swapping the repository
 * for a real database a single-file change.
 */
import { createHash } from 'node:crypto';
import * as repository from './task.repository.js';
import { serializeTask, serializeTasks } from './task.serializer.js';
import * as cache from '../../cache/cacheService.js';
import { paginate } from '../../utils/pagination.js';
import { env } from '../../config/env.js';
import { ConflictError, NotFoundError } from '../../errors/AppError.js';

/** Every cached list query is registered here so one write can drop them all. */
const LIST_GROUP = 'tasks:group:list';
const STATS_KEY = 'tasks:stats';
const itemKey = (id) => `tasks:item:${id}`;

/** A short, stable fingerprint of a query — the cache key must not be a URL. */
function listKey(query) {
  const canonical = JSON.stringify([
    query.done ?? null,
    query.search ?? null,
    query.limit,
    query.offset,
    query.sort,
  ]);
  return `tasks:list:${createHash('sha256').update(canonical).digest('hex').slice(0, 16)}`;
}

/**
 * Drops everything a write could have invalidated.
 * Called after every mutation — never before, so a concurrent read cannot
 * repopulate the cache with the pre-write state.
 */
async function invalidate(id) {
  await Promise.all([
    cache.invalidateGroup(LIST_GROUP),
    cache.del(STATS_KEY),
    id === undefined ? Promise.resolve() : cache.del(itemKey(id)),
  ]);
}

function compareBy(sort) {
  const descending = sort.startsWith('-');
  const field = descending ? sort.slice(1) : sort;
  const direction = descending ? -1 : 1;

  return (a, b) => {
    const left = a[field];
    const right = b[field];
    if (left === right) return 0;
    return (left < right ? -1 : 1) * direction;
  };
}

/**
 * @param {{done?: boolean, search?: string, limit: number, offset: number, sort: string}} query
 * @param {{bypass?: boolean}} options
 */
export async function listTasks(query, { bypass = false } = {}) {
  return cache.getOrSet(
    listKey(query),
    () => {
      let tasks = repository.findAll();

      if (query.done !== undefined) tasks = tasks.filter((task) => task.done === query.done);

      if (query.search) {
        // `includes` on a length-capped needle: no user-supplied regex, so no
        // catastrophic backtracking to worry about.
        const needle = query.search.toLowerCase();
        tasks = tasks.filter((task) => task.title.toLowerCase().includes(needle));
      }

      tasks.sort(compareBy(query.sort));

      const { data, meta } = paginate(tasks, query.limit, query.offset);
      return { data: serializeTasks(data), meta };
    },
    { group: LIST_GROUP, bypass },
  );
}

export async function getTask(id, { bypass = false } = {}) {
  const result = await cache.getOrSet(
    itemKey(id),
    () => {
      const task = repository.findById(id);
      return task ? serializeTask(task) : null;
    },
    { ttl: env.CACHE_TTL_SECONDS * 2, bypass },
  );

  // A cached `null` still means "not found" — the 404 must not depend on
  // whether the answer came from the cache.
  if (result.value === null) throw new NotFoundError(`Task ${id} not found`);
  return result;
}

export async function createTask(body) {
  if (env.REJECT_DUPLICATE_TITLES && repository.findByTitle(body.title)) {
    throw new ConflictError(`A task titled "${body.title}" already exists`);
  }

  const task = repository.create({ title: body.title, done: body.done });
  await invalidate(task.id);
  return serializeTask(task);
}

export async function replaceTask(id, body) {
  const task = repository.replace(id, { title: body.title, done: body.done });
  if (!task) throw new NotFoundError(`Task ${id} not found`);

  await invalidate(id);
  return serializeTask(task);
}

export async function patchTask(id, body) {
  const task = repository.update(id, body);
  if (!task) throw new NotFoundError(`Task ${id} not found`);

  await invalidate(id);
  return serializeTask(task);
}

export async function deleteTask(id) {
  const removed = repository.remove(id);
  if (!removed) throw new NotFoundError(`Task ${id} not found`);

  await invalidate(id);
}

export async function getStats({ bypass = false } = {}) {
  return cache.getOrSet(STATS_KEY, () => repository.stats(), { group: LIST_GROUP, bypass });
}

/** Restores the three seed tasks — the demo reset switch. */
export async function resetTasks() {
  const tasks = repository.seed();
  await invalidate();
  cache.clearMemoryCache();
  return serializeTasks(tasks);
}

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
