import { expect, it } from 'vitest';
import { NodeRegistry } from '../src/nodes/nodeRegistry.js';
import { nodeRegistry } from '../src/nodes/catalog.js';
import { nodeContracts } from '../src/validation/nodeContracts.js';
import chatInput from '../src/contracts/chat_input.json' with { type: 'json' };
import llm from '../src/contracts/llm-node.json' with { type: 'json' };
import chatOutput from '../src/contracts/chat_output.json' with { type: 'json' };

it('shares the exact catalog with the existing validation facade', () => {
  expect(nodeContracts).toBe(nodeRegistry);
  expect(Array.from(nodeContracts, ([key]) => key)).toEqual([
    'chat_input:1',
    'ai.llm:1',
    'chat_output:1',
  ]);
  for (const contract of [chatInput, llm, chatOutput]) {
    expect(nodeContracts.get(contract.type + ':' + contract.version)).toEqual(contract);
    expect(nodeRegistry.require(contract.type, contract.version)).toBe(
      nodeContracts.get(contract.type + ':' + contract.version),
    );
  }
});

it('rejects duplicate type and version pairs at composition time', () => {
  expect(() => new NodeRegistry([chatInput, structuredClone(chatInput)])).toThrow(
    'Duplicate node contract for chat_input:1',
  );
});

it('keeps versions distinct and never resolves an unknown version to the latest', () => {
  const v2 = { ...chatInput, version: 2, label: 'Version two' };
  const registry = new NodeRegistry([chatInput, v2]);

  expect(registry.require('chat_input', 1)).toEqual(chatInput);
  expect(registry.require('chat_input', 2)).toEqual(v2);
  expect(registry.get('chat_input:3')).toBeUndefined();
  expect(() => registry.require('chat_input', 3)).toThrow('Missing node contract for chat_input:3');
  expect(() => registry.require('unknown', 1)).toThrow('Missing node contract for unknown:1');
});

it.each(['', ' \n\t'])('rejects a blank node type: %j', (type) => {
  expect(() => new NodeRegistry([{ ...chatInput, type }])).toThrow(
    'Node contract type must contain non-whitespace text.',
  );
});

it.each([0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])(
  'rejects an invalid node version: %s',
  (version) => {
    expect(() => new NodeRegistry([{ ...chatInput, version }])).toThrow(
      'Node contract version must be a positive safe integer.',
    );
  },
);

it('snapshots contracts so caller mutations cannot change the registered schema', () => {
  const contract = structuredClone(chatInput);
  const registry = new NodeRegistry([contract]);
  contract.version = 9;
  contract.outputs[0].name = 'changed';
  contract.configSchema.properties.messageField.type = 'number';

  const registered = registry.require('chat_input', 1);
  expect(registered).toEqual(chatInput);
  expect(Object.isFrozen(registered)).toBe(true);
  expect(Object.isFrozen(registered.outputs)).toBe(true);
  expect(Object.isFrozen(registered.outputs[0])).toBe(true);
  expect(Object.isFrozen(registered.configSchema.properties.messageField)).toBe(true);
});

it('isolates catalogs and snapshots the supplied catalog array', () => {
  const contracts = [structuredClone(chatInput)];
  const first = new NodeRegistry(contracts);
  contracts.length = 0;
  const second = new NodeRegistry<typeof chatInput>([]);

  expect(first.require('chat_input', 1)).toEqual(chatInput);
  expect(Array.from(second)).toEqual([]);
});

it('does not expose an insertion API or allow iteration to replace registered entries', () => {
  const registry = new NodeRegistry([chatInput]);
  expect(registry).not.toHaveProperty('set');
  const entry = Array.from(registry)[0];
  entry[0] = 'changed:1';
  entry[1] = { ...chatInput, version: 7 };
  expect(registry.require('chat_input', 1)).toEqual(chatInput);
  expect(registry.get('changed:1')).toBeUndefined();
});
