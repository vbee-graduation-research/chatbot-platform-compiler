import { Router, json, type ErrorRequestHandler } from 'express';
import { validateExecuteRequest, validateWorkflow } from '../service/internalService.js';

export function internalRoutes(token?: string) {
  const router = Router();
  router.use(json());
  router.post('/validate', (req, res) => {
    const result = validateWorkflow(req.body);
    res.status(result.valid ? 200 : 422).json(result);
  });
  router.post('/execute', (req, res) => {
    if (!token) {
      res.status(503).json({ error: 'RUNTIME_NOT_CONFIGURED' });
      return;
    }
    if (req.get('authorization') !== `Bearer ${token}`) {
      res.status(401).json({ error: 'UNAUTHORIZED' });
      return;
    }
    const result = validateExecuteRequest(req.body);
    if (!result.valid) {
      res.status(422).json({ error: 'INVALID_EXECUTE_REQUEST', errors: result.errors });
      return;
    }

    // TODO(C04-runtime): Reuse C03 validation and prepare the graph in the next increment.
    res.status(501).json({ error: 'EXECUTION_NOT_IMPLEMENTED' });
  });
  const handleError: ErrorRequestHandler = (error, req, res, _next) => {
    const invalidJson =
      error instanceof SyntaxError && 'type' in error && error.type === 'entity.parse.failed';
    const code = invalidJson ? 'INVALID_JSON' : 'INTERNAL_SERVER_ERROR';
    res.status(invalidJson ? 400 : 500);
    if (/^\/validate\/?$/i.test(req.path)) {
      res.json({
        valid: false,
        errors: [
          {
            code,
            path: '',
            message: invalidJson
              ? 'Request body must be valid JSON.'
              : 'Validation could not be completed.',
          },
        ],
      });
      return;
    }
    res.json({ error: code });
  };
  router.use(handleError);
  return router;
}
