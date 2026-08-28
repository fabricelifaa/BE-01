# Technical Specification — Task CRUD API (FlyRank W2 · A1)

| Field | Value |
| --- | --- |
| Document | Technical specification (SPEC) |
| Project | `task-api` — CRUD API for a to-do list |
| Source assignment | *W2 — Build your first CRUD API* (FlyRank Internship · Backend Track · Week 2 · A1) |
| Lane | JavaScript — Node.js + Express |
| Version | 1.0.0 |
| Date | 2026-08-28 |
| Status | Approved for implementation |

---

## 1. Purpose & scope

### 1.1 Goal
Deliver a production-shaped HTTP API that manages a to-do list with the four CRUD operations
(Create, Read, Update, Delete), documented and testable through Swagger UI, published to GitHub.

### 1.2 In scope
- Full CRUD on a `Task` resource, plus stats, filtering, search, pagination and seed reset.
- Interactive OpenAPI 3.1 documentation served at `/docs`.
- Production concerns explicitly requested for this build: latest dependency set, rate limiting,
  Redis caching, vulnerability checking, input sanitization, a layered file organization, and a
  single centralized error handler with correct HTTP status codes.

### 1.3 Out of scope
- Persistent database. **Storage is in memory** — this is a deliberate requirement of the
  assignment ("your data lives only in memory… losing it on restart is a lesson, not a bug").
  Redis is used **as a cache and rate-limit store only**, never as the source of truth.
- Authentication / authorization / multi-tenancy (later weeks).
- Horizontal scaling of the write path (the in-memory store is per-process by design).

### 1.4 Non-goals that are still guaranteed
The API must remain runnable **with one documented command on a clean machine with no Redis
installed**. Every infrastructural dependency degrades gracefully (see §7.4).

---

## 2. Requirements traceability

Assignment checklist → where this spec satisfies it.

| # | Assignment requirement | Spec section |
| --- | --- | --- |
| R1 | Server starts with one documented command on localhost | §5.1, §12 |
| R2 | `GET /tasks`, `GET /tasks/:id`, `POST /tasks`, `PUT /tasks/:id`, `DELETE /tasks/:id` | §6.2 |
| R3 | In-memory list, no database, no files | §7.1 |
| R4 | Status codes: `200` read, `201` create, `204` delete, `400` invalid body, `404` unknown id, each error carrying a JSON `error` message | §8 |
| R5 | `POST` and `PUT` validate input (missing/empty `title` → `400`) | §6.4, §9 |
| R6 | Swagger UI at `/docs` listing every endpoint, full CRUD works via "Try it out" | §11 |
| R7 | Public GitHub repo, ≥6 meaningful commits, README with run instructions, endpoint table, `curl -i` output, Swagger screenshot | §12, §14 |
| S1 | *Stretch* — OpenAPI spec | §11 |
| S2 | *Stretch* — pagination `?limit=&offset=` | §6.3 |
| S3 | *Stretch* — AI rematch section in README | §14 |
| X1 | *Extra* — filter `?done=true`, search `?search=`, `GET /stats`, `POST /reset`, mortality experiment | §6.2 |

Additional requirements requested for this build (beyond the assignment):

| # | Requirement | Spec section |
| --- | --- | --- |
| P1 | Latest module versions | §4 |
| P2 | Rate limiting | §10 |
| P3 | Redis cache | §7.2–§7.4 |
| P4 | Vulnerability checking | §13 |
| P5 | Data sanitization | §9 |
| P6 | File organization | §5 |
| P7 | Error handling with appropriate HTTP codes | §8 |

---

## 3. Architecture

### 3.1 Style
A single-process, layered REST service. Each HTTP request travels a fixed path, and every layer has
exactly one responsibility:

```
request
  |
  |-- 1. Platform middleware      request id · logging · body limits · compression
  |-- 2. Security middleware      helmet · CORS · payload & content-type guards
  |-- 3. Rate limiter             Redis-backed, memory fallback
  |-- 4. Router                   path + method resolution      -> 404 / 405
  |-- 5. Validation (zod)         shape, type, bounds           -> 400
  |-- 6. Sanitization             HTML/control-char stripping, key filtering
  |-- 7. Controller               HTTP <-> domain translation only
  |-- 8. Service                  business rules, cache orchestration
  |-- 9. Repository               in-memory store (single source of truth)
  |-- 10. Error handler           one funnel -> stable JSON + status code
response
```

