import { Request, Response, NextFunction } from 'express';
import { REGULATORY_ALERT } from '../../modules/conversation/types';

const ALERT_REQUIRED_PATHS = [
  '/api/v1/messages',
  '/api/v1/inventory/search',
];

const shouldIncludeAlert = (path: string, statusCode: number): boolean => {
  if (statusCode < 200 || statusCode >= 300) {
    return false;
  }

  return ALERT_REQUIRED_PATHS.some((alertPath) => path.startsWith(alertPath));
};

export const regulatoryAlertMiddleware = (req: Request, res: Response, next: NextFunction): void => {
  const originalJson = res.json.bind(res);

  res.json = function (body: unknown): Response {
    if (typeof body === 'object' && body !== null && !Array.isArray(body)) {
      const responseBody = body as Record<string, unknown>;

      if (shouldIncludeAlert(req.path, res.statusCode) && !responseBody.alert) {
        responseBody.alert = REGULATORY_ALERT;
      }

      if (responseBody.availability && typeof responseBody.availability === 'object') {
        if (!responseBody.alert) {
          responseBody.alert = REGULATORY_ALERT;
        }
      }
    }

    return originalJson(body);
  };

  next();
};

export const appendAlertToMessage = (message: string): string => {
  if (message.includes(REGULATORY_ALERT)) {
    return message;
  }
  return `${message}\n\n${REGULATORY_ALERT}`;
};

export const withRegulatoryAlert = <T extends object>(response: T): T & { alert: string } => {
  return {
    ...response,
    alert: REGULATORY_ALERT,
  };
};
