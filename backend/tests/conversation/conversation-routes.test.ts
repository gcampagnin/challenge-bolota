import fs from 'fs';
import path from 'path';
import request from 'supertest';
import { Express } from 'express';
import axios from 'axios';
import { createApp } from '../../src/app';
import { buildConfig } from '../../src/config';
import { closeDatabaseConnection, DatabaseConnection } from '../../src/infra/persistence/sqlite/sqlite-client';
import { InventoryLoader } from '../../src/modules/integrations/inventory';
import { REGULATORY_ALERT } from '../../src/modules/conversation/types';
import { ConversationServiceImpl } from '../../src/modules/conversation';

// Mock axios for PubMed calls
jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;

describe('Conversation routes', () => {
  let app: Express;
  let database: DatabaseConnection;
  let inventoryLoader: InventoryLoader | undefined;
  let conversationService: ConversationServiceImpl | undefined;
  let veterinaryToken: string;
  let internalToken: string;
  const testCsvPath = path.join(__dirname, 'test-inventory.csv');

  const mockSearchResponse = {
    esearchresult: {
      count: '3',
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
        title: 'Amoxicillin in veterinary medicine',
        authors: [{ name: 'Smith J', authtype: 'Author' }],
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
        authors: [{ name: 'Williams C', authtype: 'Author' }],
        source: 'Pharmacology Today',
        pubdate: '2023 Mar',
      },
    },
  };

  const createTestCsv = () => {
    fs.writeFileSync(
      testCsvPath,
      `id,descricao,preco,estoque
1001,Amoxicilina 500mg (Antibiotico),25.90,150
1002,Apoquel 5.4mg (Dermatologico),112.00,30
1003,Simparic 80mg (Antipulgas),95.50,0
1004,Dipirona Sodica Vet 20ml,12.90,200`,
      'utf-8'
    );
  };

  const cleanupTestCsv = () => {
    if (fs.existsSync(testCsvPath)) {
      fs.unlinkSync(testCsvPath);
    }
  };

  const setupAxiosMock = () => {
    const mockHttpClient = {
      get: jest.fn().mockImplementation((url: string) => {
        if (url.includes('esearch')) {
          return Promise.resolve({ data: mockSearchResponse });
        }
        if (url.includes('esummary')) {
          return Promise.resolve({ data: mockSummaryResponse });
        }
        return Promise.resolve({ data: {} });
      }),
      defaults: { baseURL: 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils' },
    };

    mockedAxios.create.mockReturnValue(mockHttpClient as unknown as ReturnType<typeof axios.create>);
    mockedAxios.isAxiosError.mockReturnValue(false);
  };

  beforeAll(async () => {
    // Setup axios mock
    setupAxiosMock();

    createTestCsv();

    const config = buildConfig();
    config.inventoryCsvPath = testCsvPath;
    app = await createApp(config);
    database = app.locals.database as DatabaseConnection;
    inventoryLoader = app.locals.inventoryLoader as InventoryLoader | undefined;
    conversationService = app.locals.conversationService as ConversationServiceImpl | undefined;

    // Get tokens for testing
    const vetLogin = await request(app)
      .post('/auth/login')
      .send({ username: 'vet@example.com', password: 'vet123' });
    veterinaryToken = vetLogin.body.token;

    const internalLogin = await request(app)
      .post('/auth/login')
      .send({ username: 'internal@example.com', password: 'internal123' });
    internalToken = internalLogin.body.token;
  });

  afterAll(async () => {
    if (conversationService) {
      conversationService.stop();
    }
    if (inventoryLoader) {
      inventoryLoader.stop();
    }
    cleanupTestCsv();
    if (database) {
      await closeDatabaseConnection(database);
    }
  });

  describe('POST /api/v1/messages', () => {
    it('should return scientific response with articles for authenticated user', async () => {
      const response = await request(app)
        .post('/api/v1/messages')
        .set('Authorization', `Bearer ${veterinaryToken}`)
        .send({ message: 'Me fale sobre amoxicilina para cães' })
        .expect(200);

      expect(response.body.type).toBe('scientific');
      expect(response.body.messageId).toBeDefined();
      expect(response.body.articles).toBeDefined();
      expect(response.body.articles.length).toBeGreaterThan(0);
      expect(response.body.followUp).toBeDefined();
      expect(response.body.followUp.question).toContain('disponibilidade');
      expect(response.body.alert).toBe(REGULATORY_ALERT);
    });

    it('should work with internal user', async () => {
      const response = await request(app)
        .post('/api/v1/messages')
        .set('Authorization', `Bearer ${internalToken}`)
        .send({ message: 'apoquel indicações' })
        .expect(200);

      expect(response.body.type).toBe('scientific');
    });

    it('should deny access without authentication', async () => {
      await request(app)
        .post('/api/v1/messages')
        .send({ message: 'amoxicilina' })
        .expect(401);
    });

    it('should validate message is required', async () => {
      const response = await request(app)
        .post('/api/v1/messages')
        .set('Authorization', `Bearer ${veterinaryToken}`)
        .send({})
        .expect(400);

      expect(response.body.error).toBeDefined();
    });

    it('should validate message is not empty', async () => {
      const response = await request(app)
        .post('/api/v1/messages')
        .set('Authorization', `Bearer ${veterinaryToken}`)
        .send({ message: '' })
        .expect(400);

      expect(response.body.error).toBeDefined();
    });

    it('should accept optional species parameter', async () => {
      const response = await request(app)
        .post('/api/v1/messages')
        .set('Authorization', `Bearer ${veterinaryToken}`)
        .send({ message: 'ivermectina', species: 'equine' })
        .expect(200);

      expect(response.body.type).toBe('scientific');
    });

    it('should validate species enum', async () => {
      const response = await request(app)
        .post('/api/v1/messages')
        .set('Authorization', `Bearer ${veterinaryToken}`)
        .send({ message: 'amoxicilina', species: 'invalid' })
        .expect(400);

      expect(response.body.error).toBeDefined();
    });
  });

  describe('POST /api/v1/messages/:messageId/availability', () => {
    let testMessageId: string;

    beforeAll(async () => {
      // Create a conversation to get a valid messageId
      const response = await request(app)
        .post('/api/v1/messages')
        .set('Authorization', `Bearer ${veterinaryToken}`)
        .send({ message: 'amoxicilina' });

      testMessageId = response.body.messageId;
    });

    it('should return availability with regulatory alert', async () => {
      const response = await request(app)
        .post(`/api/v1/messages/${testMessageId}/availability`)
        .set('Authorization', `Bearer ${veterinaryToken}`)
        .send({ productName: 'Amoxicilina' })
        .expect(200);

      expect(response.body.type).toBe('availability');
      expect(response.body.availability).toBeDefined();
      expect(response.body.availability.found).toBe(true);
      expect(response.body.availability.available).toBe(true);
      expect(response.body.availability.product).toBeDefined();
      expect(response.body.availability.message).toContain('R$');
      expect(response.body.alert).toBe(REGULATORY_ALERT);
    });

    it('should handle product not found', async () => {
      const response = await request(app)
        .post(`/api/v1/messages/${testMessageId}/availability`)
        .set('Authorization', `Bearer ${veterinaryToken}`)
        .send({ productName: 'ProductoInexistente' })
        .expect(200);

      expect(response.body.availability.found).toBe(false);
      expect(response.body.availability.message).toContain('não encontrado');
      expect(response.body.alert).toBe(REGULATORY_ALERT);
    });

    it('should handle product out of stock', async () => {
      const response = await request(app)
        .post(`/api/v1/messages/${testMessageId}/availability`)
        .set('Authorization', `Bearer ${veterinaryToken}`)
        .send({ productName: 'Simparic' })
        .expect(200);

      expect(response.body.availability.found).toBe(true);
      expect(response.body.availability.available).toBe(false);
      expect(response.body.availability.message).toContain('indisponível');
      expect(response.body.alert).toBe(REGULATORY_ALERT);
    });

    it('should require productName', async () => {
      const response = await request(app)
        .post(`/api/v1/messages/${testMessageId}/availability`)
        .set('Authorization', `Bearer ${veterinaryToken}`)
        .send({})
        .expect(400);

      expect(response.body.error).toBeDefined();
    });

    it('should deny access without authentication', async () => {
      await request(app)
        .post(`/api/v1/messages/${testMessageId}/availability`)
        .send({ productName: 'Amoxicilina' })
        .expect(401);
    });

    it('should accept optional confirmation', async () => {
      const response = await request(app)
        .post(`/api/v1/messages/${testMessageId}/availability`)
        .set('Authorization', `Bearer ${veterinaryToken}`)
        .send({ productName: 'Apoquel', confirmation: 'sim' })
        .expect(200);

      expect(response.body.type).toBe('availability');
    });

    it('should work with non-existent messageId (stateless operation)', async () => {
      const response = await request(app)
        .post('/api/v1/messages/non-existent-id/availability')
        .set('Authorization', `Bearer ${veterinaryToken}`)
        .send({ productName: 'Dipirona' })
        .expect(200);

      expect(response.body.type).toBe('availability');
      expect(response.body.availability.found).toBe(true);
    });
  });

  describe('GET /api/v1/messages/:messageId/state', () => {
    it('should return 404 for non-existent state', async () => {
      await request(app)
        .get('/api/v1/messages/non-existent/state')
        .set('Authorization', `Bearer ${veterinaryToken}`)
        .expect(404);
    });

    it('should deny access without authentication', async () => {
      await request(app)
        .get('/api/v1/messages/some-id/state')
        .expect(401);
    });
  });

  describe('End-to-end conversation flow', () => {
    it('should complete full conversation flow: query -> scientific response -> availability check', async () => {
      // Step 1: Initial query
      const queryResponse = await request(app)
        .post('/api/v1/messages')
        .set('Authorization', `Bearer ${veterinaryToken}`)
        .send({
          message: 'Me fale sobre Amoxicilina para cães',
          species: 'canine',
        })
        .expect(200);

      expect(queryResponse.body.type).toBe('scientific');
      expect(queryResponse.body.articles.length).toBeGreaterThan(0);
      expect(queryResponse.body.followUp.question).toContain('disponibilidade');
      expect(queryResponse.body.alert).toBe(REGULATORY_ALERT);

      const messageId = queryResponse.body.messageId;

      // Step 2: Check availability - use product name from inventory directly
      const availabilityResponse = await request(app)
        .post(`/api/v1/messages/${messageId}/availability`)
        .set('Authorization', `Bearer ${veterinaryToken}`)
        .send({
          productName: 'Amoxicilina',
          confirmation: 'sim',
        })
        .expect(200);

      expect(availabilityResponse.body.type).toBe('availability');
      expect(availabilityResponse.body.availability.found).toBe(true);
      expect(availabilityResponse.body.alert).toBe(REGULATORY_ALERT);
    });
  });
});

