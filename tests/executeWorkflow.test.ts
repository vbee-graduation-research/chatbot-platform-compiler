import { beforeEach, expect, it, vi } from 'vitest';
import { singleTurnHandlers } from '../src/nodes/singleTurnHandlers.js';
import type { ChatModel } from '../src/runtime/contracts.js';
import { createDevelopmentExecutor } from '../src/runtime/developmentExecutor.js';
import { executeWorkflow } from '../src/runtime/executeWorkflow.js';
import { fakeModel, overlap } from './fixtures/chatModel.js';
import { createExecuteRequest } from './fixtures/executeRequest.js';
import { useExecuteEndpoint } from './fixtures/httpServer.js';

const token = 'local-test';
const authorization = 'Bearer ' + token;
const model = vi.fn<ChatModel>();
const handlers = singleTurnHandlers(model);
const execute = useExecuteEndpoint(token, (request) => executeWorkflow(request, handlers));
const development = useExecuteEndpoint(token, createDevelopmentExecutor());

beforeEach(() => {
  model.mockReset();
});

it('serves overlapping LangGraph runs with separate outputs, usage and three source traces', async () => {
  const first = createExecuteRequest();
  const second = createExecuteRequest();
  second.run_id = '12fe3c43-c099-4327-8707-59c28344cc3c';
  second.message = 'Second {{input}}';
  const chat = fakeModel();
  const usage = { inputTokens: 1, outputTokens: 2, totalTokens: 3 };
  model.mockImplementation(
    overlap(async (input) => ({
      ...(await chat(input)),
      usage: input.prompt === first.message ? usage : null,
    })),
  );

  const responses = await Promise.all(
    [first, second].map((request) => execute(request, authorization)),
  );

  expect(model).toHaveBeenCalledTimes(2);
  for (const [index, request] of [first, second].entries()) {
    const { status, body } = responses[index];
    expect(status).toBe(200);
    expect(body).toEqual({
      run_id: request.run_id,
      status: 'succeeded',
      error: null,
      output: {
        message: 'Answer briefly.\n' + request.message,
        role: 'assistant',
        format: 'markdown',
      },
      trace: request.config.graph.nodes.map(({ id, type }) => ({
        node_id: id,
        type,
        status: 'succeeded',
        error: null,
        usage: index === 0 && type === 'ai.llm' ? usage : null,
        duration_ms: expect.any(Number),
      })),
    });
    for (const step of body.trace) expect(step.duration_ms).toBeGreaterThanOrEqual(0);
  }
});

it('echoes only the rendered user prompt in development', async () => {
  const request = createExecuteRequest();
  request.config.graph.nodes[1].config.promptTemplate = 'Echo: {{input}}';
  const { status, body } = await development(request, authorization);
  expect(status).toBe(200);
  expect(body.output.message).toBe('Echo: ' + request.message);
});

it('authenticates valid requests before dispatch', async () => {
  expect((await execute(createExecuteRequest())).status).toBe(401);
  expect(model).not.toHaveBeenCalled();
});

it('rejects invalid configs before invoking a model', async () => {
  const request = createExecuteRequest();
  delete request.config.graph.nodes[1].config.modelRef;
  const { status, body } = await execute(request, authorization);
  expect(status).toBe(422);
  expect(body.errors).toMatchObject([
    { code: 'INVALID_NODE_CONFIG', path: '/nodes/1/config/modelRef' },
  ]);
  expect(model).not.toHaveBeenCalled();
});

it('preserves original node positions for unsupported execution settings', async () => {
  const request = createExecuteRequest();
  request.config.graph.nodes[2].config.streaming = { enabled: true, mode: 'token' };
  request.config.graph.nodes.reverse();
  const { status, body } = await execute(request, authorization);
  expect(status).toBe(422);
  expect(body).toMatchObject({
    error: 'INVALID_WORKFLOW',
    errors: [{ code: 'UNSUPPORTED_NODE_CONFIG', node_id: '3', path: '/nodes/0/config' }],
  });
  expect(model).not.toHaveBeenCalled();
});

it('returns 422 when the input exceeds maxLength', async () => {
  const request = createExecuteRequest();
  request.config.graph.nodes[0].config.maxLength = 1;
  const { status, body } = await execute(request, authorization);
  expect(status).toBe(422);
  expect(body.trace).toMatchObject([{ node_id: '1', status: 'failed', error: 'MESSAGE_TOO_LONG' }]);
  expect(model).not.toHaveBeenCalled();
});

it.each([
  ['Error', 502, 'STEP_FAILED'],
  ['TimeoutError', 504, 'MODEL_TIMEOUT'],
] as const)('stops before Send and sanitizes %s', async (name, status, code) => {
  const request = createExecuteRequest();
  model.mockRejectedValueOnce(Object.assign(new Error('private-marker'), { name }));
  const response = await execute(request, authorization);
  expect(response.status).toBe(status);
  expect(response.body).toMatchObject({
    run_id: request.run_id,
    status: 'failed',
    error: code,
    output: null,
    trace: [
      { node_id: '1', status: 'succeeded', error: null },
      { node_id: '2', status: 'failed', error: code, usage: null, duration_ms: expect.any(Number) },
    ],
  });
  expect(JSON.stringify(response.body)).not.toContain('private-marker');
  expect(model).toHaveBeenCalledTimes(1);
});
