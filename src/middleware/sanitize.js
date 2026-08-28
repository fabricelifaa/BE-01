/**
 * Data sanitization.
 *
 * Validation answers "is this the right shape?"; sanitization answers "is this
 * content safe to store and echo back?". Both run, in that order, on every
 * write. Nothing here trusts that the layer before it did its job.
 */
import sanitizeHtml from 'sanitize-html';
import { ValidationError } from '../errors/AppError.js';

const MAX_DEPTH = 8;
const MAX_KEYS = 100;
const MAX_ARRAY_LENGTH = 100;

/** Keys that let a crafted payload reach Object.prototype. Never accepted. */
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * True for C0 control characters (U+0000–U+001F) and DEL (U+007F). They serve
 * no purpose in a task title and are a classic way to smuggle payloads past
 * naive log, terminal or CSV parsers.
 */
function isControlChar(codePoint) {
  return codePoint <= 0x1f || codePoint === 0x7f;
}

function stripControlChars(input) {
  let out = '';
  for (const char of input) {
    if (!isControlChar(char.codePointAt(0))) out += char;
  }
  return out;
}

/**
 * Strips every tag and attribute — the allow-list is empty on purpose. A task
 * title is text, not markup, so `<script>alert(1)</script>` becomes the literal
 * text it should always have been.
 *
 * @param {string} input
 * @returns {string}
 */
export function sanitizeString(input) {
  const withoutMarkup = sanitizeHtml(input, {
    allowedTags: [],
    allowedAttributes: {},
    disallowedTagsMode: 'discard',
  });

  // NFKC first, so look-alike/compatibility forms collapse before we compare or
  // measure length; then remove control characters; then trim.
  return stripControlChars(withoutMarkup.normalize('NFKC')).trim();
}

/**
 * Recursively sanitizes a parsed request payload.
 *
 * @param {unknown} value
 * @param {number} depth
 * @returns {unknown}
 */
export function sanitizeDeep(value, depth = 0) {
  if (depth > MAX_DEPTH) {
    throw new ValidationError(
      [{ path: '', message: `Payload nesting exceeds the maximum depth of ${MAX_DEPTH}` }],
      'The request payload is nested too deeply',
    );
  }

  if (typeof value === 'string') return sanitizeString(value);
  if (value === null || typeof value !== 'object') return value;

  if (Array.isArray(value)) {
    if (value.length > MAX_ARRAY_LENGTH) {
      throw new ValidationError(
        [{ path: '', message: `Arrays are limited to ${MAX_ARRAY_LENGTH} items` }],
        'The request payload contains an oversized array',
      );
    }
    return value.map((item) => sanitizeDeep(item, depth + 1));
  }

  const keys = Object.keys(value);
  if (keys.length > MAX_KEYS) {
    throw new ValidationError(
      [{ path: '', message: `Objects are limited to ${MAX_KEYS} keys` }],
      'The request payload contains too many keys',
    );
  }

  // Object.create(null) so the accumulator itself has no prototype to pollute.
  const clean = Object.create(null);
  for (const key of keys) {
    if (FORBIDDEN_KEYS.has(key)) {
      // Rejected loudly rather than dropped quietly: a client sending
      // `__proto__` is either broken or probing, and both deserve an answer.
      throw new ValidationError(
        [{ path: key, message: `The key "${key}" is not allowed` }],
        'The request payload contains a forbidden key',
      );
    }
    clean[key] = sanitizeDeep(value[key], depth + 1);
  }
  // Hand back a plain object so downstream code and JSON.stringify behave.
  return { ...clean };
}

export default sanitizeDeep;
