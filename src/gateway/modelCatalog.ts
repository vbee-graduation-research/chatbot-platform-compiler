import type { ChatModel } from '../runtime/contracts.js';

export interface ModelEntry {
  readonly modelRef: string;
  readonly provider: string;
  readonly model: string;
  readonly capabilities: readonly ('temperature' | 'topP' | 'maxOutputTokens' | 'jsonMode')[];
}

// One immutable snapshot per application or workspace. No credentials or provider clients.
export class ModelCatalog {
  readonly #entries = new Map<string, ModelEntry>();

  constructor(entries: readonly ModelEntry[]) {
    for (const { modelRef, provider, model, capabilities } of entries) {
      if ([modelRef, provider, model].some((value) => !value || value !== value.trim())) {
        throw new Error(
          'Model references, providers and model names must be non-empty and trimmed.',
        );
      }
      if (this.#entries.has(modelRef)) throw new Error('Duplicate model reference: ' + modelRef);
      this.#entries.set(
        modelRef,
        Object.freeze({
          modelRef,
          provider,
          model,
          capabilities: Object.freeze([...capabilities]),
        }),
      );
    }
  }

  get(modelRef: string): ModelEntry | undefined {
    return this.#entries.get(modelRef);
  }
}

type Options = Omit<Parameters<ChatModel>[0], 'modelRef' | 'system' | 'prompt'>;

export function unsupportedOptions(entry: ModelEntry, options: Options) {
  const unsupported: (keyof Options)[] = [];
  for (const key of ['temperature', 'topP', 'maxOutputTokens'] as const) {
    if (options[key] !== undefined && !entry.capabilities.includes(key)) unsupported.push(key);
  }
  if (options.responseFormat === 'json' && !entry.capabilities.includes('jsonMode')) {
    unsupported.push('responseFormat');
  }
  return unsupported;
}
