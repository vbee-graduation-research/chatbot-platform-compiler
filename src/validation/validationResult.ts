export interface ValidationIssue {
  code:
    | 'INVALID_WORKFLOW_STRUCTURE'
    | 'INVALID_NODE_CONFIG'
    | 'DUPLICATE_NODE_ID'
    | 'INVALID_NODE_COUNT'
    | 'DUPLICATE_EDGE_ID'
    | 'UNKNOWN_EDGE_NODE'
    | 'SELF_LOOP'
    | 'DUPLICATE_EDGE';
  nodeId?: string;
  edgeId?: string;
  // JSON Pointer relative to the graph; an empty string identifies the root.
  path: string;
  message: string;
}

// Internal pipeline result, not the HTTP response contract.
// Add a valid result only when every required validation stage is implemented.
export type ValidationResult =
  | { status: 'invalid'; issues: ValidationIssue[] }
  | {
      status: 'incomplete';
      pending: Array<'edges' | 'bindings' | 'policy' | 'timeout'>;
    };
