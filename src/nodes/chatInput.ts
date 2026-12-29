import contract from '../contracts/chat_input.json' with { type: 'json' };
import type { HandlerRegistration } from '../runtime/contracts.js';

export const chatInput: HandlerRegistration = {
  type: contract.type,
  version: contract.version,
  prepare(config) {
    const defaults = contract.configSchema.properties;
    const limit = Number(config.maxLength ?? defaults.maxLength.default);
    const accepted = config.acceptedContentTypes ?? defaults.acceptedContentTypes.default;
    if (
      config.messageField !== 'message' ||
      !Array.isArray(accepted) ||
      !accepted.includes('text') ||
      config.includeHistory === true ||
      config.historyLimit !== undefined ||
      (Array.isArray(config.customFields) && config.customFields.length > 0) ||
      Object.keys(config).some((key) => !Object.hasOwn(defaults, key))
    ) {
      throw new Error('Unsupported single-turn chat input configuration.');
    }

    return ({ message }) => {
      if (Array.from(message).length > limit) throw new Error('Message exceeds maxLength.');
      return { ports: { message }, variables: { 'input.message': message } };
    };
  },
};
