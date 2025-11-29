import { AuthenticatedUser } from '../../modules/auth/types';
import { AuthService } from '../../modules/auth/auth-service';
import { DatabaseConnection } from '../../infra/persistence/sqlite/sqlite-client';
import { InventoryGateway } from '../../modules/integrations/inventory/types';
import { InventoryDbLoader } from '../../modules/integrations/inventory/inventory-db-loader';
import { PubMedClient } from '../../modules/integrations/pubmed/types';
import { WebhookDispatcher } from '../../infra/webhooks/types';

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }

    interface Locals {
      database?: DatabaseConnection;
      authService?: AuthService;
      inventoryGateway?: InventoryGateway;
      inventoryLoader?: InventoryDbLoader;
      pubMedClient?: PubMedClient;
      webhookDispatcher?: WebhookDispatcher;
    }
  }
}

export {};
