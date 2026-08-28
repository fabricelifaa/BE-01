# Task API

A small CRUD API that manages a to-do list, built with **Node.js + Express**.

FlyRank Internship · Backend Track · Week 2 · Assignment A1 (JavaScript lane).

Tasks are stored **in memory**. There is no database yet, so the list resets to its three
example tasks every time the server restarts. That is on purpose — it is the lesson that
Week 3 builds on.

## Run it

Requires Node.js 18 or newer.

```bash
npm install
npm start
```

The server listens on <http://localhost:3000>. Swagger UI is at <http://localhost:3000/docs>.

`npm run dev` does the same thing but restarts on file changes.

## Endpoints

| Method   | Path         | Meaning                    | Success | Errors     |
| -------- | ------------ | -------------------------- | ------- | ---------- |
| `GET`    | `/`          | Describes the API          | `200`   | —          |
| `GET`    | `/health`    | Liveness check             | `200`   | —          |
| `GET`    | `/tasks`     | List all tasks             | `200`   | —          |
| `GET`    | `/tasks/:id` | Get one task               | `200`   | `404`      |
| `POST`   | `/tasks`     | Create a task              | `201`   | `400`      |
| `PUT`    | `/tasks/:id` | Update a task              | `200`   | `400` `404`|
| `DELETE` | `/tasks/:id` | Delete a task              | `204`   | `404`      |
| `GET`    | `/stats`     | Count tasks by state       | `200`   | —          |
| `POST`   | `/reset`     | Restore the 3 example tasks| `200`   | —          |
| `GET`    | `/docs`      | Swagger UI                 | `200`   | —          |

A task looks like this:

```json
{ "id": 1, "title": "Buy milk", "done": false }
```

Every error is JSON with the same shape: `{ "error": "Task 99 not found" }`.

### Validation rules

- `POST /tasks` requires `title` — a string with at least one non-space character.
  Missing, empty, or non-string `title` → `400`. `done` is always set to `false` on create.
- `PUT /tasks/:id` accepts `title`, `done`, or both. An empty body `{}` → `400`.
  A `title` that is not a non-empty string, or a `done` that is not a boolean → `400`.
- A body that is not valid JSON at all → `400`, not an HTML error page.

### Query parameters on `GET /tasks`

| Parameter | Example                | Effect                                    |
| --------- | ---------------------- | ----------------------------------------- |
| `done`    | `?done=true`           | Only finished (or unfinished) tasks       |
| `search`  | `?search=milk`         | Only tasks whose title contains the word  |
| `limit`   | `?limit=2`             | At most N tasks                           |
| `offset`  | `?offset=2`            | Skip the first N tasks                    |

They combine: `GET /tasks?done=false&limit=2&offset=1`.

Real APIs paginate because a list endpoint has no upper bound. Ten years of rows is one
`GET /tasks` away from a response nobody can send and nobody can render, so the server
decides how much it is willing to hand over, and the client asks for the next page.

## Proof it works — `curl -i`

The full CRUD cycle: create a task, mark it done, delete it, confirm it is gone.
Noise headers (`Date`, `ETag`, `X-Powered-By`) trimmed for readability.

```console
$ curl -i -X POST http://localhost:3000/tasks -H "Content-Type: application/json" -d '{"title":"Buy milk"}'
HTTP/1.1 201 Created
Content-Type: application/json; charset=utf-8
Content-Length: 40

{"id":4,"title":"Buy milk","done":false}

$ curl -i -X PUT http://localhost:3000/tasks/4 -H "Content-Type: application/json" -d '{"done":true}'
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8
Content-Length: 39

{"id":4,"title":"Buy milk","done":true}

$ curl -i -X DELETE http://localhost:3000/tasks/4
HTTP/1.1 204 No Content

$ curl -i http://localhost:3000/tasks/4
HTTP/1.1 404 Not Found
Content-Type: application/json; charset=utf-8
Content-Length: 28

{"error":"Task 4 not found"}
```

Validation, checked the same way:

```console
$ curl -i -X POST http://localhost:3000/tasks -H "Content-Type: application/json" -d '{}'
HTTP/1.1 400 Bad Request

{"error":"Field 'title' is required"}
```

## Swagger UI

![Swagger UI showing every endpoint of the Task API](docs/swagger-ui.png)

> Replace this image with your own screenshot of <http://localhost:3000/docs>.

The spec lives in [`openapi.json`](openapi.json), hand-written and served by
`swagger-ui-express`. Every endpoint is listed with its request body, its success response,
and each error it can return — "Try it out" runs the full CRUD cycle without curl.

## Project layout

```
index.js       the whole API - routes, validation, in-memory list
openapi.json   the OpenAPI 3.0 spec that Swagger UI renders
package.json   dependencies and the start script
```

## The mortality experiment

Create a few tasks, restart the server, then `GET /tasks`. Your tasks are gone and the
three examples are back.

Nothing broke — the list only ever existed inside the running Node process, so stopping
the process erased it, exactly like closing a text editor without saving. That is the
whole reason Week 3 exists: an API is only as durable as the place it puts its data, and
memory is not that place.
