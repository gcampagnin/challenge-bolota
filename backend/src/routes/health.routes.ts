import { Router } from 'express';
import { AppConfig } from '../config';

export const createHealthRouter = (config: AppConfig) => {
  const router = Router();
  router.get('/health', (_req, res) => {
    void _req;
    res.json({
      status: 'healthy',
      environment: config.nodeEnv,
      timestamp: new Date().toISOString(),
      uptimeInSeconds: Math.round(process.uptime()),
    });
  });
  return router;
};
