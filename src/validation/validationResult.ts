export interface ValidationIssue {
  code: 'INVALID_WORKFLOW_STRUCTURE' | 'INVALID_NODE_CONFIG';
  nodeId?: string;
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
      pending: Array<'nodes' | 'edges' | 'bindings' | 'policy' | 'timeout'>;
    };
