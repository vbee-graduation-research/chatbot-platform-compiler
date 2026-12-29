import { expect, it } from 'vitest';
import { workflowSchema } from '../src/schemas/workflowSchema.js';
import { prepareWorkflowGraph } from '../src/service/prepareWorkflowGraph.js';
import { createGraph } from './fixtures/workflowGraph.js';

function createParsedGraph() {
  return workflowSchema.parse(createGraph());
}

it('orders stages independently of the node and edge array order without mutation', () => {
  const graph = createParsedGraph();
  graph.nodes.reverse();
  graph.edges.reverse();
  const original = structuredClone(graph);

  const result = prepareWorkflowGraph(graph);

  expect(result.valid).toBe(true);
  if (!result.valid) throw new Error('Expected the fixture to prepare successfully.');
  expect(result.steps.map((node) => node.id)).toEqual(['1', '2', '3']);
  expect(graph).toEqual(original);
});

it('accepts node bindings as dependencies when there are no edges', () => {
  const graph = createParsedGraph();
  graph.edges = [];
  expect(prepareWorkflowGraph(graph).valid).toBe(true);
});

it('accepts edges as dependencies when required inputs use literal bindings', () => {
  const graph = createParsedGraph();
  graph.nodes[1].inputBindings = { prompt: { kind: 'literal', value: 'Hello' } };
  graph.nodes[2].inputBindings = { response: { kind: 'literal', value: 'Goodbye' } };
  expect(prepareWorkflowGraph(graph).valid).toBe(true);

  graph.edges = [];
  expect(prepareWorkflowGraph(graph)).toMatchObject({
    valid: false,
    errors: [{ code: 'DISCONNECTED_EXECUTION_GRAPH', path: '/nodes' }],
  });
});

it('accepts a forward shortcut without adding a second output stage', () => {
  const graph = createParsedGraph();
  graph.edges.push({ id: 'shortcut', from: '1', to: '3' });
  const result = prepareWorkflowGraph(graph);
  expect(result.valid).toBe(true);
  if (!result.valid) throw new Error('Expected the fixture to prepare successfully.');
  expect(result.steps.map((node) => node.id)).toEqual(['1', '2', '3']);
});

it('identifies reverse edges and backward bindings separately', () => {
  const graph = createParsedGraph();
  graph.edges.push({ id: 'reverse', from: '3', to: '1' });
  graph.nodes[1].inputBindings.prompt = { kind: 'node', nodeId: '2', path: 'text' };

  expect(prepareWorkflowGraph(graph)).toMatchObject({
    valid: false,
    errors: [
      { code: 'INVALID_EXECUTION_ORDER', edge_id: 'reverse', path: '/edges/2' },
      {
        code: 'INVALID_EXECUTION_ORDER',
        node_id: '2',
        path: '/nodes/1/inputBindings/prompt/nodeId',
      },
    ],
  });
});

it('rejects contract-valid ports that single-turn execution cannot provide', () => {
  const graph = createParsedGraph();
  graph.nodes[1].inputBindings.sources = { kind: 'literal', value: [] };
  graph.nodes[2].inputBindings.metadata = {
    kind: 'node',
    nodeId: '1',
    path: 'metadata',
  };

  expect(prepareWorkflowGraph(graph)).toMatchObject({
    valid: false,
    errors: [
      { code: 'UNSUPPORTED_EXECUTION_BINDING', path: '/nodes/1/inputBindings/sources' },
      { code: 'UNSUPPORTED_EXECUTION_BINDING', path: '/nodes/2/inputBindings/metadata' },
    ],
  });
});
