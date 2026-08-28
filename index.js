const express = require("express");
const swaggerUi = require("swagger-ui-express");
const openapi = require("./openapi.json");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

// --- The "database": an in-memory list. It dies with the process. That's Week 3's problem.
const SEED = [
  { id: 1, title: "Buy milk", done: false },
  { id: 2, title: "Read the Express docs", done: true },
  { id: 3, title: "Ship the CRUD API", done: false },
];

let tasks = SEED.map((t) => ({ ...t }));
let nextId = 4;

// --- Helpers
const notFound = (id) => ({ error: `Task ${id} not found` });

// Returns the task, or undefined. ids in URLs are strings, so parse them.
const findTask = (id) => tasks.find((t) => t.id === Number(id));

// Validates a body for POST/PUT. Returns an error string, or null when the body is fine.
// `requireTitle` is true for POST (title is mandatory) and false for PUT (partial update).
function validateBody(body, requireTitle) {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return "Request body must be a JSON object";
  }
  const hasTitle = "title" in body;
  const hasDone = "done" in body;

  if (requireTitle && !hasTitle) return "Field 'title' is required";
  if (!requireTitle && !hasTitle && !hasDone) {
    return "Request body must contain 'title' and/or 'done'";
  }
  if (hasTitle && (typeof body.title !== "string" || body.title.trim() === "")) {
    return "Field 'title' must be a non-empty string";
  }
  if (hasDone && typeof body.done !== "boolean") {
    return "Field 'done' must be a boolean";
  }
  return null;
}

// --- Stage 1: the front door
app.get("/", (req, res) => {
  res.json({
    name: "Task API",
    version: "1.0",
    endpoints: ["/tasks", "/tasks/:id", "/stats", "/health", "/docs"],
  });
});

app.get("/health", (req, res) => {
  res.json({ status: "ok" });
});

// --- Extra: a stats endpoint. The server computes instead of just storing.
app.get("/stats", (req, res) => {
  const done = tasks.filter((t) => t.done).length;
  res.json({ total: tasks.length, done, open: tasks.length - done });
});

// --- Extra: reset the list back to the 3 seed tasks. Handy for demos.
app.post("/reset", (req, res) => {
  tasks = SEED.map((t) => ({ ...t }));
  nextId = SEED.length + 1;
  res.status(200).json(tasks);
});

// --- Stage 2: read
// Supports the optional extras: ?done=true|false, ?search=milk, ?limit=2&offset=2
app.get("/tasks", (req, res) => {
  const { done, search, limit, offset } = req.query;
  let result = tasks;

  if (done === "true" || done === "false") {
    result = result.filter((t) => t.done === (done === "true"));
  }
  if (typeof search === "string" && search.trim() !== "") {
    const needle = search.toLowerCase();
    result = result.filter((t) => t.title.toLowerCase().includes(needle));
  }

  const start = Number.isInteger(Number(offset)) && Number(offset) > 0 ? Number(offset) : 0;
  const end = Number.isInteger(Number(limit)) && Number(limit) > 0 ? start + Number(limit) : undefined;
  res.json(result.slice(start, end));
});

app.get("/tasks/:id", (req, res) => {
  const task = findTask(req.params.id);
  if (!task) return res.status(404).json(notFound(req.params.id));
  res.json(task);
});

// --- Stage 3: create
app.post("/tasks", (req, res) => {
  const error = validateBody(req.body, true);
  if (error) return res.status(400).json({ error });

  const task = { id: nextId++, title: req.body.title.trim(), done: false };
  tasks.push(task);
  res.status(201).json(task);
});

// --- Stage 4: update & delete
app.put("/tasks/:id", (req, res) => {
  const task = findTask(req.params.id);
  if (!task) return res.status(404).json(notFound(req.params.id));

  const error = validateBody(req.body, false);
  if (error) return res.status(400).json({ error });

  if ("title" in req.body) task.title = req.body.title.trim();
  if ("done" in req.body) task.done = req.body.done;
  res.json(task);
});

app.delete("/tasks/:id", (req, res) => {
  const index = tasks.findIndex((t) => t.id === Number(req.params.id));
  if (index === -1) return res.status(404).json(notFound(req.params.id));

  tasks.splice(index, 1);
  res.status(204).end();
});

// --- Stage 5: Swagger UI
app.use("/docs", swaggerUi.serve, swaggerUi.setup(openapi));

// Anything else is a door that doesn't exist.
app.use((req, res) => {
  res.status(404).json({ error: `Cannot ${req.method} ${req.path}` });
});

// Malformed JSON reaches here from express.json(). Answer in JSON, not HTML.
app.use((err, req, res, next) => {
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Request body is not valid JSON" });
  }
  console.error(err);
  res.status(500).json({ error: "Internal server error" });
});

app.listen(PORT, () => {
  console.log(`Task API listening on http://localhost:${PORT}`);
  console.log(`Swagger UI on http://localhost:${PORT}/docs`);
});
