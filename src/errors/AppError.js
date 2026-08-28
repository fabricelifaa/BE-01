/**
 * The error vocabulary of the application.
 *
 * Every failure that the client is allowed to see is an `AppError`: it carries
 * its own HTTP status, a stable code and optional field-level details. Anything
 * else that reaches the error handler is treated as a bug and reported as 500.
 */
import { ERROR_CODES, ERROR_MESSAGES } from './errorCodes.js';
import { HTTP } from '../utils/httpStatus.js';

export class AppError extends Error {
  /**
   * @param {object} options
   * @param {number} options.status      HTTP status code to send
   * @param {string} options.code        stable machine-readable code
   * @param {string} [options.message]   human-readable sentence
   * @param {Array}  [options.details]   per-field validation issues
   * @param {Error}  [options.cause]     original error, logged but never sent
   */
  constructor({ status, code, message, details = [], cause }) {
    super(message ?? ERROR_MESSAGES[code] ?? 'Error');
    this.name = new.target.name;
    this.status = status;
    this.code = code;
    this.details = details;
    // Operational = expected, safe to describe to the client.
    this.isOperational = true;
    if (cause) this.cause = cause;
    Error.captureStackTrace?.(this, new.target);
  }

  toJSON(requestId) {
    return {
      error: this.message,
      code: this.code,
      status: this.status,
      ...(requestId ? { requestId } : {}),
      details: this.details,
    };
  }
}

export class ValidationError extends AppError {
  constructor(details = [], message) {
    super({
      status: HTTP.BAD_REQUEST,
      code: ERROR_CODES.VALIDATION_ERROR,
      message: message ?? ERROR_MESSAGES[ERROR_CODES.VALIDATION_ERROR],
      details,
    });
  }
}

export class MalformedJsonError extends AppError {
  constructor(cause) {
    super({
      status: HTTP.BAD_REQUEST,
      code: ERROR_CODES.MALFORMED_JSON,
      cause,
    });
  }
}

export class NotFoundError extends AppError {
  constructor(message, code = ERROR_CODES.TASK_NOT_FOUND) {
    super({ status: HTTP.NOT_FOUND, code, message });
  }
}

export class RouteNotFoundError extends AppError {
  constructor(method, path) {
    super({
      status: HTTP.NOT_FOUND,
      code: ERROR_CODES.ROUTE_NOT_FOUND,
      message: `Route ${method} ${path} not found`,
    });
  }
}

export class MethodNotAllowedError extends AppError {
  constructor(method, allowed = []) {
    super({
      status: HTTP.METHOD_NOT_ALLOWED,
      code: ERROR_CODES.METHOD_NOT_ALLOWED,
      message: `Method ${method} is not allowed for this route`,
    });
    this.allowed = allowed;
  }
}

export class ConflictError extends AppError {
  constructor(message) {
    super({ status: HTTP.CONFLICT, code: ERROR_CODES.DUPLICATE_TASK, message });
  }
}

export class PayloadTooLargeError extends AppError {
  constructor(limit) {
    super({
      status: HTTP.PAYLOAD_TOO_LARGE,
      code: ERROR_CODES.PAYLOAD_TOO_LARGE,
      message: `The request body exceeds the ${limit} limit`,
    });
  }
}

export class UnsupportedMediaTypeError extends AppError {
  constructor(received) {
    super({
      status: HTTP.UNSUPPORTED_MEDIA_TYPE,
      code: ERROR_CODES.UNSUPPORTED_MEDIA_TYPE,
      message: received
        ? `Content-Type "${received}" is not supported; use application/json`
        : 'A Content-Type of application/json is required',
    });
  }
}

export class RateLimitError extends AppError {
  constructor(retryAfterSeconds) {
    super({
      status: HTTP.TOO_MANY_REQUESTS,
      code: ERROR_CODES.RATE_LIMIT_EXCEEDED,
      message: `Too many requests. Try again in ${retryAfterSeconds} second(s).`,
    });
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export class ServiceUnavailableError extends AppError {
  constructor(message) {
    super({
      status: HTTP.SERVICE_UNAVAILABLE,
      code: ERROR_CODES.SERVICE_UNAVAILABLE,
      message,
    });
  }
}

export default AppError;
