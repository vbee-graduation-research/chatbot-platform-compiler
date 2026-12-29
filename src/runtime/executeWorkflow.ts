import type { ModelCatalog } from '../gateway/modelCatalog.js';
import { compileWorkflow } from '../compiler/compileWorkflow.js';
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
  const { run } = await graph.invoke({
    run: { message, ports: {}, variables: {}, trace: [] },
  });

  const last = run.trace.at(-1);
  const result = { run_id: runId, trace: run.trace };
  if (last?.status === 'failed') {
    return { ...result, status: 'failed' as const, output: null, error: last.error };
  }
  if (!run.output) throw new Error('Workflow completed without an output.');
  return { ...result, status: 'succeeded' as const, output: run.output, error: null };
}
