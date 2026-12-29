import type { Usage } from './contracts.js';

// Only token counts can cross the adapter boundary. Drop SDK metadata.
export function publicUsage(usage?: Usage | null): Usage | null {
  if (!usage) return null;
  const { inputTokens, outputTokens, totalTokens } = usage;
  if (![inputTokens, outputTokens, totalTokens].every((n) => Number.isSafeInteger(n) && n >= 0)) {
    return null;
  }
  return { inputTokens, outputTokens, totalTokens };
}
