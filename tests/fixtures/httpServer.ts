import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll } from 'vitest';
import { createApp } from '../../src/app.js';
import type { WorkflowExecutor } from '../../src/runtime/executeWorkflow.js';

// Shares the same HTTP server lifecycle for validation and execution tests.
export function useValidationEndpoint() {
  return useEndpoint('/internal/v1/validate');
}

export function useExecuteEndpoint(token?: string, execute?: WorkflowExecutor) {
  return useEndpoint('/internal/v1/execute', token, execute);
}

function useEndpoint(path: string, token?: string, execute?: WorkflowExecutor) {
  const server = createApp(token, execute).listen(0, '127.0.0.1');
  beforeAll(async () => {
    if (!server.listening) await once(server, 'listening');
  });
  afterAll(async () => {
    server.closeAllConnections();
    server.close();
    await once(server, 'close');
  });

  return async (body: unknown, authorization?: string) => {
    const { port } = server.address() as AddressInfo;
    const response = await fetch('http://127.0.0.1:' + port + path, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(authorization === undefined ? {} : { Authorization: authorization }),
      },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  };
}
