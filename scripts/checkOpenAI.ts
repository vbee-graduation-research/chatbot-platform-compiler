import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { config } from 'dotenv';
import { createApp } from '../src/app.js';
import { createOpenAIRuntime } from '../src/runtime/openAiRuntime.js';
import { createGraph } from '../tests/fixtures/workflowGraph.js';

config({ quiet: true });
if (!process.env.OPENAI_API_KEY?.trim()) {
  console.error('BLOCKED: OPENAI_API_KEY is unavailable.');
  process.exitCode = 2;
} else {
  const token = randomUUID();
  const runtime = createOpenAIRuntime();
  const server = createApp(token, runtime.execute, runtime.catalog).listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const { port } = server.address() as AddressInfo;
    const graph = createGraph({
      llm: {
        instruction: 'Return only the integer result, without explanation.',
        advanced: {
          temperature: { enabled: true, value: 0 },
          maxOutputTokens: { enabled: true, value: 16 },
        },
      },
    });
    const runId = randomUUID();
    const response = await fetch('http://127.0.0.1:' + port + '/internal/v1/execute', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        run_id: runId,
        config: { title: 'OpenAI acceptance', graph },
        message: '17+25',
      }),
    });
    const result = await response.json();
    if (
      !response.ok ||
      result.run_id !== runId ||
      result.output?.message !== '42' ||
      result.trace?.length !== 3
    ) {
      console.error(
        'FAIL: expected HTTP 200, three steps and exactly 42. HTTP status',
        response.status,
      );
      process.exitCode = 1;
    } else {
      console.log('PASS: 17+25 returned 42.');
    }
  } finally {
    server.close();
  }
}
