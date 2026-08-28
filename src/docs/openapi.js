/**
 * The OpenAPI 3.1 description of this API.
 *
 * Hand-written and version-controlled on purpose: a generated spec drifts
 * silently and cannot be reviewed in a diff. Every status code listed in the
 * error contract appears here with an example, so "the docs" and "the
 * behaviour" fail the same review if they disagree.
 */
import { createRequire } from 'node:module';
import { env } from '../config/env.js';

const require = createRequire(import.meta.url);
const { version } = require('../../package.json');

const taskExample = {
  id: 1,
  title: 'Read the assignment brief',
  done: true,
  createdAt: '2026-08-28T09:12:44.001Z',
  updatedAt: '2026-08-28T09:12:44.001Z',
};

const errorSchema = {
  type: 'object',
  required: ['error', 'code', 'status'],
  properties: {
    error: { type: 'string', description: 'Human-readable explanation' },
    code: { type: 'string', description: 'Stable machine-readable error code' },
    status: { type: 'integer', description: 'HTTP status code, repeated in the body' },
    requestId: { type: 'string', description: 'Correlates with the X-Request-Id header' },
    details: {
      type: 'array',
      description: 'Field-level issues, populated for validation failures',
      items: {
        type: 'object',
        properties: {
          path: { type: 'string' },
          code: { type: 'string' },
          message: { type: 'string' },
          in: { type: 'string', enum: ['body', 'query', 'params'] },
        },
      },
    },
  },
};

const errorResponse = (description, example) => ({
  description,
  content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' }, example } },
});

const idParameter = {
  name: 'id',
  in: 'path',
  required: true,
  description: 'Numeric task identifier',
  schema: { type: 'integer', minimum: 1 },
  example: 1,
};

