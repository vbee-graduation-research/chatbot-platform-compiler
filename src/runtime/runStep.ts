import type { ExecutionPlan, ExecutionStep } from '../compiler/executionPlan.js';
import {
  MessageTooLong,
  type HandlerRegistration,
  type NodeHandler,
  type RunState,
} from './contracts.js';
import { resolveBindings } from './resolveBindings.js';

// Prepare the entire plan before a model call can occur. Only closures hold dependencies.
export function prepareSteps(plan: ExecutionPlan, registrations: readonly HandlerRegistration[]) {
  const handlers = new Map<string, HandlerRegistration>();
  for (const registration of registrations) {
    const key = registration.type + ':' + registration.version;
    if (handlers.has(key)) throw new Error('Duplicate handler for ' + key);
    handlers.set(key, registration);
  }

  return plan.steps.map((step) => {
    const key = step.type + ':' + step.version;
    const registration = handlers.get(key);
    if (!registration) throw new Error('Missing handler for ' + key);
    const handle = registration.prepare(step.config, step);
    return {
      executionId: step.executionId,
      runStep: (state: RunState) => runStep(step, handle, state),
    };
  });
}

async function runStep(
  step: ExecutionStep,
  handle: NodeHandler,
  state: RunState,
): Promise<RunState> {
  if (state.trace.at(-1)?.status === 'failed') return state;
  const start = performance.now();
  const trace = () => ({
    node_id: step.sourceId,
    type: step.type,
    duration_ms: performance.now() - start,
  });
  let result;
  try {
    const inputs = resolveBindings(step.bindings, state.ports);
    result = await handle({ message: state.message, inputs, variables: state.variables });
  } catch (cause) {
    // Never return SDK error messages or request bodies.
    const error =
      cause instanceof MessageTooLong
        ? 'MESSAGE_TOO_LONG'
        : cause instanceof Error && cause.name === 'TimeoutError'
          ? 'MODEL_TIMEOUT'
          : 'STEP_FAILED';
    return {
      ...state,
      trace: [...state.trace, { ...trace(), status: 'failed', error, usage: null }],
    };
  }
  return {
    ...state,
    ports: { ...state.ports, [step.executionId]: result.ports ?? {} },
    variables: { ...state.variables, ...result.variables },
    output: result.output ?? state.output,
    trace: [
      ...state.trace,
      { ...trace(), status: 'succeeded', error: null, usage: result.usage ?? null },
    ],
  };
}
