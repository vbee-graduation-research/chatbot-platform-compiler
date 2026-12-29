import contract from '../contracts/llm-node.json' with { type: 'json' };
import type { ChatModel, HandlerRegistration } from '../runtime/contracts.js';
import { renderTemplate } from '../template.js';
import { effectiveModelOptions } from './modelOptions.js';

export function createLlm(model: ChatModel): HandlerRegistration {
  return {
    type: contract.type,
    version: contract.version,
    prepare(config) {
      const options = effectiveModelOptions(config);

      return async ({ inputs, variables }) => {
        const prompt = renderTemplate(String(config.promptTemplate), {
          ...variables,
          input: inputs.prompt,
        });
        const { text, usage } = await model({
          modelRef: String(config.modelRef),
          system: String(config.instruction),
          prompt: inputs.context ? inputs.context + '\n\n' + prompt : prompt,
          ...options,
        });
        if (options.responseFormat === 'json') {
          const parsed: unknown = JSON.parse(text);
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            throw new Error('Expected a JSON object.');
          }
        }
        return {
          ports: { text },
          variables: { 'llm.answer': text },
          usage: usage && {
            inputTokens: usage.inputTokens,
            outputTokens: usage.outputTokens,
            totalTokens: usage.totalTokens,
          },
        };
      };
    },
  };
}
