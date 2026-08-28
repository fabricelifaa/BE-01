/**
 * The single error funnel.
 *
 * Every failure in the application — thrown, rejected, or produced by a
 * dependency — leaves through this function. That is what makes the error
 * contract in the OpenAPI document true rather than aspirational.
 *
 * Two rules:
 *   - an `AppError` is *operational*: the client is told exactly what happened;
 *   - anything else is a bug: it is logged in full and reported as a bare 500,
 *     because stack traces and dependency messages are attacker intelligence.
 */
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { AppError, MalformedJsonError, PayloadTooLargeError } from '../errors/AppError.js';
import { ERROR_CODES, ERROR_MESSAGES } from '../errors/errorCodes.js';
import { HTTP } from '../utils/httpStatus.js';

/**
 * Translates the errors thrown by `express.json()` into our own vocabulary.
 * body-parser signals these with a `type` property, not a class.
 */
function normalize(err) {
  if (err instanceof AppError) return err;

  if (err?.type === 'entity.too.large') return new PayloadTooLargeError(env.BODY_LIMIT);
  if (err?.type === 'entity.parse.failed') return new MalformedJsonError(err);
  if (err?.type === 'charset.unsupported' || err?.type === 'encoding.unsupported') {
    return new MalformedJsonError(err);
  }

  return null; // not operational
}

// eslint-disable-next-line no-unused-vars -- Express identifies error middleware by arity
export function errorHandler(err, req, res, next) {
  const appError = normalize(err);

  if (!appError) {
    logger.error(
      { err, reqId: req.id, method: req.method, path: req.originalUrl },
      'unhandled error',
    );

    return res.status(HTTP.INTERNAL_SERVER_ERROR).json({
      error: ERROR_MESSAGES[ERROR_CODES.INTERNAL_ERROR],
      code: ERROR_CODES.INTERNAL_ERROR,
      status: HTTP.INTERNAL_SERVER_ERROR,
      requestId: req.id,
      details: [],
    });
  }

  // Operational errors are expected traffic, not incidents: 4xx logs at warn.
  logger[appError.status >= 500 ? 'error' : 'warn'](
    {
      reqId: req.id,
      method: req.method,
      path: req.originalUrl,
      status: appError.status,
      code: appError.code,
    },
    appError.message,
  );

  if (appError.allowed?.length) res.setHeader('Allow', appError.allowed.join(', '));
  if (appError.retryAfterSeconds) res.setHeader('Retry-After', String(appError.retryAfterSeconds));

  return res.status(appError.status).json(appError.toJSON(req.id));
}

export default errorHandler;
