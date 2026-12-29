import type { ModelCatalog } from '../gateway/modelCatalog.js';
import { z } from 'zod';
import { checkWorkflowGraph, validateWorkflowGraph } from '../validation/validateWorkflowGraph.js';
import type { ValidationResult } from '../validation/validationResult.js';
import { prepareWorkflowGraph } from './prepareWorkflowGraph.js';

const validationRequestSchema = z.strictObject({ graph: z.json() });

export function validateWorkflow(input: unknown, catalog?: ModelCatalog): ValidationResult {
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

  return validateWorkflowGraph(request.data.graph, catalog);
}

const executeRequestSchema = z.strictObject({
  run_id: z.string().uuid(),
  config: z.strictObject({ title: z.string(), graph: z.json() }),
  message: z.string().refine((message) => /\S/u.test(message), 'Must contain non-whitespace text.'),
});

export function prepareExecuteRequest(input: unknown, catalog?: ModelCatalog) {
  const request = executeRequestSchema.safeParse(input);
  if (!request.success) {
    return {
      valid: false as const,
      error: 'INVALID_EXECUTE_REQUEST',
      errors: request.error.issues.map((issue) => ({
        code: 'INVALID_EXECUTE_REQUEST',
        message: issue.message,
        path: issue.path
          .map((segment) => '/' + String(segment).replaceAll('~', '~0').replaceAll('/', '~1'))
          .join(''),
      })),
    };
  }

  const graph = checkWorkflowGraph(request.data.config.graph, catalog);
  if (!graph.valid) return { ...graph, error: 'INVALID_WORKFLOW' };
  const preparation = prepareWorkflowGraph(graph.graph);
  if (!preparation.valid) return { ...preparation, error: 'INVALID_WORKFLOW' };
  return {
    ...preparation,
    runId: request.data.run_id,
    message: request.data.message,
  };
}
