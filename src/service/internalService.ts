import { z } from 'zod';
import { validateWorkflowGraph } from '../validation/validateWorkflowGraph.js';

const validationRequestSchema = z.strictObject({ graph: z.json() });

export function validateWorkflow(input: unknown) {
  const request = validationRequestSchema.safeParse(input);
  if (!request.success) {
    return {
      status: 'invalid' as const,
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

  const result = validateWorkflowGraph(request.data.graph);
  // null means validation is unfinished, not that the graph is valid or invalid.
  return { ...result, valid: result.status === 'invalid' ? false : null };
}

// TODO(C04): Validate the request and graph before implementing workflow execution.
export function executeWorkflow(_input: unknown) {
  return { error: 'EXECUTION_NOT_IMPLEMENTED' };
}
