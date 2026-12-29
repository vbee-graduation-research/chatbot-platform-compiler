import { config } from 'dotenv';
import { createApp } from './app.js';

config({ quiet: true });

const fakeEnabled =
  process.env.NODE_ENV === 'development' && process.env.RUNTIME_FAKE_MODEL === 'true';
const execute = fakeEnabled
  ? (await import('./runtime/developmentExecutor.js')).createDevelopmentExecutor()
  : undefined;
const app = createApp(process.env.RUNTIME_INTERNAL_TOKEN, execute);
const PORT = Number(process.env.PORT ?? 3001);
if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535.');
}

// TODO(C01-AUTH): Add internal authentication before enabling remote access.
app.listen(PORT, 'localhost', () => {
  console.log(
    `Server được tạo bởi nhóm phát triển VBEE AI PLATFORM và chạy tại http://localhost:${PORT}`,
  );
});
