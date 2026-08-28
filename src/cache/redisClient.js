/**
 * Redis connection lifecycle.
 *
 * Redis is *optional infrastructure* here: it accelerates reads and shares rate
 * limit counters between instances, but the API is fully functional without it.
 * Nothing in this file is allowed to throw into a request path.
 */
import Redis from 'ioredis';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

export const KEY_PREFIX = 'taskapi:v1:';

let client = null;
let ready = false;

/**
 * Creates the client if REDIS_URL is configured. Connection happens in the
 * background: a slow or unreachable Redis must never delay server startup.
 *
 * @returns {import('ioredis').Redis | null}
 */
export function initRedis() {
  if (client || !env.REDIS_URL || !env.CACHE_ENABLED) return client;

  client = new Redis(env.REDIS_URL, {
    lazyConnect: true,
    maxRetriesPerRequest: 2,
    enableOfflineQueue: false, // fail fast instead of queueing during an outage
    connectTimeout: 3000,
    keyPrefix: KEY_PREFIX,
    retryStrategy: (attempt) => Math.min(attempt * 200, 2000),
  });

  client.on('ready', () => {
    ready = true;
    logger.info('redis: connected');
  });
  client.on('end', () => {
    ready = false;
    logger.warn('redis: connection closed — falling back to in-process cache');
  });
  client.on('error', (err) => {
    ready = false;
    // Logged at warn, never at error: a cache outage is not an API outage.
    logger.warn({ err: err.message }, 'redis: error — using in-process cache');
  });

  client.connect().catch((err) => {
    logger.warn({ err: err.message }, 'redis: initial connection failed — using in-process cache');
  });

  return client;
}

/** @returns {import('ioredis').Redis | null} the client only when usable */
export function getRedis() {
  return ready ? client : null;
}

/** The raw client, connected or not — needed by the rate-limit store. */
export function getRedisClient() {
  return client;
}

export function isRedisReady() {
  return ready;
}

export async function closeRedis() {
  if (!client) return;
  try {
    await client.quit();
  } catch {
    client.disconnect();
  } finally {
    client = null;
    ready = false;
  }
}
