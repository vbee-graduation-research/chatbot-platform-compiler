import { FakeChatModel } from '@langchain/core/utils/testing';
import { expect, it, vi } from 'vitest';
import { compileWorkflow } from '../src/compiler/compileWorkflow.js';
import { singleTurnHandlers } from '../src/nodes/singleTurnHandlers.js';
import type { ChatModel } from '../src/runtime/contracts.js';
import { executeWorkflow } from '../src/runtime/executeWorkflow.js';
import { prepareExecuteRequest } from '../src/service/internalService.js';
import { createExecuteRequest } from './fixtures/executeRequest.js';

function prepare(request = createExecuteRequest()) {
  const result = prepareExecuteRequest(request);
  if (!result.valid) throw new Error(JSON.stringify(result.errors));
  return result;
}

function fakeModel(): ChatModel {
  const chat = new FakeChatModel({});
  return async ({ system, prompt }) => {
    const response = await chat.invoke([
      ['system', system],
      ['human', prompt],
    ]);
    return { text: response.text };
  };
}

// A sequential implementation cannot pass this barrier.
function overlap(model: ChatModel): ChatModel {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let arrivals = 0;
  return async (request) => {
    if (++arrivals === 2) release();
    await gate;
    return model(request);
  };
}

it('executes overlapping requests with a LangChain fake chat model and isolated results', async () => {
  const first = createExecuteRequest();
  const second = createExecuteRequest();
  second.run_id = '12fe3c43-c099-4327-8707-59c28344cc3c';
  second.message = 'Another {{input.message}}';
  const model = vi.fn(overlap(fakeModel()));
  const handlers = singleTurnHandlers(model);
  const results = await Promise.all(
    [first, second].map((request) => executeWorkflow(prepare(request), handlers)),
  );

  expect(model).toHaveBeenCalledTimes(2);
  for (const [i, request] of [first, second].entries()) {
    expect(results[i]).toEqual({
      run_id: request.run_id,
      status: 'succeeded',
      error: null,
      output: {
        message: 'Answer briefly.\n' + request.message,
        role: 'assistant',
        format: 'markdown',
      },
      trace: request.config.graph.nodes.map(({ id, type }) => ({
        node_id: id,
        type,
        status: 'succeeded',
        error: null,
        usage: null,
        duration_ms: expect.any(Number),
      })),
    });
    for (const step of results[i].trace) expect(step.duration_ms).toBeGreaterThanOrEqual(0);
  }
});

it('keeps a failed invocation separate from a concurrent successful run of the same plan', async () => {
  const request = prepare();
  const handlers = singleTurnHandlers(
    overlap(async ({ prompt }) => {
      if (prompt === 'fail') throw new Error('private-marker');
      return { text: prompt, usage: { inputTokens: 1, outputTokens: 2, totalTokens: 3 } };
    }),
  );
  const [failed, success] = await Promise.all([
    executeWorkflow({ ...request, message: 'fail' }, handlers),
    executeWorkflow({ ...request, runId: 'other', message: 'ok' }, handlers),
  ]);
  expect(failed).toMatchObject({
    run_id: request.runId,
    status: 'failed',
    output: null,
    error: 'STEP_FAILED',
    trace: [
      { node_id: '1', status: 'succeeded' },
      { node_id: '2', status: 'failed', error: 'STEP_FAILED', usage: null },
    ],
  });
  expect(JSON.stringify(failed)).not.toContain('private-marker');
  expect(success.output?.message).toBe('ok');
  expect(success.trace).toHaveLength(3);
  expect(success.trace[1].usage).toEqual({ inputTokens: 1, outputTokens: 2, totalTokens: 3 });
});

it('routes directly to END after failure without scheduling Send', async () => {
  const graph = compileWorkflow(
    prepare().plan,
    singleTurnHandlers(async () => {
      throw new Error('failed');
    }),
  );
  const stream = await graph.stream(
    { run: { message: 'hello', ports: {}, variables: {}, trace: [] } },
    { streamMode: 'updates' },
  );
  const visited: string[] = [];
  for await (const update of stream) visited.push(...Object.keys(update));
  expect(visited).toEqual(['node_0', 'node_1']);
});

it.each(['bindings only', 'shortcut'])(
  'uses the prepared schedule once with %s',
  async (variant) => {
    const request = createExecuteRequest();
    const graph = request.config.graph;
    if (variant === 'bindings only') graph.edges = [];
    else graph.edges.push({ id: 'shortcut', from: '1', to: '3' });
    graph.nodes.reverse();
    const model = vi.fn(fakeModel());
    const result = await executeWorkflow(prepare(request), singleTurnHandlers(model));
    expect(result.status).toBe('succeeded');
    expect(result.trace.map((entry) => entry.node_id)).toEqual(['1', '2', '3']);
    expect(model).toHaveBeenCalledTimes(1);
  },
);

it('runs two instances of a custom node without a compiler branch', async () => {
  const { plan } = prepare();
  const [first, second] = plan.steps;
  const graph = compileWorkflow(
    {
      ...plan,
      sourceEdges: [],
      steps: [
        { ...first, type: 'echo' },
        { ...second, type: 'echo' },
      ],
    },
    [
      {
        type: 'echo',
        version: 1,
        prepare:
          () =>
          ({ inputs, message }) => ({ ports: { message: (inputs.prompt ?? message) + '!' } }),
      },
    ],
  );
  const { run } = await graph.invoke({
    run: { message: 'Hi', ports: {}, variables: {}, trace: [] },
  });
  expect(run.ports).toEqual({ node_0: { message: 'Hi!' }, node_1: { message: 'Hi!!' } });
  expect(run.trace.map((step) => step.node_id)).toEqual(['1', '2']);
});

it('rejects an empty execution plan at compile time', () => {
  expect(() => compileWorkflow({ ...prepare().plan, steps: [] }, [])).toThrow(
    'empty execution plan',
  );
});
