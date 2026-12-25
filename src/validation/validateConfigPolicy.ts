import type { WorkflowGraph } from '../schemas/workflowSchema.js';
import type { ValidationIssue } from './validationResult.js';

export function validateConfigPolicy(graph: WorkflowGraph): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  graph.nodes.forEach((node, index) => {
    const pending: Array<{ value: unknown; path: string }> = [
      { value: node.config, path: '/nodes/' + index + '/config' },
    ];
    while (pending.length > 0) {
      const { value, path } = pending.pop()!;
      if (value === null || typeof value !== 'object') continue;
      for (const [key, child] of Object.entries(value)) {
        const childPath = path + '/' + key.replace(/~/g, '~0').replace(/\//g, '~1');
        if (key === 'api_key') {
          issues.push({
            code: 'FORBIDDEN_CONFIG_KEY',
            node_id: node.id,
            path: childPath,
            message: 'api_key must not be stored in node config.',
          });
          // Never include or traverse the forbidden value in diagnostics.
          continue;
        }
        if (child !== null && typeof child === 'object') {
          pending.push({ value: child, path: childPath });
        }
      }
    }
  });
  return issues;
}
