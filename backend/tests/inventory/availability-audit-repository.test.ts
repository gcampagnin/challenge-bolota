import sqlite3 from 'sqlite3';
import {
  SqliteAvailabilityAuditRepository,
  createAvailabilityAuditRepository,
} from '../../src/modules/integrations/inventory/availability-audit-repository';
import { AvailabilityAudit, AvailabilityAuditRepository } from '../../src/modules/integrations/inventory/types';

const createTestDatabase = (): Promise<sqlite3.Database> => {
  return new Promise((resolve, reject) => {
    const db = new sqlite3.Database(':memory:', (error) => {
      if (error) {
        reject(error);
        return;
      }

      db.run(
        `
        CREATE TABLE availability_audits (
          id TEXT PRIMARY KEY,
          product_id TEXT NOT NULL,
          product_name TEXT NOT NULL,
          stock INTEGER,
          price REAL,
          status TEXT NOT NULL,
          created_at TEXT NOT NULL
        )
      `,
        (createError) => {
          if (createError) {
            reject(createError);
            return;
          }
          resolve(db);
        }
      );
    });
  });
};

const closeDatabase = (db: sqlite3.Database): Promise<void> => {
  return new Promise((resolve) => {
    db.close(() => resolve());
  });
};

describe('SqliteAvailabilityAuditRepository', () => {
  let database: sqlite3.Database;
  let repository: AvailabilityAuditRepository;

  beforeEach(async () => {
    database = await createTestDatabase();
    repository = new SqliteAvailabilityAuditRepository(database);
  });

  afterEach(async () => {
    await closeDatabase(database);
  });

  describe('insert', () => {
    it('should insert an availability audit record', async () => {
      const audit: AvailabilityAudit = {
        id: 'audit-1',
        productId: '1001',
        productName: 'Amoxicilina 500mg',
        stock: 150,
        price: 25.9,
        status: 'available',
        createdAt: new Date().toISOString(),
      };

      await repository.insert(audit);

      const results = await repository.findByProductId('1001');
      expect(results).toHaveLength(1);
      expect(results[0].id).toBe('audit-1');
      expect(results[0].productName).toBe('Amoxicilina 500mg');
      expect(results[0].status).toBe('available');
    });

    it('should insert record with unavailable status', async () => {
      const audit: AvailabilityAudit = {
        id: 'audit-2',
        productId: '1002',
        productName: 'Simparic 80mg',
        stock: 0,
        price: 95.5,
        status: 'unavailable',
        createdAt: new Date().toISOString(),
      };

      await repository.insert(audit);

      const results = await repository.findByProductId('1002');
      expect(results).toHaveLength(1);
      expect(results[0].status).toBe('unavailable');
      expect(results[0].stock).toBe(0);
    });

    it('should insert record with not_found status', async () => {
      const audit: AvailabilityAudit = {
        id: 'audit-3',
        productId: 'NOT_FOUND',
        productName: 'Unknown Product',
        stock: null,
        price: null,
        status: 'not_found',
        createdAt: new Date().toISOString(),
      };

      await repository.insert(audit);

      const results = await repository.findByProductId('NOT_FOUND');
      expect(results).toHaveLength(1);
      expect(results[0].status).toBe('not_found');
    });

    it('should reject on duplicate id', async () => {
      const audit: AvailabilityAudit = {
        id: 'audit-dup',
        productId: '1001',
        productName: 'Test',
        stock: 10,
        price: 10,
        status: 'available',
        createdAt: new Date().toISOString(),
      };

      await repository.insert(audit);
      await expect(repository.insert(audit)).rejects.toThrow();
    });
  });

  describe('findByProductId', () => {
    beforeEach(async () => {
      // Insert test data
      const baseDate = new Date('2024-01-01T10:00:00Z');
      const audits: AvailabilityAudit[] = [
        {
          id: 'audit-p1-1',
          productId: '1001',
          productName: 'Amoxicilina 500mg',
          stock: 150,
          price: 25.9,
          status: 'available',
          createdAt: new Date(baseDate.getTime() + 1000).toISOString(),
        },
        {
          id: 'audit-p1-2',
          productId: '1001',
          productName: 'Amoxicilina 500mg',
          stock: 0,
          price: 25.9,
          status: 'unavailable',
          createdAt: new Date(baseDate.getTime() + 2000).toISOString(),
        },
        {
          id: 'audit-p2-1',
          productId: '1002',
          productName: 'Apoquel 5.4mg',
          stock: 30,
          price: 112,
          status: 'available',
          createdAt: baseDate.toISOString(),
        },
      ];

      for (const audit of audits) {
        await repository.insert(audit);
      }
    });

    it('should find all audits for a product', async () => {
      const results = await repository.findByProductId('1001');

      expect(results).toHaveLength(2);
      // Should be ordered by created_at DESC
      expect(results[0].id).toBe('audit-p1-2');
      expect(results[1].id).toBe('audit-p1-1');
    });

    it('should return empty array for unknown product', async () => {
      const results = await repository.findByProductId('unknown');

      expect(results).toHaveLength(0);
    });

    it('should respect limit parameter', async () => {
      const results = await repository.findByProductId('1001', 1);

      expect(results).toHaveLength(1);
      expect(results[0].id).toBe('audit-p1-2');
    });
  });

  describe('findRecent', () => {
    beforeEach(async () => {
      const baseDate = new Date('2024-01-01T10:00:00Z');
      const audits: AvailabilityAudit[] = [];

      for (let i = 0; i < 5; i++) {
        audits.push({
          id: `audit-${i}`,
          productId: `100${i}`,
          productName: `Product ${i}`,
          stock: i * 10,
          price: i * 10.5,
          status: i % 2 === 0 ? 'available' : 'unavailable',
          createdAt: new Date(baseDate.getTime() + i * 1000).toISOString(),
        });
      }

      for (const audit of audits) {
        await repository.insert(audit);
      }
    });

    it('should return recent audits in descending order', async () => {
      const results = await repository.findRecent(10);

      expect(results).toHaveLength(5);
      expect(results[0].id).toBe('audit-4');
      expect(results[4].id).toBe('audit-0');
    });

    it('should respect limit parameter', async () => {
      const results = await repository.findRecent(2);

      expect(results).toHaveLength(2);
      expect(results[0].id).toBe('audit-4');
      expect(results[1].id).toBe('audit-3');
    });

    it('should return all when no limit specified', async () => {
      const results = await repository.findRecent();

      expect(results).toHaveLength(5);
    });
  });

  describe('countByStatus', () => {
    beforeEach(async () => {
      const baseDate = new Date('2024-01-15T10:00:00Z');
      const audits: AvailabilityAudit[] = [
        {
          id: 'audit-available-1',
          productId: '1001',
          productName: 'Product 1',
          stock: 100,
          price: 25,
          status: 'available',
          createdAt: new Date(baseDate.getTime() - 86400000).toISOString(), // 1 day before
        },
        {
          id: 'audit-available-2',
          productId: '1002',
          productName: 'Product 2',
          stock: 50,
          price: 30,
          status: 'available',
          createdAt: baseDate.toISOString(),
        },
        {
          id: 'audit-unavailable-1',
          productId: '1003',
          productName: 'Product 3',
          stock: 0,
          price: 45,
          status: 'unavailable',
          createdAt: baseDate.toISOString(),
        },
        {
          id: 'audit-not-found-1',
          productId: 'NOT_FOUND',
          productName: 'Unknown',
          stock: null,
          price: null,
          status: 'not_found',
          createdAt: baseDate.toISOString(),
        },
      ];

      for (const audit of audits) {
        await repository.insert(audit);
      }
    });

    it('should count available status', async () => {
      const count = await repository.countByStatus('available');

      expect(count).toBe(2);
    });

    it('should count unavailable status', async () => {
      const count = await repository.countByStatus('unavailable');

      expect(count).toBe(1);
    });

    it('should count not_found status', async () => {
      const count = await repository.countByStatus('not_found');

      expect(count).toBe(1);
    });

    it('should filter by date when since is provided', async () => {
      const since = new Date('2024-01-15T09:00:00Z');
      const count = await repository.countByStatus('available', since);

      // Only the second available audit should be counted
      expect(count).toBe(1);
    });

    it('should return 0 for status with no records', async () => {
      const since = new Date('2099-01-01T00:00:00Z');
      const count = await repository.countByStatus('available', since);

      expect(count).toBe(0);
    });
  });
});

describe('createAvailabilityAuditRepository', () => {
  it('should create a repository instance', async () => {
    const database = await createTestDatabase();
    const repository = createAvailabilityAuditRepository(database);

    expect(repository).toBeInstanceOf(SqliteAvailabilityAuditRepository);

    await closeDatabase(database);
  });
});
