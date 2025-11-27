import sqlite3 from 'sqlite3';
import {
  WebhookLogEntry,
  WebhookRepository,
  WebhookEventType,
  WebhookStatus,
  WebhookMetrics,
} from './types';

export class SqliteWebhookRepository implements WebhookRepository {
  constructor(private readonly database: sqlite3.Database) {}

  public async insert(entry: WebhookLogEntry): Promise<void> {
    return new Promise((resolve, reject) => {
      const sql = `
        INSERT INTO webhook_logs (id, event_type, status, duration_ms, payload_hash, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `;
      const params = [
        entry.id,
        entry.eventType,
        entry.status,
        entry.durationMs,
        entry.payloadHash,
        entry.createdAt,
      ];

      this.database.run(sql, params, (error) => {
        if (error) {
          console.error('Failed to insert webhook log', {
            entryId: entry.id,
            error: error.message,
          });
          reject(error);
          return;
        }
        resolve();
      });
    });
  }

  public async findById(id: string): Promise<WebhookLogEntry | null> {
    return new Promise((resolve, reject) => {
      const sql = `
        SELECT id, event_type as eventType, status, duration_ms as durationMs,
               payload_hash as payloadHash, created_at as createdAt
        FROM webhook_logs
        WHERE id = ?
      `;

      this.database.get(sql, [id], (error, row) => {
        if (error) {
          reject(error);
          return;
        }
        if (!row) {
          resolve(null);
          return;
        }
        resolve(this.mapRow(row));
      });
    });
  }

  public async findByType(type: WebhookEventType, limit: number = 100): Promise<WebhookLogEntry[]> {
    return new Promise((resolve, reject) => {
      const sql = `
        SELECT id, event_type as eventType, status, duration_ms as durationMs,
               payload_hash as payloadHash, created_at as createdAt
        FROM webhook_logs
        WHERE event_type = ?
        ORDER BY created_at DESC
        LIMIT ?
      `;

      this.database.all(sql, [type, limit], (error, rows) => {
        if (error) {
          reject(error);
          return;
        }
        resolve((rows as unknown[]).map((row) => this.mapRow(row)));
      });
    });
  }

  public async countByStatus(status: WebhookStatus, since?: Date): Promise<number> {
    return new Promise((resolve, reject) => {
      let sql = 'SELECT COUNT(*) as count FROM webhook_logs WHERE status = ?';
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

  public async getMetrics(since?: Date): Promise<WebhookMetrics> {
    return new Promise((resolve, reject) => {
      let sql = `
        SELECT
          COUNT(*) as totalRequests,
          SUM(CASE WHEN status = 'success' THEN 1 ELSE 0 END) as successCount,
          SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failureCount,
          AVG(duration_ms) as averageDurationMs
        FROM webhook_logs
      `;
      const params: string[] = [];

      if (since) {
        sql += ' WHERE created_at >= ?';
        params.push(since.toISOString());
      }

      this.database.get(sql, params, (error, row) => {
        if (error) {
          reject(error);
          return;
        }

        const data = row as {
          totalRequests: number;
          successCount: number;
          failureCount: number;
          averageDurationMs: number | null;
        };

        resolve({
          totalRequests: data?.totalRequests ?? 0,
          successCount: data?.successCount ?? 0,
          failureCount: data?.failureCount ?? 0,
          averageDurationMs: data?.averageDurationMs ?? 0,
        });
      });
    });
  }

  private mapRow(row: unknown): WebhookLogEntry {
    const data = row as {
      id: string;
      eventType: WebhookEventType;
      status: WebhookStatus;
      durationMs: number;
      payloadHash: string;
      createdAt: string;
    };

    return {
      id: data.id,
      eventType: data.eventType,
      status: data.status,
      durationMs: data.durationMs,
      payloadHash: data.payloadHash,
      createdAt: data.createdAt,
    };
  }
}

export const createWebhookRepository = (database: sqlite3.Database): SqliteWebhookRepository => {
  return new SqliteWebhookRepository(database);
};
