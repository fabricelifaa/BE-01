/**
 * Rate limiting.
 *
 * Three tiers, because not every request costs the same: reads are cheap,
 * writes mutate state and invalidate caches, and /reset destroys data.
 *
 * Counters live in Redis when it is available, so several instances share one
 * budget; otherwise they live in process memory. If the Redis store itself
 * errors, `passOnStoreError` lets the request through rather than turning a
 * cache-layer problem into a 500.
 */
import { rateLimit } from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { getRedisClient } from '../cache/redisClient.js';
import { RateLimitError } from '../errors/AppError.js';

function createStore(prefix) {
  const client = getRedisClient();
  if (!client) return undefined; // undefined => express-rate-limit's memory store

  return new RedisStore({
    prefix: `rl:${prefix}:`,
    sendCommand: (...args) => client.call(...args),
  });
}

/** Turns a limiter breach into the same error envelope as everything else. */
function handler(req, res, next, options) {
  const retryAfterSeconds = Math.ceil(options.windowMs / 1000);
  logger.warn({ reqId: req.id, path: req.path }, 'rate limit exceeded');
  next(new RateLimitError(retryAfterSeconds));
}

function build({ name, windowMs, max, skip }) {
  return rateLimit({
    windowMs,
    limit: max,
    standardHeaders: 'draft-8', // RateLimit + RateLimit-Policy
    legacyHeaders: false, // no X-RateLimit-*
    passOnStoreError: true,
    store: createStore(name),
    skip,
    handler,
  });
}

// Tests would throttle themselves long before they finish otherwise.
const testMultiplier = env.isTest ? 1000 : 1;

/** Baseline ceiling for the whole API surface. */
export const globalLimiter = build({
  name: 'global',
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.RATE_LIMIT_MAX * testMultiplier,
  // Monitoring must never be throttled, or an outage looks like a healthy service.
  skip: (req) => req.path === '/health',
});

/** Writes: tighter window, tighter budget. */
export const writeLimiter = build({
  name: 'write',
  windowMs: 60 * 1000,
  max: env.RATE_LIMIT_WRITE_MAX * testMultiplier,
});

/** Destructive and expensive operations (`POST /reset`). */
export const expensiveLimiter = build({
  name: 'expensive',
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: 5 * testMultiplier,
});

/** Documentation: static-ish, generous. */
export const docsLimiter = build({
  name: 'docs',
  windowMs: 60 * 1000,
  max: 60 * testMultiplier,
});

/**
 * Factory used by the test suite to prove the 429 path without waiting out a
 * 15-minute production window.
 */
export function createTestLimiter(max, windowMs = 1000) {
  return build({ name: 'test', windowMs, max });
}

export default { globalLimiter, writeLimiter, expensiveLimiter, docsLimiter };
