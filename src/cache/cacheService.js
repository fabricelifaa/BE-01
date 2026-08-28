/**
 * Cache facade.
 *
 * Callers ask for a value and get one. Whether it came from Redis, from the
 * in-process fallback map, or was just computed is an implementation detail —
 * and so is a Redis outage. This module NEVER throws: a cache is an
 * optimisation, and an optimisation must not be able to cause a 500.
 */
import { getRedis } from './redisClient.js';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

const MEMORY_MAX_ENTRIES = 500;
const LOCK_TTL_SECONDS = 5;

/** @type {Map<string, {value: unknown, expiresAt: number}>} */
const memoryStore = new Map();
/** @type {Map<string, Set<string>>} group name -> member keys */
const memoryGroups = new Map();

/** Cache outcome of the last read, surfaced as the `X-Cache` response header. */
export const CACHE_STATUS = Object.freeze({ HIT: 'HIT', MISS: 'MISS', BYPASS: 'BYPASS' });

const now = () => Date.now();

function memoryGet(key) {
  const entry = memoryStore.get(key);
  if (!entry) return undefined;
  if (entry.expiresAt <= now()) {
    memoryStore.delete(key);
    return undefined;
  }
  // Refresh recency so the eviction below is least-recently-used, not insertion order.
  memoryStore.delete(key);
  memoryStore.set(key, entry);
  return entry.value;
}

function memorySet(key, value, ttlSeconds, group) {
  if (memoryStore.size >= MEMORY_MAX_ENTRIES) {
    const oldest = memoryStore.keys().next().value;
    if (oldest !== undefined) memoryStore.delete(oldest);
  }
  memoryStore.set(key, { value, expiresAt: now() + ttlSeconds * 1000 });
  if (group) {
    if (!memoryGroups.has(group)) memoryGroups.set(group, new Set());
    memoryGroups.get(group).add(key);
  }
}

/**
 * Reads a value. Returns `undefined` on a miss so that a legitimately cached
 * `null` is distinguishable from "not cached".
 */
export async function get(key) {
  if (!env.CACHE_ENABLED) return undefined;

  const redis = getRedis();
  if (redis) {
    try {
      const raw = await redis.get(key);
      return raw === null ? undefined : JSON.parse(raw);
    } catch (err) {
      logger.warn({ err: err.message, key }, 'cache: read failed, falling back to memory');
    }
  }
  return memoryGet(key);
}

/**
 * Writes a value.
 *
 * `group` records the key in a set so a whole family of keys (every cached list
 * query, for example) can be dropped on the next write. This is why we never
 * need `KEYS *`, which is O(n) and blocks the Redis server.
 */
export async function set(key, value, ttlSeconds = env.CACHE_TTL_SECONDS, group) {
  if (!env.CACHE_ENABLED) return;

  const redis = getRedis();
  if (redis) {
    try {
      const pipeline = redis.multi().set(key, JSON.stringify(value), 'EX', ttlSeconds);
      if (group) pipeline.sadd(group, key).expire(group, ttlSeconds * 10);
      await pipeline.exec();
      return;
    } catch (err) {
      logger.warn({ err: err.message, key }, 'cache: write failed, falling back to memory');
    }
  }
  memorySet(key, value, ttlSeconds, group);
}

export async function del(...keys) {
  if (keys.length === 0) return;

  const redis = getRedis();
  if (redis) {
    try {
      await redis.del(...keys);
    } catch (err) {
      logger.warn({ err: err.message }, 'cache: delete failed');
    }
  }
  for (const key of keys) memoryStore.delete(key);
}

/** Drops every key registered under `group`, then the group itself. */
export async function invalidateGroup(group) {
  const redis = getRedis();
  if (redis) {
    try {
      const members = await redis.smembers(group);
      if (members.length > 0) await redis.del(...members);
      await redis.del(group);
    } catch (err) {
      logger.warn({ err: err.message, group }, 'cache: group invalidation failed');
    }
  }
  const local = memoryGroups.get(group);
  if (local) {
    for (const key of local) memoryStore.delete(key);
    memoryGroups.delete(group);
  }
}

/**
 * Read-through with stampede protection.
 *
 * On a miss, one caller takes a short Redis lock and computes the value; the
 * others wait a beat and re-read. If they still miss they compute anyway rather
 * than block — a slow answer is better than a queued one.
 *
 * @returns {Promise<{value: unknown, status: 'HIT'|'MISS'|'BYPASS'}>}
 */
export async function getOrSet(key, producer, { ttl = env.CACHE_TTL_SECONDS, group, bypass = false } = {}) {
  if (bypass || !env.CACHE_ENABLED) {
    return { value: await producer(), status: CACHE_STATUS.BYPASS };
  }

  const cached = await get(key);
  if (cached !== undefined) return { value: cached, status: CACHE_STATUS.HIT };

  const redis = getRedis();
  if (redis) {
    let acquired = true;
    try {
      acquired = (await redis.set(`lock:${key}`, '1', 'EX', LOCK_TTL_SECONDS, 'NX')) === 'OK';
    } catch {
      acquired = true; // lock unavailable -> just compute
    }

    if (!acquired) {
      await new Promise((resolve) => setTimeout(resolve, 40));
      const second = await get(key);
      if (second !== undefined) return { value: second, status: CACHE_STATUS.HIT };
    }
  }

  const value = await producer();
  await set(key, value, ttl, group);
  return { value, status: CACHE_STATUS.MISS };
}

/** Test/reset helper — clears the in-process fallback only. */
export function clearMemoryCache() {
  memoryStore.clear();
  memoryGroups.clear();
}

export default { get, set, del, invalidateGroup, getOrSet, clearMemoryCache, CACHE_STATUS };
