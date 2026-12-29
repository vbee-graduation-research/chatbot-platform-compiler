import type { ExecutionPlan } from '../executionPlan.js';
import type { HandlerRegistration } from '../../runtime/contracts.js';
import { prepareSteps } from '../../runtime/runStep.js';

// Only JSON literals enter the module. In JS object literals __proto__ has special semantics.
function literal(value: unknown): string {
  return JSON.stringify(value, (key, child: unknown) => {
    const normalized = key.replace(/[-_]/g, '').toLowerCase();
    if (
      key === '__proto__' ||
      ['apikey', 'authorization', 'accesstoken', 'credential', 'credentials', 'secret'].includes(
        normalized,
      )
    ) {
      throw new Error('Unsafe field in workflow data.');
    }
    if (typeof child === 'number' && !Number.isFinite(child)) {
      throw new Error('Workflow numbers must be finite.');
    }
    return child;
  })
    .replaceAll('\u2028', '\\u2028')
    .replaceAll('\u2029', '\\u2029');
}

// The caller supplies validated IR and trusted handlers. Never serialize the registrations.
export function emitTypeScript(plan: ExecutionPlan, handlers: readonly HandlerRegistration[]) {
  if (plan.sourceSchemaVersion !== 1 || !plan.steps.length)
    throw new Error('Expected a non-empty v1 plan.');
  const lines = [
    "import { compileWorkflow, invokeWorkflowGraph } from '../src/runtime/workflowGraph.js';",
    "import type { HandlerRegistration } from '../src/runtime/contracts.js';",
    '',
    'export function createWorkflow(handlers: readonly HandlerRegistration[]) {',
    '  const graph = compileWorkflow({',
    '    sourceSchemaVersion: 1,',
    '    steps: [',
  ];
  const seen = new Set<string>();
  const nodes = plan.steps.map(
    ({ executionId, sourceId, sourcePath, type, version, config, bindings }) => {
      if (!/^node_[0-9]+$/.test(executionId) || seen.has(executionId))
        throw new Error('Invalid execution ID.');
      for (const binding of Object.values(bindings)) {
        if (binding.kind === 'node' && !seen.has(binding.executionId)) {
          throw new Error('Expected a binding to an earlier step.');
        }
      }
      seen.add(executionId);
      const step = { executionId, sourceId, sourcePath, type, version, config, bindings };
      lines.push('      ' + literal(step) + ',');
      return { executionId, sourceId, sourcePath, line: lines.length };
    },
  );
  lines.push(
    '    ],',
    '    sourceEdges: ' + literal(plan.sourceEdges) + ',',
    '  }, handlers);',
    '  return (runId: string, message: string) => invokeWorkflowGraph(graph, runId, message);',
    '}',
    '',
  );

  // Check exact versions and execution settings without invoking a node or model.
  prepareSteps(plan, handlers);
  return {
    source: lines.join('\n'),
    sourceMap: { nodes, edges: structuredClone(plan.sourceEdges) },
  };
}
