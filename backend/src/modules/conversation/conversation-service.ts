import crypto from 'crypto';
import { PubMedClient, ScientificArticle } from '../integrations/pubmed/types';
import { InventoryGateway } from '../integrations/inventory/types';
import { WebhookDispatcher, createWebhookEvent, trackWebhookOperation } from '../../infra/webhooks';
import { IntentDetector } from './intent-detector';
import { ConversationStateStore } from './conversation-state-store';
import { generateMedicationExplanation } from './medication-explainer';
import {
  RequestContext,
  ConversationInput,
  ConversationResponse,
  AvailabilityRequest,
  AvailabilityResponse,
  AvailabilityInfo,
  ConversationState,
  REGULATORY_ALERT,
} from './types';

const generateMessageId = (): string => crypto.randomUUID();

interface ConversationServiceDependencies {
  pubMedClient: PubMedClient;
  inventoryGateway: InventoryGateway;
  webhookDispatcher?: WebhookDispatcher;
  stateStore?: ConversationStateStore;
  intentDetector?: IntentDetector;
}

export class ConversationServiceImpl {
  private readonly pubMedClient: PubMedClient;
  private readonly inventoryGateway: InventoryGateway;
  private readonly webhookDispatcher?: WebhookDispatcher;
  private readonly stateStore: ConversationStateStore;
  private readonly intentDetector: IntentDetector;

  constructor(deps: ConversationServiceDependencies) {
    this.pubMedClient = deps.pubMedClient;
    this.inventoryGateway = deps.inventoryGateway;
    this.webhookDispatcher = deps.webhookDispatcher;
    this.stateStore = deps.stateStore ?? new ConversationStateStore();
    this.intentDetector = deps.intentDetector ?? new IntentDetector();
  }

  /**
   * Handles incoming message and returns scientific information.
   * After returning articles, stores state for potential availability check.
   */
  public async handleMessage(
    ctx: RequestContext,
    input: ConversationInput
  ): Promise<ConversationResponse> {
    const messageId = generateMessageId();
    const startTime = Date.now();

    console.log('Conversation message received', {
      requestId: ctx.requestId,
      messageId,
      messageLength: input.message.length,
      species: input.species,
    });

    try {
      // Extract medication name from message
      const medicationName = this.intentDetector.extractMedicationName(input.message) ?? input.message;

      // Create webhook event for tracking
      const webhookEvent = createWebhookEvent({
        type: 'pubmed_request',
        payload: {
          term: medicationName,
          species: input.species,
          requestId: ctx.requestId,
        },
      });

      // Track webhook and execute PubMed search
      let evidence;
      if (this.webhookDispatcher) {
        evidence = await trackWebhookOperation(
          this.webhookDispatcher,
          webhookEvent,
          () => this.pubMedClient.searchArticles(ctx, {
            term: medicationName,
            species: input.species,
            limit: 5,
          })
        );
      } else {
        evidence = await this.pubMedClient.searchArticles(ctx, {
          term: medicationName,
          species: input.species,
          limit: 5,
        });
      }

      const duration = Date.now() - startTime;

      // Handle case with no articles found
      if (evidence.articles.length === 0) {
        console.log('No articles found', {
          requestId: ctx.requestId,
          messageId,
          searchTerm: medicationName,
          durationMs: duration,
        });

        // Generate explanation even without articles
        const medicationExplanation = generateMedicationExplanation(medicationName, evidence.articles, input.species);
        const scientificContent = this.buildScientificContent(medicationName, medicationExplanation, evidence.articles);

        // Store state for potential availability check even when no articles found
        const state: ConversationState = {
          messageId,
          userId: ctx.userId ?? 'anonymous',
          productName: medicationName,
          scientificContent,
          articles: evidence.articles,
          createdAt: new Date(),
          expiresAt: new Date(Date.now() + 30 * 60 * 1000), // 30 min TTL
        };
        this.stateStore.set(state);

        return this.buildNoResultsResponse(messageId, medicationName, scientificContent);
      }

      // Generate brief explanation about the medication based on PubMed articles
      const medicationExplanation = generateMedicationExplanation(medicationName, evidence.articles, input.species);

      // Build scientific content with explanation and articles
      const scientificContent = this.buildScientificContent(medicationName, medicationExplanation, evidence.articles);

      // Store state for potential availability check
      const state: ConversationState = {
        messageId,
        userId: ctx.userId ?? 'anonymous',
        productName: medicationName,
        scientificContent,
        articles: evidence.articles,
        createdAt: new Date(),
        expiresAt: new Date(Date.now() + 30 * 60 * 1000), // 30 min TTL
      };
      this.stateStore.set(state);

      console.log('Conversation message processed', {
        requestId: ctx.requestId,
        messageId,
        articlesFound: evidence.articles.length,
        durationMs: duration,
      });

      return this.buildScientificResponse(messageId, scientificContent, evidence.articles, medicationName);
    } catch (error) {
      console.error('Conversation message handling failed', {
        requestId: ctx.requestId,
        messageId,
        error: error instanceof Error ? error.message : 'Unknown error',
        durationMs: Date.now() - startTime,
      });

      return this.buildErrorResponse(messageId, error);
    }
  }

