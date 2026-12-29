import { expect, it } from 'vitest';
import { useExecuteEndpoint } from './fixtures/httpServer.js';
import { createExecuteRequest } from './fixtures/executeRequest.js';

const token = 'test-internal-token';
const execute = useExecuteEndpoint(token);
const unconfigured = useExecuteEndpoint();
const authorization = 'Bearer ' + token;

it('returns 501 for a prepared request when no executor is configured', async () => {
  expect(await execute(createExecuteRequest(), authorization)).toEqual({
    status: 501,
    body: { error: 'EXECUTION_NOT_IMPLEMENTED' },
  });
});

it('returns 503 before request validation when the runtime token is not configured', async () => {
  expect(await unconfigured({}, authorization)).toEqual({
    status: 503,
    body: { error: 'RUNTIME_NOT_CONFIGURED' },
  });
});

it.each([undefined, 'Bearer wrong-token', token, 'bearer ' + token])(
  'rejects an absent or nonmatching authorization header: %s',
  async (header) => {
    expect(await execute({}, header)).toEqual({
      status: 401,
      body: { error: 'UNAUTHORIZED' },
    });
  },
);

it('parses JSON before authorization and retains the execute error envelope', async () => {
  expect(await execute('{')).toEqual({
    status: 400,
    body: { error: 'INVALID_JSON' },
  });
});

it('returns request-envelope pointers for invalid fields', async () => {
  const request = createExecuteRequest();
  request.run_id = 'not-a-uuid';
  request.message = ' \n\t';

  const { status, body } = await execute(request, authorization);

  expect(status).toBe(422);
  expect(body.error).toBe('INVALID_EXECUTE_REQUEST');
  expect(body.errors).toMatchObject([
    { code: 'INVALID_EXECUTE_REQUEST', path: '/run_id' },
    { code: 'INVALID_EXECUTE_REQUEST', path: '/message' },
  ]);
});

it('retains graph-relative pointers when a graph fails validation', async () => {
  const request = createExecuteRequest();
  request.config.graph.nodes[1].inputBindings = {};

  const { status, body } = await execute(request, authorization);

  expect(status).toBe(422);
  expect(body.error).toBe('INVALID_WORKFLOW');
  expect(body.errors).toMatchObject([
    {
      code: 'MISSING_REQUIRED_INPUT',
      path: '/nodes/1/inputBindings/prompt',
      node_id: '2',
      field: 'inputBindings.prompt',
    },
  ]);
});

it('returns preparation errors through the execute endpoint', async () => {
  const request = createExecuteRequest();
  request.config.graph.edges.push({ id: 'reverse', from: '3', to: '1' });

  const { status, body } = await execute(request, authorization);

  expect(status).toBe(422);
  expect(body.error).toBe('INVALID_WORKFLOW');
  expect(body.errors).toMatchObject([
    { code: 'INVALID_EXECUTION_ORDER', edge_id: 'reverse', path: '/edges/2' },
  ]);
});
