import { NextFunction, Request, Response } from 'express';
import { structuredLogger } from '../infra/monitoring';

export const requestLogger = (req: Request, res: Response, next: NextFunction) => {
  const startTime = Date.now();

  // Log on response finish to capture duration
  res.on('finish', () => {
    const durationMs = Date.now() - startTime;

    structuredLogger.info('HTTP request completed', {
      eventType: 'http_request',
      method: req.method,
      path: req.path,
      statusCode: res.statusCode,
      durationMs,
    });
  });

  next();
};
