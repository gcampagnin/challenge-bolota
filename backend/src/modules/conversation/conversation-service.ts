import crypto from 'crypto';
import { PubMedClient, ScientificArticle } from '../integrations/pubmed/types';
import { InventoryGateway } from '../integrations/inventory/types';
import { OpenAIClient, VeterinaryQuestion } from '../integrations/openai/types';
import { WebhookDispatcher, createWebhookEvent, trackWebhookOperation } from '../../infra/webhooks';
import { IntentDetector } from './intent-detector';
import { ConversationStateStore } from './conversation-state-store';
import { generateMedicationExplanation } from './medication-explainer';
import { structuredLogger, conversationResponseLatencySeconds } from '../../infra/monitoring';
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
  openAIClient?: OpenAIClient;
}

export class ConversationServiceImpl {
  private readonly pubMedClient: PubMedClient;
  private readonly inventoryGateway: InventoryGateway;
  private readonly webhookDispatcher?: WebhookDispatcher;
  private readonly stateStore: ConversationStateStore;
  private readonly intentDetector: IntentDetector;
  private readonly openAIClient?: OpenAIClient;

  constructor(deps: ConversationServiceDependencies) {
    this.pubMedClient = deps.pubMedClient;
    this.inventoryGateway = deps.inventoryGateway;
    this.webhookDispatcher = deps.webhookDispatcher;
    this.stateStore = deps.stateStore ?? new ConversationStateStore();
    this.intentDetector = deps.intentDetector ?? new IntentDetector();
    this.openAIClient = deps.openAIClient;
  }

  public async handleMessage(
    ctx: RequestContext,
    input: ConversationInput
  ): Promise<ConversationResponse> {
    const messageId = generateMessageId();
    const startTime = Date.now();

    structuredLogger.info('Conversation message received', {
      conversationId: messageId,
      eventType: 'conversation_message_received',
      userId: ctx.userId,
      messageLength: input.message.length,
      species: input.species,
    });

    try {
      const medicationName = this.intentDetector.extractMedicationName(input.message) ?? input.message;

      const webhookEvent = createWebhookEvent({
        type: 'pubmed_request',
        payload: {
          term: medicationName,
          species: input.species,
          requestId: ctx.requestId,
        },
      });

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

      if (evidence.articles.length === 0) {
        conversationResponseLatencySeconds.labels('scientific').observe(duration / 1000);
        structuredLogger.info('No articles found', {
          conversationId: messageId,
          eventType: 'no_articles_found',
          userId: ctx.userId,
          searchTerm: medicationName,
          durationMs: duration,
        });

        let scientificContent: string;
        if (this.openAIClient?.isAvailable()) {
          const aiResponse = await this.generateAIResponse(input.message, medicationName, [], input.species);
          scientificContent = aiResponse;
        } else {
          const medicationExplanation = generateMedicationExplanation(medicationName, evidence.articles, input.species);
          scientificContent = this.buildScientificContent(medicationName, medicationExplanation, evidence.articles);
        }

        const state: ConversationState = {
          messageId,
          userId: ctx.userId ?? 'anonymous',
          productName: medicationName,
          scientificContent,
          articles: evidence.articles,
          createdAt: new Date(),
          expiresAt: new Date(Date.now() + 30 * 60 * 1000),
        };
        this.stateStore.set(state);

        return this.buildNoResultsResponse(messageId, medicationName, scientificContent);
      }

      let scientificContent: string;
      if (this.openAIClient?.isAvailable()) {
        scientificContent = await this.generateAIResponse(input.message, medicationName, evidence.articles, input.species);
      } else {
        const medicationExplanation = generateMedicationExplanation(medicationName, evidence.articles, input.species);
        scientificContent = this.buildScientificContent(medicationName, medicationExplanation, evidence.articles);
      }

      const state: ConversationState = {
        messageId,
        userId: ctx.userId ?? 'anonymous',
        productName: medicationName,
        scientificContent,
        articles: evidence.articles,
        createdAt: new Date(),
        expiresAt: new Date(Date.now() + 30 * 60 * 1000),
      };
      this.stateStore.set(state);

      conversationResponseLatencySeconds.labels('scientific').observe(duration / 1000);
      structuredLogger.info('Conversation message processed', {
        conversationId: messageId,
        eventType: 'conversation_message_processed',
        userId: ctx.userId,
        articlesFound: evidence.articles.length,
        durationMs: duration,
      });

      return this.buildScientificResponse(messageId, scientificContent, evidence.articles, medicationName);
    } catch (error) {
      const errorDuration = Date.now() - startTime;
      conversationResponseLatencySeconds.labels('error').observe(errorDuration / 1000);
      structuredLogger.error('Conversation message handling failed', {
        conversationId: messageId,
        eventType: 'conversation_error',
        userId: ctx.userId,
        error: error instanceof Error ? error.message : 'Unknown error',
        durationMs: errorDuration,
      });

      return this.buildErrorResponse(messageId, error);
    }
  }

