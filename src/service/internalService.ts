import { z } from 'zod';
import { validateWorkflowGraph } from '../validation/validateWorkflowGraph.js';
import type { ValidationResult } from '../validation/validationResult.js';

const validationRequestSchema = z.strictObject({ graph: z.json() });

export function validateWorkflow(input: unknown): ValidationResult {
  const request = validationRequestSchema.safeParse(input);
  if (!request.success) {
    return {
      valid: false,
      issues: [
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

// TODO(C04): Validate the request and graph before implementing workflow execution.
export function executeWorkflow(_input: unknown) {
  return { error: 'EXECUTION_NOT_IMPLEMENTED' };
}
