import { FakeChatModel } from '@langchain/core/utils/testing';
import { resolveModel } from '../gateway/modelResolver.js';
import { ProviderRegistry } from '../gateway/providerRegistry.js';
import { singleTurnHandlers } from '../nodes/singleTurnHandlers.js';
import { executeWorkflow, type WorkflowExecutor } from './executeWorkflow.js';

// Echo only the rendered human prompt. Keep system instructions out of the response.
export function createDevelopmentExecutor(): WorkflowExecutor {
  const chat = new FakeChatModel({});
  const providers = new ProviderRegistry([
    {
      id: 'development',
      invoke: async ({ prompt }) => ({ text: (await chat.invoke(prompt)).text }),
    },
  ]);
  return (run, catalog) => {
    const handlers = singleTurnHandlers(async (input) => {
      const { adapter, request } = resolveModel(catalog, providers, input);
      return adapter.invoke(request, { kind: 'none' });
    });
    return executeWorkflow(run, handlers);
  };
}
