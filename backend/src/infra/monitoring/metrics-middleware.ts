import { Request, Response, NextFunction } from 'express';
import { httpRequestDurationSeconds } from './metrics-registry';

const normalizeRoutePath = (path: string, baseUrl: string): string => {
  const fullPath = baseUrl + path;

  const withoutUuids = fullPath.replace(
    /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi,
    ':id'
  );

  const withoutNumericIds = withoutUuids.replace(/\/\d+/g, '/:id');

  return withoutNumericIds || '/';
};

export const metricsMiddleware = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  if (req.path === '/metrics') {
    next();
    return;
  }

  const startTime = process.hrtime.bigint();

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
