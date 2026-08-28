/**
 * The contract for everything a client may send about a task.
 *
 * Sanitization is part of the schema, not a step that happens somewhere else
 * and might be forgotten: `title` is parsed, stripped of markup and control
 * characters, trimmed, and only then measured. That ordering is what turns
 * `"<b></b>"` into a 400 instead of a task with an empty title.
 */
import { z } from 'zod';
import { sanitizeString } from '../../middleware/sanitize.js';

export const TITLE_MAX_LENGTH = 200;
/** Pre-sanitization ceiling: markup can be far longer than the text it hides. */
const RAW_TITLE_MAX_LENGTH = 2000;
export const SEARCH_MAX_LENGTH = 100;

export const titleSchema = z
  // The type message is spelled out: a client that omitted `title` should read
  // "Title is required", not "expected string, received undefined".
  .string({ message: 'Title is required and must be a string' })
  .max(RAW_TITLE_MAX_LENGTH, `Title must be at most ${RAW_TITLE_MAX_LENGTH} characters`)
  .transform(sanitizeString)
  .refine((value) => value.length > 0, {
    message: 'Title is required and cannot be empty',
  })
  .refine((value) => value.length <= TITLE_MAX_LENGTH, {
    message: `Title must be at most ${TITLE_MAX_LENGTH} characters`,
  });

/** `id` only ever arrives in the path, and only ever as a positive integer. */
export const taskIdParamSchema = z.object({
  id: z.coerce
    .number({ message: 'Task id must be a number' })
    .int('Task id must be an integer')
    .positive('Task id must be greater than 0'),
});

/**
 * POST /tasks — `strictObject` so an unknown key is a 400 rather than a silent
 * drop. Silent drops hide client bugs and make mass-assignment probes look
 * successful.
 */
export const createTaskSchema = z.strictObject({
  title: titleSchema,
  done: z.boolean({ message: '`done` must be a boolean' }).optional().default(false),
});

/** PUT /tasks/:id — a replacement, so `title` is required and `done` resets. */
export const replaceTaskSchema = z.strictObject({
  title: titleSchema,
  done: z.boolean({ message: '`done` must be a boolean' }).optional().default(false),
});

/** PATCH /tasks/:id — a partial update, but never an empty one. */
export const patchTaskSchema = z
  .strictObject({
    title: titleSchema.optional(),
    done: z.boolean({ message: '`done` must be a boolean' }).optional(),
  })
  .refine((body) => body.title !== undefined || body.done !== undefined, {
    message: 'Provide at least one of `title` or `done`',
  });

export const SORT_FIELDS = ['id', '-id', 'title', '-title', 'createdAt', '-createdAt'];

export const listTasksQuerySchema = z.strictObject({
  // Only the strings "true"/"false" — a query string has no booleans, but that
  // is no reason to accept "yes", "1" or "maybe".
  done: z
    .enum(['true', 'false'], { message: '`done` must be "true" or "false"' })
    .optional()
    .transform((value) => (value === undefined ? undefined : value === 'true')),
  search: z
    .string()
    .max(SEARCH_MAX_LENGTH, `Search term must be at most ${SEARCH_MAX_LENGTH} characters`)
    .transform(sanitizeString)
    .optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
  sort: z.enum(SORT_FIELDS, { message: `\`sort\` must be one of: ${SORT_FIELDS.join(', ')}` })
    .default('id'),
});

/** Endpoints that take no query parameters still reject unexpected ones. */
export const emptyQuerySchema = z.strictObject({});

export default {
  createTaskSchema,
  replaceTaskSchema,
  patchTaskSchema,
  taskIdParamSchema,
  listTasksQuerySchema,
  emptyQuerySchema,
};
