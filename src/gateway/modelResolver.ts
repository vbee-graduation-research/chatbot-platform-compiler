import type { ChatModel } from '../runtime/contracts.js';
import { type ModelCatalog, unsupportedOptions } from './modelCatalog.js';
import type { ProviderRegistry } from './providerRegistry.js';

// Resolve routing only. Authorization and per-call credentials belong to the caller.
export function resolveModel(
  catalog: ModelCatalog,
  providers: ProviderRegistry,
  { modelRef, ...options }: Parameters<ChatModel>[0],
) {
  const entry = catalog.get(modelRef);
  if (!entry) throw new Error('Unknown model reference.');
  if (unsupportedOptions(entry, options).length) throw new Error('Unsupported model option.');
  return {
    adapter: providers.require(entry.provider),
    request: { ...options, model: entry.model },
  };
}
