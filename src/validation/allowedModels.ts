// Model IDs a workflow may use. "default" is the contract's workspace default model.
// Keep in sync with the enabled models in the UI catalog and the API GET /models (A04).
export const allowedModels: ReadonlySet<string> = new Set([
  'default',
  'gpt-4.1',
  'gpt-4o',
  'gpt-4o-mini',
]);
