import request from 'supertest';
import { Express } from 'express';
import { createApp } from '../../src/app';
import { buildConfig } from '../../src/config';
import { closeDatabaseConnection, DatabaseConnection } from '../../src/infra/persistence/sqlite/sqlite-client';
import {
  metricsRegistry,
  httpRequestDurationSeconds,
  authLoginAttemptsTotal,
} from '../../src/infra/monitoring';

describe('Metrics endpoint', () => {
  let app: Express;
  let database: DatabaseConnection;

  beforeAll(async () => {
    const config = buildConfig();
    app = await createApp(config, { skipInventoryInit: true, skipPubMedInit: true });
    database = app.locals.database as DatabaseConnection;
  });

  afterAll(async () => {
    if (database) {
      await closeDatabaseConnection(database);
    }
  });

  beforeEach(() => {
    // Clear metrics before each test
    httpRequestDurationSeconds.reset();
    authLoginAttemptsTotal.reset();
  });

  describe('GET /metrics', () => {
    it('should expose Prometheus metrics endpoint', async () => {
      const response = await request(app)
        .get('/metrics')
        .expect(200);

      expect(response.text).toContain('# HELP');
      expect(response.text).toContain('# TYPE');
      expect(response.headers['content-type']).toMatch(/text\/plain/);
    });

    it('should include http_request_duration_seconds metric', async () => {
      // Make a request to trigger the metric
      await request(app).get('/health').expect(200);

      const response = await request(app)
        .get('/metrics')
        .expect(200);

      expect(response.text).toContain('http_request_duration_seconds');
    });

    it('should include default Node.js metrics', async () => {
      const response = await request(app)
        .get('/metrics')
        .expect(200);

      // Check for some default Node.js metrics
      expect(response.text).toContain('nodejs_');
      expect(response.text).toContain('process_');
    });

    it('should include webhook_failures_total metric definition', async () => {
      const response = await request(app)
        .get('/metrics')
        .expect(200);

      expect(response.text).toContain('webhook_failures_total');
    });

    it('should include pubmed_latency_seconds metric definition', async () => {
      const response = await request(app)
        .get('/metrics')
        .expect(200);

      expect(response.text).toContain('pubmed_latency_seconds');
    });

    it('should include auth_login_attempts_total metric definition', async () => {
      const response = await request(app)
        .get('/metrics')
        .expect(200);

      expect(response.text).toContain('auth_login_attempts_total');
    });

    it('should include rate_limit_blocks_total metric definition', async () => {
      const response = await request(app)
        .get('/metrics')
        .expect(200);

      expect(response.text).toContain('rate_limit_blocks_total');
    });

    it('should include conversation_response_latency_seconds metric definition', async () => {
      const response = await request(app)
        .get('/metrics')
        .expect(200);

      expect(response.text).toContain('conversation_response_latency_seconds');
    });
  });

  describe('Metrics recording', () => {
    it('should record HTTP request duration for health endpoint', async () => {
      await request(app).get('/health').expect(200);

      const metrics = await metricsRegistry.metrics();
      expect(metrics).toContain('http_request_duration_seconds_bucket');
      expect(metrics).toContain('method="GET"');
      expect(metrics).toContain('route="/health"');
      expect(metrics).toContain('status_code="200"');
    });

    it('should track successful login attempts', async () => {
      await request(app)
        .post('/auth/login')
        .send({ username: 'vet@example.com', password: 'vet123' })
        .expect(200);

      const metrics = await metricsRegistry.metrics();
      expect(metrics).toContain('auth_login_attempts_total{status="success"}');
    });

    it('should track failed login attempts', async () => {
      await request(app)
        .post('/auth/login')
        .send({ username: 'vet@example.com', password: 'wrong-password' })
        .expect(401);

      const metrics = await metricsRegistry.metrics();
      expect(metrics).toContain('auth_login_attempts_total{status="failure"}');
    });
  });
});
