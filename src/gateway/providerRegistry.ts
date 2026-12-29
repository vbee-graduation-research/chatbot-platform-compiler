import type { ChatProviderAdapter } from './contracts.js';

export class ProviderRegistry {
  readonly #providers = new Map<string, ChatProviderAdapter>();

  constructor(adapters: readonly ChatProviderAdapter[]) {
    for (const adapter of adapters) {
      const { id, invoke } = adapter;
      if (!id || id !== id.trim()) {
        throw new Error('Provider ID must be non-empty without surrounding whitespace.');
      }
      if (this.#providers.has(id)) throw new Error('Duplicate chat provider: ' + id);
      // Keep the registered method and its receiver even if the caller replaces the registration.
      this.#providers.set(id, Object.freeze({ id, invoke: invoke.bind(adapter) }));
    }
  }

  require(id: string): ChatProviderAdapter {
    const provider = this.#providers.get(id);
    if (!provider) throw new Error('Unknown chat provider.');
    return provider;
  }
}