### 3.2 Layer contract
| Layer | Knows about HTTP? | Knows about storage? | May throw |
| --- | --- | --- | --- |
| Controller | yes | no | no (delegates) |
| Service | no | via repository interface | `AppError` subclasses |
| Repository | no | yes | `NotFoundError` only |
| Cache | no | no | never (fails open) |

**Rule:** a controller never touches the repository, and a service never touches `req`/`res`.
This is what makes the eventual swap "in-memory → real database" a one-file change.

---

## 4. Technology stack — latest modules

Runtime: **Node.js ≥ 20.11 (developed on 24.x)**, ES modules (`"type": "module"`).

### 4.1 Runtime dependencies
| Package | Range | Why it is here |
| --- | --- | --- |
| `express` | `^5.2.1` | Express 5 — native async error propagation (a rejected promise in a handler reaches the error middleware without `try/catch`), stricter `path-to-regexp`, `req.query` as a getter. |
| `helmet` | `^8.1.0` | 15 security headers in one line (CSP, HSTS, `X-Content-Type-Options`, frameguard, referrer policy…). |
| `cors` | `^2.8.5` | Explicit origin allow-list. |
| `compression` | `^1.8.1` | gzip/deflate on responses above 1 KB. |
| `express-rate-limit` | `^8.1.0` | Rate limiting with draft-8 `RateLimit` headers. |
| `rate-limit-redis` | `^4.2.2` | Shared rate-limit counters across processes/instances. |
| `ioredis` | `^5.8.1` | Redis client: lazy connect, retry strategy, offline-queue control. |
| `zod` | `^4.1.11` | Schema validation and parsing; `safeParse` gives a machine-readable issue list for `400` bodies. |
| `sanitize-html` | `^2.17.0` | Whitelist-based HTML stripping for free-text fields (XSS defence in depth). |
| `pino` | `^9.13.0` | Structured JSON logging. |
| `pino-http` | `^10.5.0` | Per-request log line with request id, latency, status. |
| `swagger-ui-express` | `^5.0.1` | Serves Swagger UI at `/docs` from our OpenAPI document. |
| `dotenv` | `^17.2.3` | `.env` loading in development only. |

### 4.2 Development dependencies
| Package | Range | Purpose |
| --- | --- | --- |
| `vitest` | `^3.2.4` | Test runner (native ESM, no transpiler). |
| `supertest` | `^7.1.4` | HTTP assertions against the Express app without binding a port. |
| `eslint` + `@eslint/js` | `^9.36.0` | Flat-config linting. |
| `eslint-plugin-security` | `^3.0.1` | Static detection of unsafe patterns (`eval`, non-literal regex/fs paths, object injection). |
| `prettier` | `^3.6.2` | Formatting. |
| `pino-pretty` | `^13.1.1` | Human-readable dev logs. |

### 4.3 Dependency policy
- Ranges are caret (`^`) so patch/minor security fixes are picked up; `package-lock.json` is
  committed so builds are reproducible.
- No dependency is added without a stated reason in the table above.
- `npm audit --omit=dev --audit-level=high` must exit `0` for the build to be considered green (§13).

---

## 5. File organization

