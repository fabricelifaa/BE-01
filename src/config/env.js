/**
 * Environment configuration.
 *
 * Parsed and validated once, at import time. If a value is wrong the process
 * refuses to start — a server that boots with a broken configuration is worse
 * than one that does not boot at all.
 */
import { z } from 'zod';

// .env is a development convenience only; in production the platform provides
// real environment variables and dotenv is a no-op.
if (process.env.NODE_ENV !== 'production') {
  const { config } = await import('dotenv');
  config({ quiet: true });
}

const booleanish = z
  .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
  .transform((value) => value === true || value === 'true' || value === '1');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  HOST: z.string().min(1).default('127.0.0.1'),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),

  // Express `trust proxy`. "loopback" is the safe local default: without it a
  // client could spoof X-Forwarded-For and defeat the rate limiter.
  TRUST_PROXY: z.string().default('loopback'),

  CORS_ORIGINS: z.string().default('*'),
  BODY_LIMIT: z.string().default('100kb'),

  REDIS_URL: z
    .string()
    .refine((value) => /^rediss?:\/\/.+/.test(value), {
      message: 'must start with redis:// or rediss://',
    })
    .optional(),
  CACHE_ENABLED: booleanish.default(true),
  CACHE_TTL_SECONDS: z.coerce.number().int().min(1).max(3600).default(30),

  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(15 * 60 * 1000),
  RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(300),
  RATE_LIMIT_WRITE_MAX: z.coerce.number().int().min(1).default(30),

  REJECT_DUPLICATE_TITLES: booleanish.default(false),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues
    .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
    .join('\n');
  // eslint-disable-next-line no-console -- the logger does not exist yet
  console.error(`Invalid environment configuration:\n${issues}`);
  process.exit(1);
}

const raw = parsed.data;

/** A wildcard CORS origin is acceptable locally and never in production. */
if (raw.NODE_ENV === 'production' && raw.CORS_ORIGINS === '*') {
  // eslint-disable-next-line no-console -- same reason as above
  console.error('CORS_ORIGINS must be an explicit allow-list when NODE_ENV=production');
  process.exit(1);
}

export const env = Object.freeze({
  ...raw,
  corsOrigins: raw.CORS_ORIGINS === '*' ? '*' : raw.CORS_ORIGINS.split(',').map((o) => o.trim()),
  isProduction: raw.NODE_ENV === 'production',
  isTest: raw.NODE_ENV === 'test',
  isDevelopment: raw.NODE_ENV === 'development',
});

export default env;
