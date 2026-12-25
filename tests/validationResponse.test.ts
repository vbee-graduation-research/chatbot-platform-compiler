import { expect, it } from 'vitest';
import { useValidationEndpoint } from './fixtures/httpServer.js';
import { createGraph } from './fixtures/workflowGraph.js';

const validate = useValidationEndpoint();

it('returns 200 with no errors for a valid graph', async () => {
  expect(await validate({ graph: createGraph() })).toEqual({
    status: 200,
    body: { valid: true, errors: [] },
  });
});

it('returns 422 with node_id and field when a well-formed graph is invalid', async () => {
  const graph = createGraph();
  graph.nodes[2].inputBindings = { response: { kind: 'node', nodeId: '9', path: 'text' } };

  const { status, body } = await validate({ graph });

  expect(status).toBe(422);
  expect(body).toEqual({
    valid: false,
    errors: [
      {
        code: 'UNKNOWN_BINDING_NODE',
        node_id: '3',
        field: 'inputBindings.response.nodeId',
        path: '/nodes/2/inputBindings/response/nodeId',
        message: 'Binding source node does not exist.',
      },
    ],
  });
});

it.each([
  ['missing graph', {}, 'INVALID_VALIDATION_REQUEST'],
  [
    'wrong schema version',
    { graph: { ...createGraph(), schema_version: 2 } },
    'INVALID_WORKFLOW_STRUCTURE',
  ],
  [
    'undeclared config field',
    { graph: createGraph({ llm: { timeout: 91 } }) },
    'INVALID_NODE_CONFIG',
  ],
  ['api_key in config', { graph: createGraph({ llm: { api_key: 'x' } }) }, 'FORBIDDEN_CONFIG_KEY'],
])('returns 422 for a schema error: %s', async (_name, request, code) => {
  const { status, body } = await validate(request);

  expect(status).toBe(422);
  expect(body.valid).toBe(false);
  expect(body.errors[0]).toMatchObject({ code, message: expect.any(String) });
});

it('reports the config field without its config prefix', async () => {
  const { body } = await validate({ graph: createGraph({ llm: { timeout: 91 } }) });
  expect(body.errors).toMatchObject([{ node_id: '2', field: 'timeout' }]);
});

it('returns 400 with the same envelope for malformed JSON', async () => {
  const { status, body } = await validate('{');
  expect(status).toBe(400);
  expect(body).toMatchObject({ valid: false, errors: [{ code: 'INVALID_JSON' }] });
});
