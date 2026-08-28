import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { app, resetState, SEED_COUNT } from './helpers.js';

describe('task CRUD', () => {
  beforeEach(resetState);

  describe('read', () => {
    it('GET /api/v1/tasks returns a paginated envelope', async () => {
      const res = await request(app).get('/api/v1/tasks');

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(SEED_COUNT);
      expect(res.body.meta).toMatchObject({
        total: SEED_COUNT,
        count: SEED_COUNT,
        limit: 20,
        offset: 0,
        hasMore: false,
      });
    });

    it('serves the un-versioned alias the assignment uses', async () => {
      const res = await request(app).get('/tasks');

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(SEED_COUNT);
    });

    it('GET /api/v1/tasks/:id returns one task', async () => {
      const res = await request(app).get('/api/v1/tasks/1');

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ id: 1, done: true });
      expect(typeof res.body.title).toBe('string');
    });

    it('GET /api/v1/tasks/99 returns 404 with a JSON error', async () => {
      const res = await request(app).get('/api/v1/tasks/99');

      expect(res.status).toBe(404);
      expect(res.body.error).toBe('Task 99 not found');
      expect(res.body.code).toBe('TASK_NOT_FOUND');
    });

    it('filters by completion state', async () => {
      const done = await request(app).get('/api/v1/tasks?done=true');
      const open = await request(app).get('/api/v1/tasks?done=false');

      expect(done.body.data.every((task) => task.done === true)).toBe(true);
      expect(open.body.data.every((task) => task.done === false)).toBe(true);
      expect(done.body.meta.total + open.body.meta.total).toBe(SEED_COUNT);
    });

    it('searches titles case-insensitively', async () => {
      await request(app).post('/api/v1/tasks').send({ title: 'Buy MILK' });

      const res = await request(app).get('/api/v1/tasks?search=milk');

      expect(res.body.meta.total).toBe(1);
      expect(res.body.data[0].title).toBe('Buy MILK');
    });

    it('paginates with limit and offset', async () => {
      const res = await request(app).get('/api/v1/tasks?limit=2&offset=2');

      expect(res.body.data).toHaveLength(1);
      expect(res.body.meta).toMatchObject({ total: 3, count: 1, limit: 2, offset: 2, hasMore: false });
    });

    it('sorts descending when the field is prefixed with -', async () => {
      const res = await request(app).get('/api/v1/tasks?sort=-id');

      expect(res.body.data.map((task) => task.id)).toEqual([3, 2, 1]);
    });
  });

  describe('create', () => {
    it('POST /api/v1/tasks returns 201, the task, and a Location header', async () => {
      const res = await request(app).post('/api/v1/tasks').send({ title: 'Buy milk' });

      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ id: 4, title: 'Buy milk', done: false });
      expect(res.headers.location).toBe('/api/v1/tasks/4');
      expect(res.body.createdAt).toBeDefined();
    });

    it('makes the new task visible in the list', async () => {
      await request(app).post('/api/v1/tasks').send({ title: 'Buy milk' });
      const res = await request(app).get('/api/v1/tasks');

      expect(res.body.meta.total).toBe(SEED_COUNT + 1);
    });

    it('accepts an explicit done flag', async () => {
      const res = await request(app).post('/api/v1/tasks').send({ title: 'Already done', done: true });

      expect(res.status).toBe(201);
      expect(res.body.done).toBe(true);
    });
  });

  describe('update', () => {
    it('PUT replaces the task and returns 200', async () => {
      const res = await request(app).put('/api/v1/tasks/2').send({ title: 'Rewritten', done: true });

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ id: 2, title: 'Rewritten', done: true });
    });

    it('PUT resets an omitted done to false — it is a replacement, not a merge', async () => {
      const res = await request(app).put('/api/v1/tasks/1').send({ title: 'Still here' });

      expect(res.body.done).toBe(false);
    });

    it('PUT preserves createdAt and moves updatedAt', async () => {
      const before = await request(app).get('/api/v1/tasks/2');
      const after = await request(app).put('/api/v1/tasks/2').send({ title: 'Changed' });

      expect(after.body.createdAt).toBe(before.body.createdAt);
      expect(new Date(after.body.updatedAt) >= new Date(before.body.updatedAt)).toBe(true);
    });

    it('PATCH changes only the field it is given', async () => {
      const res = await request(app).patch('/api/v1/tasks/2').send({ done: true });

      expect(res.status).toBe(200);
      expect(res.body.done).toBe(true);
      expect(res.body.title).toBe('Build the CRUD API');
    });

    it('returns 404 for an unknown id', async () => {
      const put = await request(app).put('/api/v1/tasks/99').send({ title: 'Ghost' });
      const patch = await request(app).patch('/api/v1/tasks/99').send({ done: true });

      expect(put.status).toBe(404);
      expect(patch.status).toBe(404);
    });
  });

  describe('delete', () => {
    it('DELETE returns 204 with an empty body', async () => {
      const res = await request(app).delete('/api/v1/tasks/1');

      expect(res.status).toBe(204);
      expect(res.text).toBe('');
    });

    it('a deleted task is then a 404', async () => {
      await request(app).delete('/api/v1/tasks/1');
      const res = await request(app).get('/api/v1/tasks/1');

      expect(res.status).toBe(404);
    });

    it('deleting twice returns 404 the second time', async () => {
      await request(app).delete('/api/v1/tasks/1');
      const res = await request(app).delete('/api/v1/tasks/1');

      expect(res.status).toBe(404);
    });
  });

  describe('the full cycle', () => {
    it('creates, reads, updates, deletes and confirms', async () => {
      const created = await request(app).post('/api/v1/tasks').send({ title: 'Cycle' });
      expect(created.status).toBe(201);

      const id = created.body.id;

      expect((await request(app).get(`/api/v1/tasks/${id}`)).status).toBe(200);

      const updated = await request(app).put(`/api/v1/tasks/${id}`).send({ title: 'Cycle', done: true });
      expect(updated.body.done).toBe(true);

      expect((await request(app).delete(`/api/v1/tasks/${id}`)).status).toBe(204);
      expect((await request(app).get(`/api/v1/tasks/${id}`)).status).toBe(404);
    });
  });

  describe('insights', () => {
    it('GET /api/v1/stats counts the list', async () => {
      const res = await request(app).get('/api/v1/stats');

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ total: 3, done: 1, open: 2 });
      expect(res.body.done + res.body.open).toBe(res.body.total);
    });

    it('POST /api/v1/reset restores the seed data', async () => {
      await request(app).delete('/api/v1/tasks/1');
      await request(app).delete('/api/v1/tasks/2');

      const res = await request(app).post('/api/v1/reset');

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(SEED_COUNT);
      expect((await request(app).get('/api/v1/stats')).body.total).toBe(SEED_COUNT);
    });
  });

  describe('caching', () => {
    it('reports a MISS then a HIT for the same query', async () => {
      const first = await request(app).get('/api/v1/tasks');
      const second = await request(app).get('/api/v1/tasks');

      expect(first.headers['x-cache']).toBe('MISS');
      expect(second.headers['x-cache']).toBe('HIT');
    });

    it('a write invalidates the cached list', async () => {
      await request(app).get('/api/v1/tasks');
      await request(app).post('/api/v1/tasks').send({ title: 'Invalidate me' });

      const res = await request(app).get('/api/v1/tasks');

      expect(res.headers['x-cache']).toBe('MISS');
      expect(res.body.meta.total).toBe(SEED_COUNT + 1);
    });

    it('Cache-Control: no-cache bypasses the cache', async () => {
      await request(app).get('/api/v1/tasks');
      const res = await request(app).get('/api/v1/tasks').set('Cache-Control', 'no-cache');

      expect(res.headers['x-cache']).toBe('BYPASS');
    });

    it('a cached 404 stays a 404', async () => {
      const first = await request(app).get('/api/v1/tasks/99');
      const second = await request(app).get('/api/v1/tasks/99');

      expect(first.status).toBe(404);
      expect(second.status).toBe(404);
    });
  });
});
