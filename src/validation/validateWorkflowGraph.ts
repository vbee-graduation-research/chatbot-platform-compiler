import { workflowSchema, type WorkflowGraph } from '../schemas/workflowSchema.js';
import { validateNodeConfigs } from './validateNodeConfigs.js';
import { validateNodes } from './validateNodes.js';
import { validateEdges } from './validateEdges.js';
import { validateBindings } from './validateBindings.js';
import type { ValidationResult } from './validationResult.js';

export function validateWorkflowGraph(input: unknown): ValidationResult {
  const parsed = workflowSchema.safeParse(input);
  if (!parsed.success) {
    return {
      status: 'invalid',
      issues: parsed.error.issues.map((issue) => ({
        code: 'INVALID_WORKFLOW_STRUCTURE',
        path: issue.path
          .map((part) => '/' + String(part).replace(/~/g, '~0').replace(/\//g, '~1'))
          .join(''),
        message: issue.message,
      })),
    };
  }

  const issues = [...validateNodeConfigs(parsed.data), ...validateNodes(parsed.data)];
  if (issues.length > 0) return { status: 'invalid', issues };

  const edgeIssues = validateEdges(parsed.data);
  if (edgeIssues.length > 0) return { status: 'invalid', issues: edgeIssues };

  const bindingIssues = validateBindings(parsed.data);
  if (bindingIssues.length > 0) return { status: 'invalid', issues: bindingIssues };

  return validateRemainingGraph(parsed.data);
}

function validateRemainingGraph(_graph: WorkflowGraph): ValidationResult {
  // TODO(C02-BINDINGS): Resolve nested fields, unspecified array items and undefined named types; ordering rules are deferred.
  // TODO(C02-POLICY): Reject embedded api_key values without changing node contracts.
  // TODO(C02-TIMEOUT): Check the timeout after its request location is established.
  return { status: 'incomplete', pending: ['bindings', 'policy', 'timeout'] };
}
