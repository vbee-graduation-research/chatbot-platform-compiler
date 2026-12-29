import { FakeChatModel } from '@langchain/core/utils/testing';
import type { ChatModel } from '../../src/runtime/contracts.js';

export function fakeModel(): ChatModel {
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
export function overlap(model: ChatModel): ChatModel {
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
