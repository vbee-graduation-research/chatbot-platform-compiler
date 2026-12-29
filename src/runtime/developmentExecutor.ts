import { FakeChatModel } from '@langchain/core/utils/testing';
import { singleTurnHandlers } from '../nodes/singleTurnHandlers.js';
import { executeWorkflow, type WorkflowExecutor } from './executeWorkflow.js';

// Echo only the rendered human prompt. Keep system instructions out of the response.
export function createDevelopmentExecutor(): WorkflowExecutor {
  const chat = new FakeChatModel({});
  const handlers = singleTurnHandlers(async ({ prompt }) => ({
    text: (await chat.invoke(prompt)).text,
  }));
  return (request) => executeWorkflow(request, handlers);
}
