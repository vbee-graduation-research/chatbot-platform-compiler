import express from 'express';
import { internalRoutes } from './routes/internalRoutes.js';

export function createApp(token?: string) {
  const app = express();

  app.get('/health', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  app.use('/internal/v1', internalRoutes(token));

  return app;
}
