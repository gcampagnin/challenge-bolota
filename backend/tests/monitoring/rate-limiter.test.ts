import request from 'supertest';
import { Express } from 'express';
import { createApp } from '../../src/app';
import { buildConfig } from '../../src/config';
import { closeDatabaseConnection, DatabaseConnection } from '../../src/infra/persistence/sqlite/sqlite-client';
import { AuthRateLimiter, authRateLimiter } from '../../src/modules/auth/rate-limiter';

describe('AuthRateLimiter', () => {
  describe('Unit tests', () => {
    let rateLimiter: AuthRateLimiter;

    beforeEach(() => {
      rateLimiter = new AuthRateLimiter({
        maxAttempts: 3,
        windowMs: 1000, // 1 second for testing
        blockDurationMs: 2000, // 2 seconds for testing
      });
    });

    it('should not block on first failed attempt', () => {
      expect(rateLimiter.isBlocked('test-ip')).toBe(false);

      rateLimiter.recordFailedAttempt('test-ip');

      expect(rateLimiter.isBlocked('test-ip')).toBe(false);
      expect(rateLimiter.getAttemptCount('test-ip')).toBe(1);
    });

    it('should block after max attempts exceeded', () => {
      rateLimiter.recordFailedAttempt('test-ip');
      rateLimiter.recordFailedAttempt('test-ip');
      rateLimiter.recordFailedAttempt('test-ip');

      expect(rateLimiter.isBlocked('test-ip')).toBe(true);
      expect(rateLimiter.getAttemptCount('test-ip')).toBe(3);
    });

    it('should return remaining block time when blocked', () => {
      rateLimiter.recordFailedAttempt('test-ip');
      rateLimiter.recordFailedAttempt('test-ip');
      rateLimiter.recordFailedAttempt('test-ip');

      const remainingTime = rateLimiter.getRemainingBlockTime('test-ip');

      expect(remainingTime).toBeGreaterThan(0);
      expect(remainingTime).toBeLessThanOrEqual(2000);
    });

    it('should reset counter on successful login', () => {
      rateLimiter.recordFailedAttempt('test-ip');
      rateLimiter.recordFailedAttempt('test-ip');

      expect(rateLimiter.getAttemptCount('test-ip')).toBe(2);

      rateLimiter.recordSuccess('test-ip');

      expect(rateLimiter.getAttemptCount('test-ip')).toBe(0);
      expect(rateLimiter.isBlocked('test-ip')).toBe(false);
    });

    it('should track different identifiers separately', () => {
      rateLimiter.recordFailedAttempt('ip-1');
      rateLimiter.recordFailedAttempt('ip-1');
      rateLimiter.recordFailedAttempt('ip-2');

      expect(rateLimiter.getAttemptCount('ip-1')).toBe(2);
      expect(rateLimiter.getAttemptCount('ip-2')).toBe(1);
      expect(rateLimiter.isBlocked('ip-1')).toBe(false);
      expect(rateLimiter.isBlocked('ip-2')).toBe(false);
    });

    it('should clear limit for specific identifier', () => {
      rateLimiter.recordFailedAttempt('test-ip');
      rateLimiter.recordFailedAttempt('test-ip');

      rateLimiter.clearLimit('test-ip');

      expect(rateLimiter.getAttemptCount('test-ip')).toBe(0);
    });

    it('should clear all limits', () => {
      rateLimiter.recordFailedAttempt('ip-1');
      rateLimiter.recordFailedAttempt('ip-2');

      rateLimiter.clearAll();

      expect(rateLimiter.getAttemptCount('ip-1')).toBe(0);
      expect(rateLimiter.getAttemptCount('ip-2')).toBe(0);
    });

    it('should reset counter when time window expires', async () => {
      const shortWindowLimiter = new AuthRateLimiter({
        maxAttempts: 3,
        windowMs: 50, // 50ms for testing
        blockDurationMs: 100,
      });

      shortWindowLimiter.recordFailedAttempt('test-ip');
      shortWindowLimiter.recordFailedAttempt('test-ip');

      expect(shortWindowLimiter.getAttemptCount('test-ip')).toBe(2);

      // Wait for window to expire
      await new Promise((resolve) => setTimeout(resolve, 60));

      shortWindowLimiter.recordFailedAttempt('test-ip');

      // Counter should have been reset
      expect(shortWindowLimiter.getAttemptCount('test-ip')).toBe(1);
    });

    it('should unblock after block duration expires', async () => {
      const shortBlockLimiter = new AuthRateLimiter({
        maxAttempts: 2,
        windowMs: 1000,
        blockDurationMs: 50, // 50ms for testing
      });

      shortBlockLimiter.recordFailedAttempt('test-ip');
      shortBlockLimiter.recordFailedAttempt('test-ip');

      expect(shortBlockLimiter.isBlocked('test-ip')).toBe(true);

      // Wait for block to expire
      await new Promise((resolve) => setTimeout(resolve, 60));

      expect(shortBlockLimiter.isBlocked('test-ip')).toBe(false);
    });
  });

  describe('Integration tests', () => {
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
      // Clear rate limiter between tests
      authRateLimiter.clearAll();
    });

    it('should allow login after successful authentication', async () => {
      const response = await request(app)
        .post('/auth/login')
        .send({ username: 'vet@example.com', password: 'vet123' })
        .expect(200);

      expect(response.body.token).toBeDefined();
    });

    it('should track failed login attempts', async () => {
      // First failed attempt
      await request(app)
        .post('/auth/login')
        .send({ username: 'vet@example.com', password: 'wrong' })
        .expect(401);

      // Second failed attempt
      await request(app)
        .post('/auth/login')
        .send({ username: 'vet@example.com', password: 'wrong' })
        .expect(401);

      // Should still allow attempts (not at limit yet with default 5)
      const response = await request(app)
        .post('/auth/login')
        .send({ username: 'vet@example.com', password: 'vet123' })
        .expect(200);

      expect(response.body.token).toBeDefined();
    });

    it('should block after 5 consecutive failed attempts', async () => {
      // Create 5 failed attempts
      for (let i = 0; i < 5; i++) {
        await request(app)
          .post('/auth/login')
          .send({ username: 'blocked-user@example.com', password: 'wrong' })
          .expect(401);
      }

      // 6th attempt should be rate limited
      const response = await request(app)
        .post('/auth/login')
        .send({ username: 'blocked-user@example.com', password: 'any' })
        .expect(429);

      expect(response.body.error).toBe('Too many failed login attempts');
      expect(response.body.retryAfter).toBeDefined();
      expect(response.body.retryAfter).toBeGreaterThan(0);
    });

    it('should include retry-after information in rate limit response', async () => {
      // Create 5 failed attempts
      for (let i = 0; i < 5; i++) {
        await request(app)
          .post('/auth/login')
          .send({ username: 'retry-test@example.com', password: 'wrong' })
          .expect(401);
      }

      const response = await request(app)
        .post('/auth/login')
        .send({ username: 'retry-test@example.com', password: 'any' })
        .expect(429);

      expect(response.body.retryAfter).toBeGreaterThan(0);
      expect(response.body.message).toContain('Please try again');
    });

    it('should reset rate limit after successful login', async () => {
      // Create 3 failed attempts
      for (let i = 0; i < 3; i++) {
        await request(app)
          .post('/auth/login')
          .send({ username: 'vet@example.com', password: 'wrong' })
          .expect(401);
      }

      // Successful login should reset the counter
      await request(app)
        .post('/auth/login')
        .send({ username: 'vet@example.com', password: 'vet123' })
        .expect(200);

      // Should be able to fail again without being blocked
      for (let i = 0; i < 3; i++) {
        await request(app)
          .post('/auth/login')
          .send({ username: 'vet@example.com', password: 'wrong' })
          .expect(401);
      }

      // 4th fail should still be allowed (not at 5 yet)
      const response = await request(app)
        .post('/auth/login')
        .send({ username: 'vet@example.com', password: 'wrong' })
        .expect(401);

      expect(response.body.error).toBe('Invalid credentials');
    });
  });
});
