/**
 * Structured logging.
 *
 * Everything is JSON in production so log aggregators can index it; pretty in
 * development so a human can read it. User-supplied content (task titles) is
 * deliberately never logged.
 */
import pino from 'pino';
import pinoHttp from 'pino-http';
import { env } from './env.js';

const transport =
  env.isDevelopment && !env.isTest
    ? {
        target: 'pino-pretty',
        options: { colorize: true, translateTime: 'HH:MM:ss', ignore: 'pid,hostname' },
      }
    : undefined;

export const logger = pino({
  level: env.isTest ? 'silent' : env.LOG_LEVEL,
  base: { service: 'task-api' },
  redact: {
    paths: ['req.headers.authorization', 'req.headers.cookie', 'req.body.title'],
    remove: true,
  },
  transport,
});

export const httpLogger = pinoHttp({
  logger,
  // The request id is generated upstream by requestContext middleware.
  genReqId: (req) => req.id,
  autoLogging: {
    ignore: (req) => req.url === '/health',
  },
  customLogLevel: (_req, res, err) => {
    if (err || res.statusCode >= 500) return 'error';
    if (res.statusCode >= 400) return 'warn';
    return 'info';
  },
  serializers: {
    req: (req) => ({ id: req.id, method: req.method, url: req.url }),
    res: (res) => ({ statusCode: res.statusCode }),
  },
});

export default logger;
