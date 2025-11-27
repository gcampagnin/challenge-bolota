import { Request, Response, NextFunction } from 'express';
import { httpRequestDurationSeconds } from './metrics-registry';

/**
 * Normalizes route path for metrics labels to avoid high cardinality.
 * Replaces dynamic segments with placeholders.
 */
const normalizeRoutePath = (path: string, baseUrl: string): string => {
  const fullPath = baseUrl + path;

  // Replace UUIDs
  const withoutUuids = fullPath.replace(
    /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi,
    ':id'
  );

  // Replace numeric IDs
  const withoutNumericIds = withoutUuids.replace(/\/\d+/g, '/:id');

  return withoutNumericIds || '/';
};

/**
 * Middleware that tracks HTTP request duration for Prometheus metrics.
 */
export const metricsMiddleware = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  // Skip metrics endpoint to avoid infinite loop
  if (req.path === '/metrics') {
    next();
    return;
  }

  const startTime = process.hrtime.bigint();

  // Hook into response finish event
  res.on('finish', () => {
    const endTime = process.hrtime.bigint();
    const durationNs = Number(endTime - startTime);
    const durationSeconds = durationNs / 1e9;

    const route = normalizeRoutePath(req.path, req.baseUrl);
    const method = req.method;
    const statusCode = res.statusCode.toString();

    httpRequestDurationSeconds
      .labels(method, route, statusCode)
      .observe(durationSeconds);
  });

  next();
};
