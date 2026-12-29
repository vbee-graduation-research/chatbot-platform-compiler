import { expect, it, vi } from 'vitest';
import type { ChatProviderAdapter, ProviderRequest } from '../src/gateway/contracts.js';
import { ModelCatalog } from '../src/gateway/modelCatalog.js';
import { resolveModel } from '../src/gateway/modelResolver.js';
import { ProviderRegistry } from '../src/gateway/providerRegistry.js';
import { singleTurnHandlers } from '../src/nodes/singleTurnHandlers.js';
import { executeWorkflow } from '../src/runtime/executeWorkflow.js';
import { prepareExecuteRequest } from '../src/service/internalService.js';
import { createExecuteRequest } from './fixtures/executeRequest.js';

const request: ProviderRequest = { model: 'demo', system: 'Brief', prompt: 'Hello' };

it.each(['', '   ', '\t', ' demo', 'demo '])('rejects invalid provider ID %j at startup', (id) => {
  expect(() => new ProviderRegistry([{ id, invoke: vi.fn() }])).toThrow('Provider ID');
});

it('rejects duplicate IDs before any adapter runs', () => {
  const invoke = vi.fn();
  expect(
    () =>
      new ProviderRegistry([
        { id: 'demo', invoke },
        { id: 'demo', invoke },
      ]),
  ).toThrow('Duplicate chat provider: demo');
  expect(invoke).not.toHaveBeenCalled();
});

it('requires an exact ID and never falls back to another provider', () => {
  const invoke = vi.fn();
  const providers = new ProviderRegistry([{ id: 'default', invoke }]);
  for (const id of ['Default', 'missing', '__proto__', 'constructor']) {
    expect(() => providers.require(id)).toThrow('Unknown chat provider.');
  }
  expect(invoke).not.toHaveBeenCalled();
});

it('keeps registrations local and preserves the original method receiver', async () => {
  class Adapter implements ChatProviderAdapter {
    readonly id = 'demo';
    readonly #prefix = 'Original';
    async invoke(input: ProviderRequest) {
      return { text: this.#prefix + ': ' + input.prompt };
    }
  }
  const adapter = new Adapter();
  const registrations = [adapter];
  const registry = new ProviderRegistry(registrations);
  registrations.length = 0;
  adapter.invoke = async () => ({ text: 'Changed' });
  const other = new ProviderRegistry([adapter]);

  expect(Object.isFrozen(registry.require('demo'))).toBe(true);
  expect(await registry.require('demo').invoke(request, { kind: 'none' })).toEqual({
    text: 'Original: Hello',
  });
  expect(await other.require('demo').invoke(request, { kind: 'none' })).toEqual({
    text: 'Changed',
  });
});

it('passes credentials separately on every call without mutating the model request', async () => {
  const invoke = vi.fn<ChatProviderAdapter['invoke']>().mockResolvedValue({ text: 'ok' });
  const provider = new ProviderRegistry([{ id: 'demo', invoke }]).require('demo');
  const first = { kind: 'apiKey', apiKey: 'test-marker-A' } as const;
  const second = { kind: 'apiKey', apiKey: 'test-marker-B' } as const;
  await Promise.all([provider.invoke(request, first), provider.invoke(request, second)]);
  expect(invoke.mock.calls).toEqual([
    [request, first],
    [request, second],
  ]);
  expect(request).toEqual({ model: 'demo', system: 'Brief', prompt: 'Hello' });
});

it('runs one prepared workflow with two independently registered providers', async () => {
  const prepared = prepareExecuteRequest(createExecuteRequest());
  if (!prepared.valid) throw new Error('Expected the fixture to prepare successfully.');
  const usage = { inputTokens: 2, outputTokens: 1, totalTokens: 3 };
  const makeAdapter = (id: string) => ({
    id,
    invoke: vi.fn(async ({ prompt }: ProviderRequest) => ({ text: id + ': ' + prompt, usage })),
  });
  const adapters = [makeAdapter('alpha'), makeAdapter('beta')];
  const providers = new ProviderRegistry(adapters);

  // The server may bind the same workflow reference differently in two catalogs.
  const results = await Promise.all(
    adapters.map(({ id }) => {
      const catalog = new ModelCatalog([
        {
          modelRef: 'gpt-4o-mini',
          provider: id,
          model: id + '-model',
          capabilities: ['temperature'],
        },
      ]);
      return executeWorkflow(
        prepared,
        singleTurnHandlers(async (input) => {
          const { adapter, request } = resolveModel(catalog, providers, input);
          return adapter.invoke(request, { kind: 'none' });
        }),
      );
    }),
  );

  for (const [index, { id, invoke }] of adapters.entries()) {
    expect(invoke).toHaveBeenCalledExactlyOnceWith(
      {
        model: id + '-model',
        system: 'Answer briefly.',
        prompt: prepared.message,
        temperature: 0.3,
        responseFormat: 'text',
      },
      { kind: 'none' },
    );
    expect(results[index].output?.message).toBe(id + ': ' + prepared.message);
    expect(results[index].trace[1].usage).toEqual(usage);
  }
});
