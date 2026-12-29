import { FakeChatModel } from '@langchain/core/utils/testing';
import { randomUUID } from 'node:crypto';
import { createGateway } from '../gateway/createGateway.js';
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
    // A fixed local identity for the opt-in echo model only. Never trust client run IDs as identity.
    const model = createGateway(
      { tenantId: 'development', userId: 'local', internalRunId: randomUUID() },
      {
        catalog,
        providers,
        authorize: async (access) =>
          access.provider === 'development' && access.model === 'echo'
            ? { ...access, kind: 'none' }
            : null,
        readCurrent: async () => null,
      },
    );
    return executeWorkflow(run, singleTurnHandlers(model));
  };
}
