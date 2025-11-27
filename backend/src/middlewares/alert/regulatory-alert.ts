import { Request, Response, NextFunction } from 'express';
import { REGULATORY_ALERT } from '../../modules/conversation/types';

/**
 * Response types that should include the regulatory alert.
 */
const ALERT_REQUIRED_PATHS = [
  '/api/v1/messages',
  '/api/v1/inventory/search',
];

/**
 * Checks if the response should include the regulatory alert.
 */
const shouldIncludeAlert = (path: string, statusCode: number): boolean => {
  // Only add alert to successful responses
  if (statusCode < 200 || statusCode >= 300) {
    return false;
  }

  // Check if path requires alert
  return ALERT_REQUIRED_PATHS.some((alertPath) => path.startsWith(alertPath));
};

/**
 * Middleware that ensures the regulatory alert is included in responses
 * that contain medication information.
 *
 * This is a post-processing middleware that wraps res.json to inject
 * the alert when appropriate.
 */
export const regulatoryAlertMiddleware = (req: Request, res: Response, next: NextFunction): void => {
  const originalJson = res.json.bind(res);

  res.json = function (body: unknown): Response {
    // Only process if body is an object
    if (typeof body === 'object' && body !== null && !Array.isArray(body)) {
      const responseBody = body as Record<string, unknown>;

      // Add alert if path requires it and alert is not already present
      if (shouldIncludeAlert(req.path, res.statusCode) && !responseBody.alert) {
        responseBody.alert = REGULATORY_ALERT;
      }

      // Ensure alert is present in nested availability responses
      if (responseBody.availability && typeof responseBody.availability === 'object') {
        // Don't override existing message but ensure alert is at top level
        if (!responseBody.alert) {
          responseBody.alert = REGULATORY_ALERT;
        }
      }
    }

    return originalJson(body);
  };

  next();
};

/**
 * Helper function to append alert to a message string.
 */
export const appendAlertToMessage = (message: string): string => {
  if (message.includes(REGULATORY_ALERT)) {
    return message;
  }
  return `${message}\n\n${REGULATORY_ALERT}`;
};

/**
 * Helper function to create a response object with the regulatory alert.
 */
export const withRegulatoryAlert = <T extends object>(response: T): T & { alert: string } => {
  return {
    ...response,
    alert: REGULATORY_ALERT,
  };
};
