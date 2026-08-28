/**
 * Security middleware: headers, CORS, and the content-type contract.
 */
import helmet from 'helmet';
import cors from 'cors';
import { env } from '../config/env.js';
import { UnsupportedMediaTypeError } from '../errors/AppError.js';

/**
 * Default hardening for the API surface. `default-src 'none'` is correct for a
 * JSON API: it serves no scripts, styles, images or frames of its own.
 */
export const apiSecurityHeaders = helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      defaultSrc: ["'none'"],
      frameAncestors: ["'none'"],
      baseUri: ["'none'"],
      formAction: ["'none'"],
    },
  },
  crossOriginResourcePolicy: { policy: 'same-site' },
  referrerPolicy: { policy: 'no-referrer' },
  frameguard: { action: 'deny' },
  hsts: env.isProduction ? { maxAge: 31536000, includeSubDomains: true } : false,
});

/**
 * Swagger UI is a real web page: it needs its own inline styles and scripts.
 * The relaxation is scoped to the /docs mount only, so the API surface keeps
 * the strict policy above.
 */
export const docsSecurityHeaders = helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:'],
      connectSrc: ["'self'"],
      frameAncestors: ["'none'"],
    },
  },
  referrerPolicy: { policy: 'no-referrer' },
});

export const corsMiddleware = cors({
  origin: env.corsOrigins,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'X-Request-Id', 'Cache-Control'],
  exposedHeaders: ['X-Request-Id', 'X-Cache', 'RateLimit', 'RateLimit-Policy', 'Retry-After'],
  credentials: false,
  maxAge: 600,
});

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH']);

/**
 * A write with a body must declare `application/json`. Guessing the format of
 * an undeclared body is how parsers get exploited, so we refuse with 415.
 */
export function enforceJsonContentType(req, _res, next) {
  if (!WRITE_METHODS.has(req.method)) return next();

  const contentLength = Number(req.get('content-length') ?? 0);
  const hasBody = contentLength > 0 || req.get('transfer-encoding') !== undefined;
  if (!hasBody) return next(); // an empty write body is a 400 case, not a 415 one

  if (!req.is('application/json')) {
    return next(new UnsupportedMediaTypeError(req.get('content-type')));
  }
  return next();
}

export default { apiSecurityHeaders, docsSecurityHeaders, corsMiddleware, enforceJsonContentType };
