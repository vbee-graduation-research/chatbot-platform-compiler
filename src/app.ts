import type { ModelCatalog } from './gateway/modelCatalog.js';
import express from 'express';
import { internalRoutes } from './routes/internalRoutes.js';
import type { WorkflowExecutor } from './runtime/executeWorkflow.js';

export function createApp(token?: string, execute?: WorkflowExecutor, catalog?: ModelCatalog) {
  const app = express();

  app.get('/health', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  app.use('/internal/v1', internalRoutes(token, execute, catalog));

  return app;
}
