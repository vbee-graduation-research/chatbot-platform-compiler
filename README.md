# chatbot-platform-compiler

Internal compiler/runtime service using Express 5, TypeScript and ES modules.

## Current increment

Health and workflow validation are implemented. C04 validates and prepares the
graph for one execute request.

## Execute a workflow

`POST /internal/v1/execute` accepts JSON with the caller's envelope.

```json
{
  "run_id": "d9426964-8eea-4fa1-a1e1-123456789abc",
  "config": { "title": "Greeting", "graph": {} },
  "message": "Xin chào"
}
```

Set `RUNTIME_INTERNAL_TOKEN` on the compiler and send the matching
`Authorization: Bearer <token>` header. Use the example on a loopback instance
to verify the responses below.

| Status | Meaning                                              |
| ------ | ---------------------------------------------------- |
| 400    | The body is malformed JSON                           |
| 401    | The bearer token is missing or incorrect             |
| 422    | The request envelope or graph is invalid             |
| 501    | The graph is prepared and execution is still pending |
| 503    | The compiler has no token configured                 |

The example above uses an empty graph and returns 422. Supply a valid C03 graph
to exercise preparation. The compiler combines edges and node bindings to
require dependencies from chat input to model to chat output, regardless of
the order in which nodes are listed. Execute accepts prompt, context and
response bindings. Node references can use the chat input message or model
text from an earlier stage. The graph is prepared without calling a model.

A subsequent HTTP increment will return `run_id`, `status: "succeeded"`,
`output`, `error: null` and `trace` on success. The initial output is
`{ message, role, format }`.

## Single-turn handlers

The internal runtime prepares handlers for a validated execution plan. Only the
LLM receives the injected chat model. HTTP execution is still pending.

- Input preserves the original text. The message field must be `message`, the
  accepted content types must include text, and `maxLength` counts Unicode
  code points (default 10,000). No history or custom fields are loaded.
- The LLM renders the user prompt once. `{{input}}` reads the resolved prompt
  binding and `{{input.message}}` reads the original message. Nonempty context
  precedes the rendered prompt with a blank line. The system instruction is
  passed verbatim. Advanced options use the contract defaults per control.
  Disabled overrides are omitted. JSON mode requires an object response.
- Send resolves the required response binding, then uses `responseMapping` as
  the final message, including an empty mapping. A literal response binding
  never replaces `{{llm.answer}}`, which always reads the model text.
  The default role is `assistant` and the default format is `markdown`.
- Explicit requests for history, custom fields, streaming, fallback, citations
  or metadata are unsupported. The runtime checks settings before model calls.
  Execution failures stop subsequent handlers. Traces contain source node IDs,
  type, status, elapsed milliseconds, a safe error code and token usage when
  available. Raw provider errors are discarded.

## LangGraph execution

`executeWorkflow(preparedRun, handlers)` compiles a new LangGraph StateGraph
and invokes it with fresh state for each run. The compiler follows the ordered
execution plan. It uses internal execution IDs for scheduling and original
node IDs for traces. A failed step routes directly to END. The returned result
contains `run_id`, `status`, `output`, `error` and `trace`.

Run `npm.cmd test -- tests/langGraphExecution.test.ts` to exercise the graph
with a LangChain fake chat model. No provider credentials are required.
The HTTP endpoint still returns 501 after successful preparation.

## Setup

Use Node.js 24.x (see `.nvmrc`) and npm. Node.js 22.23.x is also supported.
Express, TypeScript and tsx versions match the API repository.

```powershell
npm.cmd ci
Copy-Item .env.example .env
npm.cmd run dev
```

The default port is 3001, separate from the API's default port 3000. To override it
in PowerShell, set `$env:PORT = "3002"` before starting the service. The service
loads .env; existing process environment variables take precedence. It binds only
to localhost. Execute requires the internal token; health and validation retain
their existing behavior.

```http
GET http://127.0.0.1:3001/health
```

Expected response: HTTP 200 with `{"status":"ok"}`.

## Validate a workflow

`POST /internal/v1/validate` accepts `{"graph": {...}}` and returns
`{"valid": boolean, "errors": [...]}`. It never calls a model.

| Status | Meaning                                          |
| ------ | ------------------------------------------------ |
| 200    | The workflow is valid                            |
| 400    | The body is not valid JSON                       |
| 422    | The request or workflow is invalid; see `errors` |

Each error has `code`, `message` and `path` (a JSON Pointer into the graph). Node
errors add `node_id` and `field`, for example `"node_id": "3"` and
`"field": "responseMapping"`. Edge errors add `edge_id`.

The LLM node's `modelRef` must be listed in `src/validation/allowedModels.ts`; any
other value returns `UNKNOWN_MODEL`.

Templates may use these variables; anything else returns `UNKNOWN_VARIABLE`:

| Node          | Field             | Variables                             |
| ------------- | ----------------- | ------------------------------------- |
| `ai.llm`      | `promptTemplate`  | `{{input.message}}`, `{{input}}`      |
| `chat_output` | `responseMapping` | `{{input.message}}`, `{{llm.answer}}` |

## Verification

```powershell
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
npm.cmd start
```

The Vitest health test starts the application on an available local port and checks
the HTTP status, JSON content type and exact response body. It closes the server
after the test. Verify /health again after starting the compiled application.

`src/app.ts` constructs the application without listening; `src/server.ts` opens
the configured port. Source files use camelCase names and local imports use .js.

## Quality checks

After cloning or pulling dependency changes, run `npm.cmd ci`. Its prepare script
installs Husky hooks. Run the same checks locally as CI before committing:

```powershell
npm.cmd run check
```

This runs ESLint, Prettier check, TypeScript checking, Vitest and the production
build. Vitest discovers application tests under `tests/`. Local `.agent-office/`
tooling has its own test runner and is excluded from application lint, formatting
and test discovery. GitHub Actions runs checks on Windows and Linux with Node from `.nvmrc` for
pull requests (including stacked PRs) and pushes to main. CI also checks PR commit messages.
No database, tokens or other secrets are needed.

The pre-commit hook runs ESLint and Prettier on staged files. The commit-msg hook
requires Conventional Commits, for example `chore(tooling): align quality checks`.
If a hook changes files, review the changes and stage the intended result again.

Use `npm.cmd run lint:fix` or `npm.cmd run format` for intentional fixes; review the
diff and keep unrelated files out of the commit. ESLint, Prettier and hook tool
versions match the API lockfile. Git enforces LF through `.gitattributes` so Windows
and CI use consistent line endings. Generated output and the dependency lockfile
are excluded from formatting.

CI disables local Git hooks with `HUSKY=0` and runs checks explicitly. Repository
branch protection is not configured by this workflow; maintainers can require
these checks before merging.
