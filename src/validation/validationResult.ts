export interface ValidationIssue {
  code:
    | 'INVALID_VALIDATION_REQUEST'
    | 'INVALID_WORKFLOW_STRUCTURE'
    | 'INVALID_NODE_CONFIG'
    | 'DUPLICATE_NODE_ID'
    | 'INVALID_NODE_COUNT'
    | 'DUPLICATE_EDGE_ID'
    | 'UNKNOWN_EDGE_NODE'
    | 'SELF_LOOP'
    | 'DUPLICATE_EDGE'
    | 'MISSING_REQUIRED_INPUT'
    | 'UNKNOWN_INPUT_PORT'
    | 'UNKNOWN_BINDING_NODE'
    | 'INVALID_BINDING_PATH'
    | 'UNKNOWN_OUTPUT_PORT'
    | 'INVALID_LITERAL_TYPE'
    | 'BINDING_TYPE_MISMATCH'
    | 'UNSUPPORTED_BINDING_PATH'
    | 'UNSUPPORTED_BINDING_TYPE'
    | 'FORBIDDEN_CONFIG_KEY'
    | 'UNKNOWN_MODEL'
    | 'UNSUPPORTED_MODEL_OPTION'
    | 'UNKNOWN_VARIABLE'
    | 'INVALID_TEMPLATE';
  node_id?: string;
  edge_id?: string;
  // Dot-separated location inside the node; config fields omit the config prefix.
  field?: string;
  // JSON Pointer relative to the graph; an empty string identifies the root.
  path: string;
  message: string;
}

export type ValidationResult =
  { valid: true; errors: [] } | { valid: false; errors: ValidationIssue[] };

export function invalidResult(
  issues: ValidationIssue[],
): Extract<ValidationResult, { valid: false }> {
  return { valid: false, errors: issues.map(withField) };
}

function withField(issue: ValidationIssue): ValidationIssue {
  if (issue.node_id === undefined) return issue;
  const field = issue.path
    .replace(/^\/nodes\/\d+\/(config\/)?/, '')
    .split('/')
    .map((part) => part.replace(/~1/g, '/').replace(/~0/g, '~'))
    .join('.');
  return { ...issue, field };
}
