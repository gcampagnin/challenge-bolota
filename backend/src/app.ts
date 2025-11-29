import cors from 'cors';
import express, { Express } from 'express';
import { AppConfig } from './config';
import { createDatabaseConnection, DatabaseConnection } from './infra/persistence/sqlite/sqlite-client';
import { createUserRepository } from './infra/persistence/sqlite/user-repository';
import { createProductRepository } from './infra/persistence/sqlite/product-repository';
import { metricsMiddleware, structuredLogger, inventoryCacheHydrationTotal } from './infra/monitoring';
import { createWebhookRepository, createWebhookDispatcher, WebhookDispatcher } from './infra/webhooks';
import { errorHandler } from './middlewares/error-handler';
import { requestLogger } from './middlewares/request-logger';
import { AuthService } from './modules/auth/auth-service';
import {
  InventoryGateway,
  InventoryDbLoader,
  InventoryGatewayImpl,
  createAvailabilityAuditRepository,
} from './modules/integrations/inventory';
import { PubMedClient, createPubMedClient } from './modules/integrations/pubmed';
import { OpenAIClient, createOpenAIClient } from './modules/integrations/openai';
import { createRootRouter } from './routes';

export interface ApplicationContext {
  config: AppConfig;
  database: DatabaseConnection;
  authService: AuthService;
  inventoryGateway?: InventoryGateway;
  inventoryLoader?: InventoryDbLoader;
  pubMedClient?: PubMedClient;
  webhookDispatcher?: WebhookDispatcher;
  openAIClient?: OpenAIClient;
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

  await new Promise((resolve) => setTimeout(resolve, 100));

  const userRepository = createUserRepository(database.instance);
  const productRepository = createProductRepository(database.instance);

  const authService = new AuthService({
    secret: config.jwtSecret,
    expiresIn: config.jwtExpiresIn,
    userRepository,
    users: config.allowedUsers,
  });

  const webhookRepository = createWebhookRepository(database.instance);
  const webhookDispatcher = createWebhookDispatcher(webhookRepository);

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

  const openAIClient = createOpenAIClient({
    apiKey: process.env.PERPLEXITY_API_KEY,
    model: process.env.PERPLEXITY_MODEL || 'sonar',
    maxTokens: parseInt(process.env.PERPLEXITY_MAX_TOKENS || '2000', 10),
    temperature: parseFloat(process.env.PERPLEXITY_TEMPERATURE || '0.7'),
  });
  if (openAIClient.isAvailable()) {
    structuredLogger.info('Perplexity AI client initialized successfully - AI responses enabled', {
      eventType: 'perplexity_init',
      model: process.env.PERPLEXITY_MODEL || 'sonar',
    });
  } else {
    structuredLogger.warn('Perplexity AI client not available - using fallback responses', {
      eventType: 'perplexity_init_skipped',
    });
  }

  let inventoryGateway: InventoryGateway | undefined;
  let inventoryLoader: InventoryDbLoader | undefined;

  if (!options.skipInventoryInit) {
    const auditRepository = createAvailabilityAuditRepository(database.instance);
    inventoryLoader = new InventoryDbLoader(productRepository);

    try {
      await inventoryLoader.initialize();
      inventoryGateway = new InventoryGatewayImpl(inventoryLoader, auditRepository);
      inventoryCacheHydrationTotal.labels('success').inc();
      structuredLogger.info('Inventory gateway initialized from database successfully', {
        eventType: 'inventory_init',
      });
    } catch (error) {
      inventoryCacheHydrationTotal.labels('failure').inc();
      structuredLogger.error('Failed to initialize inventory gateway', {
        eventType: 'inventory_init_error',
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }

  const app = express();
  app.locals.database = database;
  app.locals.authService = authService;
  app.locals.inventoryGateway = inventoryGateway;
  app.locals.inventoryLoader = inventoryLoader;
  app.locals.pubMedClient = pubMedClient;
  app.locals.webhookDispatcher = webhookDispatcher;
  app.locals.openAIClient = openAIClient;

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
    openAIClient,
  });
  app.locals.conversationService = conversationService;
  app.use(router);

  app.use((_req, res) => {
    res.status(404).json({ error: 'Route not found' });
  });
  app.use(errorHandler);

  return app;
};
