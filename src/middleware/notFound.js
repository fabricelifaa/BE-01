/**
 * Terminal 404, and the 405 helper that keeps it honest.
 *
 * Reached only when no router matched. Returning JSON here (rather than
 * Express's default HTML page) keeps every response in this API the same shape.
 */
import { MethodNotAllowedError, RouteNotFoundError } from '../errors/AppError.js';

export function notFound(req, _res, next) {
  next(new RouteNotFoundError(req.method, req.originalUrl));
}

/**
 * Terminates a `router.route()` chain. The path exists, this verb does not —
 * that is a 405 with an `Allow` header, not a 404. The distinction tells a
 * client whether to fix its URL or its method.
 *
 * @param {string[]} allowed methods this path does support
 */
export function methodNotAllowed(allowed) {
  const list = [...allowed, 'OPTIONS'];
  return (req, _res, next) => next(new MethodNotAllowedError(req.method, list));
}

export default notFound;
