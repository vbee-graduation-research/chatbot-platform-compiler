import { ModelCatalog } from '../gateway/modelCatalog.js';

// Model IDs a workflow may use. "default" is the contract's workspace default model.
// Keep in sync with the enabled models in the UI catalog and the API GET /models (A04).
export const allowedModels: ReadonlySet<string> = new Set([
  'default',
  'gpt-4.1',
  'gpt-4o',
  'gpt-4o-mini',
]);

// Compatibility profile for the local echo runtime, not a claim about live providers.
export const defaultModelCatalog = new ModelCatalog(
  Array.from(allowedModels, (modelRef) => ({
    modelRef,
    provider: 'development',
    model: 'echo',
    capabilities: ['temperature', 'topP', 'maxOutputTokens', 'jsonMode'],
  })),
);
