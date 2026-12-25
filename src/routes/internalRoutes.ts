import { Router, json, type ErrorRequestHandler } from 'express';
import { executeWorkflow, validateWorkflow } from '../service/internalService.js';
import { hasSchemaError } from '../validation/validationResult.js';

export function internalRoutes() {
  const router = Router();
  router.use(json());
  router.post('/validate', (req, res) => {
    const result = validateWorkflow(req.body);
    res.status(hasSchemaError(result) ? 422 : 200).json(result);
  });
  router.post('/execute', (req, res) => {
    res.status(501).json(executeWorkflow(req.body));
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
