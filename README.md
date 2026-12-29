# chatbot-platform-compiler

Internal compiler/runtime service using Express 5, TypeScript and ES modules.

## Current increment

C06 supports an opt-in OpenAI Chat Completions adapter for a dedicated
single-tenant runtime. Local echo remains available in development. With both
modes disabled the server validates and prepares workflows only.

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

| Status | Meaning                                                      |
| ------ | ------------------------------------------------------------ |
| 200    | Execution succeeded                                          |
| 400    | The body is malformed JSON                                   |
| 401    | The bearer token is missing or incorrect                     |
| 422    | Invalid request, graph, execution settings or message length |
| 501    | Valid graph, no executor configured                          |
| 502    | Step failed, including upstream errors                       |
| 504    | Model reported a timeout                                     |
| 503    | The compiler has no token configured                         |

The example above uses an empty graph and returns 422. Supply a valid C03 graph
to exercise preparation. The compiler combines edges and node bindings to
require dependencies from chat input to model to chat output, regardless of
the order in which nodes are listed. Execute accepts prompt, context and
response bindings. Node references can use the chat input message or model
text from an earlier stage. The graph is prepared without calling a model.

Successful runs return `run_id`, `status: "succeeded"`,
`output`, `error: null` and `trace` on success. The initial output is
`{ message, role, format }`.

## Single-turn handlers

The internal runtime prepares handlers for a validated execution plan. Only the
LLM receives the injected chat model.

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

### Try the local HTTP runtime

After setup, set a private local token in .env and start the server:

```powershell
$env:NODE_ENV = 'development'
$env:RUNTIME_FAKE_MODEL = 'true'
npm.cmd run dev
```

Import [the Postman collection](docs/execute.postman_collection.json), set
`runtimeToken` locally to your matching token and run both requests. The fake
model echoes the rendered user prompt. It does not answer questions or send
requests to a provider. The first request returns 200 and three trace entries.
The second returns 422 before model execution. Run
`npm.cmd test -- tests/executeWorkflow.test.ts` for concurrent HTTP checks.

Each step reports `node_id`, `type`, `status`, `error`, `usage` and `duration_ms`.
Missing usage is null. A failed run returns the partial trace, a safe error
code and null output. Invalid settings discovered before execution return
`INVALID_WORKFLOW` with a graph-relative path. Timeout handling maps a reported
`TimeoutError` to 504. The OpenAI adapter enforces a per-call deadline.

To disable execution, unset `RUNTIME_FAKE_MODEL` and restart. The fake model
is never enabled outside `NODE_ENV=development`.

## OpenAI single-tenant mode

Use a dedicated instance with a private `RUNTIME_INTERNAL_TOKEN`. Supply
`OPENAI_API_KEY` through the runtime environment or an untracked local .env.
Keep it out of workflow JSON, Postman and shell history. Enable this mode only
when all authorized requests belong to one tenant. Both modes enabled at once
cause startup to fail.

```powershell
$env:RUNTIME_FAKE_MODEL = 'false'
$env:RUNTIME_OPENAI_SINGLE_TENANT = 'true'
$env:OPENAI_TIMEOUT_MS = '30000'
npm.cmd run dev
```

The gateway reads the key after authorization for each invocation. The
`default` alias selects `gpt-4o-mini`. Other enabled references use their
matching model names. The adapter uses a fixed OpenAI endpoint and no retries.
It passes system and user strings as template values, maps enabled controls
to `temperature`, `top_p` and `max_tokens`, and requests `json_object` in JSON
mode. Include an instruction to return a JSON object when using that mode.
Incomplete responses and invalid JSON objects fail the LLM step. A missing
credential fails closed with 502. Disable `RUNTIME_OPENAI_SINGLE_TENANT` and
restart to roll back.

- `npm.cmd test -- tests/openAiChat.test.ts` runs the HTTP suite on loopback
  with synthetic credentials, without an external API call.
- `npm.cmd run test:openai:live` explicitly starts a temporary loopback instance
  in OpenAI mode and sends one potentially billable request for 17+25.
  It expects exactly `42` with three trace entries. Missing credentials report
  BLOCKED (exit 2). This command is outside the regular test and CI suites.

## Emit a TypeScript workflow

From the repository root, pass a validated v1 graph JSON file (the graph
itself, without the HTTP envelope). The CLI validates and prepares it using
the default catalog. It writes `dist/workflow.ts` and `dist/workflow.map.json`,
replacing those two files on subsequent successful exports.

