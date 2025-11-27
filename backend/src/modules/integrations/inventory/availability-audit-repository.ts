import sqlite3 from 'sqlite3';
import { AvailabilityAudit, AvailabilityAuditRepository } from './types';

export class SqliteAvailabilityAuditRepository implements AvailabilityAuditRepository {
  constructor(private readonly database: sqlite3.Database) {}

  public async insert(audit: AvailabilityAudit): Promise<void> {
    return new Promise((resolve, reject) => {
      const sql = `
        INSERT INTO availability_audits (id, product_id, product_name, stock, price, status, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `;
      const params = [
        audit.id,
        audit.productId,
        audit.productName,
        audit.stock,
        audit.price,
        audit.status,
        audit.createdAt,
      ];

      this.database.run(sql, params, (error) => {
        if (error) {
          console.error('Failed to insert availability audit', {
            auditId: audit.id,
            error: error.message,
          });
          reject(error);
          return;
        }
        resolve();
      });
    });
  }

  public async findByProductId(productId: string, limit: number = 100): Promise<AvailabilityAudit[]> {
    return new Promise((resolve, reject) => {
      const sql = `
        SELECT id, product_id as productId, product_name as productName,
               stock, price, status, created_at as createdAt
        FROM availability_audits
        WHERE product_id = ?
        ORDER BY created_at DESC
        LIMIT ?
      `;

      this.database.all(sql, [productId, limit], (error, rows) => {
        if (error) {
          reject(error);
          return;
        }
        resolve((rows as unknown[]).map((row) => this.mapRow(row)));
      });
    });
  }

  public async findRecent(limit: number = 100): Promise<AvailabilityAudit[]> {
    return new Promise((resolve, reject) => {
      const sql = `
        SELECT id, product_id as productId, product_name as productName,
               stock, price, status, created_at as createdAt
        FROM availability_audits
        ORDER BY created_at DESC
        LIMIT ?
      `;

      this.database.all(sql, [limit], (error, rows) => {
        if (error) {
          reject(error);
          return;
        }
        resolve((rows as unknown[]).map((row) => this.mapRow(row)));
      });
    });
  }

  public async countByStatus(
    status: AvailabilityAudit['status'],
    since?: Date
  ): Promise<number> {
    return new Promise((resolve, reject) => {
      let sql = 'SELECT COUNT(*) as count FROM availability_audits WHERE status = ?';
      const params: (string | number)[] = [status];

      if (since) {
        sql += ' AND created_at >= ?';
        params.push(since.toISOString());
      }

      this.database.get(sql, params, (error, row) => {
        if (error) {
          reject(error);
          return;
        }
        resolve((row as { count: number })?.count ?? 0);
      });
    });
  }

  private mapRow(row: unknown): AvailabilityAudit {
    const data = row as {
      id: string;
      productId: string;
      productName: string;
      stock: number;
      price: number;
      status: AvailabilityAudit['status'];
      createdAt: string;
    };

    return {
      id: data.id,
      productId: data.productId,
      productName: data.productName,
      stock: data.stock,
      price: data.price,
      status: data.status,
      createdAt: data.createdAt,
    };
  }
}

export const createAvailabilityAuditRepository = (
  database: sqlite3.Database
): AvailabilityAuditRepository => {
  return new SqliteAvailabilityAuditRepository(database);
};
