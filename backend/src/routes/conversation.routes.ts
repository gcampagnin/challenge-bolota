import { Router } from 'express';
import { z } from 'zod';
import crypto from 'crypto';
import { AuthService } from '../modules/auth/auth-service';
import { PubMedClient } from '../modules/integrations/pubmed/types';
import { InventoryGateway } from '../modules/integrations/inventory/types';
import { WebhookDispatcher } from '../infra/webhooks/types';
import { authenticateRequest } from '../middlewares/authenticate-request';
import { regulatoryAlertMiddleware } from '../middlewares/alert/regulatory-alert';
import { HttpError } from '../errors/http-error';
import {
  ConversationServiceImpl,
  createConversationService,
  conversationInputSchema,
} from '../modules/conversation';

interface ConversationRouterDependencies {
  authService: AuthService;
  pubMedClient: PubMedClient;
  inventoryGateway: InventoryGateway;
  webhookDispatcher?: WebhookDispatcher;
}

interface ConversationRouterResult {
  router: Router;
  conversationService: ConversationServiceImpl;
}

export const createConversationRouter = ({
  authService,
  pubMedClient,
  inventoryGateway,
  webhookDispatcher,
}: ConversationRouterDependencies): ConversationRouterResult => {
  const router = Router();

  // Create conversation service
  const conversationService: ConversationServiceImpl = createConversationService({
    pubMedClient,
    inventoryGateway,
    webhookDispatcher,
  });

  // Apply regulatory alert middleware to all routes
  router.use(regulatoryAlertMiddleware);

  /**
   * POST /api/v1/messages
   * Receives initial consultation, searches PubMed, and returns scientific info.
   * Asks user if they want to check availability.
   */
  router.post(
    '/',
    authenticateRequest(authService),
    async (req, res, next) => {
      try {
        const parseResult = conversationInputSchema.safeParse(req.body);

        if (!parseResult.success) {
          throw new HttpError(400, 'Invalid request body', {
            issues: parseResult.error.flatten(),
          });
        }

        const input = parseResult.data;
        const ctx = {
          requestId: crypto.randomUUID(),
          userId: req.user?.id,
        };

        const response = await conversationService.handleMessage(ctx, input);

        // Set appropriate status based on response type
        if (response.type === 'error') {
          res.status(502).json(response);
          return;
        }

        res.json(response);
      } catch (error) {
        next(error);
      }
    }
  );

  /**
   * POST /api/v1/messages/:messageId/availability
   * Executes inventory check after user confirmation.
   * Returns price, stock, and regulatory alert.
   */
  router.post(
    '/:messageId/availability',
    authenticateRequest(authService),
    async (req, res, next) => {
      try {
        const { messageId } = req.params;

        if (!messageId || messageId.trim().length === 0) {
          throw new HttpError(400, 'Message ID is required');
        }

        // Parse and validate request body
        const bodySchema = z.object({
          productName: z.string().min(1, 'Product name is required'),
          confirmation: z.string().optional(),
        });

        const parseResult = bodySchema.safeParse(req.body);

        if (!parseResult.success) {
          throw new HttpError(400, 'Invalid request body', {
            issues: parseResult.error.flatten(),
          });
        }

        const payload = {
          messageId,
          productName: parseResult.data.productName,
          confirmation: parseResult.data.confirmation,
        };

        const ctx = {
          requestId: crypto.randomUUID(),
          userId: req.user?.id,
        };

        const response = await conversationService.triggerAvailabilityCheck(ctx, payload);

        res.json(response);
      } catch (error) {
        next(error);
      }
    }
  );

  /**
   * GET /api/v1/messages/:messageId/state
   * Debug endpoint to check conversation state (internal use only).
   */
  router.get(
    '/:messageId/state',
    authenticateRequest(authService),
    (req, res) => {
      const { messageId } = req.params;
      const state = conversationService.getStateStore().get(messageId);

      if (!state) {
        res.status(404).json({
          error: 'Conversation state not found or expired',
        });
        return;
      }

      res.json({
        messageId: state.messageId,
        productName: state.productName,
        articlesCount: state.articles.length,
        createdAt: state.createdAt.toISOString(),
        expiresAt: state.expiresAt.toISOString(),
      });
    }
  );

  return { router, conversationService };
};
