/**
 * Stable, machine-readable error codes.
 *
 * The human `message` may be reworded at any time; the `code` is a contract.
 * Clients branch on the code, humans read the message.
 */
export const ERROR_CODES = Object.freeze({
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  MALFORMED_JSON: 'MALFORMED_JSON',
  TASK_NOT_FOUND: 'TASK_NOT_FOUND',
  ROUTE_NOT_FOUND: 'ROUTE_NOT_FOUND',
  METHOD_NOT_ALLOWED: 'METHOD_NOT_ALLOWED',
  DUPLICATE_TASK: 'DUPLICATE_TASK',
  PAYLOAD_TOO_LARGE: 'PAYLOAD_TOO_LARGE',
  UNSUPPORTED_MEDIA_TYPE: 'UNSUPPORTED_MEDIA_TYPE',
  RATE_LIMIT_EXCEEDED: 'RATE_LIMIT_EXCEEDED',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
});

/** Fallback messages, used when an error reaches the client without one. */
export const ERROR_MESSAGES = Object.freeze({
  [ERROR_CODES.VALIDATION_ERROR]: 'The request body or parameters are invalid',
  [ERROR_CODES.MALFORMED_JSON]: 'The request body is not valid JSON',
  [ERROR_CODES.TASK_NOT_FOUND]: 'Task not found',
  [ERROR_CODES.ROUTE_NOT_FOUND]: 'Route not found',
  [ERROR_CODES.METHOD_NOT_ALLOWED]: 'Method not allowed for this route',
  [ERROR_CODES.DUPLICATE_TASK]: 'A task with this title already exists',
  [ERROR_CODES.PAYLOAD_TOO_LARGE]: 'The request body is too large',
  [ERROR_CODES.UNSUPPORTED_MEDIA_TYPE]: 'Content-Type must be application/json',
  [ERROR_CODES.RATE_LIMIT_EXCEEDED]: 'Too many requests, please try again later',
  [ERROR_CODES.INTERNAL_ERROR]: 'An unexpected error occurred',
  [ERROR_CODES.SERVICE_UNAVAILABLE]: 'Service temporarily unavailable',
});

export default ERROR_CODES;
