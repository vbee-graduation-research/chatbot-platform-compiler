import type { NodeContract } from './contracts.js';

// A catalog is fixed at composition time so validators cannot drift during a request.
export class NodeRegistry<T extends NodeContract = NodeContract> {
  readonly #contracts = new Map<string, T>();

  constructor(contracts: readonly T[]) {
    for (const contract of contracts) {
      if (!/\S/u.test(contract.type)) {
        throw new Error('Node contract type must contain non-whitespace text.');
      }
      if (!Number.isSafeInteger(contract.version) || contract.version < 1) {
        throw new Error('Node contract version must be a positive safe integer.');
      }
      const key = contract.type + ':' + contract.version;
      if (this.#contracts.has(key)) {
        throw new Error('Duplicate node contract for ' + key);
      }
      this.#contracts.set(key, freeze(structuredClone(contract)));
    }
  }

  get(key: string): T | undefined {
    return this.#contracts.get(key);
  }

  require(type: string, version: number): T {
    const key = type + ':' + version;
    const contract = this.get(key);
    if (!contract) throw new Error('Missing node contract for ' + key);
    return contract;
  }

  [Symbol.iterator](): IterableIterator<[string, T]> {
    return this.#contracts[Symbol.iterator]();
  }
}

function freeze<T>(value: T): T {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) freeze(child);
  }
  return value;
}
