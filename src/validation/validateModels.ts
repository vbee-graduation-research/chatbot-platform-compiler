import type { WorkflowGraph } from '../schemas/workflowSchema.js';
import { allowedModels } from './allowedModels.js';
import type { ValidationIssue } from './validationResult.js';

// Checks the configured ID only; it never contacts a model provider.
export function validateModels(graph: WorkflowGraph): ValidationIssue[] {
  return graph.nodes.flatMap((node, index) => {
    if (node.type !== 'ai.llm' || allowedModels.has(String(node.config.modelRef))) return [];
    return [
      {
        code: 'UNKNOWN_MODEL' as const,
        node_id: node.id,
        path: '/nodes/' + index + '/config/modelRef',
        message: 'Model is not in the list of allowed models.',
      },
    ];
  });
}
