import { expect, it, vi } from 'vitest';
import { singleTurnHandlers } from '../src/nodes/singleTurnHandlers.js';
import { prepareSteps } from '../src/runtime/runStep.js';
import type { ChatModel, RunState } from '../src/runtime/contracts.js';
import { prepareExecuteRequest } from '../src/service/internalService.js';
import { createExecuteRequest } from './fixtures/executeRequest.js';

function planFor(request = createExecuteRequest()) {
  const result = prepareExecuteRequest(request);
  if (!result.valid) throw new Error(JSON.stringify(result.errors));
  return result.plan;
}

async function invoke(steps: ReturnType<typeof prepareSteps>, message: string) {
  let state: RunState = { message, ports: {}, variables: {}, trace: [] };
  for (const step of steps) state = await step.runStep(state);
  return state;
}

function run(request: ReturnType<typeof createExecuteRequest>, model: ChatModel) {
  return invoke(prepareSteps(planFor(request), singleTurnHandlers(model)), request.message);
}

it('keeps original input, prompt alias, context, response binding and template variables distinct', async () => {
  const request = createExecuteRequest();
  request.message = '  Xin chào {{input}} $&  ';
  const [, llm, send] = request.config.graph.nodes;
  llm.config.instruction = 'System {{input}}';
  llm.config.promptTemplate = '{{ input }} / {{input.message}} / {{input}}';
  llm.inputBindings.prompt = { kind: 'literal', value: 'literal {{input.message}}' };
  llm.inputBindings.context = { kind: 'literal', value: 'Context {{input}}' };
  send.inputBindings.response = { kind: 'literal', value: 'unrelated' };
  send.config.responseMapping = '{{input.message}}: {{ llm.answer }}';
  const usage = { inputTokens: 5, outputTokens: 3, totalTokens: 8 };
  const model = vi.fn(async () => ({ text: '42 {{input.message}}', usage }));
  const state = await run(request, model);

  expect(model).toHaveBeenCalledExactlyOnceWith({
    modelRef: 'gpt-4o-mini',
    system: 'System {{input}}',
    prompt:
      'Context {{input}}\n\nliteral {{input.message}} / ' +
      request.message +
      ' / literal {{input.message}}',
    temperature: 0.3,
    responseFormat: 'text',
  });
  expect(state.ports.node_0).toEqual({ message: request.message });
  expect(state.ports.node_1).toEqual({ text: '42 {{input.message}}' });
  expect(state.output).toEqual({
    message: request.message + ': 42 {{input.message}}',
    role: 'assistant',
    format: 'markdown',
  });
  expect(state.trace).toEqual(
    request.config.graph.nodes.map(({ id, type }) => ({
      node_id: id,
      type,
      status: 'succeeded',
      error: null,
      usage: id === '2' ? usage : null,
      duration_ms: expect.any(Number),
    })),
  );
  for (const entry of state.trace) expect(entry.duration_ms).toBeGreaterThanOrEqual(0);
});

it('keeps zero and omits disabled overrides, preserves empty mappings and absent usage', async () => {
  const request = createExecuteRequest();
  const [, llm, send] = request.config.graph.nodes;
  llm.config.advanced = {
    temperature: { enabled: true, value: 0 },
    topP: { enabled: false, value: 0.7 },
    maxOutputTokens: { enabled: true, value: 15 },
    responseFormat: { enabled: false, format: 'json' },
  };
  send.config = { responseMapping: '', role: 'agent', responseFormat: 'text' };
  const model = vi.fn(async () => ({ text: 'ignored' }));
  const state = await run(request, model);
  expect(model).toHaveBeenCalledExactlyOnceWith({
    modelRef: 'gpt-4o-mini',
    system: 'Answer briefly.',
    prompt: request.message,
    temperature: 0,
    maxOutputTokens: 15,
  });
  expect(state.output).toEqual({ message: '', role: 'agent', format: 'text' });
  expect(state.trace[1].usage).toBeNull();
});

it('stops on model failure without copying provider exceptions into state or trace', async () => {
  const state = await run(createExecuteRequest(), async () => {
    throw new Error('private-marker');
  });
  expect(state.trace).toHaveLength(2);
  expect(state.trace[1]).toMatchObject({
    node_id: '2',
    status: 'failed',
    error: 'STEP_FAILED',
    usage: null,
  });
  expect(state.trace[1].duration_ms).toBeGreaterThanOrEqual(0);
  expect(state.output).toBeUndefined();
  expect(JSON.stringify(state)).not.toContain('private-marker');
});

