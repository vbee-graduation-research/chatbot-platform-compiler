import { replaceVariables } from '../template.js';
import type { WorkflowGraph } from '../schemas/workflowSchema.js';
import type { ValidationIssue } from './validationResult.js';

type NodeType = WorkflowGraph['nodes'][number]['type'];

// Start provides input.message and the LLM writes llm.answer. These names are separate
// from output ports, so the LLM port "text" is not available as {{llm.text}}.
// {{input}} is the prompt alias declared by the LLM contract.
const templates: Partial<Record<NodeType, { field: string; variables: string[] }>> = {
  'ai.llm': { field: 'promptTemplate', variables: ['input.message', 'input'] },
  chat_output: { field: 'responseMapping', variables: ['input.message', 'llm.answer'] },
};

export function validateVariables(graph: WorkflowGraph): ValidationIssue[] {
  return graph.nodes.flatMap((node, index) => {
    const template = templates[node.type];
    if (!template) return [];
    const text = String(node.config[template.field]);
    const location = {
      node_id: node.id,
      path: '/nodes/' + index + '/config/' + template.field,
    };
    const names = new Set<string>();
    const remainder = replaceVariables(text, (name) => {
      names.add(name);
      return ' ';
    });
    const available = template.variables.map(toPlaceholder).join(', ');
    const issues: ValidationIssue[] = [...names]
      .filter((name) => !template.variables.includes(name))
      .map((name) => ({
        ...location,
        code: 'UNKNOWN_VARIABLE',
        message: 'Unknown variable ' + toPlaceholder(name) + '. Available: ' + available + '.',
      }));
    if (!remainder.includes('{{')) return issues;
    return [
      ...issues,
      {
        ...location,
        code: 'INVALID_TEMPLATE' as const,
        message: 'Template has an incomplete variable. Use the form {{name}}.',
      },
    ];
  });
}

function toPlaceholder(name: string): string {
  return '{{' + name + '}}';
}
