import cors from 'cors';
import express, { Express } from 'express';
import { AppConfig } from './config';
import { createDatabaseConnection, DatabaseConnection } from './infra/persistence/sqlite/sqlite-client';
import { metricsMiddleware, structuredLogger, inventoryCacheHydrationTotal } from './infra/monitoring';
import { createWebhookRepository, createWebhookDispatcher, WebhookDispatcher } from './infra/webhooks';
import { errorHandler } from './middlewares/error-handler';
import { requestLogger } from './middlewares/request-logger';
import { AuthService } from './modules/auth/auth-service';
import {
  InventoryGateway,
  InventoryLoader,
  InventoryGatewayImpl,
  createAvailabilityAuditRepository,
} from './modules/integrations/inventory';
import { PubMedClient, createPubMedClient } from './modules/integrations/pubmed';
import { createRootRouter } from './routes';

export interface ApplicationContext {
  config: AppConfig;
  database: DatabaseConnection;
  authService: AuthService;
  inventoryGateway?: InventoryGateway;
  inventoryLoader?: InventoryLoader;
  pubMedClient?: PubMedClient;
  webhookDispatcher?: WebhookDispatcher;
}

export interface CreateAppOptions {
  skipInventoryInit?: boolean;
  skipPubMedInit?: boolean;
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

  // Initialize webhook dispatcher
  const webhookRepository = createWebhookRepository(database.instance);
  const webhookDispatcher = createWebhookDispatcher(webhookRepository);

  // Initialize PubMed client
  let pubMedClient: PubMedClient | undefined;
  if (!options.skipPubMedInit) {
    pubMedClient = createPubMedClient({
      apiKey: process.env.PUBMED_API_KEY,
      timeoutMs: 4000,
      maxRetries: 2,
    });
    structuredLogger.info('PubMed client initialized successfully', {
      eventType: 'pubmed_init',
    });
  }

  // Initialize inventory gateway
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
      inventoryCacheHydrationTotal.labels('success').inc();
      structuredLogger.info('Inventory gateway initialized successfully', {
        eventType: 'inventory_init',
      });
    } catch (error) {
      inventoryCacheHydrationTotal.labels('failure').inc();
      structuredLogger.error('Failed to initialize inventory gateway', {
        eventType: 'inventory_init_error',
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
  app.locals.pubMedClient = pubMedClient;
  app.locals.webhookDispatcher = webhookDispatcher;

  app.use(cors());
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));
  app.use(metricsMiddleware);
  app.use(requestLogger);

  const { router, conversationService } = createRootRouter({
    config,
    authService,
    inventoryGateway,
    pubMedClient,
    webhookDispatcher,
  });
  app.locals.conversationService = conversationService;
  app.use(router);

  app.use((_req, res) => {
    res.status(404).json({ error: 'Route not found' });
  });
  app.use(errorHandler);

  return app;
};
