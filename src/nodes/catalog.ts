import chatInput from '../contracts/chat_input.json' with { type: 'json' };
import llm from '../contracts/llm-node.json' with { type: 'json' };
import chatOutput from '../contracts/chat_output.json' with { type: 'json' };
import { NodeRegistry } from './nodeRegistry.js';

export const nodeRegistry = new NodeRegistry([chatInput, llm, chatOutput]);