it('isolates overlapping invocations of the same prepared handlers', async () => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const steps = prepareSteps(
    planFor(),
    singleTurnHandlers(async ({ prompt }) => {
      if (prompt === 'first') await gate;
      else release();
      return { text: 'Answer ' + prompt };
    }),
  );
  const [first, second] = await Promise.all([invoke(steps, 'first'), invoke(steps, 'second')]);
  expect(first.output?.message).toBe('Answer first');
  expect(second.output?.message).toBe('Answer second');
  expect(first.trace).toHaveLength(3);
  expect(second.trace).toHaveLength(3);
});

it('requires one exact handler per active node version', () => {
  const plan = planFor();
  const handlers = singleTurnHandlers(vi.fn());
  expect(() => prepareSteps(plan, [...handlers, handlers[0]])).toThrow(
    'Duplicate handler for chat_input:1',
  );
  expect(() =>
    prepareSteps(
      plan,
      handlers.map((handler) => ({ ...handler, version: 2 })),
    ),
  ).toThrow('Missing handler for chat_input:1');
});

it('rejects unsupported Send settings before any model invocation', () => {
  const request = createExecuteRequest();
  request.config.graph.nodes[2].config.streaming = { enabled: true, mode: 'token' };
  const model = vi.fn();
  expect(() => prepareSteps(planFor(request), singleTurnHandlers(model))).toThrow(
    'Unsupported single-turn chat output',
  );
  expect(model).not.toHaveBeenCalled();
});

it('fails before calling the model when the message exceeds the configured character limit', async () => {
  const request = createExecuteRequest();
  request.config.graph.nodes[0].config.maxLength = 1;
  const model = vi.fn(async () => ({ text: 'ok' }));
  request.message = '😀😀';
  const state = await run(request, model);
  expect(state.trace).toMatchObject([{ node_id: '1', status: 'failed' }]);
  expect(model).not.toHaveBeenCalled();
  request.message = '😀';
  expect((await run(request, model)).output?.message).toBe('ok');
});

it('fails closed on missing output ports', async () => {
  const model = vi.fn();
  const steps = prepareSteps(planFor(), singleTurnHandlers(model));
  const state = await invoke(steps.slice(1), 'message');
  expect(state.trace).toMatchObject([{ node_id: '2', status: 'failed' }]);
  expect(model).not.toHaveBeenCalled();
});

it.each(['null', '[]', 'invalid'])('rejects non-object JSON responses (%s)', async (text) => {
  const request = createExecuteRequest();
  request.config.graph.nodes[1].config.advanced = {
    responseFormat: { enabled: true, format: 'json' },
  };
  const state = await run(request, async () => ({ text }));
  expect(state.trace.at(-1)?.status).toBe('failed');
  expect(state.output).toBeUndefined();
});

it('preserves valid JSON text and limits trace usage to token counts', async () => {
  const request = createExecuteRequest();
  request.config.graph.nodes[1].config.advanced = {
    responseFormat: { enabled: true, format: 'json' },
    temperature: { enabled: false, value: 1 },
    topP: { enabled: true, value: 0 },
  };
  const text = '{ "answer": 42 }';
  const model = vi.fn(async () => ({
    text,
    usage: { inputTokens: 0, outputTokens: 3, totalTokens: 3, extra: 'private-marker' },
  }));
  const state = await run(request, model);
  expect(model).toHaveBeenCalledExactlyOnceWith({
    modelRef: 'gpt-4o-mini',
    system: 'Answer briefly.',
    prompt: request.message,
    topP: 0,
    responseFormat: 'json',
  });
  expect(state.output?.message).toBe(text);
  expect(state.trace[1].usage).toEqual({ inputTokens: 0, outputTokens: 3, totalTokens: 3 });
});

it('rejects a history request during handler preparation', () => {
  const request = createExecuteRequest();
  request.config.graph.nodes[0].config.includeHistory = true;
  expect(() => prepareSteps(planFor(request), singleTurnHandlers(vi.fn()))).toThrow(
    'Unsupported single-turn chat input',
  );
});

it('allows repeated custom handlers with independent ports and no changes to the runner', async () => {
  const plan = planFor();
  const [first, second] = plan.steps;
  const steps = prepareSteps(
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
  const state = await invoke(steps, 'Hi');
  expect(state.ports).toEqual({ node_0: { message: 'Hi!' }, node_1: { message: 'Hi!!' } });
});
