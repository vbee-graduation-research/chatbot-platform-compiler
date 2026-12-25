import type { WorkflowGraph } from '../schemas/workflowSchema.js';
import { nodeContracts } from './nodeContracts.js';
import { matchesLiteralType } from './matchesLiteralType.js';
import { isTypeAssignable } from './isTypeAssignable.js';
import type { ValidationIssue } from './validationResult.js';

// Accept only bindings whose declared paths and types can be verified from the contracts.
export function validateBindings(graph: WorkflowGraph): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  graph.nodes.forEach((node, index) => {
    const contract = nodeContracts.get(node.type + ':' + node.version)!;
    const base = '/nodes/' + index + '/inputBindings';
    const report = (code: ValidationIssue['code'], path: string, message: string) => {
      issues.push({ code, node_id: node.id, path, message });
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
      const port = contract.inputs.find((port) => port.name === input);
      if (!port) {
        report('UNKNOWN_INPUT_PORT', path, 'Binding must target a declared input port.');
        continue;
      }
      if (binding.kind === 'literal') {
        const matches = matchesLiteralType(binding.value, port.type);
        if (matches === undefined) {
          report(
            'UNSUPPORTED_BINDING_TYPE',
            path + '/value',
            'Cannot verify literal against input type ' + port.type + ' without its schema.',
          );
        } else if (!matches) {
          report(
            'INVALID_LITERAL_TYPE',
            path + '/value',
            'Literal must match input type ' + port.type + '.',
          );
        }
        continue;
      }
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
      const output = sourceContract.outputs.find((port) => port.name === parts[0]);
      if (!output) {
        report(
          'UNKNOWN_OUTPUT_PORT',
          path + '/path',
          'Binding source must reference a declared output port.',
        );
        continue;
      }
      if (parts.length > 1) {
        report(
          'UNSUPPORTED_BINDING_PATH',
          path + '/path',
          'Nested output fields require a field schema that this contract does not provide.',
        );
        continue;
      }
      const assignable = isTypeAssignable(output.type, port.type);
      if (assignable === undefined) {
        report(
          'UNSUPPORTED_BINDING_TYPE',
          path + '/path',
          'Cannot verify output type ' + output.type + ' against input type ' + port.type + '.',
        );
      } else if (!assignable) {
        report(
          'BINDING_TYPE_MISMATCH',
          path + '/path',
          'Output type ' + output.type + ' is incompatible with input type ' + port.type + '.',
        );
      }
    }
  });
  return issues;
}
