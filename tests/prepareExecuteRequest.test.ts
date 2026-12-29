import { expect, it } from 'vitest';
import { prepareExecuteRequest } from '../src/service/internalService.js';
import { createExecuteRequest } from './fixtures/executeRequest.js';

it('preserves the run ID and message without trimming or changing the request', () => {
  const request = createExecuteRequest();
  const original = structuredClone(request);

  const result = prepareExecuteRequest(request);

  expect(result.valid).toBe(true);
  if (!result.valid) throw new Error('Expected the fixture to prepare successfully.');
  expect(result.runId).toBe(request.run_id);
  expect(result.message).toBe(request.message);
  expect(result.steps.map((node) => node.id)).toEqual(['1', '2', '3']);
  expect(request).toEqual(original);
});

it('accepts an empty title as allowed by the existing request contract', () => {
  const request = createExecuteRequest();
  request.config.title = '';
  expect(prepareExecuteRequest(request).valid).toBe(true);
});

it.each([
  ['extra envelope field', () => ({ ...createExecuteRequest(), tenant: 'unverified' })],
  [
    'extra config field',
    () => ({
      ...createExecuteRequest(),
      config: { ...createExecuteRequest().config, provider: 'unverified' },
    }),
  ],
  ['null message', () => ({ ...createExecuteRequest(), message: null })],
  ['missing config', () => ({ run_id: createExecuteRequest().run_id, message: 'Hi' })],
])('rejects %s before graph preparation', (_name, createRequest) => {
  expect(prepareExecuteRequest(createRequest())).toMatchObject({
    valid: false,
    error: 'INVALID_EXECUTE_REQUEST',
  });
});

it('accepts a literal prompt independently of the original-message template', () => {
  const request = createExecuteRequest();
  request.config.graph.nodes[1].inputBindings = {
    prompt: { kind: 'literal', value: 'A different prompt' },
  };

  // Preparation currently accepts this combination; runtime precedence is not defined here.
  expect(prepareExecuteRequest(request).valid).toBe(true);
});
