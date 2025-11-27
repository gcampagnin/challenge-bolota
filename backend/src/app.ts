import cors from 'cors';
import express, { Express } from 'express';
import { AppConfig } from './config';
import { createDatabaseConnection, DatabaseConnection } from './infra/persistence/sqlite/sqlite-client';
import { errorHandler } from './middlewares/error-handler';
import { requestLogger } from './middlewares/request-logger';
import { AuthService } from './modules/auth/auth-service';
import {
  InventoryGateway,
  InventoryLoader,
  InventoryGatewayImpl,
  createAvailabilityAuditRepository,
} from './modules/integrations/inventory';
import { createRootRouter } from './routes';

export interface ApplicationContext {
  config: AppConfig;
  database: DatabaseConnection;
  authService: AuthService;
  inventoryGateway?: InventoryGateway;
  inventoryLoader?: InventoryLoader;
}

export interface CreateAppOptions {
  skipInventoryInit?: boolean;
}

export const createApp = async (
  config: AppConfig,
  options: CreateAppOptions = {}
): Promise<Express> => {
  const database = createDatabaseConnection(config.databasePath);
  const authService = new AuthService({
    secret: config.jwtSecret,
    expiresIn: config.jwtExpiresIn,
    users: config.allowedUsers,
  });

  let inventoryGateway: InventoryGateway | undefined;
  let inventoryLoader: InventoryLoader | undefined;

  if (!options.skipInventoryInit) {
    const auditRepository = createAvailabilityAuditRepository(database.instance);
    inventoryLoader = new InventoryLoader({
      csvPath: config.inventoryCsvPath,
    });

    try {
      await inventoryLoader.initialize();
      inventoryGateway = new InventoryGatewayImpl(inventoryLoader, auditRepository);
      console.log('Inventory gateway initialized successfully');
    } catch (error) {
      console.error('Failed to initialize inventory gateway', {
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      // Continue without inventory - it can be loaded later via reload endpoint
    }
  }

  const app = express();
  app.locals.database = database;
  app.locals.authService = authService;
  app.locals.inventoryGateway = inventoryGateway;
  app.locals.inventoryLoader = inventoryLoader;

  app.use(cors());
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));
  app.use(requestLogger);
  app.use(createRootRouter({ config, authService, inventoryGateway }));
  app.use((_req, res) => {
    res.status(404).json({ error: 'Route not found' });
  });
  app.use(errorHandler);

  return app;
};
