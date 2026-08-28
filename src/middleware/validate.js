/**
 * The validation gate.
 *
 * Order matters and is enforced here:
 *   1. structural sanitization  — forbidden keys, depth, size  (may throw 400)
 *   2. schema parsing           — shape, types, bounds         (may throw 400)
 *
 * Per-field content sanitization (HTML stripping, trimming) lives inside the
 * schemas themselves, as a transform followed by the length check — so a title
 * made only of markup collapses to an empty string and is rejected, instead of
 * being stored as "".
 *
 * The result is attached to `req.validated`. Controllers read from there and
 * never from `req.body` / `req.query` / `req.params`, so unvalidated input has
 * no path into the application.
 */
import { ValidationError } from '../errors/AppError.js';
import { sanitizeDeep } from './sanitize.js';

/**
 * Flattens zod issues into the `details` array of the error envelope.
 *
 * An unrecognized-key issue carries an empty path — the offending names are in
 * `issue.keys`. Reporting "(root)" there would tell the client nothing, so the
 * key names are surfaced instead.
 */
function toDetails(error) {
  return error.issues.map((issue) => {
    let path = issue.path.length > 0 ? issue.path.join('.') : '(root)';
    if (issue.code === 'unrecognized_keys' && issue.keys?.length) {
      path = issue.keys.join(', ');
    }
    return { path, code: issue.code, message: issue.message };
  });
}

/**
 * @param {{body?: import('zod').ZodType, params?: import('zod').ZodType, query?: import('zod').ZodType}} schemas
 */
export function validate(schemas) {
  return (req, _res, next) => {
    const validated = {};
    const details = [];

    for (const source of ['params', 'query', 'body']) {
      const schema = schemas[source];
      if (!schema) continue;

      // `req.query` is a getter in Express 5, so we copy rather than mutate.
      const raw = source === 'body' ? (req.body ?? {}) : { ...req[source] };

      let sanitized;
      try {
        sanitized = sanitizeDeep(raw);
      } catch (err) {
        return next(err); // already a ValidationError
      }

      const result = schema.safeParse(sanitized);
      if (result.success) {
        validated[source] = result.data;
      } else {
        details.push(...toDetails(result.error).map((d) => ({ ...d, in: source })));
      }
    }

    if (details.length > 0) return next(new ValidationError(details));

    req.validated = validated;
    return next();
  };
}

export default validate;
