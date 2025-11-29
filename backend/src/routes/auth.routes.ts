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

const registerSchema = z.object({
  username: z.string().min(1).email('Username must be a valid email'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  name: z.string().min(1, 'Name is required'),
  role: z.enum(['veterinary', 'internal']).default('veterinary'),
});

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

  router.post('/register', async (req, res, next) => {
    try {
      const input = registerSchema.parse(req.body);
      const result = await authService.register(input);

      structuredLogger.info('User registered successfully', {
        eventType: 'register_success',
        userId: result.user.id,
        username: result.user.username,
      });

      res.status(201).json(result);
    } catch (error) {
      if (error instanceof z.ZodError) {
        next(new HttpError(400, 'Invalid request body', { issues: error.flatten() }));
        return;
      }

      if (error instanceof HttpError) {
        structuredLogger.warn('Registration failed', {
          eventType: 'register_failure',
          reason: error.message,
        });
        next(error);
        return;
      }

      next(error);
    }
  });

  return router;
};
