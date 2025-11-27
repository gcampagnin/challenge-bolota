import { Router } from 'express';
import { AppConfig } from '../config';
import { AuthService } from '../modules/auth/auth-service';
import { InventoryGateway } from '../modules/integrations/inventory/types';
import { createAuthRouter } from './auth.routes';
import { createHealthRouter } from './health.routes';
import { createInventoryRouter } from './inventory.routes';

interface RouterDependencies {
  config: AppConfig;
  authService: AuthService;
  inventoryGateway?: InventoryGateway;
}

export const createRootRouter = ({ config, authService, inventoryGateway }: RouterDependencies) => {
  const router = Router();
  router.use(createHealthRouter(config));
  router.use('/auth', createAuthRouter(authService));

  if (inventoryGateway) {
    router.use('/api/v1/inventory', createInventoryRouter({ authService, inventoryGateway }));
  }

  return router;
};
