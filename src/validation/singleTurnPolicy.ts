import type { WorkflowGraph } from '../schemas/workflowSchema.js';

type NodeType = WorkflowGraph['nodes'][number]['type'];
type Stage = {
  readonly type: NodeType;
  readonly inputs: readonly string[];
  readonly output?: string;
};

// Each entry is required exactly once, in execution order. Only these ports are
// available for a single turn, even when the catalog declares additional ports.
const stages: readonly Stage[] = [
  { type: 'chat_input', inputs: [], output: 'message' },
  { type: 'ai.llm', inputs: ['prompt', 'context'], output: 'text' },
  { type: 'chat_output', inputs: ['response'] },
];

const byType = new Map(
  stages.map(({ type, inputs, output }, order) => [
    type,
    Object.freeze({ inputs: Object.freeze(inputs), output, order }),
  ]),
);
export const singleTurnTypes = Object.freeze(stages.map((stage) => stage.type));

export function singleTurnStage(type: NodeType) {
  const stage = byType.get(type);
  if (!stage) throw new Error('Missing single-turn stage for ' + type);
  return stage;
}
