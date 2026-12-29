import { expect, it } from 'vitest';
import { prepareExecuteRequest } from '../src/service/internalService.js';
import { prepareWorkflowGraph } from '../src/service/prepareWorkflowGraph.js';
import { createExecuteRequest } from './fixtures/executeRequest.js';

function planFor(request: ReturnType<typeof createExecuteRequest>) {
  const result = prepareExecuteRequest(request);
  if (!result.valid) throw new Error('Expected a valid execution plan.');
  return result.plan;
}

it('creates a deterministic plan without request data or editor positions', () => {
  const request = createExecuteRequest();
  const { nodes } = request.config.graph;
  nodes[0].position = { x: 2, y: 4 };
  const original = structuredClone(request);
  const plan = planFor(request);

  expect(plan).toEqual({
    sourceSchemaVersion: 1,
    steps: [
      {
        executionId: 'node_0',
        sourceId: '1',
        sourcePath: '/nodes/0',
        type: 'chat_input',
        version: 1,
        config: nodes[0].config,
        bindings: {},
      },
      {
        executionId: 'node_1',
        sourceId: '2',
        sourcePath: '/nodes/1',
        type: 'ai.llm',
        version: 1,
        config: nodes[1].config,
        bindings: { prompt: { kind: 'node', executionId: 'node_0', outputPort: 'message' } },
      },
      {
        executionId: 'node_2',
        sourceId: '3',
        sourcePath: '/nodes/2',
        type: 'chat_output',
        version: 1,
        config: nodes[2].config,
        bindings: { response: { kind: 'node', executionId: 'node_1', outputPort: 'text' } },
      },
    ],
    sourceEdges: [
      { id: 'e1', path: '/edges/0' },
      { id: 'e2', path: '/edges/1' },
    ],
  });
  expect(request).toEqual(original);
  expect(planFor(request)).toEqual(plan);
  request.message = 'Another run';
  request.run_id = '12fe3c43-c099-4327-8707-59c28344cc3c';
  request.config.title = 'Another title';
  expect(planFor(request)).toEqual(plan);
});

it('keeps the execution order and tracks original locations after reordering and a shortcut', () => {
  const request = createExecuteRequest();
  const { nodes, edges } = request.config.graph;
  nodes.reverse();
  edges.reverse();
  edges.push({ id: 'shortcut', from: '1', to: '3' });
  const plan = planFor(request);
  expect(
    plan.steps.map(({ executionId, sourceId, sourcePath }) => [executionId, sourceId, sourcePath]),
  ).toEqual([
    ['node_0', '1', '/nodes/2'],
    ['node_1', '2', '/nodes/1'],
    ['node_2', '3', '/nodes/0'],
  ]);
  expect(plan.sourceEdges).toEqual([
    { id: 'e2', path: '/edges/0' },
    { id: 'e1', path: '/edges/1' },
    { id: 'shortcut', path: '/edges/2' },
  ]);
});

it('resolves binding-only dependencies using source IDs even when they resemble internal IDs', () => {
  const request = createExecuteRequest();
  const graph = request.config.graph;
  graph.edges = [];
  const [input, model, output] = graph.nodes;
  input.id = 'node_1';
  model.id = '__proto__';
  output.id = 'Đầu ra / 你好';
  model.inputBindings.prompt = { kind: 'node', nodeId: input.id, path: 'message' };
  output.inputBindings.response = { kind: 'node', nodeId: model.id, path: 'text' };
  const plan = planFor(request);
  expect(plan.steps.map((step) => step.sourceId)).toEqual([input.id, model.id, output.id]);
  expect(plan.steps.map((step) => step.bindings)).toEqual([
    {},
    { prompt: { kind: 'node', executionId: 'node_0', outputPort: 'message' } },
    { response: { kind: 'node', executionId: 'node_1', outputPort: 'text' } },
  ]);
  expect(plan.sourceEdges).toEqual([]);
});

it('preserves literal data without rendering or inferring bindings from edges', () => {
  const request = createExecuteRequest();
  const [, model, output] = request.config.graph.nodes;
  const value = '  Xin chào\n{{input.message}} ${example()}  ';
  model.inputBindings.prompt = { kind: 'literal', value };
  output.inputBindings.response = { kind: 'literal', value: 'Fixed' };
  expect(planFor(request).steps.map((step) => step.bindings)).toEqual([
    {},
    { prompt: { kind: 'literal', value } },
    { response: { kind: 'literal', value: 'Fixed' } },
  ]);
});

it('isolates nested config and bindings from later source edits', () => {
  const { graph } = createExecuteRequest().config;
  const model = graph.nodes[1];
  const temperature = { enabled: true, value: 0 };
  model.config.advanced = { temperature };
  model.inputBindings.prompt = { kind: 'literal', value: 'before' };
  const result = prepareWorkflowGraph(graph);
  if (!result.valid) throw new Error('Expected a valid execution plan.');
  temperature.value = 1;
  model.inputBindings.prompt.value = 'after';
  expect(result.plan.steps[1]).toMatchObject({
    config: { advanced: { temperature: { enabled: true, value: 0 } } },
    bindings: { prompt: { kind: 'literal', value: 'before' } },
  });
});

it('returns the original diagnostic without a plan for invalid bindings', () => {
  const request = createExecuteRequest();
  request.config.graph.nodes[1].inputBindings.prompt = { kind: 'literal', value: null };
  const result = prepareExecuteRequest(request);
  expect(result).toMatchObject({
    valid: false,
    error: 'INVALID_WORKFLOW',
    errors: [{ code: 'INVALID_LITERAL_TYPE', path: '/nodes/1/inputBindings/prompt/value' }],
  });
  expect(result).not.toHaveProperty('plan');
});
