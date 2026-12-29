import type { WorkflowGraph } from '../schemas/workflowSchema.js';

type WorkflowNode = WorkflowGraph['nodes'][number];
type Binding = WorkflowNode['inputBindings'][string];

type PlanBinding =
  Extract<Binding, { kind: 'literal' }> | { kind: 'node'; executionId: string; outputPort: string };

export interface ExecutionStep {
  readonly executionId: string;
  readonly sourceId: string;
  readonly sourcePath: string;
  readonly type: string;
  readonly version: number;
  readonly config: Readonly<WorkflowNode['config']>;
  readonly bindings: Readonly<Record<string, PlanBinding>>;
}

export interface ExecutionPlan {
  readonly sourceSchemaVersion: WorkflowGraph['schema_version'];
  readonly steps: readonly ExecutionStep[];
  readonly sourceEdges: readonly { id: string; path: string }[];
}

// Preparation has already combined edges and bindings into one linear schedule.
// Source locations are diagnostic metadata, never extra runtime transitions.
export function buildExecutionPlan(
  graph: WorkflowGraph,
  orderedNodes: readonly WorkflowNode[],
): ExecutionPlan {
  const paths = new Map(graph.nodes.map((node, index) => [node.id, '/nodes/' + index]));
  const executionIds = new Map<string, string>();

  const steps = orderedNodes.map((node, index) => {
    const sourcePath = paths.get(node.id);
    if (!sourcePath) throw new Error('Prepared step must belong to the source graph.');
    const bindings: Record<string, PlanBinding> = {};
    for (const [port, binding] of Object.entries(node.inputBindings)) {
      if (binding.kind === 'literal') {
        bindings[port] = structuredClone(binding);
        continue;
      }
      const source = executionIds.get(binding.nodeId);
      if (!source) throw new Error('Prepared binding must reference an earlier step.');
      bindings[port] = { kind: 'node', executionId: source, outputPort: binding.path };
    }

    const executionId = 'node_' + index;
    executionIds.set(node.id, executionId);
    return {
      executionId,
      sourceId: node.id,
      sourcePath,
      type: node.type,
      version: node.version,
      config: structuredClone(node.config),
      bindings,
    };
  });

  return {
    sourceSchemaVersion: graph.schema_version,
    steps,
    sourceEdges: graph.edges.map((edge, index) => ({ id: edge.id, path: '/edges/' + index })),
  };
}
