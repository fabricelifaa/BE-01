/**
 * The 429 path.
 *
 * The production limiters use a 15-minute window, which no test should wait
 * for. This mounts the same factory with a tiny budget and a one-second window,
 * so the behaviour under test is the real middleware, not a mock of it.
 */
import { describe, it, expect } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createTestLimiter } from '../src/middleware/rateLimit.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { requestContext } from '../src/middleware/requestContext.js';
import { app } from './helpers.js';

function limitedApp(max) {
  const testApp = express();
  testApp.use(requestContext);
  testApp.get('/limited', createTestLimiter(max), (_req, res) => res.json({ ok: true }));
  testApp.use(errorHandler);
  return testApp;
}

describe('rate limiting', () => {
  it('allows requests up to the limit and then returns 429', async () => {
    const testApp = limitedApp(2);

    expect((await request(testApp).get('/limited')).status).toBe(200);
    expect((await request(testApp).get('/limited')).status).toBe(200);

    const blocked = await request(testApp).get('/limited');

    expect(blocked.status).toBe(429);
    expect(blocked.body.code).toBe('RATE_LIMIT_EXCEEDED');
  });

  it('sends Retry-After so a client knows when to come back', async () => {
    const testApp = limitedApp(1);

    await request(testApp).get('/limited');
    const blocked = await request(testApp).get('/limited');

    expect(blocked.headers['retry-after']).toBeDefined();
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('advertises the policy with draft-8 RateLimit headers', async () => {
    const testApp = limitedApp(5);
    const res = await request(testApp).get('/limited');

    expect(res.headers['ratelimit-policy']).toBeDefined();
    expect(res.headers.ratelimit).toBeDefined();
    // The legacy header set is deliberately switched off.
    expect(res.headers['x-ratelimit-limit']).toBeUndefined();
  });

  it('exempts /health, so monitoring is never throttled', async () => {
    // The global limiter skips this path; 300 sequential calls would otherwise
    // be a slow test, so the contract is asserted through the skip behaviour.
    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.headers.ratelimit).toBeUndefined();
  });
});
