import { expect, it, vi } from 'vitest';
import { compileWorkflow } from '../src/compiler/compileWorkflow.js';
import type { ChatProviderAdapter, CredentialPort, PolicyPort } from '../src/gateway/contracts.js';
import { createGateway } from '../src/gateway/createGateway.js';
import { ModelCatalog } from '../src/gateway/modelCatalog.js';
import { ProviderRegistry } from '../src/gateway/providerRegistry.js';
import { singleTurnHandlers } from '../src/nodes/singleTurnHandlers.js';
import { prepareExecuteRequest } from '../src/service/internalService.js';
import { createExecuteRequest } from './fixtures/executeRequest.js';

const context = { tenantId: 'a', userId: 'user', internalRunId: 'internal' };
const input = { modelRef: 'gpt-4o-mini', system: 'Instruction', prompt: 'Hello' };
const catalog = new ModelCatalog([
  {
    modelRef: input.modelRef,
    provider: 'shared',
    model: 'test-model',
    capabilities: ['temperature'],
  },
]);
const marker = 'private-test-marker';

function setup() {
  const authorize = vi.fn<PolicyPort>(async (access) => ({
    ...access,
    kind: 'apiKey',
    credentialRef: 'primary',
  }));
  const readCurrent = vi.fn<CredentialPort>(async (scope) => ({
    ...scope,
    apiKey: marker + '-' + scope.tenantId,
  }));
  const invoke = vi.fn<ChatProviderAdapter['invoke']>(async () => ({ text: 'ok' }));
  const providers = new ProviderRegistry([{ id: 'shared', invoke }]);
  const dependencies = { authorize, readCurrent, providers, catalog };
  return {
    dependencies,
    authorize,
    readCurrent,
    invoke,
    model: createGateway(context, dependencies),
  };
}

it('isolates concurrent graph runs sharing a model, provider and credential reference', async () => {
  const { dependencies, invoke, authorize, readCurrent } = setup();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  invoke.mockImplementation(async (request, credential) => {
    if (credential.kind !== 'apiKey') throw new Error('Unexpected anonymous access');
    if (request.prompt === 'a') await gate;
    else release();
    const matches = credential.apiKey === marker + '-' + request.prompt;
    return {
      text: matches ? 'answer-' + request.prompt : 'wrong tenant',
      usage: {
        inputTokens: 1,
        outputTokens: 2,
        totalTokens: 3,
        extra: credential.apiKey,
      },
    };
  });

  const workflow = createExecuteRequest();
  const prepared = prepareExecuteRequest(workflow, catalog);
  if (!prepared.valid) throw new Error('Invalid test graph');
  const runs = await Promise.all(
    ['a', 'b'].map(async (tenantId) => {
      const model = createGateway(
        { ...context, tenantId, internalRunId: 'run-' + tenantId },
        dependencies,
      );
      const graph = compileWorkflow(prepared.plan, singleTurnHandlers(model));
      return graph.invoke({ run: { message: tenantId, ports: {}, variables: {}, trace: [] } });
    }),
  );

  expect(runs.map(({ run }) => run.output?.message)).toEqual(['answer-a', 'answer-b']);
  for (const { run } of runs) {
    expect(run.trace).toHaveLength(3);
    expect(run.trace[1].usage).toEqual({ inputTokens: 1, outputTokens: 2, totalTokens: 3 });
  }
  expect(JSON.stringify({ workflow, plan: prepared.plan, runs })).not.toContain(marker);
  expect(JSON.stringify(authorize.mock.calls)).not.toContain('Instruction');
  expect(JSON.stringify(invoke.mock.calls.map(([request]) => request))).not.toContain(marker);
  for (const tenantId of ['a', 'b']) {
    expect(readCurrent).toHaveBeenCalledWith({
      tenantId,
      provider: 'shared',
      credentialRef: 'primary',
    });
  }
});

