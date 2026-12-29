import type { ChatModel } from '../runtime/contracts.js';

// Only the gateway resolves a workflow modelRef to a provider-specific model name.
export type ProviderRequest = Readonly<
  Omit<Parameters<ChatModel>[0], 'modelRef'> & {
    model: string;
  }
>;

export type ProviderResponse = Awaited<ReturnType<ChatModel>>;

export type ProviderCredential =
  { readonly kind: 'apiKey'; readonly apiKey: string } | { readonly kind: 'none' };

export interface ChatProviderAdapter {
  readonly id: string;
  // Credentials belong to this invocation only. Never cache them on the adapter.
  readonly invoke: (
    request: ProviderRequest,
    credential: ProviderCredential,
  ) => Promise<ProviderResponse>;
}
