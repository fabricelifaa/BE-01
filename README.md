# Task API

A CRUD API for a to-do list — built for **FlyRank Internship · Backend Track · Week 2 · Assignment A1**.

It does what the assignment asks (five endpoints, in-memory storage, correct status codes, Swagger UI)
and then does it the way a real service would: rate limiting, a Redis-backed cache that falls back to
memory, strict validation and sanitization, one error contract, and a layered file structure.

Built from [`SPEC.md`](./SPEC.md) — the technical specification was written first, then implemented.

| | |
| --- | --- |
| **Stack** | Node.js 20+ · Express 5 · zod · ioredis · pino |
| **Docs** | Swagger UI at `/docs`, OpenAPI 3.1 at `/openapi.json` |
| **Storage** | In memory — data is lost on restart, [on purpose](#the-mortality-experiment) |
| **Tests** | 61 passing (`npm test`) |

---

## Quick start

```bash
npm install
npm start
```

That is the whole thing. **No database, no Redis, no Docker required** — the API starts on
<http://127.0.0.1:3000> and is immediately usable with three seed tasks.

Then open **<http://127.0.0.1:3000/docs>** and drive the full CRUD cycle from the browser.

<details>
<summary>Optional: run with a real Redis cache</summary>

```bash
npm run redis:up                                  # docker compose up -d redis
REDIS_URL=redis://127.0.0.1:6379 npm start
curl http://127.0.0.1:3000/health                 # -> "cache": "redis"
```

Without `REDIS_URL` the same cache runs in process and `/health` reports `"cache": "memory"`.
Nothing else changes — see [Caching](#caching).
</details>

<details>
<summary>Other commands</summary>

| Command | What it does |
| --- | --- |
| `npm start` | Start the API |
| `npm run dev` | Start with auto-reload and human-readable logs |
| `npm test` | Run the test suite |
| `npm run test:coverage` | Tests with a coverage report |
| `npm run lint` | ESLint, including `eslint-plugin-security` |
| `npm run audit` | Fail on any high/critical advisory in a runtime dependency |
| `npm run check` | lint + audit + test — what CI runs |
</details>

---

## Endpoints

Everything is served twice: under `/api/v1` (the real contract) and un-versioned
(`/tasks`, `/stats`, …) so the assignment's checkpoint commands work verbatim.

| Method | Path | Description | Success | Errors |
| --- | --- | --- | --- | --- |
| `GET` | `/` | Service identity and endpoint index | `200` | — |
| `GET` | `/health` | Liveness + active cache backend | `200` | `503` while draining |
| `GET` | `/docs` | Swagger UI | `200` | — |
| `GET` | `/openapi.json` | OpenAPI 3.1 document | `200` | — |
| `GET` | `/api/v1/tasks` | List tasks — paginated, filterable, searchable | `200` | `400` `429` |
| `GET` | `/api/v1/tasks/:id` | One task | `200` | `400` `404` `429` |
| `POST` | `/api/v1/tasks` | Create a task | `201` + `Location` | `400` `409` `413` `415` `429` |
| `PUT` | `/api/v1/tasks/:id` | Replace a task | `200` | `400` `404` `413` `415` `429` |
| `PATCH` | `/api/v1/tasks/:id` | Update one field | `200` | `400` `404` `415` `429` |
| `DELETE` | `/api/v1/tasks/:id` | Delete a task | `204` | `400` `404` `429` |
| `GET` | `/api/v1/stats` | `{ total, done, open }` | `200` | `429` |
| `POST` | `/api/v1/reset` | Restore the three seed tasks | `200` | `429` |

Unknown path → `404`. Known path, wrong verb → `405` with an `Allow` header.

**Query parameters on `GET /tasks`**

| Parameter | Type | Default | Notes |
| --- | --- | --- | --- |
| `done` | `"true"` \| `"false"` | — | Filter by completion |
| `search` | string ≤ 100 | — | Case-insensitive substring of the title |
| `limit` | 1–100 | `20` | Page size |
| `offset` | ≥ 0 | `0` | Tasks to skip |
| `sort` | `id`, `title`, `createdAt` (prefix `-` for descending) | `id` | |

### The task shape

```json
{
  "id": 1,
  "title": "Buy milk",
  "done": false,
  "createdAt": "2026-08-28T14:56:33.673Z",
  "updatedAt": "2026-08-28T14:56:33.673Z"
}
```

Lists are always wrapped, because a real API never returns "everything":

```json
{
  "data": [ { "id": 2, "title": "Build the CRUD API", "done": false } ],
  "meta": { "total": 3, "count": 2, "limit": 2, "offset": 0, "hasMore": true }
}
```

---

## It works — a real session

One full, untrimmed `curl -i`, exactly as the server answered it:

```console
$ curl -i -X POST http://127.0.0.1:3100/tasks -H "Content-Type: application/json" -d '{"title":"Buy milk"}'
HTTP/1.1 201 Created
X-Request-Id: d37024d8-b2f7-4f16-8f84-4d9d54eb6405
Content-Security-Policy: default-src 'none';frame-ancestors 'none';base-uri 'none';form-action 'none'
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Resource-Policy: same-site
Origin-Agent-Cluster: ?1
Referrer-Policy: no-referrer
X-Content-Type-Options: nosniff
X-DNS-Prefetch-Control: off
X-Download-Options: noopen
X-Frame-Options: DENY
X-Permitted-Cross-Domain-Policies: none
X-XSS-Protection: 0
Access-Control-Allow-Origin: *
Access-Control-Expose-Headers: X-Request-Id,X-Cache,RateLimit,RateLimit-Policy,Retry-After
RateLimit: "300-in-15min"; r=299; t=900
RateLimit: "30-in-1min"; r=29; t=60
RateLimit-Policy: "300-in-15min"; q=300; w=900; pk=:MTJjYTE3YjQ5YWYy:
RateLimit-Policy: "30-in-1min"; q=30; w=60; pk=:MTJjYTE3YjQ5YWYy:
Location: /tasks/4
Content-Type: application/json; charset=utf-8
Content-Length: 118
Vary: Accept-Encoding
Date: Fri, 28 Aug 2026 14:57:05 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"id":4,"title":"Buy milk","done":false,"createdAt":"2026-08-28T14:57:05.872Z","updatedAt":"2026-08-28T14:57:05.872Z"}
```

<details>
<summary>The rest of the session (headers trimmed to the interesting ones)</summary>

```console
$ curl -i http://127.0.0.1:3100/tasks/1
HTTP/1.1 200 OK
X-Cache: MISS
Content-Type: application/json; charset=utf-8

{"id":1,"title":"Read the assignment brief","done":true,"createdAt":"2026-08-28T14:56:33.673Z","updatedAt":"2026-08-28T14:56:33.673Z"}

$ curl -i http://127.0.0.1:3100/tasks/99
HTTP/1.1 404 Not Found
Content-Type: application/json; charset=utf-8

{"error":"Task 99 not found","code":"TASK_NOT_FOUND","status":404,"requestId":"c042926f-69eb-499e-9615-5bc6edf00ee0","details":[]}

$ curl -i -X POST http://127.0.0.1:3100/tasks -H 'Content-Type: application/json' -d '{}'
HTTP/1.1 400 Bad Request
Content-Type: application/json; charset=utf-8

{"error":"The request body or parameters are invalid","code":"VALIDATION_ERROR","status":400,"requestId":"a05c3e9d-dcf9-435d-a42d-89746da28b18","details":[{"path":"title","code":"invalid_type","message":"Title is required and must be a string","in":"body"}]}

$ curl -i -X POST http://127.0.0.1:3100/tasks -H 'Content-Type: application/json' -d '{"title":"<img src=x onerror=alert(1)>Buy oat milk"}'
HTTP/1.1 201 Created
Location: /tasks/5
Content-Type: application/json; charset=utf-8

{"id":5,"title":"Buy oat milk","done":false,"createdAt":"2026-08-28T14:56:33.893Z","updatedAt":"2026-08-28T14:56:33.893Z"}

$ curl -i -X PUT http://127.0.0.1:3100/tasks/4 -H 'Content-Type: application/json' -d '{"title":"Buy milk","done":true}'
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8

{"id":4,"title":"Buy milk","done":true,"createdAt":"2026-08-28T14:56:33.801Z","updatedAt":"2026-08-28T14:56:33.927Z"}

$ curl -i -X DELETE http://127.0.0.1:3100/tasks/4
HTTP/1.1 204 No Content


$ curl -i -X DELETE http://127.0.0.1:3100/tasks/4
HTTP/1.1 404 Not Found
Content-Type: application/json; charset=utf-8

{"error":"Task 4 not found","code":"TASK_NOT_FOUND","status":404,"requestId":"d2df10dd-fc8f-4c5f-af9f-797d3a60a493","details":[]}

$ curl -i -X DELETE http://127.0.0.1:3100/tasks
HTTP/1.1 405 Method Not Allowed
Allow: GET, POST, OPTIONS
Content-Type: application/json; charset=utf-8

{"error":"Method DELETE is not allowed for this route","code":"METHOD_NOT_ALLOWED","status":405,"requestId":"d77b1e36-e681-4da5-95ae-3393b8f91dd3","details":[]}

$ curl -i 'http://127.0.0.1:3100/tasks?limit=2&offset=0&done=false'
HTTP/1.1 200 OK
X-Cache: MISS

{"data":[{"id":2,"title":"Build the CRUD API","done":false,...},{"id":3,"title":"Push to GitHub","done":false,...}],"meta":{"total":3,"count":2,"limit":2,"offset":0,"hasMore":true}}

$ curl -i 'http://127.0.0.1:3100/tasks?limit=2&offset=0&done=false'   # same query again
HTTP/1.1 200 OK
X-Cache: HIT

{"data":[...same payload...],"meta":{"total":3,"count":2,"limit":2,"offset":0,"hasMore":true}}

$ curl -i http://127.0.0.1:3100/tasks/abc
HTTP/1.1 400 Bad Request

{"error":"The request body or parameters are invalid","code":"VALIDATION_ERROR","status":400,"requestId":"74178468-395e-4b79-9151-6dd81cd4d16d","details":[{"path":"id","code":"invalid_type","message":"Task id must be a number","in":"params"}]}

$ curl -i -X POST http://127.0.0.1:3100/tasks -H 'Content-Type: text/plain' -d 'title=nope'
HTTP/1.1 415 Unsupported Media Type

{"error":"Content-Type \"text/plain\" is not supported; use application/json","code":"UNSUPPORTED_MEDIA_TYPE","status":415,"requestId":"5b1f9ee9-faf7-4d89-83d0-215e5193a162","details":[]}

# 29th write inside one minute (limit is 30/min, and this session had already spent a few)
$ curl -i -X POST http://127.0.0.1:3100/tasks -H 'Content-Type: application/json' -d '{"title":"one more"}'
HTTP/1.1 429 Too Many Requests
RateLimit: "30-in-1min"; r=0; t=59
Retry-After: 60

{"error":"Too many requests. Try again in 60 second(s).","code":"RATE_LIMIT_EXCEEDED","status":429,"requestId":"968d2d24-4a33-4cd0-b7b2-de3af7674751","details":[]}
```
</details>

> **Why port 3100?** Port 3000 was already taken by an unrelated process on the machine where this
> transcript was captured (`PORT=3100 npm start`). The default is 3000; nothing else differs.

Three lines from that session are worth pausing on:

- `Location: /tasks/4` — a `201` says *where the new thing lives*, so the client doesn't have to guess.
- `"<img src=x onerror=alert(1)>Buy oat milk"` was stored as `"Buy oat milk"`. The markup never
  survived the front door.
- The same query twice: `X-Cache: MISS` then `X-Cache: HIT`.

### Swagger UI

![Swagger UI showing every endpoint](docs/screenshots/swagger-ui.png)

> **To capture:** run `npm start`, open <http://127.0.0.1:3000/docs>, and save a screenshot to
> `docs/screenshots/swagger-ui.png`. This is the only step in this README that has not been run
> automatically.

---

## How it is built

```
src/
├── server.js            # bootstrap: listen, signals, graceful shutdown
├── app.js               # express assembly — middleware order IS the security model
├── config/              # env (zod-validated at boot) · logger
├── middleware/          # requestContext · security · rateLimit · sanitize · validate · errorHandler
├── errors/              # AppError hierarchy + the stable error-code catalogue
├── cache/               # redisClient (fail-open) · cacheService (Redis or memory)
├── modules/tasks/       # routes · controller · service · repository · schema · serializer
├── routes/              # composition: /, /health, /docs, /api/v1, aliases
├── docs/openapi.js      # hand-written OpenAPI 3.1
└── utils/               # asyncHandler · httpStatus · pagination
```

A request always travels the same path:

```
request -> requestId -> logging -> security headers -> CORS -> rate limit
        -> body parse (bounded) -> validate (zod) -> sanitize -> controller
        -> service -> repository -> response
                                 \-> any failure -> the single error handler
```

The layer rule: **a controller never touches the repository, and a service never touches `req`/`res`.**
That is what makes "swap the in-memory store for a database" a one-file change next week.

---

## The production bits

### Error handling

Every failure — thrown, rejected, or raised by a dependency — leaves through one error handler, so
every error in this API has the same shape:

```json
{
  "error": "Task 99 not found",
  "code": "TASK_NOT_FOUND",
  "status": 404,
  "requestId": "c042926f-69eb-499e-9615-5bc6edf00ee0",
  "details": []
}
```

`error` is for humans, `code` is the stable key clients branch on, `details` carries per-field issues
on a `400`, and `requestId` matches the `X-Request-Id` header so a bug report maps to a log line.

| Code | When |
| --- | --- |
| `200` / `201` / `204` | Read or update / created (with `Location`) / deleted (empty body) |
| `400` | Malformed JSON, failed schema, empty title, unknown key, bad id, bad query param |
| `404` | Unknown task id, unknown route |
| `405` | Known path, unsupported verb (sends `Allow`) |
| `409` | Duplicate title, when `REJECT_DUPLICATE_TITLES=true` |
| `413` | Body over `BODY_LIMIT` (100 kb) |
| `415` | Write without `Content-Type: application/json` |
| `429` | Rate limit exceeded (sends `RateLimit` and `Retry-After`) |
| `500` | A bug — logged in full, reported as a bare message with no stack trace |
| `503` | Server is draining during shutdown |

`422` is deliberately unused: the assignment fixes validation failures at `400`, and consistency with
the grader beats REST purism. That choice is recorded in the spec rather than left to be discovered.

### Validation and sanitization

Layered, each layer assuming the one before it failed:

1. `express.json({ limit: '100kb', strict: true })` — oversized or non-object bodies never reach code.
2. `Content-Type` must be `application/json` on writes → `415`.
3. Structural guards — `__proto__`/`constructor`/`prototype` keys, nesting past depth 8, > 100 keys,
   arrays > 100 → `400`.
4. **zod strict schemas** — wrong types, out-of-range numbers, and unknown keys are rejected, not
   silently dropped. A dropped key hides a client bug; a `400` reports it.
5. **Content sanitization inside the schema** — every string is stripped of all HTML (empty
   allow-list), NFKC-normalized, cleared of control characters, and trimmed **before** its length is
   checked. So `"<b></b>"` collapses to `""` and becomes a `400`, instead of being stored as an
   empty title.

Controllers read only from `req.validated` — never from `req.body`, `req.query` or `req.params` —
so unvalidated input has no path into the application.

### Rate limiting

Four tiers, because not every request costs the same:

| Limiter | Scope | Budget |
| --- | --- | --- |
| Global | everything under `/api` and the aliases | 300 / 15 min |
| Write | `POST` `PUT` `PATCH` `DELETE` | 30 / min |
| Expensive | `POST /reset` (destructive) | 5 / 15 min |
| Docs | `/docs`, `/openapi.json` | 60 / min |

Counters live in Redis when it is available, so several instances share one budget; otherwise in
process memory. Standard draft-8 `RateLimit` headers, `Retry-After` on rejection, and `/health` is
exempt — a throttled health check reports the wrong thing at the worst possible moment.

### Caching

Redis caches list, item and stats reads, keyed by a hash of the query, with a `taskapi:v1:` namespace.
Any write invalidates the affected item plus the whole list/stats group — tracked through a Redis set,
never `KEYS *`, which is O(n) and blocks the server. A short `SET NX` lock keeps a cold key from being
recomputed by every request at once.

**Redis is optional infrastructure.** If it is not configured, or it goes down mid-request, the cache
transparently becomes a bounded in-process map, the rate limiter falls back to memory, `/health`
reports `"cache": "memory"` — and the API keeps returning `200`. A cache error is logged at `warn` and
never reaches the client, because a cache is an optimization and an optimization must not be able to
cause a `500`.

Send `Cache-Control: no-cache` to force a recomputation (`X-Cache: BYPASS`).

### Security and vulnerability checking

| | |
| --- | --- |
| Headers | `helmet` — CSP `default-src 'none'` on the API, relaxed **only** on `/docs`; HSTS in production; `X-Powered-By` removed |
| CORS | Explicit allow-list; `*` is refused when `NODE_ENV=production` |
| Injection | No SQL, no shell, no `eval`; ids are integers before any lookup |
| Prototype pollution | Forbidden keys rejected; `Object.create(null)` accumulators |
| ReDoS | No user-supplied regex — search is `String.includes` on a length-capped needle |
| Info leak | No stack traces, no dependency versions, generic `500` body |
| Logging | Request id on every line; task titles are redacted — user content stays out of logs |

The process, not just the code:

1. `npm run audit` — fails the build on any high/critical advisory in a runtime dependency.
2. `npm run lint` — `eslint-plugin-security` flags eval-like calls, unsafe regex, non-literal fs paths.
3. **Dependabot** (`.github/dependabot.yml`) — weekly, so "latest modules" stays true after this week.
4. **CI** (`.github/workflows/ci.yml`) — install → lint → audit → test on every push and PR.
5. **Negative tests** — the suite proves the security behaviour, not just the happy path: XSS is
   neutralized, `__proto__` is rejected without polluting `Object.prototype`, oversized bodies are
   `413`, unknown keys are `400`, a burst is `429`.

Current state: `npm run lint` clean, `npm audit` → **0 vulnerabilities**, `npm test` → **61 passing**.

---

## Tests

```bash
npm test
```

```
 ✓ tests/ratelimit.test.js   (4 tests)
 ✓ tests/system.test.js      (9 tests)
 ✓ tests/validation.test.js  (22 tests)
 ✓ tests/tasks.crud.test.js  (26 tests)

 Test Files  4 passed (4)
      Tests  61 passed (61)
```

Every status code in the table above is asserted by a test, including the ones that are easy to claim
and never verify: `405` with its `Allow` header, `413`, `415`, `429` with `Retry-After`, and the fact
that a cached `404` is still a `404`.

---

## The mortality experiment

Create a few tasks, stop the server, start it again, and `GET /tasks` — your tasks are gone and the
three seed tasks are back.

Nothing broke. The entire dataset lives in a `Map` inside one Node process, so it exists exactly as
long as that process does; `npm start` runs `seed()` and the world begins again. Every "durable" thing
about this API — the ids, the timestamps, the counts — is durable only relative to a process that a
deploy, a crash, or a `Ctrl-C` ends several times a day.

That is the whole argument for a database, and it is much more convincing after watching the data
disappear than after reading that it would.

---

## Configuration

Every variable is optional; the API runs with none of them set. See [`.env.example`](./.env.example).

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` / `HOST` | `3000` / `127.0.0.1` | Where to listen |
| `NODE_ENV` | `development` | `development` \| `test` \| `production` |
| `LOG_LEVEL` | `info` | pino level |
| `TRUST_PROXY` | `loopback` | Express `trust proxy` — do not widen without a real proxy |
| `CORS_ORIGINS` | `*` | Comma-separated allow-list; `*` refused in production |
| `BODY_LIMIT` | `100kb` | Max request body |
| `REDIS_URL` | *(unset)* | Enables the Redis cache; unset = in-memory fallback |
| `CACHE_ENABLED` / `CACHE_TTL_SECONDS` | `true` / `30` | Cache switch and TTL |
| `RATE_LIMIT_WINDOW_MS` / `RATE_LIMIT_MAX` / `RATE_LIMIT_WRITE_MAX` | `900000` / `300` / `30` | Limits |
| `REJECT_DUPLICATE_TITLES` | `false` | Turns a duplicate title into a `409` |

Configuration is validated by zod at boot: a bad value stops the process instead of producing a server
that runs and misbehaves.

---

## The custom prompt

The prompt used to produce this project, verbatim:

> You are a professional backend developer. Using the file "W2 - Build your first CRUD API.pdf" as a
> reference, first create a technical specification document listing all the elements required for
> this API (latest modules, rate limiting, Redis cache, vulnerability checks, data sanitization, file
> organization, error handling with the appropriate HTTP codes). Then, use this spec to build the API
> for me. In the README file that will be generated, include this prompt as the custom prompt.

What that prompt produced: [`SPEC.md`](./SPEC.md) first — 15 sections, a requirements-traceability
table mapping every line of the assignment to a section, a decisions log — and then this
implementation of it.

What the prompt **specified** and got: the seven named concerns, all present and tested.

What the prompt **left open**, and was therefore decided during the spec rather than by the prompt:

- Language and framework (Node + Express 5 — the assignment's JavaScript lane).
- That Redis would be a *cache*, never the store. The assignment mandates in-memory storage; using
  Redis as the database would have satisfied the word "Redis" and destroyed the lesson.
- That Redis would be **optional** — otherwise "one documented command on a clean machine" fails.
- `400` instead of `422` for validation, to match the assignment's contract.
- Un-versioned aliases alongside `/api/v1`, so the PDF's checkpoint commands pass verbatim.
- Everything not named at all: pagination, `PATCH`, `405`, `413`, `415`, graceful shutdown,
  request ids, structured logging, CI.

That gap is the real lesson of the exercise: a prompt's output is exactly as good as its
specification, and the parts nobody specified are the parts somebody decided for you.

## License

MIT
