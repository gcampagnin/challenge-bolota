import { WebhookDispatcherImpl, createWebhookEvent, trackWebhookOperation, createWebhookDispatcher } from '../../../src/infra/webhooks/webhook-dispatcher';
import { SqliteWebhookRepository } from '../../../src/infra/webhooks/webhook-repository';
import { WebhookEvent, WebhookLogEntry } from '../../../src/infra/webhooks/types';

describe('WebhookDispatcher', () => {
  let mockRepository: jest.Mocked<SqliteWebhookRepository>;
  let dispatcher: WebhookDispatcherImpl;

  beforeEach(() => {
    mockRepository = {
      insert: jest.fn().mockResolvedValue(undefined),
      findById: jest.fn(),
      findByType: jest.fn(),
      countByStatus: jest.fn(),
      getMetrics: jest.fn(),
    } as unknown as jest.Mocked<SqliteWebhookRepository>;

    dispatcher = new WebhookDispatcherImpl(mockRepository);
  });

  describe('emit', () => {
    it('should insert pending log entry when emitting event', async () => {
      const event: WebhookEvent = {
        id: 'event-123',
        type: 'pubmed_request',
        payload: { term: 'amoxicillin' },
        retryCount: 0,
        timeoutMs: 4000,
      };

      await dispatcher.emit(event);

      expect(mockRepository.insert).toHaveBeenCalledTimes(1);
      const insertedEntry = mockRepository.insert.mock.calls[0][0] as WebhookLogEntry;

      expect(insertedEntry.id).toBe('event-123');
      expect(insertedEntry.eventType).toBe('pubmed_request');
      expect(insertedEntry.status).toBe('pending');
      expect(insertedEntry.durationMs).toBe(0);
      expect(insertedEntry.payloadHash).toBeDefined();
      expect(insertedEntry.createdAt).toBeDefined();
    });

    it('should generate payload hash from payload content', async () => {
      const event1: WebhookEvent = {
        id: 'e1',
        type: 'pubmed_request',
        payload: { term: 'amoxicillin' },
        retryCount: 0,
        timeoutMs: 4000,
      };

      const event2: WebhookEvent = {
        id: 'e2',
        type: 'pubmed_request',
        payload: { term: 'penicillin' },
        retryCount: 0,
        timeoutMs: 4000,
      };

      await dispatcher.emit(event1);
      await dispatcher.emit(event2);

      const hash1 = (mockRepository.insert.mock.calls[0][0] as WebhookLogEntry).payloadHash;
      const hash2 = (mockRepository.insert.mock.calls[1][0] as WebhookLogEntry).payloadHash;

      expect(hash1).not.toBe(hash2);
    });

    it('should generate same hash for same payload', async () => {
      const event1: WebhookEvent = {
        id: 'e1',
        type: 'pubmed_request',
        payload: { term: 'amoxicillin', species: 'canine' },
        retryCount: 0,
        timeoutMs: 4000,
      };

      const event2: WebhookEvent = {
        id: 'e2',
        type: 'pubmed_request',
        payload: { term: 'amoxicillin', species: 'canine' },
        retryCount: 0,
        timeoutMs: 4000,
      };

      await dispatcher.emit(event1);
      await dispatcher.emit(event2);

      const hash1 = (mockRepository.insert.mock.calls[0][0] as WebhookLogEntry).payloadHash;
      const hash2 = (mockRepository.insert.mock.calls[1][0] as WebhookLogEntry).payloadHash;

      expect(hash1).toBe(hash2);
    });
  });

  describe('recordAttempt', () => {
    it('should record successful attempt', async () => {
      const event: WebhookEvent = {
        id: 'event-123',
        type: 'pubmed_request',
        payload: { term: 'test' },
        retryCount: 0,
        timeoutMs: 4000,
      };

      await dispatcher.recordAttempt(event, {
        status: 'success',
        durationMs: 150,
        response: { articles: [] },
      });

      const entry = mockRepository.insert.mock.calls[0][0] as WebhookLogEntry;
      expect(entry.status).toBe('success');
      expect(entry.durationMs).toBe(150);
    });

    it('should record failed attempt', async () => {
      const event: WebhookEvent = {
        id: 'event-123',
        type: 'pubmed_request',
        payload: { term: 'test' },
        retryCount: 0,
        timeoutMs: 4000,
      };

      await dispatcher.recordAttempt(event, {
        status: 'failed',
        durationMs: 4001,
        error: 'Timeout exceeded',
      });

      const entry = mockRepository.insert.mock.calls[0][0] as WebhookLogEntry;
      expect(entry.status).toBe('failed');
      expect(entry.durationMs).toBe(4001);
    });

    it('should mark as retrying when failed with retry count > 0', async () => {
      const event: WebhookEvent = {
        id: 'event-123',
        type: 'pubmed_request',
        payload: { term: 'test' },
        retryCount: 1, // Has retry count
        timeoutMs: 4000,
      };

      await dispatcher.recordAttempt(event, {
        status: 'failed',
        durationMs: 100,
        error: 'Temporary failure',
      });

      const entry = mockRepository.insert.mock.calls[0][0] as WebhookLogEntry;
      expect(entry.status).toBe('retrying');
    });
  });
});

