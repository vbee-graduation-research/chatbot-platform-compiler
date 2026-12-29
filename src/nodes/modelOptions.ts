import contract from '../contracts/llm-node.json' with { type: 'json' };
import type { ExecutionStep } from '../compiler/executionPlan.js';

const defaults = contract.configSchema.properties.advanced.default;

export function effectiveModelOptions(config: ExecutionStep['config']) {
  // Ajv has validated each supplied control. Merge by control, preserving explicit false and zero.
  const { temperature, topP, maxOutputTokens, responseFormat } = {
    ...defaults,
    ...(config.advanced as Partial<typeof defaults>),
  };
  return {
    ...(temperature.enabled && { temperature: temperature.value }),
    ...(topP.enabled && { topP: topP.value }),
    ...(maxOutputTokens.enabled && { maxOutputTokens: maxOutputTokens.value }),
    ...(responseFormat.enabled && { responseFormat: responseFormat.format }),
  };
}
