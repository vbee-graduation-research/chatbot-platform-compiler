import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import type { HandlerRegistration, RunState } from './contracts.js';
import { prepareSteps } from './runStep.js';
import type { ExecutionPlan } from '../compiler/executionPlan.js';

// Each sequential handler returns a complete snapshot, including the accumulated trace.
const state = Annotation.Root({ run: Annotation<RunState>() });
type GraphNode = [string, (input: typeof state.State) => Promise<typeof state.State>];

export function compileWorkflow(plan: ExecutionPlan, handlers: readonly HandlerRegistration[]) {
  const steps = prepareSteps(plan, handlers);
  if (!steps.length) throw new Error('Cannot compile an empty execution plan.');

  const graph = new StateGraph(state).addNode(
    steps.map<GraphNode>(({ executionId, runStep }) => [
      executionId,
      async ({ run }) => ({ run: await runStep(run) }),
    ]),
  );

  // Source edges are diagnostic metadata. The plan already accounts for bindings and shortcuts.
  graph.addEdge(START, steps[0].executionId);
  steps.forEach(({ executionId }, index) => {
    const next = steps[index + 1];
    if (!next) {
      graph.addEdge(executionId, END);
      return;
    }
    graph.addConditionalEdges(
      executionId,
      ({ run }) => (run.trace.at(-1)?.status === 'failed' ? END : next.executionId),
      [END, next.executionId],
    );
  });
  return graph.compile();
}

export async function invokeWorkflowGraph(
  graph: ReturnType<typeof compileWorkflow>,
  runId: string,
  message: string,
) {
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
