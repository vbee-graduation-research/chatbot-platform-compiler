import type { ExecutionStep } from '../compiler/executionPlan.js';
import type { RunState } from './contracts.js';

export function resolveBindings(bindings: ExecutionStep['bindings'], ports: RunState['ports']) {
  const inputs: Record<string, string> = {};
  for (const [name, binding] of Object.entries(bindings)) {
    const value =
      binding.kind === 'literal' ? binding.value : ports[binding.executionId]?.[binding.outputPort];
    if (typeof value !== 'string') throw new Error('Expected a single-turn text input.');
    inputs[name] = value;
  }
  return inputs;
}
