import sqlite3 from 'sqlite3';
import { SqliteWebhookRepository, createWebhookRepository } from '../../../src/infra/webhooks/webhook-repository';
import { WebhookLogEntry } from '../../../src/infra/webhooks/types';

describe('SqliteWebhookRepository', () => {
  let database: sqlite3.Database;
  let repository: SqliteWebhookRepository;

  beforeEach((done) => {
    database = new sqlite3.Database(':memory:');
    database.serialize(() => {
      database.run(`
        CREATE TABLE IF NOT EXISTS webhook_logs (
          id TEXT PRIMARY KEY,
          event_type TEXT NOT NULL,
          status TEXT NOT NULL,
          duration_ms INTEGER NOT NULL,
          payload_hash TEXT,
          created_at TEXT NOT NULL
        )
      `, () => {
        repository = createWebhookRepository(database);
        done();
      });
    });
  });

  afterEach((done) => {
    database.close(() => done());
  });

  describe('insert', () => {
    it('should insert a webhook log entry', async () => {
      const entry: WebhookLogEntry = {
        id: 'entry-1',
        eventType: 'pubmed_request',
        status: 'success',
        durationMs: 150,
        payloadHash: 'abc123',
        createdAt: '2024-01-01T10:00:00.000Z',
      };

      await repository.insert(entry);

      const result = await repository.findById('entry-1');
      expect(result).toEqual(entry);
    });

    it('should handle multiple inserts', async () => {
      const entries: WebhookLogEntry[] = [
        {
          id: 'entry-1',
          eventType: 'pubmed_request',
          status: 'success',
          durationMs: 100,
          payloadHash: 'hash1',
          createdAt: '2024-01-01T10:00:00.000Z',
        },
        {
          id: 'entry-2',
          eventType: 'inventory_request',
          status: 'failed',
          durationMs: 200,
          payloadHash: 'hash2',
          createdAt: '2024-01-01T10:01:00.000Z',
        },
      ];

      for (const entry of entries) {
        await repository.insert(entry);
      }

      const result1 = await repository.findById('entry-1');
      const result2 = await repository.findById('entry-2');

      expect(result1?.status).toBe('success');
      expect(result2?.status).toBe('failed');
    });
  });

  describe('findById', () => {
    it('should return null for non-existent entry', async () => {
      const result = await repository.findById('non-existent');
      expect(result).toBeNull();
    });

    it('should return correct entry by id', async () => {
      const entry: WebhookLogEntry = {
        id: 'unique-id',
        eventType: 'pubmed_request',
        status: 'pending',
        durationMs: 0,
        payloadHash: 'hash',
        createdAt: '2024-01-01T10:00:00.000Z',
      };

      await repository.insert(entry);
      const result = await repository.findById('unique-id');

      expect(result?.id).toBe('unique-id');
      expect(result?.eventType).toBe('pubmed_request');
    });
  });

  describe('findByType', () => {
    beforeEach(async () => {
      const entries: WebhookLogEntry[] = [
        {
          id: 'pubmed-1',
          eventType: 'pubmed_request',
          status: 'success',
          durationMs: 100,
          payloadHash: 'h1',
          createdAt: '2024-01-01T10:00:00.000Z',
        },
        {
          id: 'pubmed-2',
          eventType: 'pubmed_request',
          status: 'failed',
          durationMs: 150,
          payloadHash: 'h2',
          createdAt: '2024-01-01T10:01:00.000Z',
        },
        {
          id: 'inventory-1',
          eventType: 'inventory_request',
          status: 'success',
          durationMs: 50,
          payloadHash: 'h3',
          createdAt: '2024-01-01T10:02:00.000Z',
        },
      ];

      for (const entry of entries) {
        await repository.insert(entry);
      }
    });

    it('should return entries filtered by type', async () => {
      const pubmedEntries = await repository.findByType('pubmed_request');
      const inventoryEntries = await repository.findByType('inventory_request');

      expect(pubmedEntries).toHaveLength(2);
      expect(inventoryEntries).toHaveLength(1);
    });

    it('should order entries by created_at descending', async () => {
      const entries = await repository.findByType('pubmed_request');

      expect(entries[0].id).toBe('pubmed-2'); // More recent
      expect(entries[1].id).toBe('pubmed-1');
    });

    it('should respect limit parameter', async () => {
      const entries = await repository.findByType('pubmed_request', 1);
      expect(entries).toHaveLength(1);
    });

    it('should return empty array when no entries match type', async () => {
      // Clear database first with fresh repository
      const freshDb = new sqlite3.Database(':memory:');
      await new Promise<void>((resolve, reject) => {
        freshDb.run(`
          CREATE TABLE IF NOT EXISTS webhook_logs (
            id TEXT PRIMARY KEY,
            event_type TEXT NOT NULL,
            status TEXT NOT NULL,
            duration_ms INTEGER NOT NULL,
            payload_hash TEXT,
            created_at TEXT NOT NULL
          )
        `, (err) => {
          if (err) reject(err);
          else resolve();
        });
      });
      const freshRepository = createWebhookRepository(freshDb);

      const entries = await freshRepository.findByType('pubmed_request');
      expect(entries).toHaveLength(0);

      freshDb.close();
    });
  });

  describe('countByStatus', () => {
    beforeEach(async () => {
      const entries: WebhookLogEntry[] = [
        {
          id: '1',
          eventType: 'pubmed_request',
          status: 'success',
          durationMs: 100,
          payloadHash: 'h1',
          createdAt: '2024-01-01T10:00:00.000Z',
        },
        {
          id: '2',
          eventType: 'pubmed_request',
          status: 'success',
          durationMs: 100,
          payloadHash: 'h2',
          createdAt: '2024-01-02T10:00:00.000Z',
        },
        {
          id: '3',
          eventType: 'pubmed_request',
          status: 'failed',
          durationMs: 100,
          payloadHash: 'h3',
          createdAt: '2024-01-03T10:00:00.000Z',
        },
      ];

      for (const entry of entries) {
        await repository.insert(entry);
      }
    });

    it('should count entries by status', async () => {
      const successCount = await repository.countByStatus('success');
      const failedCount = await repository.countByStatus('failed');

      expect(successCount).toBe(2);
      expect(failedCount).toBe(1);
    });

    it('should filter by date when since parameter provided', async () => {
      const since = new Date('2024-01-02T00:00:00.000Z');
      const count = await repository.countByStatus('success', since);

      expect(count).toBe(1);
    });

    it('should return 0 for non-existent status', async () => {
      const count = await repository.countByStatus('retrying');
      expect(count).toBe(0);
    });
  });

  describe('getMetrics', () => {
    beforeEach(async () => {
      const entries: WebhookLogEntry[] = [
        {
          id: '1',
          eventType: 'pubmed_request',
          status: 'success',
          durationMs: 100,
          payloadHash: 'h1',
          createdAt: '2024-01-01T10:00:00.000Z',
        },
        {
          id: '2',
          eventType: 'pubmed_request',
          status: 'success',
          durationMs: 200,
          payloadHash: 'h2',
          createdAt: '2024-01-02T10:00:00.000Z',
        },
        {
          id: '3',
          eventType: 'pubmed_request',
          status: 'failed',
          durationMs: 300,
          payloadHash: 'h3',
          createdAt: '2024-01-03T10:00:00.000Z',
        },
      ];

      for (const entry of entries) {
        await repository.insert(entry);
      }
    });

    it('should calculate correct metrics', async () => {
      const metrics = await repository.getMetrics();

      expect(metrics.totalRequests).toBe(3);
      expect(metrics.successCount).toBe(2);
      expect(metrics.failureCount).toBe(1);
      expect(metrics.averageDurationMs).toBe(200); // (100 + 200 + 300) / 3
    });

    it('should filter metrics by date', async () => {
      const since = new Date('2024-01-02T00:00:00.000Z');
      const metrics = await repository.getMetrics(since);

      expect(metrics.totalRequests).toBe(2);
      expect(metrics.successCount).toBe(1);
      expect(metrics.failureCount).toBe(1);
    });

    it('should return zeros for empty database', async () => {
      // Create fresh database with proper async setup
      const freshDb = new sqlite3.Database(':memory:');
      await new Promise<void>((resolve, reject) => {
        freshDb.run(`
          CREATE TABLE IF NOT EXISTS webhook_logs (
            id TEXT PRIMARY KEY,
            event_type TEXT NOT NULL,
            status TEXT NOT NULL,
            duration_ms INTEGER NOT NULL,
            payload_hash TEXT,
            created_at TEXT NOT NULL
          )
        `, (err) => {
          if (err) reject(err);
          else resolve();
        });
      });
      const freshRepository = createWebhookRepository(freshDb);

      const metrics = await freshRepository.getMetrics();

      expect(metrics.totalRequests).toBe(0);
      expect(metrics.successCount).toBe(0);
      expect(metrics.failureCount).toBe(0);
      expect(metrics.averageDurationMs).toBe(0);

      freshDb.close();
    });
  });
});
