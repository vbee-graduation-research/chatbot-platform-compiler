import type { ModelCatalog } from '../gateway/modelCatalog.js';
import { compileWorkflow, invokeWorkflowGraph } from './workflowGraph.js';
import type { ExecutionPlan } from '../compiler/executionPlan.js';
import type { HandlerRegistration } from './contracts.js';

interface PreparedRun {
  runId: string;
  message: string;
  plan: ExecutionPlan;
}

export type WorkflowExecutor = (
  request: PreparedRun,
  catalog: ModelCatalog,
) => ReturnType<typeof executeWorkflow>;

export async function executeWorkflow(
  { runId, message, plan }: PreparedRun,
  handlers: readonly HandlerRegistration[],
) {
  const graph = compileWorkflow(plan, handlers);
  return invokeWorkflowGraph(graph, runId, message);
}
