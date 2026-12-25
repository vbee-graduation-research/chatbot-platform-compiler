import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll } from 'vitest';
import { createApp } from '../../src/app.js';

// Starts the app once per test file and posts to the validation endpoint over HTTP.
export function useValidationEndpoint() {
  const server = createApp().listen(0, '127.0.0.1');
  beforeAll(async () => {
    if (!server.listening) await once(server, 'listening');
  });
  afterAll(async () => {
    server.closeAllConnections();
    server.close();
    await once(server, 'close');
  });

  return async (body: unknown) => {
    const { port } = server.address() as AddressInfo;
    const response = await fetch('http://127.0.0.1:' + port + '/internal/v1/validate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  };
}
