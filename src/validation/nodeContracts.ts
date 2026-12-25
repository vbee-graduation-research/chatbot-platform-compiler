import chatInput from '../contracts/chat_input.json' with { type: 'json' };
import llm from '../contracts/llm-node.json' with { type: 'json' };
import chatOutput from '../contracts/chat_output.json' with { type: 'json' };

export const nodeContracts = new Map(
  [chatInput, llm, chatOutput].map((contract) => [
    contract.type + ':' + contract.version,
    contract,
  ]),
);
