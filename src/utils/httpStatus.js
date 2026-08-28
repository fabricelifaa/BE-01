/**
 * Named HTTP status codes.
 *
 * `res.status(HTTP.CREATED)` says what it means; `res.status(201)` needs a
 * reader who has memorised the RFC. Magic numbers are how status-code bugs hide.
 */
export const HTTP = Object.freeze({
  OK: 200,
  CREATED: 201,
  NO_CONTENT: 204,

  BAD_REQUEST: 400,
  NOT_FOUND: 404,
  METHOD_NOT_ALLOWED: 405,
  CONFLICT: 409,
  PAYLOAD_TOO_LARGE: 413,
  UNSUPPORTED_MEDIA_TYPE: 415,
  TOO_MANY_REQUESTS: 429,

  INTERNAL_SERVER_ERROR: 500,
  SERVICE_UNAVAILABLE: 503,
});

export default HTTP;
