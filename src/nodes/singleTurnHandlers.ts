import type { ChatModel } from '../runtime/contracts.js';
import { chatInput } from './chatInput.js';
import { chatOutput } from './chatOutput.js';
import { createLlm } from './llm.js';

export function singleTurnHandlers(model: ChatModel) {
  return [chatInput, createLlm(model), chatOutput];
}