describe('createWebhookEvent', () => {
  it('should create event with generated id', () => {
    const event = createWebhookEvent({
      type: 'pubmed_request',
      payload: { term: 'test' },
    });

    expect(event.id).toBeDefined();
    expect(event.id).toMatch(/^[0-9a-f-]{36}$/); // UUID format
  });

  it('should set default timeout', () => {
    const event = createWebhookEvent({
      type: 'pubmed_request',
      payload: {},
    });

    expect(event.timeoutMs).toBe(4000);
  });

  it('should allow custom timeout', () => {
    const event = createWebhookEvent({
      type: 'inventory_request',
      payload: {},
      timeoutMs: 2000,
    });

    expect(event.timeoutMs).toBe(2000);
  });

  it('should initialize retryCount to 0', () => {
    const event = createWebhookEvent({
      type: 'pubmed_request',
      payload: {},
    });

    expect(event.retryCount).toBe(0);
  });
});

describe('trackWebhookOperation', () => {
  let mockRepository: jest.Mocked<SqliteWebhookRepository>;
  let dispatcher: WebhookDispatcherImpl;

  beforeEach(() => {
    mockRepository = {
      insert: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<SqliteWebhookRepository>;

    dispatcher = new WebhookDispatcherImpl(mockRepository);
  });

  it('should track successful operation', async () => {
    const event = createWebhookEvent({
      type: 'pubmed_request',
      payload: { term: 'test' },
    });

    const result = await trackWebhookOperation(
      dispatcher,
      event,
      async () => ({ success: true, data: 'test-data' })
    );

    expect(result).toEqual({ success: true, data: 'test-data' });
    expect(mockRepository.insert).toHaveBeenCalledTimes(1);

    const entry = mockRepository.insert.mock.calls[0][0] as WebhookLogEntry;
    expect(entry.status).toBe('success');
    expect(entry.durationMs).toBeGreaterThanOrEqual(0);
  });

  it('should track failed operation', async () => {
    const event = createWebhookEvent({
      type: 'pubmed_request',
      payload: { term: 'test' },
    });

    await expect(
      trackWebhookOperation(
        dispatcher,
        event,
        async () => {
          throw new Error('Operation failed');
        }
      )
    ).rejects.toThrow('Operation failed');

    const entry = mockRepository.insert.mock.calls[0][0] as WebhookLogEntry;
    expect(entry.status).toBe('failed');
  });

  it('should measure operation duration', async () => {
    const event = createWebhookEvent({
      type: 'pubmed_request',
      payload: {},
    });

    await trackWebhookOperation(
      dispatcher,
      event,
      async () => {
        await new Promise((resolve) => setTimeout(resolve, 50));
        return 'done';
      }
    );

    const entry = mockRepository.insert.mock.calls[0][0] as WebhookLogEntry;
    expect(entry.durationMs).toBeGreaterThanOrEqual(40); // Allow some timing variance
  });
});

describe('createWebhookDispatcher factory', () => {
  it('should create dispatcher instance', () => {
    const mockRepository = {
      insert: jest.fn(),
    } as unknown as SqliteWebhookRepository;

    const dispatcher = createWebhookDispatcher(mockRepository);
    expect(dispatcher).toBeDefined();
    expect(dispatcher.emit).toBeDefined();
    expect(dispatcher.recordAttempt).toBeDefined();
  });
});