describe('Conversation routes - PubMed error handling', () => {
  let app: Express;
  let database: DatabaseConnection;
  let inventoryLoader: InventoryLoader | undefined;
  let conversationService: ConversationServiceImpl | undefined;
  let veterinaryToken: string;
  const testCsvPath = path.join(__dirname, 'test-inventory-error.csv');

  const createTestCsv = () => {
    fs.writeFileSync(
      testCsvPath,
      `id,descricao,preco,estoque
1001,Amoxicilina 500mg,25.90,150`,
      'utf-8'
    );
  };

  const cleanupTestCsv = () => {
    if (fs.existsSync(testCsvPath)) {
      fs.unlinkSync(testCsvPath);
    }
  };

  beforeAll(async () => {
    createTestCsv();

    // Setup axios mock to simulate timeout
    const mockHttpClient = {
      get: jest.fn().mockRejectedValue({
        isAxiosError: true,
        code: 'ECONNABORTED',
        message: 'timeout',
      }),
      defaults: { baseURL: 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils' },
    };
    mockedAxios.create.mockReturnValue(mockHttpClient as unknown as ReturnType<typeof axios.create>);
    mockedAxios.isAxiosError.mockImplementation((error: unknown) =>
      typeof error === 'object' && error !== null && 'isAxiosError' in error
    );

    const config = buildConfig();
    config.inventoryCsvPath = testCsvPath;
    app = await createApp(config);
    database = app.locals.database as DatabaseConnection;
    inventoryLoader = app.locals.inventoryLoader as InventoryLoader | undefined;
    conversationService = app.locals.conversationService as ConversationServiceImpl | undefined;

    const vetLogin = await request(app)
      .post('/auth/login')
      .send({ username: 'vet@example.com', password: 'vet123' });
    veterinaryToken = vetLogin.body.token;
  });

  afterAll(async () => {
    if (conversationService) {
      conversationService.stop();
    }
    if (inventoryLoader) {
      inventoryLoader.stop();
    }
    cleanupTestCsv();
    if (database) {
      await closeDatabaseConnection(database);
    }
  });

  it('should return 502 when PubMed times out', async () => {
    const response = await request(app)
      .post('/api/v1/messages')
      .set('Authorization', `Bearer ${veterinaryToken}`)
      .send({ message: 'amoxicilina' })
      .expect(502);

    expect(response.body.type).toBe('error');
    expect(response.body.content).toBeDefined();
  });
});
