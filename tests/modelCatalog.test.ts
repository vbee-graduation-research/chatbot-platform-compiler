import { expect, it, vi, beforeEach } from 'vitest';
import { ModelCatalog, type ModelEntry } from '../src/gateway/modelCatalog.js';
import { resolveModel } from '../src/gateway/modelResolver.js';
import { ProviderRegistry } from '../src/gateway/providerRegistry.js';
import { singleTurnHandlers } from '../src/nodes/singleTurnHandlers.js';
import { executeWorkflow } from '../src/runtime/executeWorkflow.js';
import { createExecuteRequest } from './fixtures/executeRequest.js';
import { useExecuteEndpoint, useValidationEndpoint } from './fixtures/httpServer.js';

const basic: ModelEntry = {
  modelRef: 'basic',
  provider: 'alpha',
  model: 'alpha-v1',
  capabilities: [],
};
const catalog = new ModelCatalog([
  basic,
  {
    modelRef: 'default',
    provider: 'beta',
    model: 'beta-v2',
    capabilities: ['temperature', 'topP', 'maxOutputTokens', 'jsonMode'],
  },
]);
const invoke = vi.fn(async () => ({ text: 'ok' }));
const providers = new ProviderRegistry([
  { id: 'alpha', invoke },
  { id: 'beta', invoke },
]);
const validate = useValidationEndpoint(catalog);
const execute = useExecuteEndpoint(
  'test',
  (run, models) =>
    executeWorkflow(
      run,
      singleTurnHandlers(async (input) => {
        const { adapter, request } = resolveModel(models, providers, input);
        return adapter.invoke(request, { kind: 'none' });
      }),
    ),
  catalog,
);

beforeEach(() => {
  invoke.mockClear();
});

it('snapshots server-owned entries and capabilities, without sharing aliases between catalogs', () => {
  const entry = { ...basic, capabilities: ['topP' as const] };
  const local = new ModelCatalog([entry]);
  entry.model = 'changed';
  entry.capabilities.pop();
  expect(local.get('basic')).toEqual({ ...basic, capabilities: ['topP'] });
  expect(Object.isFrozen(local.get('basic')?.capabilities)).toBe(true);
  expect(catalog.get('basic')).toEqual(basic);
  expect(local.get('default')).toBeUndefined();
});

it('rejects duplicate references even for different providers', () => {
  expect(() => new ModelCatalog([basic, { ...basic, provider: 'other' }])).toThrow(
    'Duplicate model reference',
  );
});

it.each(['modelRef', 'provider', 'model'])('rejects malformed %s at composition', (key) => {
  expect(() => new ModelCatalog([{ ...basic, [key]: ' invalid ' }])).toThrow('trimmed');
});

it('rejects missing providers, unknown references and unsupported overrides outside HTTP', () => {
  const request = { modelRef: 'basic', system: 'system', prompt: 'hello' };
  expect(() => resolveModel(catalog, new ProviderRegistry([]), request)).toThrow(
    'Unknown chat provider',
  );
  expect(() => resolveModel(catalog, providers, { ...request, modelRef: 'Basic' })).toThrow(
    'Unknown model',
  );
  expect(() => resolveModel(catalog, providers, { ...request, temperature: 0 })).toThrow(
    'Unsupported model option',
  );
  expect(invoke).not.toHaveBeenCalled();
});

it('uses an injected catalog instead of extending the legacy allowlist', async () => {
  const request = createExecuteRequest();
  const result = await execute(request, 'Bearer test');
  expect(result.status).toBe(422);
  expect(result.body.errors).toMatchObject([{ code: 'UNKNOWN_MODEL', field: 'modelRef' }]);
  expect(invoke).not.toHaveBeenCalled();
});

it('reports every unsupported effective control on both endpoints before dispatch', async () => {
  const request = createExecuteRequest();
  const graph = request.config.graph;
  graph.nodes[1].config.modelRef = 'basic';
  graph.nodes[1].config.advanced = {
    topP: { enabled: true, value: 0 },
    maxOutputTokens: { enabled: true, value: 64 },
    responseFormat: { enabled: true, format: 'json' },
  };
  const expected = ['temperature', 'topP', 'maxOutputTokens', 'responseFormat'].map((key) => ({
    code: 'UNSUPPORTED_MODEL_OPTION',
    node_id: '2',
    field: 'advanced.' + key,
    path: '/nodes/1/config/advanced/' + key,
  }));
  for (const response of [await validate({ graph }), await execute(request, 'Bearer test')]) {
    expect(response.status).toBe(422);
    expect(response.body.errors).toMatchObject(expected);
  }
  expect(invoke).not.toHaveBeenCalled();
});

it('routes two references from the same workflow and omits disabled controls', async () => {
  const request = createExecuteRequest();
  const config = request.config.graph.nodes[1].config;
  config.advanced = {
    temperature: { enabled: false, value: 0.5 },
    topP: { enabled: false, value: 1 },
  };
  for (const [modelRef, model] of [
    ['basic', 'alpha-v1'],
    ['default', 'beta-v2'],
  ]) {
    config.modelRef = modelRef;
    expect((await validate({ graph: request.config.graph })).status).toBe(200);
    const result = await execute(request, 'Bearer test');
    expect(result.status).toBe(200);
    expect(invoke).toHaveBeenLastCalledWith(
      { model, prompt: request.message, system: 'Answer briefly.', responseFormat: 'text' },
      { kind: 'none' },
    );
    expect(JSON.stringify(result.body)).not.toContain(model);
  }
  expect(invoke).toHaveBeenCalledTimes(2);
});

it('preserves supported zero overrides and JSON mode', () => {
  const options = {
    prompt: 'hi',
    system: 'answer',
    temperature: 0,
    topP: 0,
    maxOutputTokens: 64,
    responseFormat: 'json',
  };
  const resolved = resolveModel(catalog, providers, { modelRef: 'default', ...options });
  expect(resolved.adapter.id).toBe('beta');
  expect(resolved.request).toEqual({ ...options, model: 'beta-v2' });
});
