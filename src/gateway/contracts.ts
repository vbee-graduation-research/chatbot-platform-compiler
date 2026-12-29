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

// Supplied by a trusted server boundary. The public request does not establish identity.
export interface VerifiedRunContext {
  readonly tenantId: string;
  readonly userId: string;
  readonly internalRunId: string;
}

export interface ChatAccess extends VerifiedRunContext {
  readonly capability: 'chat';
  readonly modelRef: string;
  readonly provider: string;
  readonly model: string;
}

export type AuthorizedBinding = ChatAccess &
  ({ readonly kind: 'apiKey'; readonly credentialRef: string } | { readonly kind: 'none' });

export type PolicyPort = (access: ChatAccess) => Promise<AuthorizedBinding | null>;

export interface CredentialScope {
  readonly tenantId: string;
  readonly provider: string;
  readonly credentialRef: string;
}

export type CredentialPort = (
  scope: CredentialScope,
) => Promise<(CredentialScope & { readonly apiKey: string }) | null>;