  /**
   * Triggers availability check after user confirmation.
   * Retrieves stored state and queries inventory.
   */
  public async triggerAvailabilityCheck(
    ctx: RequestContext,
    payload: AvailabilityRequest
  ): Promise<AvailabilityResponse> {
    const startTime = Date.now();

    console.log('Availability check initiated', {
      requestId: ctx.requestId,
      messageId: payload.messageId,
      productName: payload.productName,
    });

    // Validate confirmation if provided
    if (payload.confirmation) {
      const isConfirmed = this.intentDetector.isPositiveConfirmation(payload.confirmation);
      if (!isConfirmed) {
        console.log('Non-positive confirmation received', {
          requestId: ctx.requestId,
          messageId: payload.messageId,
          confirmation: payload.confirmation,
        });
      }
    }

    // Retrieve stored state (optional - we can proceed without it)
    const state = this.stateStore.get(payload.messageId);
    if (state) {
      console.log('Conversation state retrieved', {
        requestId: ctx.requestId,
        messageId: payload.messageId,
        storedProductName: state.productName,
      });
    }

    // Use product name from payload or stored state
    const productName = payload.productName || state?.productName;
    if (!productName) {
      return this.buildAvailabilityErrorResponse(payload.messageId, 'Product name is required');
    }

    try {
      // Create webhook event for tracking
      const webhookEvent = createWebhookEvent({
        type: 'inventory_request',
        payload: {
          productName,
          requestId: ctx.requestId,
        },
        timeoutMs: 2000,
      });

      // Track webhook and execute inventory lookup
      let match;
      if (this.webhookDispatcher) {
        match = await trackWebhookOperation(
          this.webhookDispatcher,
          webhookEvent,
          () => this.inventoryGateway.findByName(ctx, productName)
        );
      } else {
        match = await this.inventoryGateway.findByName(ctx, productName);
      }

      const duration = Date.now() - startTime;

      // Clean up state after use
      if (state) {
        this.stateStore.delete(payload.messageId);
      }

      // Build availability response
      const availabilityInfo = this.buildAvailabilityInfo(productName, match);

      console.log('Availability check completed', {
        requestId: ctx.requestId,
        messageId: payload.messageId,
        productName,
        found: availabilityInfo.found,
        available: availabilityInfo.available,
        durationMs: duration,
      });

      return {
        messageId: payload.messageId,
        type: 'availability',
        availability: availabilityInfo,
        alert: REGULATORY_ALERT,
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      console.error('Availability check failed', {
        requestId: ctx.requestId,
        messageId: payload.messageId,
        error: error instanceof Error ? error.message : 'Unknown error',
        durationMs: Date.now() - startTime,
      });

      return this.buildAvailabilityErrorResponse(
        payload.messageId,
        'Não foi possível consultar o estoque. Tente novamente mais tarde.'
      );
    }
  }

  /**
   * Retrieves the state store for testing purposes.
   */
  public getStateStore(): ConversationStateStore {
    return this.stateStore;
  }

  /**
   * Stops the service and cleans up resources.
   */
  public stop(): void {
    this.stateStore.stop();
  }

  private buildScientificContent(
    medicationName: string,
    explanation: string,
    articles: ScientificArticle[]
  ): string {
    let content = `${explanation}\n\n`;

    if (articles.length > 0) {
      content += `Encontrei ${articles.length} artigo${articles.length > 1 ? 's' : ''} científico${articles.length > 1 ? 's' : ''} relevante${articles.length > 1 ? 's' : ''} no PubMed sobre ${medicationName}:\n\n`;

      const articleList = articles
        .slice(0, 5)
        .map((article, index) => {
          // Format article title (keep original but add context)
          const title = article.title || 'Artigo sem título';
          const authors = article.authors.length > 0
            ? article.authors.slice(0, 3).join(', ') + (article.authors.length > 3 ? ' et al.' : '')
            : 'Autores não disponíveis';
          const date = article.publicationDate || 'Data não disponível';

          return `${index + 1}. ${title}\n   Autores: ${authors}\n   Publicado em: ${date}`;
        })
        .join('\n\n');

      content += articleList;
    } else {
      content += `Não foram encontrados artigos científicos específicos sobre ${medicationName} no PubMed no momento.`;
    }

    return content;
  }

  private buildScientificResponse(
    messageId: string,
    content: string,
    articles: ScientificArticle[],
    productName: string
  ): ConversationResponse {
    return {
      messageId,
      type: 'scientific',
      content,
      articles,
      followUp: {
        question: 'Deseja consultar a disponibilidade e preço deste medicamento?',
        productName,
        messageId,
      },
      alert: REGULATORY_ALERT,
      timestamp: new Date().toISOString(),
    };
  }

  private buildNoResultsResponse(messageId: string, searchTerm: string, content?: string): ConversationResponse {
    const defaultContent = `Não foram encontrados artigos científicos relevantes para "${searchTerm}" no PubMed. Você pode tentar reformular sua consulta ou utilizar termos mais específicos.`;

    return {
      messageId,
      type: 'scientific',
      content: content || defaultContent,
      articles: [],
      followUp: {
        question: 'Deseja consultar a disponibilidade e preço deste medicamento?',
        productName: searchTerm,
        messageId,
      },
      alert: REGULATORY_ALERT,
      timestamp: new Date().toISOString(),
    };
  }

  private buildErrorResponse(messageId: string, error: unknown): ConversationResponse {
    const isPubMedError = error instanceof Error &&
      'pubMedError' in error &&
      typeof (error as { pubMedError: { code: string } }).pubMedError?.code === 'string';

    let message = 'Ocorreu um erro ao processar sua consulta. Por favor, tente novamente.';

    if (isPubMedError) {
      const pubMedError = (error as { pubMedError: { code: string } }).pubMedError;
      if (pubMedError.code === 'TIMEOUT') {
        message = 'O serviço do PubMed está demorando para responder. Por favor, tente novamente em alguns instantes.';
      } else if (pubMedError.code === 'RATE_LIMITED') {
        message = 'O serviço do PubMed está sobrecarregado. Por favor, aguarde alguns minutos e tente novamente.';
      }
    }

    return {
      messageId,
      type: 'error',
      content: message,
      timestamp: new Date().toISOString(),
    };
  }

  private buildAvailabilityInfo(
    productName: string,
    match: { productId: string; name: string; price: number; stock: number; lastUpdated: string } | null
  ): AvailabilityInfo {
    if (!match) {
      return {
        found: false,
        available: false,
        message: `Produto "${productName}" não encontrado no estoque.`,
      };
    }

    if (match.stock === 0) {
      return {
        found: true,
        available: false,
        product: match,
        message: `Produto "${match.name}" encontrado, porém indisponível no momento.`,
      };
    }

    return {
      found: true,
      available: true,
      product: match,
      message: `Preço: R$ ${match.price.toFixed(2)}, Estoque: ${match.stock} unidades disponíveis.`,
    };
  }

  private buildAvailabilityErrorResponse(messageId: string, message: string): AvailabilityResponse {
    return {
      messageId,
      type: 'availability',
      availability: {
        found: false,
        available: false,
        message,
      },
      alert: REGULATORY_ALERT,
      timestamp: new Date().toISOString(),
    };
  }
}

export const createConversationService = (
  deps: ConversationServiceDependencies
): ConversationServiceImpl => {
  return new ConversationServiceImpl(deps);
};
