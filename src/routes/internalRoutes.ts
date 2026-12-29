import { defaultModelCatalog } from '../validation/allowedModels.js';
import { Router, json, type ErrorRequestHandler } from 'express';
import { prepareExecuteRequest, validateWorkflow } from '../service/internalService.js';
import type { WorkflowExecutor } from '../runtime/executeWorkflow.js';
import { UnsupportedNodeConfig } from '../runtime/contracts.js';

const failureStatus = { MESSAGE_TOO_LONG: 422, MODEL_TIMEOUT: 504, STEP_FAILED: 502 };

export function internalRoutes(
  token?: string,
  execute?: WorkflowExecutor,
  catalog = defaultModelCatalog,
) {
  const router = Router();
  router.use(json());
  router.post('/validate', (req, res) => {
    const result = validateWorkflow(req.body, catalog);
    res.status(result.valid ? 200 : 422).json(result);
  });
  router.post('/execute', async (req, res) => {
    if (!token) {
      res.status(503).json({ error: 'RUNTIME_NOT_CONFIGURED' });
      return;
    }
    if (req.get('authorization') !== `Bearer ${token}`) {
      res.status(401).json({ error: 'UNAUTHORIZED' });
      return;
    }
    const result = prepareExecuteRequest(req.body, catalog);
    if (!result.valid) {
      res.status(422).json({ error: result.error, errors: result.errors });
      return;
    }

    if (!execute) {
      res.status(501).json({ error: 'EXECUTION_NOT_IMPLEMENTED' });
      return;
    }

    const response = await execute(result, catalog);
    res
      .status(response.status === 'succeeded' ? 200 : failureStatus[response.error])
      .json(response);
  });
  const handleError: ErrorRequestHandler = (error, req, res, _next) => {
    if (error instanceof UnsupportedNodeConfig) {
      res.status(422).json({
        error: 'INVALID_WORKFLOW',
        errors: [
          {
            code: 'UNSUPPORTED_NODE_CONFIG',
            node_id: error.step.sourceId,
            path: error.step.sourcePath + '/config',
            message: error.message,
          },
        ],
      });
      return;
    }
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
