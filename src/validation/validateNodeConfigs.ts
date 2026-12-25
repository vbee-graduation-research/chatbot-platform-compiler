import { Ajv, type ErrorObject } from 'ajv';
import { nodeContracts } from './nodeContracts.js';
import type { WorkflowGraph } from '../schemas/workflowSchema.js';
import type { ValidationIssue } from './validationResult.js';

// Read original JSON Schema without adding defaults, coercing or removing config fields.
const ajv = new Ajv({ allErrors: true, strict: false });
const validators = new Map(
  Array.from(nodeContracts, ([key, contract]) => [key, ajv.compile(contract.configSchema)]),
);

export interface ConfigIssue extends ValidationIssue {
  code: 'INVALID_NODE_CONFIG';
  node_id: string;
}

function configPath(error: ErrorObject): string {
  const property =
    error.keyword === 'required'
      ? error.params.missingProperty
      : error.keyword === 'additionalProperties'
        ? error.params.additionalProperty
        : undefined;
  const suffix =
    typeof property === 'string' ? '/' + property.replace(/~/g, '~0').replace(/\//g, '~1') : '';
  return error.instancePath + suffix;
}

// Call after workflowSchema succeeds. This checks config, not graph topology or policy.
export function validateNodeConfigs(graph: WorkflowGraph): ConfigIssue[] {
  return graph.nodes.flatMap((node, index) => {
    const validate = validators.get(node.type + ':' + node.version);
    if (!validate) throw new Error('Missing node contract for ' + node.type + ':' + node.version);
    if (validate(node.config)) return [];
    return (validate.errors ?? []).map((error) => ({
      code: 'INVALID_NODE_CONFIG' as const,
      node_id: node.id,
      path: '/nodes/' + index + '/config' + configPath(error),
      message: error.message ?? 'Invalid node configuration.',
    }));
  });
}
