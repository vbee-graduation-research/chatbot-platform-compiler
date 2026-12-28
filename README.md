# chatbot-platform-compiler

Internal compiler/runtime service using Express 5, TypeScript and ES modules.

## Current increment

Health and workflow validation are implemented. Execution remains an explicit
501 stub. No database, internal token or model credentials are needed.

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
to 127.0.0.1 while authentication is deferred (TODO C01-AUTH). The original C01
acceptance criteria for missing/incorrect tokens returning 401 remain pending.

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
build. GitHub Actions runs it on Windows and Linux with Node from `.nvmrc` for
pull requests targeting main and pushes to main. CI also checks PR commit messages.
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
