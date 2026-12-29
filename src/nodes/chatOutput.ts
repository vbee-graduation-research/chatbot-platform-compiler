import contract from '../contracts/chat_output.json' with { type: 'json' };
import { UnsupportedNodeConfig, type HandlerRegistration } from '../runtime/contracts.js';
import { renderTemplate } from '../template.js';

export const chatOutput: HandlerRegistration = {
  type: contract.type,
  version: contract.version,
  prepare(config, step) {
    const defaults = contract.configSchema.properties;
    const unsupported = Object.entries(config).some(([key, value]) => {
      if (key === 'streaming' || key === 'fallback') {
        return (
          !value || typeof value !== 'object' || !('enabled' in value) || value.enabled !== false
        );
      }
      if (key === 'includeMetadata' || key === 'includeCitations') return value !== false;
      return !['responseMapping', 'role', 'responseFormat'].includes(key);
    });
    if (unsupported)
      throw new UnsupportedNodeConfig(step, 'Unsupported single-turn chat output configuration.');

    return ({ variables }) => ({
      output: {
        message: renderTemplate(String(config.responseMapping), variables),
        role: String(config.role ?? defaults.role.default),
        format: String(config.responseFormat ?? defaults.responseFormat.default),
      },
    });
  },
};
