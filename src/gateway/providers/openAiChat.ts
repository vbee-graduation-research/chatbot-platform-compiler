import { ChatPromptTemplate } from '@langchain/core/prompts';
import { ChatOpenAI } from '@langchain/openai';
import type { ChatProviderAdapter } from '../contracts.js';

// Only these static placeholders are interpreted. Workflow strings are already rendered.
const prompt = ChatPromptTemplate.fromMessages([
  ['system', '{system}'],
  ['human', '{prompt}'],
]);

export function createOpenAIChat(timeoutMs: number, transport = fetch): ChatProviderAdapter {
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 2_147_483_647) {
    throw new Error('OpenAI timeout must be a positive 32-bit integer in milliseconds.');
  }

  return {
    id: 'openai',
    async invoke(request, credential) {
      if (credential.kind !== 'apiKey' || !credential.apiKey.trim()) {
        throw new Error('OpenAI requires a credential.');
      }
      const chat = new ChatOpenAI({
        // Keep key material out of serializable client options.
        apiKey: async () => credential.apiKey,
        model: request.model,
        temperature: request.temperature,
        topP: request.topP,
        maxTokens: request.maxOutputTokens,
        maxRetries: 0,
        useResponsesApi: false,
        streaming: false,
        configuration: {
          baseURL: 'https://api.openai.com/v1',
          fetch: transport,
          fetchOptions: { redirect: 'error' },
          logLevel: 'off',
        },
      });
      const messages = await prompt.formatMessages({
        system: request.system,
        prompt: request.prompt,
      });
      const signal = AbortSignal.timeout(timeoutMs);
      const response = await chat
        .invoke(messages, {
          signal,
          response_format: request.responseFormat === 'json' ? { type: 'json_object' } : undefined,
        })
        .catch((error: unknown) => {
          if (signal.aborted) throw signal.reason;
          throw error;
        });
      if (
        typeof response.content !== 'string' ||
        !response.content.trim() ||
        response.additional_kwargs.refusal ||
        response.response_metadata.finish_reason !== 'stop'
      ) {
        throw new Error('Expected a complete OpenAI text response.');
      }
      const usage = response.usage_metadata;
      return {
        text: response.content,
        usage: usage
          ? {
              inputTokens: usage.input_tokens,
              outputTokens: usage.output_tokens,
              totalTokens: usage.total_tokens,
            }
          : null,
      };
    },
  };
}
