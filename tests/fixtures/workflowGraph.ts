// Returns a fresh valid graph so each test can override one node config safely.
export function createGraph(configs: { llm?: object; send?: object } = {}) {
  return {
    schema_version: 1,
    nodes: [
      {
        id: '1',
        type: 'chat_input',
        version: 1,
        config: { messageField: 'message' },
        inputBindings: {},
      },
      {
        id: '2',
        type: 'ai.llm',
        version: 1,
        config: {
          stepName: 'Answer',
          modelRef: 'gpt-4o-mini',
          promptTemplate: '{{input.message}}',
          instruction: 'Answer briefly.',
          ...configs.llm,
        },
        inputBindings: { prompt: { kind: 'node', nodeId: '1', path: 'message' } },
      },
      {
        id: '3',
        type: 'chat_output',
        version: 1,
        config: { responseMapping: '{{llm.answer}}', ...configs.send },
        inputBindings: { response: { kind: 'node', nodeId: '2', path: 'text' } },
      },
    ],
    edges: [
      { id: 'e1', from: '1', to: '2' },
      { id: 'e2', from: '2', to: '3' },
    ],
  };
}
