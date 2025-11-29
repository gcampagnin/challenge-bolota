import { Router } from 'express';
import { AppConfig } from '../config';
import { AuthService } from '../modules/auth/auth-service';
import { InventoryGateway } from '../modules/integrations/inventory/types';
import { PubMedClient } from '../modules/integrations/pubmed/types';
import { OpenAIClient } from '../modules/integrations/openai/types';
import { WebhookDispatcher } from '../infra/webhooks/types';
import { createAuthRouter } from './auth.routes';
import { createHealthRouter } from './health.routes';
import { createInventoryRouter } from './inventory.routes';
import { createConversationRouter } from './conversation.routes';
import { createMetricsRouter } from './metrics.routes';

interface RouterDependencies {
  config: AppConfig;
  authService: AuthService;
  inventoryGateway?: InventoryGateway;
  pubMedClient?: PubMedClient;
  webhookDispatcher?: WebhookDispatcher;
  openAIClient?: OpenAIClient;
}

interface RootRouterResult {
  router: Router;
  conversationService?: ReturnType<typeof createConversationRouter>['conversationService'];
}

export const createRootRouter = ({
  config,
  authService,
  inventoryGateway,
  pubMedClient,
  webhookDispatcher,
  openAIClient,
}: RouterDependencies): RootRouterResult => {
  const router = Router();
  let conversationService: RootRouterResult['conversationService'];

  router.use(createHealthRouter(config));
  router.use(createMetricsRouter());
  router.use('/auth', createAuthRouter(authService));

  if (inventoryGateway) {
    router.use('/api/v1/inventory', createInventoryRouter({ authService, inventoryGateway }));
  }

  if (pubMedClient && inventoryGateway) {
    const conversationResult = createConversationRouter({
      authService,
      pubMedClient,
      inventoryGateway,
      webhookDispatcher,
      openAIClient,
    });
    router.use('/api/v1/messages', conversationResult.router);
    conversationService = conversationResult.conversationService;
  }

  return { router, conversationService };
};
