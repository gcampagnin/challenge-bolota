import axios from 'axios';
import { PubMedClientImpl, createPubMedClient } from '../../../src/modules/integrations/pubmed/pubmed-client';
import { MedicationQuery, PubMedClientConfig, RequestContext } from '../../../src/modules/integrations/pubmed/types';

jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;

describe('PubMedClient', () => {
  let client: PubMedClientImpl;
  let mockHttpClient: jest.Mocked<ReturnType<typeof axios.create>>;
  const testContext: RequestContext = { requestId: 'test-request-123' };

  beforeEach(() => {
    jest.clearAllMocks();
    mockHttpClient = {
      get: jest.fn(),
      post: jest.fn(),
      defaults: { baseURL: 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils' },
    } as unknown as jest.Mocked<ReturnType<typeof axios.create>>;

    mockedAxios.create.mockReturnValue(mockHttpClient);
    mockedAxios.isAxiosError.mockImplementation((error) => error?.isAxiosError === true);

    const config: Partial<PubMedClientConfig> = {
      timeoutMs: 4000,
      maxRetries: 2,
      retryDelayMs: 10, // Fast retries for tests
    };
    client = new PubMedClientImpl(config);
  });

  describe('searchArticles', () => {
    const mockQuery: MedicationQuery = { term: 'amoxicillin', species: 'canine', limit: 3 };

    const mockSearchResponse = {
      esearchresult: {
        count: '100',
        retmax: '3',
        retstart: '0',
        idlist: ['12345', '67890', '11111'],
      },
    };

    const mockSummaryResponse = {
      result: {
        uids: ['12345', '67890', '11111'],
        '12345': {
          uid: '12345',
          title: 'Amoxicillin use in veterinary medicine',
          authors: [{ name: 'Smith J', authtype: 'Author' }, { name: 'Doe A', authtype: 'Author' }],
          source: 'Vet Journal',
          pubdate: '2023 Jan',
        },
        '67890': {
          uid: '67890',
          title: 'Canine antibiotic treatments',
          authors: [{ name: 'Johnson B', authtype: 'Author' }],
          source: 'Animal Health',
          pubdate: '2022 Dec',
        },
        '11111': {
          uid: '11111',
          title: 'Beta-lactam antibiotics review',
          authors: [
            { name: 'Williams C', authtype: 'Author' },
            { name: 'Brown D', authtype: 'Author' },
            { name: 'Davis E', authtype: 'Author' },
            { name: 'Miller F', authtype: 'Author' },
          ],
          source: 'Pharmacology Today',
          pubdate: '2023 Mar',
        },
      },
    };

    it('should return normalized articles from PubMed search', async () => {
      mockHttpClient.get
        .mockResolvedValueOnce({ data: mockSearchResponse })
        .mockResolvedValueOnce({ data: mockSummaryResponse });

      const result = await client.searchArticles(testContext, mockQuery);

      expect(result.articles).toHaveLength(3);
      expect(result.query).toEqual(mockQuery);
      expect(result.retrievedAt).toBeDefined();

      expect(result.articles[0]).toEqual({
        id: '12345',
        title: 'Amoxicillin use in veterinary medicine',
        authors: ['Smith J', 'Doe A'],
        summary: 'Publicado em Vet Journal',
        publicationDate: '2023 Jan',
        link: 'https://pubmed.ncbi.nlm.nih.gov/12345/',
      });
    });

    it('should truncate authors to 3 and add "et al."', async () => {
      mockHttpClient.get
        .mockResolvedValueOnce({ data: mockSearchResponse })
        .mockResolvedValueOnce({ data: mockSummaryResponse });

      const result = await client.searchArticles(testContext, mockQuery);

      expect(result.articles[2].authors).toEqual(['Williams C', 'Brown D', 'Davis E', 'et al.']);
    });

    it('should return empty articles when no results found', async () => {
      const emptySearchResponse = {
        esearchresult: {
          count: '0',
          retmax: '0',
          retstart: '0',
          idlist: [],
        },
      };

      mockHttpClient.get.mockResolvedValue({ data: emptySearchResponse });

      const result = await client.searchArticles(testContext, mockQuery);

      expect(result.articles).toHaveLength(0);
    });

    it('should build search query with species filter', async () => {
      const emptySearchResponse = { esearchresult: { count: '0', retmax: '0', retstart: '0', idlist: [] } };
      mockHttpClient.get.mockResolvedValue({ data: emptySearchResponse });

      await client.searchArticles(testContext, { term: 'antibiotics', species: 'feline' });

      const searchCalls = mockHttpClient.get.mock.calls.map(call => call[0] as string);
      const hasSpeciesFilter = searchCalls.some(call => call.includes('cats%5BMeSH'));
      expect(hasSpeciesFilter).toBe(true);
    });

    it('should limit articles to maximum of 5', async () => {
      const largeSearchResponse = {
        esearchresult: {
          count: '100',
          retmax: '5',
          retstart: '0',
          idlist: ['1', '2', '3', '4', '5'],
        },
      };

      const summaryResponse = {
        result: {
          uids: ['1', '2', '3', '4', '5'],
          '1': { uid: '1', title: 'Article 1', authors: [], source: 'J1', pubdate: '2023' },
          '2': { uid: '2', title: 'Article 2', authors: [], source: 'J2', pubdate: '2023' },
          '3': { uid: '3', title: 'Article 3', authors: [], source: 'J3', pubdate: '2023' },
          '4': { uid: '4', title: 'Article 4', authors: [], source: 'J4', pubdate: '2023' },
          '5': { uid: '5', title: 'Article 5', authors: [], source: 'J5', pubdate: '2023' },
        },
      };

      mockHttpClient.get
        .mockResolvedValueOnce({ data: largeSearchResponse })
        .mockResolvedValueOnce({ data: summaryResponse });

      await client.searchArticles(testContext, { term: 'test', limit: 10 });

      const searchCall = mockHttpClient.get.mock.calls[0][0] as string;
      expect(searchCall).toContain('retmax=5');
    });
  });

  describe('fetchSummary', () => {
    it('should fetch a single article summary', async () => {
      const mockSummaryResponse = {
        result: {
          uids: ['12345'],
          '12345': {
            uid: '12345',
            title: 'Test Article',
            authors: [{ name: 'Test Author', authtype: 'Author' }],
            source: 'Test Journal',
            pubdate: '2023',
          },
        },
      };

      mockHttpClient.get.mockResolvedValueOnce({ data: mockSummaryResponse });

      const result = await client.fetchSummary(testContext, '12345');

      expect(result.id).toBe('12345');
      expect(result.title).toBe('Test Article');
      expect(result.authors).toEqual(['Test Author']);
    });

    it('should throw error when article not found', async () => {
      const emptyResponse = { result: { uids: [] } };
      mockHttpClient.get.mockResolvedValueOnce({ data: emptyResponse });

      await expect(client.fetchSummary(testContext, 'invalid-id'))
        .rejects
        .toThrow('Article not found: invalid-id');
    });
  });

  describe('error handling', () => {
    const mockQuery: MedicationQuery = { term: 'test' };

    it('should retry on timeout and eventually succeed', async () => {
      const timeoutError = {
        isAxiosError: true,
        code: 'ECONNABORTED',
        message: 'timeout',
      };

      const successResponse = {
        esearchresult: { count: '0', retmax: '0', retstart: '0', idlist: [] },
      };

      mockHttpClient.get
        .mockRejectedValueOnce(timeoutError)
        .mockResolvedValue({ data: successResponse });

      const result = await client.searchArticles(testContext, mockQuery);

      expect(result.articles).toHaveLength(0);
      expect(mockHttpClient.get.mock.calls.length).toBeGreaterThanOrEqual(2);
    });

    it('should throw after max retries on persistent timeout', async () => {
      const timeoutError = {
        isAxiosError: true,
        code: 'ECONNABORTED',
        message: 'timeout',
      };

      mockHttpClient.get.mockRejectedValue(timeoutError);

      await expect(client.searchArticles(testContext, mockQuery))
        .rejects
        .toThrow('Request to PubMed timed out');

      expect(mockHttpClient.get).toHaveBeenCalledTimes(3);
    });

    it('should classify network errors as retryable', async () => {
      const networkError = {
        isAxiosError: true,
        code: 'ENOTFOUND',
        message: 'Network error',
        response: undefined,
      };

      mockHttpClient.get.mockRejectedValue(networkError);

      await expect(client.searchArticles(testContext, mockQuery))
        .rejects
        .toThrow('Unable to connect to PubMed');
    });

    it('should classify 429 rate limit as retryable', async () => {
      const rateLimitError = {
        isAxiosError: true,
        response: { status: 429 },
      };

      mockHttpClient.get.mockRejectedValue(rateLimitError);

      await expect(client.searchArticles(testContext, mockQuery))
        .rejects
        .toThrow('PubMed rate limit exceeded');
    });

    it('should classify 500+ errors as retryable', async () => {
      const serverError = {
        isAxiosError: true,
        response: { status: 503 },
      };

      mockHttpClient.get.mockRejectedValue(serverError);

      await expect(client.searchArticles(testContext, mockQuery))
        .rejects
        .toThrow('PubMed server error: 503');
    });

    it('should not retry on invalid response schema', async () => {
      const invalidResponse = { invalid: 'schema' };
      mockHttpClient.get.mockResolvedValue({ data: invalidResponse });

      await expect(client.searchArticles(testContext, mockQuery))
        .rejects
        .toThrow('Invalid response from PubMed search');

      expect(mockHttpClient.get).toHaveBeenCalledTimes(1);
    });
  });

  describe('createPubMedClient factory', () => {
    it('should create client with default config', () => {
      const clientInstance = createPubMedClient();
      expect(clientInstance).toBeDefined();
    });

    it('should create client with custom config', () => {
      const clientInstance = createPubMedClient({
        apiKey: 'test-key',
        timeoutMs: 5000,
      });
      expect(clientInstance).toBeDefined();
    });
  });
});

describe('Article normalization', () => {
  let client: PubMedClientImpl;
  let mockHttpClient: jest.Mocked<ReturnType<typeof axios.create>>;
  const testContext: RequestContext = { requestId: 'test-123' };

  beforeEach(() => {
    jest.clearAllMocks();
    mockHttpClient = {
      get: jest.fn(),
      defaults: {},
    } as unknown as jest.Mocked<ReturnType<typeof axios.create>>;

    (axios as jest.Mocked<typeof axios>).create.mockReturnValue(mockHttpClient);
    client = new PubMedClientImpl({ retryDelayMs: 1 });
  });

  it('should handle missing article fields gracefully', async () => {
    const searchResponse = { esearchresult: { count: '1', retmax: '1', retstart: '0', idlist: ['999'] } };
    const emptySearchResponse = { esearchresult: { count: '0', retmax: '0', retstart: '0', idlist: [] } };
    const responseWithMissingFields = {
      result: {
        uids: ['999'],
        '999': {
          uid: '999',
        },
      },
    };

    // Sequence: 1) first esearch (returns 1 result), 2) veterinary filter esearch (returns 0), 3) esummary
    mockHttpClient.get
      .mockResolvedValueOnce({ data: searchResponse })
      .mockResolvedValueOnce({ data: emptySearchResponse })
      .mockResolvedValueOnce({ data: responseWithMissingFields });

    const result = await client.searchArticles(testContext, { term: 'test' });

    expect(result.articles[0]).toEqual({
      id: '999',
      title: 'Artigo sem título',
      authors: ['Autor não disponível'],
      summary: 'Publicado em revista não especificada',
      publicationDate: 'Data não disponível',
      link: 'https://pubmed.ncbi.nlm.nih.gov/999/',
    });
  });

  it('should generate correct PubMed link', async () => {
    const searchResponse = { esearchresult: { count: '1', retmax: '1', retstart: '0', idlist: ['12345678'] } };
    const emptySearchResponse = { esearchresult: { count: '0', retmax: '0', retstart: '0', idlist: [] } };
    const response = {
      result: {
        uids: ['12345678'],
        '12345678': {
          uid: '12345678',
          title: 'Test',
          authors: [],
          source: 'Journal',
          pubdate: '2023',
        },
      },
    };

    // Sequence: 1) first esearch (returns 1 result), 2) veterinary filter esearch (returns 0), 3) esummary
    mockHttpClient.get
      .mockResolvedValueOnce({ data: searchResponse })
      .mockResolvedValueOnce({ data: emptySearchResponse })
      .mockResolvedValueOnce({ data: response });

    const result = await client.searchArticles(testContext, { term: 'test' });

    expect(result.articles[0].link).toBe('https://pubmed.ncbi.nlm.nih.gov/12345678/');
  });
});
