import { z } from 'zod';
import { validateWorkflowGraph } from '../validation/validateWorkflowGraph.js';
import type { ValidationResult } from '../validation/validationResult.js';

const validationRequestSchema = z.strictObject({ graph: z.json() });

export function validateWorkflow(input: unknown): ValidationResult {
  const request = validationRequestSchema.safeParse(input);
  if (!request.success) {
    return {
      valid: false,
      errors: [
        {
          code: 'INVALID_VALIDATION_REQUEST',
          path: '',
          message: 'Expected a JSON object containing only a graph field with a JSON value.',
        },
      ],
    };
  }

  return validateWorkflowGraph(request.data.graph);
}

const executeRequestSchema = z.strictObject({
  run_id: z.string().uuid(),
  config: z.strictObject({ title: z.string(), graph: z.json() }),
  message: z.string().refine((message) => /\S/u.test(message), 'Must contain non-whitespace text.'),
});

export function validateExecuteRequest(input: unknown) {
  const request = executeRequestSchema.safeParse(input);
  if (request.success) return { valid: true, errors: [] };

  return {
    valid: false,
    errors: request.error.issues.map((issue) => ({
      code: 'INVALID_EXECUTE_REQUEST',
      message: issue.message,
      path: issue.path
        .map((segment) => '/' + String(segment).replaceAll('~', '~0').replaceAll('/', '~1'))
        .join(''),
    })),
  };
}
