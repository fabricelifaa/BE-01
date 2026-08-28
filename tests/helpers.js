/**
 * Shared test setup.
 *
 * The app is built once per file; the store and the in-process cache are reset
 * before every test, so no test can pass because of what another one left
 * behind.
 */
import { createApp } from '../src/app.js';
import * as repository from '../src/modules/tasks/task.repository.js';
import { clearMemoryCache } from '../src/cache/cacheService.js';

export const app = createApp();

export function resetState() {
  repository.seed();
  clearMemoryCache();
}

/** The three seed tasks, as created by `repository.seed()`. */
export const SEED_COUNT = 3;
