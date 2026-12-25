import { expect, it } from 'vitest';
import { useValidationEndpoint } from './fixtures/httpServer.js';
import { createGraph } from './fixtures/workflowGraph.js';

const validate = useValidationEndpoint();

it.each(['default', 'gpt-4.1', 'gpt-4o', 'gpt-4o-mini'])('accepts model %s', async (modelRef) => {
  const { status, body } = await validate({ graph: createGraph({ llm: { modelRef } }) });

  expect(status).toBe(200);
  expect(body).toEqual({ valid: true, errors: [] });
});

it.each(['unknown-model', 'GPT-4o', ' gpt-4o'])('rejects model "%s"', async (modelRef) => {
  const { status, body } = await validate({ graph: createGraph({ llm: { modelRef } }) });

  expect(status).toBe(422);
  expect(body).toEqual({
    valid: false,
    errors: [
      {
        code: 'UNKNOWN_MODEL',
        node_id: '2',
        field: 'modelRef',
        path: '/nodes/1/config/modelRef',
        message: 'Model is not in the list of allowed models.',
      },
    ],
  });
});
