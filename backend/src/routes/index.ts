import { Router } from 'express';
import { AppConfig } from '../config';
import { AuthService } from '../modules/auth/auth-service';
import { createAuthRouter } from './auth.routes';
import { createHealthRouter } from './health.routes';

interface RouterDependencies {
  config: AppConfig;
  authService: AuthService;
}

export const createRootRouter = ({ config, authService }: RouterDependencies) => {
  const router = Router();
  router.use(createHealthRouter(config));
  router.use('/auth', createAuthRouter(authService));
  return router;
};