  public async triggerAvailabilityCheck(
    ctx: RequestContext,
    payload: AvailabilityRequest
  ): Promise<AvailabilityResponse> {
    const startTime = Date.now();

    structuredLogger.info('Availability check initiated', {
      conversationId: payload.messageId,
      eventType: 'availability_check_initiated',
      userId: ctx.userId,
      productName: payload.productName,
    });

    if (payload.confirmation) {
      const isConfirmed = this.intentDetector.isPositiveConfirmation(payload.confirmation);
      if (!isConfirmed) {
        structuredLogger.info('Non-positive confirmation received', {
          conversationId: payload.messageId,
          eventType: 'non_positive_confirmation',
          userId: ctx.userId,
        });
      }
    }

    const state = this.stateStore.get(payload.messageId);
    if (state) {
      structuredLogger.info('Conversation state retrieved', {
        conversationId: payload.messageId,
        eventType: 'state_retrieved',
        userId: ctx.userId,
      });
    }

    const productName = payload.productName || state?.productName;
    if (!productName) {
      return this.buildAvailabilityErrorResponse(payload.messageId, 'Product name is required');
    }

    try {
      const webhookEvent = createWebhookEvent({
        type: 'inventory_request',
        payload: {
          productName,
          requestId: ctx.requestId,
        },
        timeoutMs: 2000,
      });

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

      if (state) {
        this.stateStore.delete(payload.messageId);
      }

      const availabilityInfo = this.buildAvailabilityInfo(productName, match);

      conversationResponseLatencySeconds.labels('availability').observe(duration / 1000);
      structuredLogger.info('Availability check completed', {
        conversationId: payload.messageId,
        eventType: 'availability_check_completed',
        userId: ctx.userId,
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
      const errorDuration = Date.now() - startTime;
      conversationResponseLatencySeconds.labels('availability_error').observe(errorDuration / 1000);
      structuredLogger.error('Availability check failed', {
        conversationId: payload.messageId,
        eventType: 'availability_check_error',
        userId: ctx.userId,
        error: error instanceof Error ? error.message : 'Unknown error',
        durationMs: errorDuration,
      });

      return this.buildAvailabilityErrorResponse(
        payload.messageId,
        'Não foi possível consultar o estoque. Tente novamente mais tarde.'
      );
    }
  }

  public getStateStore(): ConversationStateStore {
    return this.stateStore;
  }

  public stop(): void {
    this.stateStore.stop();
  }

  private async generateAIResponse(
    originalQuestion: string,
    medicationName: string,
    articles: ScientificArticle[],
    species?: 'canine' | 'feline' | 'equine'
  ): Promise<string> {
    if (!this.openAIClient) {
      return generateMedicationExplanation(medicationName, articles, species);
    }

    try {
      const question: VeterinaryQuestion = {
        question: originalQuestion,
        species: species || 'general',
        articles: articles.map(a => ({
          title: a.title,
          summary: a.summary || '',
        })),
      };

      const response = await this.openAIClient.generateVeterinaryResponse(question);

      let content = response.answer;

      if (articles.length > 0) {
        content += '\n\n---\n\n';
        content += `📚 **Referências Científicas (PubMed):**\n\n`;
        articles.slice(0, 5).forEach((article, index) => {
          const authors = article.authors.length > 0
            ? article.authors.slice(0, 3).join(', ') + (article.authors.length > 3 ? ' et al.' : '')
            : 'Autores não disponíveis';
          content += `${index + 1}. **${article.title}**\n`;
          content += `   _${authors}_ (${article.publicationDate || 'Data não disponível'})\n`;
          if (article.link) {
            content += `   🔗 [Ver no PubMed](${article.link})\n`;
          }
          content += '\n';
        });
      }

      return content;
    } catch (error) {
      structuredLogger.error('AI response generation failed, using fallback', {
        eventType: 'ai_response_fallback',
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      return this.buildScientificContent(
        medicationName,
        generateMedicationExplanation(medicationName, articles, species),
        articles
      );
    }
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