it('rechecks policy and reads the current key for every call, including rotation and revocation', async () => {
  const { model, authorize, readCurrent, invoke } = setup();
  readCurrent.mockResolvedValueOnce({
    tenantId: 'a',
    provider: 'shared',
    credentialRef: 'primary',
    apiKey: 'old-marker',
  });
  await model(input);
  await model(input);
  readCurrent.mockResolvedValueOnce(null);
  await expect(model(input)).rejects.toThrow('Model call failed');
  authorize.mockResolvedValueOnce(null);
  await expect(model(input)).rejects.toThrow('Model call failed');
  expect(authorize).toHaveBeenCalledTimes(4);
  expect(readCurrent).toHaveBeenCalledTimes(3);
  expect(invoke.mock.calls.map(([, key]) => key)).toEqual([
    { kind: 'apiKey', apiKey: 'old-marker' },
    { kind: 'apiKey', apiKey: marker + '-a' },
  ]);
});

it.each([
  'tenantId',
  'userId',
  'internalRunId',
  'modelRef',
  'provider',
  'model',
  'capability',
  'credentialRef',
])('rejects a mismatched or empty grant field %s before reading credentials', async (field) => {
  const { model, authorize, readCurrent, invoke } = setup();
  authorize.mockImplementationOnce(async (access) => ({
    ...access,
    kind: 'apiKey',
    credentialRef: 'primary',
    [field]: '',
  }));
  await expect(model(input)).rejects.toThrow('Model call failed');
  expect(readCurrent).not.toHaveBeenCalled();
  expect(invoke).not.toHaveBeenCalled();
});

it.each(['tenantId', 'provider', 'credentialRef', 'apiKey'])(
  'rejects invalid credential field %s before dispatch',
  async (field) => {
    const { model, readCurrent, invoke } = setup();
    readCurrent.mockImplementationOnce(async (scope) => ({
      ...scope,
      apiKey: marker,
      [field]: field === 'apiKey' ? ' ' : 'other',
    }));
    await expect(model(input)).rejects.toThrow('Model call failed');
    expect(invoke).not.toHaveBeenCalled();
  },
);

it('only skips credential lookup for an explicit credential-free grant', async () => {
  const { model, authorize, readCurrent, invoke } = setup();
  authorize.mockImplementationOnce(async (access) => ({ ...access, kind: 'none' }));
  await expect(model(input)).resolves.toEqual({ text: 'ok', usage: null });
  expect(readCurrent).not.toHaveBeenCalled();
  expect(invoke).toHaveBeenCalledWith(
    { model: 'test-model', system: input.system, prompt: input.prompt },
    { kind: 'none' },
  );
});

it('refuses missing context, unknown models and unsupported controls before secret access', async () => {
  const { dependencies, model, authorize, readCurrent } = setup();
  expect(() => createGateway({ ...context, tenantId: ' ' }, dependencies)).toThrow(
    'Missing verified run context',
  );
  await expect(model({ ...input, modelRef: 'other' })).rejects.toThrow('Unknown model');
  await expect(model({ ...input, topP: 0 })).rejects.toThrow('Unsupported model option');
  expect(authorize).not.toHaveBeenCalled();
  expect(readCurrent).not.toHaveBeenCalled();
});

it('sanitizes dependency errors and rejects an adapter echoing the key', async () => {
  const { model, authorize, readCurrent, invoke } = setup();
  authorize.mockRejectedValueOnce(new Error(marker));
  readCurrent.mockRejectedValueOnce(new Error(marker));
  invoke
    .mockRejectedValueOnce(new Error(marker))
    .mockResolvedValueOnce({ text: 'echo ' + marker + '-a' });
  for (let i = 0; i < 4; i++)
    await expect(model(input)).rejects.toEqual(new Error('Model call failed.'));
  invoke.mockRejectedValueOnce(new DOMException(marker, 'TimeoutError'));
  await expect(model(input)).rejects.toMatchObject({
    name: 'TimeoutError',
    message: 'Model call timed out.',
  });
});

it('binds server context and ports at creation and never reads secrets on denial', async () => {
  const { dependencies, authorize, readCurrent, invoke } = setup();
  const identity = { ...context };
  const model = createGateway(identity, dependencies);
  identity.tenantId = 'changed';
  authorize.mockResolvedValueOnce(null);
  dependencies.authorize = vi.fn<PolicyPort>(async (access) => ({ ...access, kind: 'none' }));
  await expect(model(input)).rejects.toThrow('Model call failed');
  expect(authorize).toHaveBeenCalledWith({
    ...context,
    capability: 'chat',
    modelRef: input.modelRef,
    provider: 'shared',
    model: 'test-model',
  });
  expect(readCurrent).not.toHaveBeenCalled();
  expect(invoke).not.toHaveBeenCalled();
});
