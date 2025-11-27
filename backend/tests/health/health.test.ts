import request from 'supertest';
import { Express } from 'express';
import { createApp } from '../../src/app';
import { buildConfig } from '../../src/config';
import { closeDatabaseConnection, DatabaseConnection } from '../../src/infra/persistence/sqlite/sqlite-client';

describe('Health route', () => {
  let app: Express;
  let database: DatabaseConnection;

  beforeAll(async () => {
    const config = buildConfig();
    app = await createApp(config, { skipInventoryInit: true });
    database = app.locals.database as DatabaseConnection;
  });

  afterAll(async () => {
    if (database) {
      await closeDatabaseConnection(database);
    }
  });

  describe('GET /health', () => {
    it('should return healthy status with server info', async () => {
      const response = await request(app)
        .get('/health')
        .expect(200);

      expect(response.body.status).toBe('healthy');
      expect(typeof response.body.uptimeInSeconds).toBe('number');
      expect(response.body.timestamp).toBeDefined();
      expect(response.body.environment).toBeDefined();
    });
  });

  describe('Unknown routes', () => {
    it('should return 404 for unknown routes', async () => {
      const response = await request(app)
        .get('/unknown-route')
        .expect(404);

      expect(response.body.error).toBe('Route not found');
    });
  });
});
