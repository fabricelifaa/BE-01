import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { app, resetState } from './helpers.js';

describe('service endpoints', () => {
  beforeEach(resetState);

  it('GET / describes the API', async () => {
    const res = await request(app).get('/');

    expect(res.status).toBe(200);
    expect(res.body.name).toBe('task-api');
    expect(res.body.endpoints.listTasks).toBe('GET /api/v1/tasks');
    expect(res.headers['x-request-id']).toBeDefined();
  });

  it('GET /health reports the active cache backend', async () => {
    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    // No REDIS_URL in the test environment, so the fallback must be in use.
    expect(res.body.cache).toBe('memory');
  });

  it('does not advertise the framework', async () => {
    const res = await request(app).get('/health');

    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('echoes a well-formed request id back to the caller', async () => {
    const res = await request(app).get('/health').set('X-Request-Id', 'trace-abc-12345678');

    expect(res.headers['x-request-id']).toBe('trace-abc-12345678');
  });

  it('replaces a malformed request id instead of echoing it', async () => {
    const res = await request(app).get('/health').set('X-Request-Id', '<script>alert(1)</script>');

    expect(res.headers['x-request-id']).not.toContain('<script>');
  });

  it('serves the OpenAPI document', async () => {
    const res = await request(app).get('/openapi.json');

    expect(res.status).toBe(200);
    expect(res.body.openapi).toBe('3.1.0');
    expect(res.body.paths['/api/v1/tasks']).toBeDefined();
  });

  it('serves Swagger UI at /docs', async () => {
    const res = await request(app).get('/docs/').redirects(1);

    expect(res.status).toBe(200);
    expect(res.text).toContain('swagger');
  });

  it('returns 404 with a JSON body for an unknown route', async () => {
    const res = await request(app).get('/nope');

    expect(res.status).toBe(404);
    expect(res.body.code).toBe('ROUTE_NOT_FOUND');
    expect(res.body.error).toContain('/nope');
  });

  it('returns 405 with an Allow header for a known path and wrong method', async () => {
    const res = await request(app).delete('/api/v1/tasks');

    expect(res.status).toBe(405);
    expect(res.body.code).toBe('METHOD_NOT_ALLOWED');
    expect(res.headers.allow).toContain('GET');
    expect(res.headers.allow).toContain('POST');
  });
});
