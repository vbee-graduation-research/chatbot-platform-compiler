import { expect, it, vi } from 'vitest';
import { nodeRegistry } from '../src/nodes/catalog.js';
import { workflowSchema } from '../src/schemas/workflowSchema.js';
import { prepareWorkflowGraph } from '../src/service/prepareWorkflowGraph.js';
import { singleTurnStage, singleTurnTypes } from '../src/validation/singleTurnPolicy.js';
import { validateNodes } from '../src/validation/validateNodes.js';
import { validateWorkflowGraph } from '../src/validation/validateWorkflowGraph.js';
import { createGraph } from './fixtures/workflowGraph.js';

vi.mock('../src/nodes/catalog.js', async (importOriginal) => {
  const { nodeRegistry } = await importOriginal<typeof import('../src/nodes/catalog.js')>();
  const { NodeRegistry } = await import('../src/nodes/nodeRegistry.js');
  return {
    nodeRegistry: new NodeRegistry([
      ...Array.from(nodeRegistry, ([, contract]) => contract),
      { type: 'retrieval', version: 1, inputs: [], outputs: [], configSchema: {} },
    ]),
  };
});

it('keeps extra catalog entries optional and outside the public v1 schema', () => {
  expect(nodeRegistry.get('retrieval:1')).toBeDefined();
  const graph = createGraph();
  expect(validateWorkflowGraph(graph)).toEqual({ valid: true, errors: [] });
  graph.nodes.push({ ...graph.nodes[0], type: 'retrieval', id: '4' });
  expect(validateWorkflowGraph(graph)).toMatchObject({
    valid: false,
    errors: [{ code: 'INVALID_WORKFLOW_STRUCTURE', path: '/nodes/3/type' }],
  });
});

it('allows only declared ports and includes every required input', () => {
  expect(singleTurnTypes).toEqual(['chat_input', 'ai.llm', 'chat_output']);
  for (const type of singleTurnTypes) {
    const contract = nodeRegistry.require(type, 1);
    const stage = singleTurnStage(type);
    const inputs = contract.inputs.map((port) => port.name);
    for (const name of stage.inputs) expect(inputs).toContain(name);
    for (const port of contract.inputs) {
      if (port.required) expect(stage.inputs).toContain(port.name);
    }
    if (stage.output) expect(contract.outputs.map((port) => port.name)).toContain(stage.output);
  }
});

it('reports duplicate IDs and counts before missing stages in policy order', () => {
  const graph = workflowSchema.parse(createGraph());
  graph.nodes = [graph.nodes[1], graph.nodes[1]];
  expect(validateNodes(graph)).toMatchObject([
    { code: 'DUPLICATE_NODE_ID', path: '/nodes/1/id' },
    { code: 'INVALID_NODE_COUNT', path: '/nodes/1/type' },
    {
      code: 'INVALID_NODE_COUNT',
      path: '/nodes',
      message: 'Missing required node of type chat_input.',
    },
    {
      code: 'INVALID_NODE_COUNT',
      path: '/nodes',
      message: 'Missing required node of type chat_output.',
    },
  ]);
});

it('keeps execution-only port restrictions out of validation', () => {
  const graph = workflowSchema.parse(createGraph());
  graph.nodes[1].inputBindings.sources = { kind: 'literal', value: [] };
  expect(validateWorkflowGraph(graph).valid).toBe(true);
  expect(prepareWorkflowGraph(graph)).toMatchObject({
    valid: false,
    errors: [{ code: 'UNSUPPORTED_EXECUTION_BINDING', path: '/nodes/1/inputBindings/sources' }],
  });
});
