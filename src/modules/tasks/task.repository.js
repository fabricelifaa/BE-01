/**
 * The "database".
 *
 * A Map in module scope — the whole dataset lives in this process and dies with
 * it. That is deliberate for this stage: the data-loss on restart is the lesson
 * that motivates a real database next.
 *
 * Everything crossing this boundary is a copy. If callers received references,
 * a caller could mutate stored state without going through the repository, and
 * the "single source of truth" would stop being one.
 */

/** @typedef {{id:number,title:string,done:boolean,createdAt:string,updatedAt:string}} Task */

/** @type {Map<number, Task>} */
const store = new Map();
let sequence = 0;

const SEED_TITLES = ['Read the assignment brief', 'Build the CRUD API', 'Push to GitHub'];

const clone = (task) => ({ ...task });
const nowIso = () => new Date().toISOString();

/** Wipes the store and re-creates the three example tasks. */
export function seed() {
  store.clear();
  sequence = 0;
  for (const [index, title] of SEED_TITLES.entries()) {
    const id = ++sequence;
    const timestamp = nowIso();
    store.set(id, {
      id,
      title,
      done: index === 0, // one finished task makes the ?done= filter demonstrable
      createdAt: timestamp,
      updatedAt: timestamp,
    });
  }
  return findAll();
}

/** @returns {Task[]} every task, in insertion order */
export function findAll() {
  return Array.from(store.values(), clone);
}

/** @returns {Task | null} */
export function findById(id) {
  const task = store.get(id);
  return task ? clone(task) : null;
}

/** @returns {Task | null} the first task whose title matches, case-insensitively */
export function findByTitle(title) {
  const needle = title.toLowerCase();
  for (const task of store.values()) {
    if (task.title.toLowerCase() === needle) return clone(task);
  }
  return null;
}

/**
 * @param {{title: string, done: boolean}} data
 * @returns {Task}
 */
export function create({ title, done }) {
  const id = ++sequence; // never reuses a deleted id — ids are not addresses
  const timestamp = nowIso();
  const task = { id, title, done, createdAt: timestamp, updatedAt: timestamp };
  store.set(id, task);
  return clone(task);
}

/**
 * Full replacement (PUT). `id` and `createdAt` are server-owned and survive.
 * @returns {Task | null}
 */
export function replace(id, { title, done }) {
  const existing = store.get(id);
  if (!existing) return null;

  const task = {
    id: existing.id,
    title,
    done,
    createdAt: existing.createdAt,
    updatedAt: nowIso(),
  };
  store.set(id, task);
  return clone(task);
}

/**
 * Partial update (PATCH). Only the keys present in `changes` are applied.
 * @returns {Task | null}
 */
export function update(id, changes) {
  const existing = store.get(id);
  if (!existing) return null;

  const task = { ...existing };
  if (changes.title !== undefined) task.title = changes.title;
  if (changes.done !== undefined) task.done = changes.done;
  task.updatedAt = nowIso();

  store.set(id, task);
  return clone(task);
}

/** @returns {boolean} whether a task was actually removed */
export function remove(id) {
  return store.delete(id);
}

/** @returns {{total:number, done:number, open:number}} */
export function stats() {
  let done = 0;
  for (const task of store.values()) if (task.done) done += 1;
  return { total: store.size, done, open: store.size - done };
}

// The store is seeded at import time so the API is useful on first request.
seed();

export default { seed, findAll, findById, findByTitle, create, replace, update, remove, stats };
