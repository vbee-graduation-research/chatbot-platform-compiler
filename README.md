# chatbot-platform-compiler

Internal compiler/runtime service using Express 5, TypeScript and ES modules.

## Current increment

Only the service bootstrap and health endpoint are implemented. This increment
requires no database, runtime token or model credentials. Internal authentication,
validate/execute endpoints and graph validation belong to subsequent PRs.

## Setup

Use Node.js 24.x (see `.nvmrc`) and npm. Node.js 22.23.x is also supported.
Express, TypeScript and tsx versions match the API repository.

```powershell
npm.cmd ci
npm.cmd run dev
```

The default port is 3001, separate from the API's default port 3000. To override it
in PowerShell, set `$env:PORT = "3002"` before starting the service. This increment
reads PORT from the process environment; it does not load a .env file.

```http
GET http://localhost:3001/health
```

Expected response: HTTP 200 with `{"status":"ok"}`.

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
Lint, format, Git hooks and CI setup are the next dedicated increment.
