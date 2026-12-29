import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, join } from 'node:path';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { emitTypeScript } from '../src/compiler/backends/typescriptEmitter.js';
import type { ExecutionPlan } from '../src/compiler/executionPlan.js';
import { singleTurnHandlers } from '../src/nodes/singleTurnHandlers.js';
import type { HandlerRegistration } from '../src/runtime/contracts.js';
import { executeWorkflow } from '../src/runtime/executeWorkflow.js';
import { prepareExecuteRequest } from '../src/service/internalService.js';
import { createExecuteRequest } from './fixtures/executeRequest.js';
import { overlap } from './fixtures/chatModel.js';

function planFor(request = createExecuteRequest()) {
  const result = prepareExecuteRequest(request);
  if (!result.valid) throw new Error('Invalid test fixture.');
  return result.plan;
}

const plan = planFor();
const model = vi.fn(async () => ({ text: 'private-marker' }));
const handlers = singleTurnHandlers(model);
const custom: HandlerRegistration = {
  type: 'echo',
  version: 2,
  prepare:
    () =>
    ({ inputs, message }) => {
      const text = (inputs.prompt ?? message) + '!';
      return {
        ports: { message: text },
        output: { message: text, role: 'assistant', format: 'text' },
      };
    },
};
const extension: ExecutionPlan = {
  ...plan,
  sourceEdges: [],
  steps: plan.steps
    .slice(0, 2)
    .map((step) => ({ ...step, type: custom.type, version: custom.version, config: {} })),
};

const tricky = createExecuteRequest();
const graph = tricky.config.graph;
const literal =
  "line\n'\"; throw Error('injected'); // " + '`' + '${danger} {{input}} \u2028\u2029 中文';
graph.nodes[1].inputBindings.prompt = { kind: 'literal', value: literal };
graph.nodes[1].config.promptTemplate = '{{input}}';
graph.nodes[2].id = '__end__';
graph.edges[1].to = '__end__';
graph.edges.push({ id: 'shortcut', from: '1', to: '__end__' });
graph.nodes.reverse();
const trickyPlan = planFor(tricky);
const bindings = createExecuteRequest();
bindings.config.graph.edges = [];
const fixtures = {
  basic: emitTypeScript(plan, handlers),
  extended: emitTypeScript(extension, [custom]),
  tricky: emitTypeScript(trickyPlan, handlers),
  bindings: emitTypeScript(planFor(bindings), handlers),
};

type Generated = {
  createWorkflow(
    handlers: readonly HandlerRegistration[],
  ): (runId: string, message: string) => ReturnType<typeof executeWorkflow>;
};
const requireModule = createRequire(import.meta.url);
const directory = mkdtempSync(join(process.cwd(), '.emitter-'));
beforeAll(() => {
  const files = Object.entries(fixtures).map(([name, { source }]) => {
    const file = join(directory, name + '.ts');
    writeFileSync(file, source);
    return file;
  });
  execFileSync(
    process.execPath,
    [
      requireModule.resolve('typescript/bin/tsc'),
      '--ignoreConfig',
      '--strict',
      '--noEmitOnError',
      '--target',
      'ES2022',
      '--module',
      'NodeNext',
      '--skipLibCheck',
      '--resolveJsonModule',
      '--rootDir',
      '.',
      '--outDir',
      join(directory, 'out'),
      ...files,
    ],
    { stdio: 'inherit' },
  );
}, 60000);
afterAll(() => rmSync(directory, { recursive: true, force: true }));

function load(name: keyof typeof fixtures): Generated {
  return requireModule(join(directory, 'out', basename(directory), name + '.js'));
}

it('emits stable source and one-based node locations without running handlers', () => {
  const original = structuredClone(plan);
  expect(emitTypeScript(plan, handlers)).toEqual(fixtures.basic);
  expect(plan).toEqual(original);
  expect(fixtures.basic.source).toMatchSnapshot();
  expect(fixtures.extended.source).toMatchSnapshot();
  expect(model).not.toHaveBeenCalled();
  expect(fixtures.basic.source).not.toContain('private-marker');
  expect(fixtures.basic.source).not.toContain(createExecuteRequest().run_id);
  expect(fixtures.basic.source).not.toContain(createExecuteRequest().message);
  for (const { sourceId, sourcePath, line } of fixtures.tricky.sourceMap.nodes) {
    const step = JSON.parse(fixtures.tricky.source.split('\n')[line - 1].trim().slice(0, -1));
    expect(step.sourceId).toBe(sourceId);
    expect(step.sourcePath).toBe(sourcePath);
  }
  expect(fixtures.tricky.sourceMap.edges).toEqual(trickyPlan.sourceEdges);
});

function normalized(result: Awaited<ReturnType<typeof executeWorkflow>>) {
  return {
    ...result,
    trace: result.trace.map(({ duration_ms, ...step }) => {
      expect(duration_ms).toBeGreaterThanOrEqual(0);
      return step;
    }),
  };
}

it.each([
  ['basic', plan],
  ['tricky', trickyPlan],
  ['bindings', planFor(bindings)],
] as const)(
  'executes typechecked %s JS with the same output and traces as direct execution',
  async (name, plan) => {
    const profile = singleTurnHandlers(async ({ prompt }) => ({
      text: prompt,
      usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
    }));
    const run = load(name).createWorkflow(profile);
    const message = '  Xin chào {{input.message}}  ';
    const expected = await executeWorkflow({ plan, runId: 'run', message }, profile);
    const actual = await run('run', message);
    expect(actual.output?.message).toBe(name === 'tricky' ? literal : message);
    expect(normalized(actual)).toEqual(normalized(expected));
  },
);

it('supports repeated custom nodes without emitter changes', async () => {
  const result = await load('extended').createWorkflow([custom])('custom', 'Hi');
  expect(result.output?.message).toBe('Hi!!');
  expect(normalized(result)).toEqual(
    normalized(
      await executeWorkflow({ runId: 'custom', plan: extension, message: 'Hi' }, [custom]),
    ),
  );
});

it('isolates overlapping runs and stops after a failed model call', async () => {
  const run = load('basic').createWorkflow(
    singleTurnHandlers(
      overlap(async ({ prompt }) => {
        if (prompt === 'fail') throw new Error('private-marker');
        return { text: prompt };
      }),
    ),
  );
  const [failed, ok] = await Promise.all([run('bad', 'fail'), run('good', 'ok')]);
  expect(failed.trace).toHaveLength(2);
  expect(failed.status).toBe('failed');
  expect(JSON.stringify(failed)).not.toContain('private-marker');
  expect(ok.output?.message).toBe('ok');
  expect(ok.trace).toHaveLength(3);
});

it('rejects unregistered versions and invalid schedules', () => {
  expect(() => emitTypeScript(extension, handlers)).toThrow('Missing handler');
  expect(() => emitTypeScript({ ...plan, steps: [...plan.steps].reverse() }, handlers)).toThrow(
    'earlier step',
  );
  expect(() => emitTypeScript({ ...plan, steps: [] }, handlers)).toThrow('non-empty');
});

it.each(['api_key', 'apiKey', 'authorization', '__proto__'])(
  'refuses nested %s fields before writing source',
  (key) => {
    const step = { ...extension.steps[0], config: { extra: [{ [key]: 'private-marker' }] } };
    expect(() => emitTypeScript({ ...extension, steps: [step] }, [custom])).toThrow('Unsafe field');
  },
);
