import { Ajv, type ErrorObject } from 'ajv';
import chatInput from '../contracts/chat_input.json' with { type: 'json' };
import llm from '../contracts/llm-node.json' with { type: 'json' };
import chatOutput from '../contracts/chat_output.json' with { type: 'json' };
import type { WorkflowGraph } from '../schemas/workflowSchema.js';

// Read original JSON Schema without adding defaults, coercing or removing config fields.
const ajv = new Ajv({ allErrors: true, strict: false });
const validators = new Map(
  [chatInput, llm, chatOutput].map((contract) => [
    contract.type + ':' + contract.version,
    ajv.compile(contract.configSchema),
  ]),
);

export interface ConfigIssue {
  code: 'INVALID_NODE_CONFIG';
  nodeId: string;
  // JSON Pointer relative to the graph, not the HTTP request envelope.
  path: string;
  message: string;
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
      nodeId: node.id,
      path: '/nodes/' + index + '/config' + configPath(error),
      message: error.message ?? 'Invalid node configuration.',
    }));
  });
}
