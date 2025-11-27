import { Router, Request, Response } from 'express';
import { metricsRegistry } from '../infra/monitoring';

/**
 * Creates a router for the /metrics endpoint exposing Prometheus metrics.
 */
export const createMetricsRouter = (): Router => {
  const router = Router();

  router.get('/metrics', async (_req: Request, res: Response) => {
    try {
      res.set('Content-Type', metricsRegistry.contentType);
      const metrics = await metricsRegistry.metrics();
      res.end(metrics);
    } catch (error) {
      res.status(500).end(
        error instanceof Error ? error.message : 'Failed to collect metrics'
      );
    }
  });

  return router;
};