### 5.1 Tree
```
BE-01/
├── src/
│   ├── server.js                     # process bootstrap: listen + graceful shutdown
│   ├── app.js                        # express app assembly (no listen -> testable)
│   ├── config/
│   │   ├── env.js                    # zod-validated, frozen environment object
│   │   └── logger.js                 # pino instance + http logger
│   ├── middleware/
│   │   ├── requestContext.js         # x-request-id generation/propagation
│   │   ├── security.js               # helmet, cors, content-type guard
│   │   ├── rateLimit.js              # global / write / expensive limiters
│   │   ├── sanitize.js               # recursive input sanitization
│   │   ├── validate.js               # zod -> 400 adapter
│   │   ├── notFound.js               # unmatched route -> 404
│   │   └── errorHandler.js           # THE error funnel
│   ├── errors/
│   │   ├── AppError.js               # base + typed HTTP errors
│   │   └── errorCodes.js             # stable machine-readable code catalog
│   ├── cache/
│   │   ├── redisClient.js            # ioredis lifecycle, health, fail-open
│   │   └── cacheService.js           # get/set/del/invalidate + memory fallback
│   ├── modules/
│   │   └── tasks/
│   │       ├── task.routes.js        # paths + method -> controller wiring
│   │       ├── task.controller.js    # HTTP in / HTTP out
│   │       ├── task.service.js       # business rules + cache orchestration
│   │       ├── task.repository.js    # in-memory store (the "database")
│   │       ├── task.schema.js        # zod schemas (body, params, query)
│   │       └── task.serializer.js    # domain object -> API representation
│   ├── routes/
│   │   ├── index.js                  # root router: /, /health, /docs, /api/v1
│   │   └── system.routes.js          # service metadata + health
│   ├── docs/
│   │   └── openapi.js                # OpenAPI 3.1 document (hand-written, versioned)
│   └── utils/
│       ├── asyncHandler.js           # promise -> next(err) adapter
│       ├── httpStatus.js             # named status constants (no magic numbers)
│       └── pagination.js             # limit/offset -> meta envelope
├── tests/
│   ├── tasks.crud.test.js            # happy paths + every status code
│   ├── validation.test.js            # 400 / sanitization behaviour
│   ├── system.test.js                # root, health, 404, 405
│   └── ratelimit.test.js             # 429 + RateLimit headers
├── docs/
│   └── screenshots/                  # swagger-ui.png for the README
├── .env.example
├── .gitignore
├── docker-compose.yml                # optional local Redis
├── eslint.config.js
├── SPEC.md                           # this document
└── README.md
```

### 5.2 Naming conventions
- Inside `modules/`, files are named `<resource>.<layer>.js` — the layer is visible in the
  filename, so a stack trace reads like the architecture diagram.
- One responsibility per module; no file should exceed ~150 lines. When it would, the
  responsibility is wrong.

---

## 6. API design

### 6.1 Conventions
- Base path: **`/api/v1`**. The assignment's un-versioned paths (`/tasks`, `/tasks/:id`) are mounted
  as **aliases** so every checkpoint `curl` in the PDF works verbatim.
- Media type: `application/json; charset=utf-8` in and out.
- All timestamps ISO-8601 UTC.
- Every response carries `X-Request-Id`.

### 6.2 Endpoint catalogue
| Method | Path | Purpose | Success | Errors |
| --- | --- | --- | --- | --- |
| `GET` | `/` | Service identity + endpoint index | `200` | — |
| `GET` | `/health` | Liveness + cache backend status | `200`, `503` | — |
| `GET` | `/docs` | Swagger UI | `200` | — |
| `GET` | `/openapi.json` | Raw OpenAPI 3.1 document | `200` | — |
| `GET` | `/api/v1/tasks` | List tasks (`done`, `search`, `limit`, `offset`, `sort`) | `200` | `400`, `429` |
| `GET` | `/api/v1/tasks/:id` | Single task | `200` | `400`, `404`, `429` |
| `POST` | `/api/v1/tasks` | Create task | `201` + `Location` | `400`, `409`, `413`, `415`, `429` |
| `PUT` | `/api/v1/tasks/:id` | Full replace | `200` | `400`, `404`, `413`, `415`, `429` |
| `PATCH` | `/api/v1/tasks/:id` | Partial update | `200` | `400`, `404`, `415`, `429` |
| `DELETE` | `/api/v1/tasks/:id` | Delete | `204` (no body) | `400`, `404`, `429` |
| `GET` | `/api/v1/stats` | `{ total, done, open }` | `200` | `429` |
| `POST` | `/api/v1/reset` | Restore the 3 seed tasks | `200` | `429` |

Any other path → `404`. A known path with an unsupported method → `405` + `Allow` header.

### 6.3 Representations

`Task`
```json
{
  "id": 1,
  "title": "Buy milk",
  "done": false,
  "createdAt": "2026-08-28T09:12:44.001Z",
  "updatedAt": "2026-08-28T09:12:44.001Z"
}
```

List envelope — pagination is always present (real APIs never return "everything"):
```json
{
  "data": [{ "id": 1, "title": "Buy milk", "done": false }],
  "meta": { "total": 7, "count": 2, "limit": 2, "offset": 2, "hasMore": true }
}
```

