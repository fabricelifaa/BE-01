import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { app, resetState } from './helpers.js';

describe('validation, sanitization and the error contract', () => {
  beforeEach(resetState);

  describe('400 — bad input', () => {
    it('rejects a missing title', async () => {
      const res = await request(app).post('/api/v1/tasks').send({});

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
      expect(res.body.details[0].path).toBe('title');
    });

    it('rejects an empty title', async () => {
      const res = await request(app).post('/api/v1/tasks').send({ title: '' });

      expect(res.status).toBe(400);
      expect(res.body.details[0].message).toContain('required');
    });

    it('rejects a whitespace-only title', async () => {
      const res = await request(app).post('/api/v1/tasks').send({ title: '     ' });

      expect(res.status).toBe(400);
    });

    it('rejects a title that is only markup', async () => {
      // Strips to an empty string, so it is empty — not "safe".
      const res = await request(app).post('/api/v1/tasks').send({ title: '<script>alert(1)</script>' });

      expect(res.status).toBe(400);
      expect(res.body.details[0].message).toContain('empty');
    });

    it('rejects a title over 200 characters', async () => {
      const res = await request(app).post('/api/v1/tasks').send({ title: 'x'.repeat(201) });

      expect(res.status).toBe(400);
      expect(res.body.details[0].message).toContain('200');
    });

    it('rejects a non-boolean done', async () => {
      const res = await request(app).post('/api/v1/tasks').send({ title: 'ok', done: 'true' });

      expect(res.status).toBe(400);
      expect(res.body.details[0].path).toBe('done');
    });

    it('rejects unknown keys instead of dropping them', async () => {
      const res = await request(app)
        .post('/api/v1/tasks')
        .send({ title: 'ok', id: 999, isAdmin: true });

      expect(res.status).toBe(400);
      expect(res.body.details[0].code).toBe('unrecognized_keys');
    });

    it('rejects an empty PATCH body', async () => {
      const res = await request(app).patch('/api/v1/tasks/1').send({});

      expect(res.status).toBe(400);
      expect(res.body.details[0].message).toContain('at least one');
    });

    it('rejects a non-numeric id', async () => {
      const res = await request(app).get('/api/v1/tasks/abc');

      expect(res.status).toBe(400);
      expect(res.body.details[0].in).toBe('params');
    });

    it('rejects an out-of-range limit', async () => {
      const res = await request(app).get('/api/v1/tasks?limit=5000');

      expect(res.status).toBe(400);
      expect(res.body.details[0].path).toBe('limit');
    });

    it('rejects an unknown query parameter', async () => {
      const res = await request(app).get('/api/v1/tasks?colour=red');

      expect(res.status).toBe(400);
      expect(res.body.details[0].path).toBe('colour');
    });

    it('rejects malformed JSON with a dedicated code', async () => {
      const res = await request(app)
        .post('/api/v1/tasks')
        .set('Content-Type', 'application/json')
        .send('{"title": ');

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('MALFORMED_JSON');
    });
  });

  describe('sanitization', () => {
    it('strips markup but keeps the text around it', async () => {
      const res = await request(app)
        .post('/api/v1/tasks')
        .send({ title: '<img src=x onerror=alert(1)>Buy milk' });

      expect(res.status).toBe(201);
      expect(res.body.title).toBe('Buy milk');
      expect(res.body.title).not.toContain('<');
    });

    it('never stores a script tag', async () => {
      const res = await request(app)
        .post('/api/v1/tasks')
        .send({ title: 'Report <script>fetch("/steal")</script> done' });

      expect(res.status).toBe(201);
      expect(res.body.title).not.toContain('script');
    });

    it('trims surrounding whitespace', async () => {
      const res = await request(app).post('/api/v1/tasks').send({ title: '   Trim me   ' });

      expect(res.body.title).toBe('Trim me');
    });

    it('removes control characters', async () => {
      const res = await request(app)
        .post('/api/v1/tasks')
        .send({ title: `Line${String.fromCharCode(0)}break${String.fromCharCode(7)}` });

      expect(res.status).toBe(201);
      expect(res.body.title).toBe('Linebreak');
    });

    it('rejects a __proto__ key and leaves Object.prototype alone', async () => {
      const res = await request(app)
        .post('/api/v1/tasks')
        .set('Content-Type', 'application/json')
        .send('{"title":"polluted","__proto__":{"polluted":true}}');

      expect(res.status).toBe(400);
      expect({}.polluted).toBeUndefined();
    });

    it('rejects a payload nested past the depth limit', async () => {
      let payload = { deep: true };
      for (let i = 0; i < 12; i += 1) payload = { nested: payload };

      const res = await request(app).post('/api/v1/tasks').send(payload);

      expect(res.status).toBe(400);
    });
  });

  describe('415 — media type', () => {
    it('rejects a non-JSON body on a write', async () => {
      const res = await request(app)
        .post('/api/v1/tasks')
        .set('Content-Type', 'text/plain')
        .send('title=Buy milk');

      expect(res.status).toBe(415);
      expect(res.body.code).toBe('UNSUPPORTED_MEDIA_TYPE');
    });
  });

  describe('413 — payload size', () => {
    it('rejects a body over the configured limit', async () => {
      const res = await request(app)
        .post('/api/v1/tasks')
        .set('Content-Type', 'application/json')
        .send(JSON.stringify({ title: 'x'.repeat(200_000) }));

      expect(res.status).toBe(413);
      expect(res.body.code).toBe('PAYLOAD_TOO_LARGE');
    });
  });

  describe('the error envelope', () => {
    it('is the same shape for every failure', async () => {
      const res = await request(app).get('/api/v1/tasks/99');

      expect(Object.keys(res.body).sort()).toEqual(
        ['code', 'details', 'error', 'requestId', 'status'].sort(),
      );
      expect(res.body.requestId).toBe(res.headers['x-request-id']);
    });

    it('never leaks a stack trace', async () => {
      const res = await request(app).get('/api/v1/tasks/99');

      expect(JSON.stringify(res.body)).not.toContain('at ');
      expect(res.body.stack).toBeUndefined();
    });
  });
});
