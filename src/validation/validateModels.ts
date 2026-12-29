import type { WorkflowGraph } from '../schemas/workflowSchema.js';
import { unsupportedOptions } from '../gateway/modelCatalog.js';
import { effectiveModelOptions } from '../nodes/modelOptions.js';
import { defaultModelCatalog } from './allowedModels.js';
import type { ValidationIssue } from './validationResult.js';

// Validation is local and never contacts a provider or credential store.
export function validateModels(
  graph: WorkflowGraph,
  catalog = defaultModelCatalog,
): ValidationIssue[] {
  return graph.nodes.flatMap<ValidationIssue>((node, index) => {
    if (node.type !== 'ai.llm') return [];
    const entry = catalog.get(String(node.config.modelRef));
    const path = '/nodes/' + index + '/config/';
    if (!entry) {
      return [
        {
          code: 'UNKNOWN_MODEL',
          node_id: node.id,
          path: path + 'modelRef',
          message: 'Model is not in the list of allowed models.',
        },
      ];
    }
    return unsupportedOptions(entry, effectiveModelOptions(node.config)).map((option) => ({
      code: 'UNSUPPORTED_MODEL_OPTION' as const,
      node_id: node.id,
      path: path + 'advanced/' + option,
      message: 'The selected model does not support ' + option + '.',
    }));
  });
}
