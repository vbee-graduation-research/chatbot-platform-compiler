import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { createOpenAIRuntime } from '../src/runtime/openAiRuntime.js';
import { useExecuteEndpoint } from './fixtures/httpServer.js';
import { createExecuteRequest } from './fixtures/executeRequest.js';

const marker = 'local-test-marker';
const token = 'test-internal';
const authorization = 'Bearer ' + token;
const requests: { body: unknown; authorized: boolean; path?: string; method?: string }[] = [];
let content: string | null;
let finish: string;
let delay: boolean;
let status: number;
let usage: object | undefined;

const upstream = createServer(async (req, res) => {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  requests.push({
    body: JSON.parse(raw),
    authorized: req.headers.authorization === 'Bearer ' + marker,
    path: req.url,
    method: req.method,
  });
  if (delay) return; // Hold the response until the client deadline aborts the request.
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(
    JSON.stringify(
      status === 200
        ? {
            id: 'chatcmpl-test',
            object: 'chat.completion',
            created: 1,
            model: 'gpt-4o-mini',
            choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: finish }],
            usage,
          }
        : { error: { message: marker, type: 'server_error' } },
    ),
  );
});

beforeAll(async () => {
  upstream.listen(0, '127.0.0.1');
  await once(upstream, 'listening');
});
afterAll(async () => {
  upstream.closeAllConnections();
  upstream.close();
  await once(upstream, 'close');
});

// Redirect only the test transport. Neither workflow JSON nor the server accepts a custom URL.
const transport: typeof fetch = (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.origin !== 'https://api.openai.com') throw new Error('Unexpected provider origin');
  const { port } = upstream.address() as AddressInfo;
  return fetch('http://127.0.0.1:' + port + url.pathname, init);
};
const runtime = createOpenAIRuntime(5000, transport);
const execute = useExecuteEndpoint(token, runtime.execute, runtime.catalog);
const short = createOpenAIRuntime(300, transport);
const executeShort = useExecuteEndpoint(token, short.execute, short.catalog);

beforeEach(() => {
  vi.stubEnv('OPENAI_API_KEY', marker);
  requests.length = 0;
  content = '42';
  finish = 'stop';
  status = 200;
  delay = false;
  usage = { prompt_tokens: 7, completion_tokens: 2, total_tokens: 9 };
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it('sends literal system and rendered user messages with the selected model and enabled options', async () => {
  const request = createExecuteRequest();
  request.message = '17+25 {braces} {{input}}';
  const [, llm, send] = request.config.graph.nodes;
  llm.config.instruction = 'Answer {only} {{input}}';
  llm.config.modelRef = 'gpt-4.1';
  llm.config.promptTemplate = 'Compute {{input.message}}';
  llm.config.advanced = {
    temperature: { enabled: true, value: 0 },
    topP: { enabled: true, value: 0.8 },
    maxOutputTokens: { enabled: true, value: 32 },
  };
  send.config.responseMapping = 'Result: {{llm.answer}}';
  const response = await execute(request, authorization);
  expect(requests).toHaveLength(1);
  expect(requests[0]).toMatchObject({
    authorized: true,
    path: '/v1/chat/completions',
    method: 'POST',
    body: {
      model: 'gpt-4.1',
      temperature: 0,
      top_p: 0.8,
      max_tokens: 32,
      stream: false,
      messages: [
        { role: 'system', content: llm.config.instruction },
        { role: 'user', content: 'Compute ' + request.message },
      ],
    },
  });
  expect(response.status).toBe(200);
  expect(response.body.output.message).toBe('Result: 42');
  expect(response.body.trace[1].usage).toEqual({ inputTokens: 7, outputTokens: 2, totalTokens: 9 });
  expect(JSON.stringify([requests, response])).not.toContain(marker);
});

it('resolves default and omits disabled settings and missing usage', async () => {
  const request = createExecuteRequest();
  const llm = request.config.graph.nodes[1];
  llm.config.modelRef = 'default';
  llm.config.advanced = {
    temperature: { enabled: false, value: 1 },
    topP: { enabled: false, value: 0.8 },
    maxOutputTokens: { enabled: false, value: 128 },
  };
  usage = undefined;
  const response = await execute(request, authorization);
  expect(response.status).toBe(200);
  expect(response.body.trace[1].usage).toBeNull();
  expect(requests[0].body).toMatchObject({ model: 'gpt-4o-mini' });
  for (const key of ['temperature', 'top_p', 'max_tokens', 'response_format'])
    expect(requests[0].body).not.toHaveProperty(key);
});

it.each([
  ['{"answer":42}', 200],
  ['[]', 502],
  ['invalid', 502],
] as const)('requests and checks JSON object mode for %s', async (text, expected) => {
  const request = createExecuteRequest();
  request.config.graph.nodes[1].config.advanced = {
    responseFormat: { enabled: true, format: 'json' },
  };
  content = text;
  const response = await execute(request, authorization);
  expect(requests[0].body).toMatchObject({ response_format: { type: 'json_object' } });
  expect(response.status).toBe(expected);
  if (expected === 200) expect(response.body.output.message).toBe(text);
});

it('aborts a delayed completion with 504 and no retries', async () => {
  delay = true;
  const response = await executeShort(createExecuteRequest(), authorization);
  expect(response.status).toBe(504);
  expect(response.body.error).toBe('MODEL_TIMEOUT');
  expect(requests).toHaveLength(1);
});

it('sanitizes a provider failure and never retries it', async () => {
  const logs = (['log', 'warn', 'error', 'debug', 'info'] as const).map((level) =>
    vi.spyOn(console, level).mockImplementation(() => {}),
  );
  vi.stubEnv('OPENAI_LOG', 'debug');
  status = 500;
  const response = await execute(createExecuteRequest(), authorization);
  expect(response.status).toBe(502);
  expect(response.body.trace).toHaveLength(2);
  expect(JSON.stringify(logs.map((log) => log.mock.calls))).not.toContain(marker);
  expect(JSON.stringify(response)).not.toContain(marker);
  expect(requests).toHaveLength(1);
});

it('does not dispatch without a key and reads a new key on the next call', async () => {
  vi.stubEnv('OPENAI_API_KEY', '');
  expect((await execute(createExecuteRequest(), authorization)).status).toBe(502);
  expect(requests).toHaveLength(0);
  vi.stubEnv('OPENAI_API_KEY', marker);
  expect((await execute(createExecuteRequest(), authorization)).status).toBe(200);
  expect(requests[0].authorized).toBe(true);
});

it('rejects truncated model output', async () => {
  finish = 'length';
  expect((await execute(createExecuteRequest(), authorization)).status).toBe(502);
});

it('rejects client credentials before contacting OpenAI', async () => {
  const request = createExecuteRequest();
  request.config.graph.nodes[1].config.api_key = marker;
  const response = await execute(request, authorization);
  expect(response.status).toBe(422);
  expect(requests).toHaveLength(0);
  expect(JSON.stringify(response)).not.toContain(marker);
});
