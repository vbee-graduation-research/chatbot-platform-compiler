import { config } from 'dotenv';
import { createApp } from './app.js';

config({ quiet: true });

const port = Number(process.env.PORT ?? '3001');
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535.');
}

// TODO(C01-AUTH): Add internal authentication before enabling remote access.
createApp().listen(port, '127.0.0.1', () => {
  console.log('Compiler service listening on port ' + port);
});