Error envelope — one shape for every failure:
```json
{
  "error": "Task 99 not found",
  "code": "TASK_NOT_FOUND",
  "status": 404,
  "requestId": "0f1c...",
  "details": []
}
```
`error` is a human sentence (the assignment's contract), `code` is the stable machine key, and
`details` carries per-field issues on `400`.

### 6.4 Field rules
| Field | Type | Rules |
| --- | --- | --- |
| `id` | integer | Server-assigned, monotonic, ≥ 1. A client-supplied `id` is rejected (`400`) rather than silently ignored. |
| `title` | string | **required** on `POST`/`PUT`. Trimmed. Length 1–200 after trim and sanitization. Empty/whitespace-only → `400`. |
| `done` | boolean | Optional on `POST` (default `false`), optional on `PUT`/`PATCH`. Strings `"true"`/`"false"` are **not** coerced — a type error is an error. |
| unknown keys | — | Rejected with `400` (strict schemas) rather than silently dropped. |

---

## 7. Data & caching

### 7.1 Primary storage — in memory
- A module-scoped `Map<number, Task>` inside `task.repository.js`, plus an integer sequence.
- Seeded at boot with 3 example tasks.
- The repository returns **defensive copies**; no caller can mutate the store by reference.
- Data is lost on restart. This is documented in the README as the *mortality experiment* and is
  the stated motivation for moving to a database next.

### 7.2 Cache layer — Redis
| Aspect | Decision |
| --- | --- |
| Client | `ioredis`, `lazyConnect: true`, `maxRetriesPerRequest: 2`, exponential retry capped at 2 s. |
| Key namespace | `taskapi:v1:` prefix on every key, so a shared Redis stays tidy. |
| Cached reads | `tasks:list:<hash(query)>`, `tasks:item:<id>`, `tasks:stats` |
| TTL | 30 s for lists/stats, 60 s for items (configurable via `CACHE_TTL_SECONDS`). |
| Serialization | JSON. |
| Invalidation | Invalidate-on-write: any `POST`/`PUT`/`PATCH`/`DELETE`/`reset` deletes `tasks:item:<id>` and drops the whole list/stats group through a tracked key-set (`SMEMBERS`-based — **never** `KEYS *`, which is O(n) and blocks the server). |
| Stampede control | A short (5 s) `SET NX` lock per key; a loser computes and returns the fresh value rather than blocking. |
| Header | `X-Cache: HIT \| MISS \| BYPASS` on cacheable GETs, for observability and for the README demo. |

### 7.3 What is *not* cached
`POST /reset`, `/health`, and any request carrying `Cache-Control: no-cache` (→ `X-Cache: BYPASS`).

### 7.4 Degradation (fail-open)
Redis is **optional infrastructure**. If `REDIS_URL` is unset, or the connection drops:
1. `cacheService` transparently falls back to a bounded in-process `Map` (max 500 entries, same TTLs).
2. The rate limiter falls back to `express-rate-limit`'s memory store.
3. `/health` reports `"cache": "memory"` and still returns `200` — the API is healthy; only a
   non-critical dependency is degraded. `503` is reserved for the API itself being unable to serve.
4. A cache error is logged at `warn` and **never** propagates to the client. A cache is an
   optimization; it must not be able to cause a `500`.

---

## 8. Error handling & HTTP status codes

### 8.1 Principles
1. **One funnel.** Every failure becomes an `AppError` and leaves through `errorHandler.js`.
   Controllers contain no `try/catch`; Express 5 forwards rejected promises automatically.
2. **Errors are values, not strings.** Each has `status`, `code`, `message`, optional `details`,
   and `isOperational`.
3. **No leakage.** Stack traces and dependency errors are logged server-side; the client receives
   the generic catalogue message for any non-operational error.
4. **Never a bare `200`.** A missing resource is `404`, an unusable body is `400` — status codes are
   how machines read the answer.

### 8.2 Status code contract
| Code | Meaning here | Triggered by |
| --- | --- | --- |
| `200 OK` | Read / update succeeded | `GET`, `PUT`, `PATCH`, `POST /reset` |
| `201 Created` | Task created; `Location: /api/v1/tasks/{id}` | `POST /tasks` |
| `204 No Content` | Deleted, empty body | `DELETE /tasks/:id` |
| `400 Bad Request` | Malformed JSON, failed schema, empty/missing `title`, unknown keys, bad `id` format, invalid query params | validation middleware |
| `404 Not Found` | Unknown task id, unknown route | service / `notFound` |
| `405 Method Not Allowed` | Known path, wrong verb; sends `Allow` | router |
| `409 Conflict` | Duplicate title when `REJECT_DUPLICATE_TITLES=true` | service |
| `413 Payload Too Large` | Body over `BODY_LIMIT` (default 100 kb) | body parser |
| `415 Unsupported Media Type` | Non-JSON `Content-Type` on a write | security middleware |
| `422` | *deliberately unused* — the assignment fixes validation failures at `400`; recorded here so the choice is explicit, not accidental | — |
| `429 Too Many Requests` | Rate limit exceeded; sends `RateLimit-*` + `Retry-After` | rate limiter |
| `500 Internal Server Error` | Unexpected / non-operational error | error handler |
| `503 Service Unavailable` | Server draining during shutdown | graceful shutdown |

### 8.3 Error catalogue (stable `code` values)
`VALIDATION_ERROR`, `MALFORMED_JSON`, `TASK_NOT_FOUND`, `ROUTE_NOT_FOUND`,
`METHOD_NOT_ALLOWED`, `DUPLICATE_TASK`, `PAYLOAD_TOO_LARGE`, `UNSUPPORTED_MEDIA_TYPE`,
`RATE_LIMIT_EXCEEDED`, `INTERNAL_ERROR`, `SERVICE_UNAVAILABLE`.

### 8.4 Process-level safety
`unhandledRejection` and `uncaughtException` are logged with full context, then the process exits
non-zero after closing the HTTP server — a corrupt process must not keep serving traffic.

---

## 9. Input validation & data sanitization

Defence is layered; each layer assumes the previous one failed.

| # | Layer | Mechanism | Rejects / neutralizes |
| --- | --- | --- | --- |
| 1 | Transport | `express.json({ limit: '100kb', strict: true })` | oversized bodies (`413`), non-object JSON roots, malformed JSON (`400`) |
| 2 | Content type | explicit `Content-Type: application/json` check on write verbs | `415` |
| 3 | Structure | `zod` strict schemas for `body`, `params`, `query` | wrong types, unknown keys, out-of-range numbers, `NaN` ids → `400` with `details[]` |
| 4 | Prototype hygiene | recursive key filter dropping `__proto__`, `constructor`, `prototype` | prototype-pollution payloads |
| 5 | Content sanitization | `sanitize-html` with an **empty allow-list** (`allowedTags: []`, `allowedAttributes: {}`) on every string, plus control-character stripping (U+0000–U+001F and U+007F), Unicode `NFKC` normalization, then `trim` | stored XSS (`<script>`, `<img onerror>`), invisible/format characters |
| 6 | Depth/size guard | max object depth 8, max 100 keys per object, max array length 100 | algorithmic-complexity abuse |
| 7 | Output encoding | `res.json` only; `X-Content-Type-Options: nosniff`; no template rendering, no HTML echo | reflected XSS |

Order matters: **validate the shape, then sanitize the content, then re-check the business rules.**
Sanitization runs *after* zod so a title that is only markup (`"<b></b>"`) collapses to an empty
string and is re-checked → `400`, rather than being silently stored as `""`.

Sanitization is applied to `req.body`, `req.query` and `req.params`. Because Express 5 exposes
`req.query` as a getter, the sanitized result is attached as `req.validated` and controllers read
**only** from there — the raw request objects are never trusted downstream.

---

## 10. Rate limiting

### 10.1 Tiers
| Limiter | Scope | Window | Max | Rationale |
| --- | --- | --- | --- | --- |
| `globalLimiter` | all `/api/*` + aliases | 15 min | 300 / IP | Baseline abuse ceiling. |
| `writeLimiter` | `POST`/`PUT`/`PATCH`/`DELETE` | 1 min | 30 / IP | Writes mutate state and invalidate cache — cheaper to bound tightly. |
| `expensiveLimiter` | `POST /reset` | 15 min | 5 / IP | Destructive; must not be scriptable. |
| `docsLimiter` | `/docs`, `/openapi.json` | 1 min | 60 / IP | Static-ish, generous. |

### 10.2 Behaviour
- Store: `rate-limit-redis` when Redis is up (counters shared across instances), memory store otherwise.
- Key: client IP, resolved through `app.set('trust proxy', TRUST_PROXY)` and the library's
  IPv6-safe `ipKeyGenerator` — an IPv6 /64 counts as one client, so an attacker cannot rotate
  addresses inside their own prefix.
- Headers: `standardHeaders: 'draft-8'` → `RateLimit-Policy`, `RateLimit`; legacy `X-RateLimit-*` off.
- Exceeded → `429` with `Retry-After` and the standard error envelope (`RATE_LIMIT_EXCEEDED`).
- `/health` is exempt — monitoring must never be throttled.
- Limits are configurable per environment; the test environment raises them so the suite is not
  self-throttling, and one dedicated test lowers them to assert the `429` path.

---

## 11. Documentation (Swagger / OpenAPI)

- A hand-written, version-controlled **OpenAPI 3.1** document in `src/docs/openapi.js`, served raw
  at `/openapi.json` and rendered by `swagger-ui-express` at `/docs`.
- Every endpoint documents summary, description, parameters (with types and bounds), request body
  schema + example, and **every** response code from §8.2 with an example payload.
- Reusable `components.schemas`: `Task`, `TaskCreate`, `TaskUpdate`, `TaskPatch`, `TaskList`,
  `Stats`, `Error`, `ValidationError`.
- Acceptance: the full CRUD cycle (create → list → update → delete) is performable from
  "Try it out" without touching a terminal.

---

## 12. Configuration & operations

### 12.1 Environment variables
Validated by zod at boot; the process refuses to start on an invalid value.

| Variable | Default | Description |
| --- | --- | --- |
| `NODE_ENV` | `development` | `development` \| `test` \| `production` |
| `PORT` | `3000` | HTTP port |
| `HOST` | `127.0.0.1` | Bind address |
| `LOG_LEVEL` | `info` | pino level |
| `TRUST_PROXY` | `loopback` | Express `trust proxy` value |
| `CORS_ORIGINS` | `*` in dev; explicit list required in production | Comma-separated allow-list |
| `BODY_LIMIT` | `100kb` | Max request body |
| `REDIS_URL` | *(unset)* | e.g. `redis://127.0.0.1:6379`; unset = memory fallback |
| `CACHE_ENABLED` | `true` | Master cache switch |
| `CACHE_TTL_SECONDS` | `30` | List/stats TTL (items use 2×) |
| `RATE_LIMIT_WINDOW_MS` | `900000` | Global window |
| `RATE_LIMIT_MAX` | `300` | Global max |
| `REJECT_DUPLICATE_TITLES` | `false` | Enables the `409` rule |

### 12.2 Commands
| Command | Effect |
| --- | --- |
| `npm start` | **The one documented command.** Starts the API on `http://127.0.0.1:3000` with no external dependency. |
| `npm run dev` | Watch mode (`node --watch`) + pretty logs |
| `npm test` | Vitest suite |
| `npm run test:coverage` | Coverage report |
| `npm run lint` | ESLint incl. security plugin |
| `npm run audit` | `npm audit --omit=dev --audit-level=high` |
| `npm run redis:up` / `redis:down` | Optional Redis via docker-compose |

### 12.3 Graceful shutdown
On `SIGINT`/`SIGTERM`: stop accepting connections → answer in-flight requests → quit Redis →
exit `0`. A 10 s watchdog forces exit if a connection hangs. Requests arriving during drain get `503`.

---

## 13. Security & vulnerability checking

### 13.1 Runtime hardening
| Control | Implementation |
| --- | --- |
| Security headers | `helmet()` — CSP (`default-src 'self'`, relaxed **only** on `/docs` for Swagger's inline assets), HSTS, `nosniff`, `frameguard: deny`, `referrerPolicy: no-referrer`, `X-Powered-By` removed |
| CORS | Explicit origin allow-list; credentials disabled; `*` refused when `NODE_ENV=production` |
| Payload limits | 100 kb body, depth/key/array caps (§9) |
| Injection | No SQL, no shell, no `eval`, no dynamic `import`; ids coerced to integers before any lookup |
| Prototype pollution | `__proto__`/`constructor`/`prototype` keys stripped before any merge; `Object.create(null)` accumulators |
| ReDoS | No user-supplied regex; search uses `String.prototype.includes` on a length-capped needle |
| DoS | Rate limiting (§10), body limits, cache stampede lock, no unbounded recursion |
| Info leak | Generic `500` body, no stack traces to clients, no dependency versions in responses |
| Logging | Request id on every line; task titles are **not** logged (user content stays out of logs) |

### 13.2 Vulnerability checking process
1. **Dependency audit** — `npm audit --omit=dev --audit-level=high` on every install and in CI;
   the build fails on `high`/`critical`. `package-lock.json` committed for reproducibility.
2. **Static analysis** — `eslint-plugin-security` (detects `eval`, non-literal `fs` paths,
   object-injection sinks, unsafe regex) runs in `npm run lint`.
3. **Automated dependency updates** — `.github/dependabot.yml` (weekly, npm ecosystem) so the
   "latest modules" requirement stays true after this week.
4. **CI gate** — GitHub Actions: `install → lint → audit → test`. A red gate blocks merge.
5. **Manual checklist before submission** — OWASP API Top-10 quick pass: broken object-level
   authorization (n/a, no auth), excessive data exposure (serializer whitelists fields), lack of
   resources & rate limiting (§10), mass assignment (strict schemas, server-owned `id`/timestamps),
   security misconfiguration (helmet + CORS), injection (§13.1), improper asset management
   (versioned `/api/v1` + OpenAPI), insufficient logging (request-scoped structured logs).
6. **Negative tests** — the suite asserts security behaviour, not just the happy path: an XSS
   payload is neutralized, a `__proto__` payload does not pollute, an oversized body → `413`,
   an unknown key → `400`, a burst → `429`.

---

## 14. Deliverables & acceptance

### 14.1 Deliverables
1. `SPEC.md` — this document.
2. Working API implementing §6–§13.
3. `README.md` containing: what it is, one-command install & run, endpoint table, real `curl -i`
   output, Swagger UI screenshot, the mortality-experiment note, the **custom prompt** used to
   generate this build, and the "AI vs me" section.
4. Test suite covering every status code in §8.2.
5. Public GitHub repo with ≥ 6 meaningful commits, one per stage.

### 14.2 Acceptance criteria (binary, checkable in under a minute each)
- [ ] `npm install && npm start` serves `http://127.0.0.1:3000` with **no Redis installed**.
- [ ] `curl -i http://127.0.0.1:3000/tasks/1` → `200` + one task.
- [ ] `curl -i http://127.0.0.1:3000/tasks/99` → `404` + JSON `error`.
- [ ] `curl -i -X POST … -d '{"title":"Buy milk"}'` → `201` + `Location` header.
- [ ] `curl -i -X POST … -d '{}'` → `400` + field-level `details`.
- [ ] `curl -i -X DELETE …/tasks/1` → `204`, empty body.
- [ ] `/docs` lists every endpoint and "Try it out" completes the full CRUD cycle.
- [ ] A second identical `GET /tasks` returns `X-Cache: HIT`; any write flips the next one to `MISS`.
- [ ] Exceeding the write limit returns `429` with `RateLimit` and `Retry-After` headers.
- [ ] `<script>alert(1)</script>` submitted as a title is stored neutralized, never echoed as markup.
- [ ] `npm run lint`, `npm run audit` and `npm test` all exit `0`.

---

## 15. Risks & decisions log

| # | Decision | Alternative rejected | Reason |
| --- | --- | --- | --- |
| D1 | In-memory store as source of truth | Redis as store | The assignment mandates memory; Redis-as-store would hide the data-loss lesson the next stage is built on. |
| D2 | Cache fails open | Cache errors → `500` | A cache must never reduce availability. |
| D3 | `400` (not `422`) for validation | `422 Unprocessable Entity` | The assignment's contract fixes `400`; consistency with the grader beats REST purism. |
| D4 | Un-versioned aliases kept | `/api/v1` only | The PDF's checkpoint `curl`s must pass verbatim. |
| D5 | Hand-written OpenAPI | `swagger-jsdoc` generation | A hand-written document is reviewable in a diff and cannot drift silently into an invalid spec; generation is noted as a future refactor. |
| D6 | Strict schemas reject unknown keys | Silently strip | Silent stripping hides client bugs and makes mass-assignment attempts look successful. |
| R1 | *Risk:* single-process memory store cannot scale horizontally | — | Accepted: explicitly out of scope until a real database. |
| R2 | *Risk:* Swagger UI needs a relaxed CSP | — | Mitigated: the relaxation is scoped to the `/docs` path only. |
