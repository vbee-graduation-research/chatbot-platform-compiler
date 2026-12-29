import { createGraph } from './workflowGraph.js';
import { workflowSchema } from '../../src/schemas/workflowSchema.js';

export function createExecuteRequest() {
  return {
    run_id: 'd9426964-8eea-4fa1-a1e1-123456789abc',
    config: { title: 'Greeting', graph: workflowSchema.parse(createGraph()) },
    message: '  Xin chào  ',
  };
}
