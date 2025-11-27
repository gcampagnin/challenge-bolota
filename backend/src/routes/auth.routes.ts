import { Router } from 'express';
import { z } from 'zod';
import { AuthService } from '../modules/auth/auth-service';
import { authenticateRequest } from '../middlewares/authenticate-request';
import { HttpError } from '../errors/http-error';

const loginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});

export const createAuthRouter = (authService: AuthService) => {
  const router = Router();
  router.post('/login', async (req, res, next) => {
    try {
      const credentials = loginSchema.parse(req.body);
      const authResult = await authService.authenticate(credentials);
      res.json(authResult);
    } catch (error) {
      if (error instanceof z.ZodError) {
        next(new HttpError(400, 'Invalid request body', { issues: error.flatten() }));
        return;
      }
      next(error);
    }
  });
  router.get('/profile', authenticateRequest(authService), (req, res) => {
    res.json({ user: req.user });
  });
  return router;
};