```powershell
npm.cmd run emit:workflow -- docs/workflow.example.json
node --import tsx --input-type=module -e "import { createWorkflow } from './dist/workflow.ts'; import { singleTurnHandlers } from './src/nodes/singleTurnHandlers.ts'; const run = createWorkflow(singleTurnHandlers(async ({ prompt }) => ({ text: prompt }))); console.log(await run('demo', 'Xin chào'));"
```

The example runs locally with an injected echo function. Its output message
is `Bot: Xin chào`. No API key or network call is required. The exported module
imports the repository runtime by a fixed relative path. Keep it one directory
below the repository root. It is not a standalone package.

For programmatic use, `emitTypeScript(plan, handlers)` accepts prepared IR
and trusted registrations. It checks handler versions and settings without
calling the model. The returned map links one-based source lines to execution
IDs, original node IDs and JSON pointers. Source edges retain their original
locations for diagnostics. This is a workflow map, not a JavaScript debugger map.

The generated `createWorkflow(handlers)` factory compiles the graph and returns
a function accepting a run ID and message. Supply fresh handlers for each
verified gateway context. Never share a tenant-bound factory result across
tenants. Runtime credentials, run inputs and handler implementations are
supplied separately. Treat source and maps as sensitive because static prompts
and literal bindings are embedded. Never put secrets in those strings.

`npm.cmd test -- tests/typescriptEmitter.test.ts` type-checks generated modules
with tsc and runs the resulting JavaScript. HTTP execution continues to use
the in-memory backend without any disk writes or tsc invocation.

## Chat provider adapters

Implement `ChatProviderAdapter` from `src/gateway/contracts.ts` and pass the
adapter to `new ProviderRegistry(adapters)` at composition time. IDs are
case-sensitive. Duplicate IDs, empty IDs and surrounding whitespace are rejected.
`require(id)` fails for unknown providers without selecting a fallback.

The adapter receives a provider-specific model name and a separate credential
for each invocation. Keep adapters stateless across calls and never store or
log credentials. The registry does not resolve workflow model references,
authorize tenants or load credentials. HTTP execution uses the explicitly selected adapter. See `tests/providerRegistry.test.ts` for a workflow
run with two fake providers.

## Model catalog

Pass a server-owned `ModelCatalog` as the third argument to
`createApp(token, executor, catalog)`. Both validation endpoints and the
executor receive the same catalog. A custom catalog replaces the default.
Each entry maps one exact `modelRef` to a provider ID, a provider model name
and a list of supported controls. The alias `default` requires its own entry.
No unknown reference falls back to another model.

The default catalog maps the four existing references to the development echo
adapter. This compatibility profile makes no assumptions about live providers.
The resolver checks capabilities before returning the adapter and request.
Authorization and credential lookup are separate concerns.

Supported controls are `temperature`, `topP`, `maxOutputTokens` and `jsonMode`.
Validation and execution use the same contract defaults. Temperature defaults
to enabled at 0.3. For models without temperature support, explicitly disable
that control. Disabled controls are omitted, zero is preserved, and text mode
does not require JSON support.

## Per-run model gateway

Create a gateway per run with `createGateway(context, dependencies)` and inject
the returned `ChatModel` into `singleTurnHandlers`. The server supplies tenant,
user and internal run IDs. The client's `run_id` is only a correlation ID.

For each call, the gateway resolves the model and checks capabilities, then
requests a chat grant for that identity, run, reference, provider and model.
Missing or mismatched grants stop execution before any credential read.
API key grants trigger a fresh lookup scoped by tenant, provider and credential
reference. A missing or mismatched credential stops the call. Only an explicit
`none` grant skips lookup. No grant or key is cached between invocations.

Policy and credential ports are trusted server dependencies. Neither receives
the prompt. Keep provider adapters trusted and stateless. The gateway filters
response metadata, rejects text containing the exact key and sanitizes errors.
These checks cannot sandbox a malicious adapter.

The development server uses a fixed local identity and a fresh internal UUID
for each run. Only its echo adapter receives a credential-free grant. Production
tenant authentication and a real credential store are still pending. The
internal bearer token alone does not establish a tenant. See
`tests/gateway.test.ts` for overlapping tenants, rotation and revocation.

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

Unknown model references return `UNKNOWN_MODEL`. Unsupported effective controls
return `UNSUPPORTED_MODEL_OPTION` at the corresponding `config/advanced` path.
Both errors return 422 before provider invocation.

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
