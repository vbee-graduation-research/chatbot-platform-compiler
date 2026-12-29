import { randomUUID } from 'node:crypto';
import { createGateway } from '../gateway/createGateway.js';
import { ModelCatalog } from '../gateway/modelCatalog.js';
import { createOpenAIChat } from '../gateway/providers/openAiChat.js';
import { ProviderRegistry } from '../gateway/providerRegistry.js';
import { singleTurnHandlers } from '../nodes/singleTurnHandlers.js';
import { allowedModels } from '../validation/allowedModels.js';
import { executeWorkflow, type WorkflowExecutor } from './executeWorkflow.js';

// Explicit single-tenant deployment only. The internal token does not identify a tenant.
export function createOpenAIRuntime(timeoutMs = 30_000, transport = fetch) {
  const adapter = createOpenAIChat(timeoutMs, transport);
  const providers = new ProviderRegistry([adapter]);
  const catalog = new ModelCatalog(
    Array.from(allowedModels, (modelRef) => ({
      modelRef,
      provider: adapter.id,
      model: modelRef === 'default' ? 'gpt-4o-mini' : modelRef,
      capabilities: ['temperature', 'topP', 'maxOutputTokens', 'jsonMode'],
    })),
  );
  const execute: WorkflowExecutor = (run, models) => {
    const model = createGateway(
      { tenantId: 'single-tenant', userId: 'internal', internalRunId: randomUUID() },
      {
        catalog: models,
        providers,
        authorize: async (access) =>
          access.provider === adapter.id && catalog.get(access.modelRef)?.model === access.model
            ? { ...access, kind: 'apiKey', credentialRef: 'runtime-openai' }
            : null,
        readCurrent: async (scope) => {
          const apiKey = process.env.OPENAI_API_KEY?.trim();
          return apiKey ? { ...scope, apiKey } : null;
        },
      },
    );
    return executeWorkflow(run, singleTurnHandlers(model));
  };
  return { execute, catalog };
}