export const openapiDocument = {
  openapi: '3.1.0',
  info: {
    title: 'Task API',
    version,
    summary: 'A CRUD API for a to-do list.',
    description: [
      'A small but production-shaped REST API: full CRUD over an in-memory task list,',
      'with rate limiting, a Redis-backed cache (with in-process fallback), strict input',
      'validation and sanitization, and a single error contract.',
      '',
      '**Storage is in memory.** Restarting the server restores the three seed tasks —',
      'that data loss is intentional at this stage.',
      '',
      'Every endpoint below is also reachable without the `/api/v1` prefix',
      '(`/tasks`, `/tasks/{id}`, `/stats`, `/reset`).',
    ].join('\n'),
    license: { name: 'MIT', identifier: 'MIT' },
  },
  servers: [
    { url: `http://${env.HOST}:${env.PORT}`, description: 'Local development' },
    { url: '/', description: 'Same origin' },
  ],
  tags: [
    { name: 'Tasks', description: 'Create, read, update and delete tasks' },
    { name: 'Insights', description: 'Aggregates and demo helpers' },
    { name: 'System', description: 'Service identity and health' },
  ],
  paths: {
    '/': {
      get: {
        tags: ['System'],
        summary: 'Service identity',
        description: 'Name, version and an index of the available endpoints.',
        responses: { 200: { description: 'Service metadata' } },
      },
    },
    '/health': {
      get: {
        tags: ['System'],
        summary: 'Health check',
        description:
          'Liveness plus the active cache backend (`redis`, `memory` or `disabled`). ' +
          'Exempt from rate limiting. Returns 503 only while the server is draining.',
        responses: {
          200: {
            description: 'Service is healthy',
            content: {
              'application/json': {
                example: {
                  status: 'ok',
                  uptime: 42.1,
                  environment: 'development',
                  cache: 'memory',
                  timestamp: '2026-08-28T09:12:44.001Z',
                },
              },
            },
          },
          503: { description: 'Server is shutting down' },
        },
      },
    },
    '/api/v1/tasks': {
      get: {
        tags: ['Tasks'],
        summary: 'List tasks',
        description:
          'Always paginated. Supports filtering by completion, full-text search on the ' +
          'title, and sorting. Responses carry an `X-Cache` header (`HIT`/`MISS`/`BYPASS`); ' +
          'send `Cache-Control: no-cache` to force a recomputation.',
        parameters: [
          {
            name: 'done',
            in: 'query',
            description: 'Filter by completion state',
            schema: { type: 'string', enum: ['true', 'false'] },
          },
          {
            name: 'search',
            in: 'query',
            description: 'Case-insensitive substring match on the title',
            schema: { type: 'string', maxLength: 100 },
            example: 'milk',
          },
          {
            name: 'limit',
            in: 'query',
            description: 'Page size',
            schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
          },
          {
            name: 'offset',
            in: 'query',
            description: 'Number of tasks to skip',
            schema: { type: 'integer', minimum: 0, default: 0 },
          },
          {
            name: 'sort',
            in: 'query',
            description: 'Sort field; prefix with `-` for descending',
            schema: {
              type: 'string',
              enum: ['id', '-id', 'title', '-title', 'createdAt', '-createdAt'],
              default: 'id',
            },
          },
        ],
        responses: {
          200: {
            description: 'A page of tasks',
            headers: {
              'X-Cache': {
                description: 'Whether the payload came from the cache',
                schema: { type: 'string', enum: ['HIT', 'MISS', 'BYPASS'] },
              },
            },
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/TaskList' },
                example: {
                  data: [taskExample],
                  meta: { total: 3, count: 1, limit: 1, offset: 0, hasMore: true },
                },
              },
            },
          },
          400: { $ref: '#/components/responses/BadRequest' },
          429: { $ref: '#/components/responses/TooManyRequests' },
          500: { $ref: '#/components/responses/InternalError' },
        },
      },
      post: {
        tags: ['Tasks'],
        summary: 'Create a task',
        description:
          'Validates and sanitizes the title. The server owns `id`, `createdAt` and ' +
          '`updatedAt`; sending them is a 400. Unknown keys are rejected, not ignored.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/TaskCreate' },
              examples: {
                minimal: { summary: 'Title only', value: { title: 'Buy milk' } },
                withState: {
                  summary: 'Already done',
                  value: { title: 'Buy milk', done: true },
                },
              },
            },
          },
        },
        responses: {
          201: {
            description: 'Task created',
            headers: {
              Location: { description: 'URL of the new task', schema: { type: 'string' } },
            },
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Task' },
                example: { ...taskExample, id: 4, title: 'Buy milk', done: false },
              },
            },
          },
          400: { $ref: '#/components/responses/BadRequest' },
          409: { $ref: '#/components/responses/Conflict' },
          413: { $ref: '#/components/responses/PayloadTooLarge' },
          415: { $ref: '#/components/responses/UnsupportedMediaType' },
          429: { $ref: '#/components/responses/TooManyRequests' },
          500: { $ref: '#/components/responses/InternalError' },
        },
      },
    },
    '/api/v1/tasks/{id}': {
      parameters: [idParameter],
      get: {
        tags: ['Tasks'],
        summary: 'Get one task',
        responses: {
          200: {
            description: 'The task',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Task' },
                example: taskExample,
              },
            },
          },
          400: { $ref: '#/components/responses/BadRequest' },
          404: { $ref: '#/components/responses/NotFound' },
          429: { $ref: '#/components/responses/TooManyRequests' },
        },
      },
      put: {
        tags: ['Tasks'],
        summary: 'Replace a task',
        description:
          'Full replacement: `title` is required and an omitted `done` resets to `false`. ' +
          'Use PATCH to change one field.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/TaskReplace' },
              example: { title: 'Buy oat milk', done: true },
            },
          },
        },
        responses: {
          200: {
            description: 'The updated task',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Task' } } },
          },
          400: { $ref: '#/components/responses/BadRequest' },
          404: { $ref: '#/components/responses/NotFound' },
          413: { $ref: '#/components/responses/PayloadTooLarge' },
          415: { $ref: '#/components/responses/UnsupportedMediaType' },
          429: { $ref: '#/components/responses/TooManyRequests' },
        },
      },
      patch: {
        tags: ['Tasks'],
        summary: 'Update part of a task',
        description: 'At least one of `title` or `done` must be present; an empty body is a 400.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/TaskPatch' },
              example: { done: true },
            },
          },
        },
        responses: {
          200: {
            description: 'The updated task',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Task' } } },
          },
          400: { $ref: '#/components/responses/BadRequest' },
          404: { $ref: '#/components/responses/NotFound' },
          415: { $ref: '#/components/responses/UnsupportedMediaType' },
          429: { $ref: '#/components/responses/TooManyRequests' },
        },
      },
      delete: {
        tags: ['Tasks'],
        summary: 'Delete a task',
        responses: {
          204: { description: 'Deleted. No body — there is nothing left to describe.' },
          400: { $ref: '#/components/responses/BadRequest' },
          404: { $ref: '#/components/responses/NotFound' },
          429: { $ref: '#/components/responses/TooManyRequests' },
        },
      },
    },
    '/api/v1/stats': {
      get: {
        tags: ['Insights'],
        summary: 'Task counts',
        description: 'The first endpoint that computes something instead of just storing it.',
        responses: {
          200: {
            description: 'Aggregate counts',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Stats' },
                example: { total: 3, done: 1, open: 2 },
              },
            },
          },
          429: { $ref: '#/components/responses/TooManyRequests' },
        },
      },
    },
    '/api/v1/reset': {
      post: {
        tags: ['Insights'],
        summary: 'Restore the seed tasks',
        description:
          'Destructive: discards every task and re-creates the three examples. Rate limited ' +
          'far more tightly than the rest of the API.',
        responses: {
          200: {
            description: 'Seed data restored',
            content: {
              'application/json': {
                example: { message: 'Task list restored to the seed data', data: [taskExample] },
              },
            },
          },
          429: { $ref: '#/components/responses/TooManyRequests' },
        },
      },
    },
  },
  components: {
    schemas: {
      Task: {
        type: 'object',
        required: ['id', 'title', 'done', 'createdAt', 'updatedAt'],
        properties: {
          id: { type: 'integer', minimum: 1, readOnly: true },
          title: { type: 'string', minLength: 1, maxLength: 200 },
          done: { type: 'boolean' },
          createdAt: { type: 'string', format: 'date-time', readOnly: true },
          updatedAt: { type: 'string', format: 'date-time', readOnly: true },
        },
        example: taskExample,
      },
      TaskCreate: {
        type: 'object',
        required: ['title'],
        additionalProperties: false,
        properties: {
          title: {
            type: 'string',
            minLength: 1,
            maxLength: 200,
            description: 'HTML is stripped and the result is trimmed before length is measured',
          },
          done: { type: 'boolean', default: false },
        },
      },
      TaskReplace: {
        type: 'object',
        required: ['title'],
        additionalProperties: false,
        properties: {
          title: { type: 'string', minLength: 1, maxLength: 200 },
          done: { type: 'boolean', default: false },
        },
      },
      TaskPatch: {
        type: 'object',
        minProperties: 1,
        additionalProperties: false,
        properties: {
          title: { type: 'string', minLength: 1, maxLength: 200 },
          done: { type: 'boolean' },
        },
      },
      TaskList: {
        type: 'object',
        required: ['data', 'meta'],
        properties: {
          data: { type: 'array', items: { $ref: '#/components/schemas/Task' } },
          meta: {
            type: 'object',
            properties: {
              total: { type: 'integer', description: 'Matching tasks before pagination' },
              count: { type: 'integer', description: 'Tasks in this page' },
              limit: { type: 'integer' },
              offset: { type: 'integer' },
              hasMore: { type: 'boolean' },
            },
          },
        },
      },
      Stats: {
        type: 'object',
        properties: {
          total: { type: 'integer' },
          done: { type: 'integer' },
          open: { type: 'integer' },
        },
      },
      Error: errorSchema,
    },
    responses: {
      BadRequest: errorResponse('The request failed validation', {
        error: 'The request body or parameters are invalid',
        code: 'VALIDATION_ERROR',
        status: 400,
        requestId: '9f1e2c3a-4b5d-6e7f-8a9b-0c1d2e3f4a5b',
        details: [
          {
            path: 'title',
            code: 'custom',
            message: 'Title is required and cannot be empty',
            in: 'body',
          },
        ],
      }),
      NotFound: errorResponse('No task with that id', {
        error: 'Task 99 not found',
        code: 'TASK_NOT_FOUND',
        status: 404,
        details: [],
      }),
      Conflict: errorResponse('A task with the same title already exists', {
        error: 'A task titled "Buy milk" already exists',
        code: 'DUPLICATE_TASK',
        status: 409,
        details: [],
      }),
      PayloadTooLarge: errorResponse('The request body exceeded the size limit', {
        error: 'The request body exceeds the 100kb limit',
        code: 'PAYLOAD_TOO_LARGE',
        status: 413,
        details: [],
      }),
      UnsupportedMediaType: errorResponse('Content-Type was not application/json', {
        error: 'Content-Type "text/plain" is not supported; use application/json',
        code: 'UNSUPPORTED_MEDIA_TYPE',
        status: 415,
        details: [],
      }),
      TooManyRequests: errorResponse('Rate limit exceeded; see the Retry-After header', {
        error: 'Too many requests. Try again in 60 second(s).',
        code: 'RATE_LIMIT_EXCEEDED',
        status: 429,
        details: [],
      }),
      InternalError: errorResponse('An unexpected error occurred', {
        error: 'An unexpected error occurred',
        code: 'INTERNAL_ERROR',
        status: 500,
        details: [],
      }),
    },
  },
};

export default openapiDocument;
