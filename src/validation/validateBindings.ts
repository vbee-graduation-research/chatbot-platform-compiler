import type { WorkflowGraph } from '../schemas/workflowSchema.js';
import { nodeContracts } from './nodeContracts.js';
import type { ValidationIssue } from './validationResult.js';

// Check declared ports and references only; data types and nested fields remain pending.
export function validateBindings(graph: WorkflowGraph): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  graph.nodes.forEach((node, index) => {
    const contract = nodeContracts.get(node.type + ':' + node.version)!;
    const base = '/nodes/' + index + '/inputBindings';
    const report = (code: ValidationIssue['code'], path: string, message: string) => {
      issues.push({ code, nodeId: node.id, path, message });
    };
    for (const port of contract.inputs) {
      if (port.required && !Object.hasOwn(node.inputBindings, port.name)) {
        report(
          'MISSING_REQUIRED_INPUT',
          base + '/' + port.name,
          'Required input binding is missing.',
        );
      }
    }
    for (const [input, binding] of Object.entries(node.inputBindings)) {
      const path = base + '/' + input.replace(/~/g, '~0').replace(/\//g, '~1');
      if (!contract.inputs.some((port) => port.name === input)) {
        report('UNKNOWN_INPUT_PORT', path, 'Binding must target a declared input port.');
      }
      if (binding.kind === 'literal') continue;
      const source = nodes.get(binding.nodeId);
      if (!source) {
        report('UNKNOWN_BINDING_NODE', path + '/nodeId', 'Binding source node does not exist.');
        continue;
      }
      const parts = binding.path.split('.');
      if (
        parts.some(
          (part) =>
            !/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(part) ||
            ['__proto__', 'prototype', 'constructor'].includes(part),
        )
      ) {
        report(
          'INVALID_BINDING_PATH',
          path + '/path',
          'Expected a safe dot-separated property path.',
        );
        continue;
      }
      const sourceContract = nodeContracts.get(source.type + ':' + source.version)!;
      if (!sourceContract.outputs.some((port) => port.name === parts[0])) {
        report(
          'UNKNOWN_OUTPUT_PORT',
          path + '/path',
          'Binding source must reference a declared output port.',
        );
      }
    }
  });
  return issues;
}
