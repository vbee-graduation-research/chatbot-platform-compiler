import { workflowSchema } from '../schemas/workflowSchema.js';
import { validateNodeConfigs } from './validateNodeConfigs.js';
import { validateNodes } from './validateNodes.js';
import { validateEdges } from './validateEdges.js';
import { validateBindings } from './validateBindings.js';
import { validateModels } from './validateModels.js';
import { validateVariables } from './validateVariables.js';
import { validateConfigPolicy } from './validateConfigPolicy.js';
import { invalidResult, type ValidationResult } from './validationResult.js';

export function validateWorkflowGraph(input: unknown): ValidationResult {
  const parsed = workflowSchema.safeParse(input);
  if (!parsed.success) {
    return invalidResult(
      parsed.error.issues.map((issue) => ({
        code: 'INVALID_WORKFLOW_STRUCTURE',
        path: issue.path
          .map((part) => '/' + String(part).replace(/~/g, '~0').replace(/\//g, '~1'))
          .join(''),
        message: issue.message,
      })),
    );
  }

  const policyIssues = validateConfigPolicy(parsed.data);
  if (policyIssues.length > 0) return invalidResult(policyIssues);

  const issues = [...validateNodeConfigs(parsed.data), ...validateNodes(parsed.data)];
  if (issues.length > 0) return invalidResult(issues);

  const edgeIssues = validateEdges(parsed.data);
  if (edgeIssues.length > 0) return invalidResult(edgeIssues);

  // Report every content error at once so the user can fix them in one pass.
  const contentIssues = [
    ...validateBindings(parsed.data),
    ...validateModels(parsed.data),
    ...validateVariables(parsed.data),
  ];
  if (contentIssues.length > 0) return invalidResult(contentIssues);

  return { valid: true, errors: [] };
}
