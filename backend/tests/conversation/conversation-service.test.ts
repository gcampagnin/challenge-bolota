import {
  ConversationServiceImpl,
  createConversationService,
} from '../../src/modules/conversation/conversation-service';
import { ConversationStateStore } from '../../src/modules/conversation/conversation-state-store';
import { RequestContext, REGULATORY_ALERT } from '../../src/modules/conversation/types';
import { PubMedClient, ScientificEvidence, ScientificArticle } from '../../src/modules/integrations/pubmed/types';
import { InventoryGateway, InventoryMatch } from '../../src/modules/integrations/inventory/types';

describe('ConversationService', () => {
  let service: ConversationServiceImpl;
  let mockPubMedClient: jest.Mocked<PubMedClient>;
  let mockInventoryGateway: jest.Mocked<InventoryGateway>;
  let stateStore: ConversationStateStore;
  const testContext: RequestContext = { requestId: 'test-request-123', userId: 'user-1' };

  const createMockArticle = (id: string): ScientificArticle => ({
    id,
    title: `Test Article ${id}`,
    authors: ['Test Author'],
    summary: 'Test summary',
    publicationDate: '2023',
    link: `https://pubmed.ncbi.nlm.nih.gov/${id}/`,
  });

  const createMockEvidence = (articleCount: number = 3): ScientificEvidence => ({
    query: { term: 'amoxicilina' },
    articles: Array.from({ length: articleCount }, (_, i) => createMockArticle(`${i + 1}`)),
    retrievedAt: new Date().toISOString(),
  });

  const createMockInventoryMatch = (overrides: Partial<InventoryMatch> = {}): InventoryMatch => ({
    productId: '1001',
    name: 'Amoxicilina 500mg',
    price: 25.90,
    stock: 150,
    lastUpdated: new Date().toISOString(),
    ...overrides,
  });

  beforeEach(() => {
    mockPubMedClient = {
      searchArticles: jest.fn(),
      fetchSummary: jest.fn(),
    };

    mockInventoryGateway = {
      findByName: jest.fn(),
      listSimilar: jest.fn(),
      listAll: jest.fn(),
      getSnapshotInfo: jest.fn(),
      reload: jest.fn(),
    };

    stateStore = new ConversationStateStore(60 * 1000);

    service = createConversationService({
      pubMedClient: mockPubMedClient,
      inventoryGateway: mockInventoryGateway,
      stateStore,
    });
  });

  afterEach(() => {
    service.stop();
  });

  describe('handleMessage', () => {
    it('should return scientific response with articles', async () => {
      mockPubMedClient.searchArticles.mockResolvedValue(createMockEvidence(3));

      const response = await service.handleMessage(testContext, {
        message: 'Me fale sobre amoxicilina',
      });

      expect(response.type).toBe('scientific');
      expect(response.articles).toHaveLength(3);
      expect(response.content).toContain('amoxicilina');
      expect(response.followUp).toBeDefined();
      expect(response.followUp?.question).toContain('disponibilidade');
      expect(response.alert).toBe(REGULATORY_ALERT);
    });

    it('should store conversation state for availability check', async () => {
      mockPubMedClient.searchArticles.mockResolvedValue(createMockEvidence(2));

      const response = await service.handleMessage(testContext, {
        message: 'amoxicilina para cães',
        species: 'canine',
      });

      const state = stateStore.get(response.messageId);
      expect(state).toBeDefined();
      expect(state?.productName.toLowerCase()).toContain('amoxicilina');
      expect(state?.articles).toHaveLength(2);
    });

    it('should handle no articles found', async () => {
      mockPubMedClient.searchArticles.mockResolvedValue({
        query: { term: 'medicamento-inexistente' },
        articles: [],
        retrievedAt: new Date().toISOString(),
      });

      const response = await service.handleMessage(testContext, {
        message: 'medicamento-inexistente',
      });

      expect(response.type).toBe('scientific');
      expect(response.articles).toHaveLength(0);
      expect(response.content).toContain('Não foram encontrados');
      // followUp is now always included to allow inventory check
      expect(response.followUp).toBeDefined();
      expect(response.followUp?.question).toContain('disponibilidade');
    });

    it('should handle PubMed timeout error', async () => {
      const timeoutError = new Error('Request to PubMed timed out') as Error & {
        pubMedError: { code: string; message: string; retryable: boolean };
      };
      timeoutError.pubMedError = {
        code: 'TIMEOUT',
        message: 'Request to PubMed timed out',
        retryable: true,
      };
      mockPubMedClient.searchArticles.mockRejectedValue(timeoutError);

      const response = await service.handleMessage(testContext, {
        message: 'amoxicilina',
      });

      expect(response.type).toBe('error');
      expect(response.content).toContain('PubMed');
      expect(response.content).toContain('demorando');
    });

    it('should handle PubMed rate limit error', async () => {
      const rateLimitError = new Error('PubMed rate limit exceeded') as Error & {
        pubMedError: { code: string; message: string; retryable: boolean };
      };
      rateLimitError.pubMedError = {
        code: 'RATE_LIMITED',
        message: 'PubMed rate limit exceeded',
        retryable: true,
      };
      mockPubMedClient.searchArticles.mockRejectedValue(rateLimitError);

      const response = await service.handleMessage(testContext, {
        message: 'amoxicilina',
      });

      expect(response.type).toBe('error');
      expect(response.content).toContain('sobrecarregado');
    });

    it('should handle generic errors gracefully', async () => {
      mockPubMedClient.searchArticles.mockRejectedValue(new Error('Network error'));

      const response = await service.handleMessage(testContext, {
        message: 'amoxicilina',
      });

      expect(response.type).toBe('error');
      expect(response.content).toContain('erro');
    });

    it('should pass species filter to PubMed client', async () => {
      mockPubMedClient.searchArticles.mockResolvedValue(createMockEvidence(1));

      await service.handleMessage(testContext, {
        message: 'ivermectina',
        species: 'equine',
      });

      expect(mockPubMedClient.searchArticles).toHaveBeenCalledWith(
        testContext,
        expect.objectContaining({ species: 'equine' })
      );
    });
  });

  describe('triggerAvailabilityCheck', () => {
    it('should return availability info with alert', async () => {
      const match = createMockInventoryMatch();
      mockInventoryGateway.findByName.mockResolvedValue(match);

      const response = await service.triggerAvailabilityCheck(testContext, {
        messageId: 'test-msg-123',
        productName: 'Amoxicilina',
      });

      expect(response.type).toBe('availability');
      expect(response.availability.found).toBe(true);
      expect(response.availability.available).toBe(true);
      expect(response.availability.product).toEqual(match);
      expect(response.availability.message).toContain('R$');
      expect(response.availability.message).toContain('25.90');
      expect(response.alert).toBe(REGULATORY_ALERT);
    });

    it('should handle product not found', async () => {
      mockInventoryGateway.findByName.mockResolvedValue(null);

      const response = await service.triggerAvailabilityCheck(testContext, {
        messageId: 'test-msg-123',
        productName: 'ProductoInexistente',
      });

      expect(response.availability.found).toBe(false);
      expect(response.availability.available).toBe(false);
      expect(response.availability.message).toContain('não encontrado');
      expect(response.alert).toBe(REGULATORY_ALERT);
    });

    it('should handle product out of stock', async () => {
      const outOfStock = createMockInventoryMatch({ stock: 0 });
      mockInventoryGateway.findByName.mockResolvedValue(outOfStock);

      const response = await service.triggerAvailabilityCheck(testContext, {
        messageId: 'test-msg-123',
        productName: 'Simparic',
      });

      expect(response.availability.found).toBe(true);
      expect(response.availability.available).toBe(false);
      expect(response.availability.message).toContain('indisponível');
      expect(response.alert).toBe(REGULATORY_ALERT);
    });

    it('should clean up state after availability check', async () => {
      // First, create a state
      mockPubMedClient.searchArticles.mockResolvedValue(createMockEvidence(1));
      const msgResponse = await service.handleMessage(testContext, {
        message: 'amoxicilina',
      });

      // Verify state exists
      expect(stateStore.get(msgResponse.messageId)).toBeDefined();

      // Trigger availability check
      mockInventoryGateway.findByName.mockResolvedValue(createMockInventoryMatch());
      await service.triggerAvailabilityCheck(testContext, {
        messageId: msgResponse.messageId,
        productName: 'Amoxicilina',
      });

      // Verify state was cleaned up
      expect(stateStore.get(msgResponse.messageId)).toBeNull();
    });

    it('should handle inventory gateway errors', async () => {
      mockInventoryGateway.findByName.mockRejectedValue(new Error('Database error'));

      const response = await service.triggerAvailabilityCheck(testContext, {
        messageId: 'test-msg-123',
        productName: 'Amoxicilina',
      });

      expect(response.availability.found).toBe(false);
      expect(response.availability.message).toContain('Não foi possível consultar');
      expect(response.alert).toBe(REGULATORY_ALERT);
    });

    it('should work without stored state', async () => {
      const match = createMockInventoryMatch();
      mockInventoryGateway.findByName.mockResolvedValue(match);

      // Call without prior message
      const response = await service.triggerAvailabilityCheck(testContext, {
        messageId: 'non-existent-msg',
        productName: 'Amoxicilina',
      });

      expect(response.availability.found).toBe(true);
      expect(response.availability.available).toBe(true);
    });

    it('should validate confirmation if provided', async () => {
      mockInventoryGateway.findByName.mockResolvedValue(createMockInventoryMatch());

      // Positive confirmation
      const positiveResponse = await service.triggerAvailabilityCheck(testContext, {
        messageId: 'test-msg',
        productName: 'Amoxicilina',
        confirmation: 'sim',
      });

      expect(positiveResponse.availability.found).toBe(true);

      // Negative confirmation - should still proceed
      const negativeResponse = await service.triggerAvailabilityCheck(testContext, {
        messageId: 'test-msg',
        productName: 'Amoxicilina',
        confirmation: 'não',
      });

      expect(negativeResponse.availability.found).toBe(true);
    });
  });
});
