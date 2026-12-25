import type { WorkflowGraph } from '../schemas/workflowSchema.js';
import type { ValidationIssue } from './validationResult.js';

// Call after structural and node validation succeed.
export function validateEdges(graph: WorkflowGraph): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const nodeIds = new Set(graph.nodes.map((node) => node.id));
  const edgeIds = new Set<string>();
  const connections = new Set<string>();

  graph.edges.forEach((edge, index) => {
    const path = '/edges/' + index;
    if (edgeIds.has(edge.id)) {
      issues.push({
        code: 'DUPLICATE_EDGE_ID',
        edge_id: edge.id,
        path: path + '/id',
        message: 'Edge ID must be unique.',
      });
    }
    edgeIds.add(edge.id);

    for (const endpoint of ['from', 'to'] as const) {
      if (!nodeIds.has(edge[endpoint])) {
        issues.push({
          code: 'UNKNOWN_EDGE_NODE',
          edge_id: edge.id,
          path: path + '/' + endpoint,
          message: 'Edge endpoint must reference an existing node.',
        });
      }
    }

    if (edge.from === edge.to) {
      issues.push({
        code: 'SELF_LOOP',
        edge_id: edge.id,
        path,
        message: 'An edge cannot connect a node to itself.',
      });
    }

    // Encode the pair without delimiter collisions in arbitrary node IDs.
    const connection = JSON.stringify([edge.from, edge.to]);
    if (connections.has(connection)) {
      issues.push({
        code: 'DUPLICATE_EDGE',
        edge_id: edge.id,
        path,
        message: 'Only one edge is allowed for a directed node pair.',
      });
    }
    connections.add(connection);
  });
  return issues;
}
