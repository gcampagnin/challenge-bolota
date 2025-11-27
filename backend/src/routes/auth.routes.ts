import { Router, Request } from 'express';
import { z } from 'zod';
import { AuthService } from '../modules/auth/auth-service';
import { authenticateRequest } from '../middlewares/authenticate-request';
import { HttpError } from '../errors/http-error';
import { authRateLimiter } from '../modules/auth/rate-limiter';
import { authLoginAttemptsTotal, structuredLogger } from '../infra/monitoring';

const loginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});

/**
 * Gets the client identifier for rate limiting from the request.
 * Uses X-Forwarded-For header if available (behind proxy), otherwise uses IP.
 */
const getClientIdentifier = (req: Request): string => {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string') {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
};

export const createAuthRouter = (authService: AuthService) => {
  const router = Router();

  router.post('/login', async (req, res, next) => {
    const clientId = getClientIdentifier(req);

    // Check if client is rate limited
    if (authRateLimiter.isBlocked(clientId)) {
      const remainingMs = authRateLimiter.getRemainingBlockTime(clientId);
      const remainingSeconds = Math.ceil(remainingMs / 1000);

      structuredLogger.warn('Rate limited login attempt blocked', {
        eventType: 'rate_limit_blocked',
        remainingSeconds,
      });

      res.status(429).json({
        error: 'Too many failed login attempts',
        message: `Please try again in ${remainingSeconds} seconds`,
        retryAfter: remainingSeconds,
      });
      return;
    }

    try {
      const credentials = loginSchema.parse(req.body);
      const authResult = await authService.authenticate(credentials);

      // Successful login - clear rate limit
      authRateLimiter.recordSuccess(clientId);
      authLoginAttemptsTotal.labels('success').inc();

      structuredLogger.info('User logged in successfully', {
        eventType: 'login_success',
        userId: authResult.user.id,
      });

      res.json(authResult);
    } catch (error) {
      if (error instanceof z.ZodError) {
        next(new HttpError(400, 'Invalid request body', { issues: error.flatten() }));
        return;
      }

      // Record failed attempt for rate limiting
      if (error instanceof HttpError && error.statusCode === 401) {
        const attempts = authRateLimiter.recordFailedAttempt(clientId);
        authLoginAttemptsTotal.labels('failure').inc();

        structuredLogger.warn('Failed login attempt', {
          eventType: 'login_failure',
          attempts,
          maxAttempts: 5,
        });
      }

      next(error);
    }
  });

  router.get('/profile', authenticateRequest(authService), (req, res) => {
    res.json({ user: req.user });
  });

  return router;
};
