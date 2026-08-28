/**
 * Request identity.
 *
 * Every request gets an id that appears in each log line and in every error
 * body. When a user reports "it returned 500", that id is the whole
 * investigation.
 */
import { randomUUID } from 'node:crypto';

const HEADER = 'X-Request-Id';
// A caller-supplied id is honoured (so a trace survives across services) but
// only if it looks like an id — never echo arbitrary header content back.
const SAFE_ID = /^[A-Za-z0-9_-]{8,128}$/;

export function requestContext(req, res, next) {
  const incoming = req.get(HEADER);
  req.id = incoming && SAFE_ID.test(incoming) ? incoming : randomUUID();
  res.setHeader(HEADER, req.id);
  next();
}

export default requestContext;
