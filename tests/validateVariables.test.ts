import { expect, it } from 'vitest';
import { useValidationEndpoint } from './fixtures/httpServer.js';
import { createGraph } from './fixtures/workflowGraph.js';

const validate = useValidationEndpoint();

it.each([
  ['LLM reads the user message', { llm: { promptTemplate: 'Hi {{ input.message }}' } }],
  ['LLM uses the {{input}} alias', { llm: { promptTemplate: '{{input}}' } }],
  ['LLM template has no variables', { llm: { promptTemplate: 'Say hello' } }],
  ['LLM template contains JSON braces', { llm: { promptTemplate: 'Use {"a":{"b":1}}' } }],
  ['Send adds text around the answer', { send: { responseMapping: 'V2 {{llm.answer}}' } }],
  [
    'Send reads the user message',
    { send: { responseMapping: '{{input.message}}: {{llm.answer}}' } },
  ],
])('accepts a template: %s', async (_name, configs) => {
  const { status, body } = await validate({ graph: createGraph(configs) });

  expect(status).toBe(200);
  expect(body).toEqual({ valid: true, errors: [] });
});

it('points at node 3 and responseMapping when Send uses {{llm.text}}', async () => {
  const graph = createGraph({ send: { responseMapping: '{{llm.text}}' } });

  const { status, body } = await validate({ graph });

  expect(status).toBe(422);
  expect(body).toEqual({
    valid: false,
    errors: [
      {
        code: 'UNKNOWN_VARIABLE',
        node_id: '3',
        field: 'responseMapping',
        path: '/nodes/2/config/responseMapping',
        message: 'Unknown variable {{llm.text}}. Available: {{input.message}}, {{llm.answer}}.',
      },
    ],
  });
});

it.each([
  ['LLM reads its own answer', { llm: { promptTemplate: '{{llm.answer}}' } }, 'UNKNOWN_VARIABLE'],
  [
    'no node provides retrieval',
    { llm: { promptTemplate: '{{retrieval.matches}}' } },
    'UNKNOWN_VARIABLE',
  ],
  ['Send uses the LLM-only alias', { send: { responseMapping: '{{input}}' } }, 'UNKNOWN_VARIABLE'],
  ['expression', { send: { responseMapping: '{{llm.answer | upper}}' } }, 'UNKNOWN_VARIABLE'],
  ['empty variable', { send: { responseMapping: '{{}}' } }, 'UNKNOWN_VARIABLE'],
  ['unclosed variable', { send: { responseMapping: '{{llm.answer' } }, 'INVALID_TEMPLATE'],
])('rejects a template: %s', async (_name, configs, code) => {
  const { status, body } = await validate({ graph: createGraph(configs) });

  expect(status).toBe(422);
  expect(body).toMatchObject({ valid: false, errors: [{ code }] });
});

it('reports a repeated unknown variable once and combines it with model errors', async () => {
  const graph = createGraph({
    llm: { modelRef: 'unknown-model', promptTemplate: '{{user.name}} {{user.name}}' },
  });

  const { body } = await validate({ graph });

  expect(body.errors.map((error: { code: string }) => error.code)).toEqual([
    'UNKNOWN_MODEL',
    'UNKNOWN_VARIABLE',
  ]);
});
