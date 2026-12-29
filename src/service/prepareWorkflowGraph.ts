import { buildExecutionPlan } from '../compiler/executionPlan.js';
import type { WorkflowGraph } from '../schemas/workflowSchema.js';
import { singleTurnStage, singleTurnTypes } from '../validation/singleTurnPolicy.js';

type PreparationIssue = {
  code:
    'INVALID_EXECUTION_ORDER' | 'DISCONNECTED_EXECUTION_GRAPH' | 'UNSUPPORTED_EXECUTION_BINDING';
  path: string;
  message: string;
  node_id?: string;
  edge_id?: string;
};

// C03 guarantees unique IDs and exactly one of each node type before preparation.
export function prepareWorkflowGraph(graph: WorkflowGraph) {
  const stages = new Map(graph.nodes.map((node) => [node.id, singleTurnStage(node.type)]));
  const linkedStages = new Set<number>();
  const errors: PreparationIssue[] = [];

  const addDependency = (from: string, to: string) => {
    const source = stages.get(from)!.order;
    const target = stages.get(to)!.order;
    if (source >= target) return false;
    if (target === source + 1) linkedStages.add(source);
    return true;
  };

  graph.edges.forEach((edge, index) => {
    if (addDependency(edge.from, edge.to)) return;
    errors.push({
      code: 'INVALID_EXECUTION_ORDER',
      path: `/edges/${index}`,
      edge_id: edge.id,
      message: 'Edges must go from chat input to model to chat output in execution order.',
    });
  });

  graph.nodes.forEach((node, index) => {
    for (const [input, binding] of Object.entries(node.inputBindings)) {
      const path = `/nodes/${index}/inputBindings/${input.replaceAll('~', '~0').replaceAll('/', '~1')}`;
      if (!stages.get(node.id)!.inputs.includes(input)) {
        errors.push({
          code: 'UNSUPPORTED_EXECUTION_BINDING',
          path,
          node_id: node.id,
          message: 'This input port is unavailable for a single chat turn.',
        });
      } else if (binding.kind === 'node') {
        if (stages.get(binding.nodeId)!.output !== binding.path) {
          errors.push({
            code: 'UNSUPPORTED_EXECUTION_BINDING',
            path: path + '/path',
            node_id: node.id,
            message: 'Only chat input message and model text are available from node bindings.',
          });
        } else if (!addDependency(binding.nodeId, node.id)) {
          errors.push({
            code: 'INVALID_EXECUTION_ORDER',
            path: path + '/nodeId',
            node_id: node.id,
            message: 'A node binding must reference an earlier stage.',
          });
        }
      }
    }
  });

  if (errors.length) return { valid: false as const, errors };
  if (linkedStages.size !== singleTurnTypes.length - 1) {
    return {
      valid: false as const,
      errors: [
        {
          code: 'DISCONNECTED_EXECUTION_GRAPH' as const,
          path: '/nodes',
          message:
            'Connect chat input to model and model to chat output through edges or node bindings.',
        },
      ],
    };
  }

  const steps = [...graph.nodes].sort(
    (left, right) => stages.get(left.id)!.order - stages.get(right.id)!.order,
  );
  return { valid: true as const, steps, plan: buildExecutionPlan(graph, steps) };
}
