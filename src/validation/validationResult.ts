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
    | 'FORBIDDEN_CONFIG_KEY';
  nodeId?: string;
  edgeId?: string;
  // JSON Pointer relative to the graph; an empty string identifies the root.
  path: string;
  message: string;
}

export type ValidationResult =
  { valid: true; errors: [] } | { valid: false; errors: ValidationIssue[] };

const schemaErrorCodes: ReadonlySet<ValidationIssue['code']> = new Set([
  'INVALID_VALIDATION_REQUEST',
  'INVALID_WORKFLOW_STRUCTURE',
  'INVALID_NODE_CONFIG',
  'FORBIDDEN_CONFIG_KEY',
]);

// Schema errors mean the request is malformed (422). Any other error is a completed
// validation of a well-formed graph, reported as valid=false with status 200.
export function hasSchemaError(result: ValidationResult): boolean {
  return result.errors.some((error) => schemaErrorCodes.has(error.code));
}

export function invalidResult(issues: ValidationIssue[]): ValidationResult {
  return { valid: false, errors: issues };
}
