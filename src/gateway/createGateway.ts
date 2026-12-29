import { publicUsage } from '../runtime/publicUsage.js';
import type { ChatModel } from '../runtime/contracts.js';
import type {
  ChatAccess,
  CredentialPort,
  PolicyPort,
  ProviderCredential,
  VerifiedRunContext,
} from './contracts.js';
import type { ModelCatalog } from './modelCatalog.js';
import { resolveModel } from './modelResolver.js';
import type { ProviderRegistry } from './providerRegistry.js';

interface GatewayDependencies {
  catalog: ModelCatalog;
  providers: ProviderRegistry;
  authorize: PolicyPort;
  readCurrent: CredentialPort;
}

async function authorizeCall(
  access: ChatAccess,
  { authorize, readCurrent }: GatewayDependencies,
): Promise<ProviderCredential> {
  const grant = await authorize(access);
  if (
    !grant ||
    grant.tenantId !== access.tenantId ||
    grant.userId !== access.userId ||
    grant.internalRunId !== access.internalRunId ||
    grant.capability !== access.capability ||
    grant.modelRef !== access.modelRef ||
    grant.provider !== access.provider ||
    grant.model !== access.model
  ) {
    throw new Error('Chat access denied.');
  }
  if (grant.kind === 'none') return { kind: 'none' };
  if (grant.kind !== 'apiKey' || !grant.credentialRef.trim()) throw new Error('Invalid grant.');

  const { tenantId, provider } = access;
  const { credentialRef } = grant;
  const current = await readCurrent({ tenantId, provider, credentialRef });
  if (
    !current ||
    current.tenantId !== tenantId ||
    current.provider !== provider ||
    current.credentialRef !== credentialRef ||
    !current.apiKey.trim()
  ) {
    throw new Error('Credential unavailable.');
  }
  return { kind: 'apiKey', apiKey: current.apiKey };
}

export function createGateway(
  { tenantId, userId, internalRunId }: VerifiedRunContext,
  dependencies: GatewayDependencies,
): ChatModel {
  if (![tenantId, userId, internalRunId].every((id) => typeof id === 'string' && id.trim())) {
    throw new Error('Missing verified run context.');
  }
  const ports = Object.freeze({ ...dependencies });
  return async (input) => {
    const { adapter, request } = resolveModel(ports.catalog, ports.providers, input);
    const access: ChatAccess = Object.freeze({
      tenantId,
      userId,
      internalRunId,
      capability: 'chat',
      modelRef: input.modelRef,
      provider: adapter.id,
      model: request.model,
    });
    try {
      const credential = await authorizeCall(access, ports);
      const { text, usage } = await adapter.invoke(request, Object.freeze(credential));
      if (
        typeof text !== 'string' ||
        (credential.kind === 'apiKey' && text.includes(credential.apiKey))
      ) {
        throw new Error('Invalid provider response.');
      }
      return { text, usage: publicUsage(usage) };
    } catch (cause) {
      // Never propagate raw exceptions from policy, credential storage or the SDK.
      if (cause instanceof Error && cause.name === 'TimeoutError') {
        throw new DOMException('Model call timed out.', 'TimeoutError');
      }
      // eslint-disable-next-line preserve-caught-error -- A raw cause can contain credentials.
      throw new Error('Model call failed.');
    }
  };
}
