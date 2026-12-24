import { Router, json, type ErrorRequestHandler } from 'express';
import { executeWorkflow, validateWorkflow } from '../service/internalService.js';

export function internalRoutes() {
  const router = Router();
  router.use(json());
  router.post('/validate', (req, res) => {
    res.status(501).json(validateWorkflow(req.body));
  });
  router.post('/execute', (req, res) => {
    res.status(501).json(executeWorkflow(req.body));
  });
  const handleError: ErrorRequestHandler = (error, _req, res, _next) => {
    if (error instanceof SyntaxError && 'type' in error && error.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'INVALID_JSON' });
      return;
    }
    res.status(500).json({ error: 'INTERNAL_SERVER_ERROR' });
  };
  router.use(handleError);
  return router;
}
