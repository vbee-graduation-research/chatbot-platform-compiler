import type { WorkflowGraph } from '../schemas/workflowSchema.js';
import { singleTurnTypes } from './singleTurnPolicy.js';
import type { ValidationIssue } from './validationResult.js';

// Call after the structural schema validates node types and versions.
export function validateNodes(graph: WorkflowGraph): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const ids = new Set<string>();
  const counts = new Map<WorkflowGraph['nodes'][number]['type'], number>();

  graph.nodes.forEach((node, index) => {
    if (ids.has(node.id)) {
      issues.push({
        code: 'DUPLICATE_NODE_ID',
        node_id: node.id,
        path: '/nodes/' + index + '/id',
        message: 'Node ID must be unique.',
      });
    }
    ids.add(node.id);

    const count = (counts.get(node.type) ?? 0) + 1;
    counts.set(node.type, count);
    if (count > 1) {
      issues.push({
        code: 'INVALID_NODE_COUNT',
        node_id: node.id,
        path: '/nodes/' + index + '/type',
        message: 'Expected exactly one node of type ' + node.type + '.',
      });
    }
  });

  for (const type of singleTurnTypes) {
    if (!counts.has(type)) {
      issues.push({
        code: 'INVALID_NODE_COUNT',
        path: '/nodes',
        message: 'Missing required node of type ' + type + '.',
      });
    }
  }
  return issues;
}
