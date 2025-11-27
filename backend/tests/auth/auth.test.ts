import jwt from 'jsonwebtoken';
import request from 'supertest';
import { Express } from 'express';
import { createApp } from '../../src/app';
import { buildConfig } from '../../src/config';
import { closeDatabaseConnection, DatabaseConnection } from '../../src/infra/persistence/sqlite/sqlite-client';

describe('Auth routes', () => {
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

  describe('POST /auth/login', () => {
    it('should authenticate veterinary user with valid credentials', async () => {
      const response = await request(app)
        .post('/auth/login')
        .send({ username: 'vet@example.com', password: 'vet123' })
        .expect(200);

      expect(response.body.token).toBeDefined();
      expect(response.body.user.role).toBe('veterinary');
      expect(response.body.user.username).toBe('vet@example.com');
    });

    it('should authenticate internal user with valid credentials', async () => {
      const response = await request(app)
        .post('/auth/login')
        .send({ username: 'internal@example.com', password: 'internal123' })
        .expect(200);

      expect(response.body.token).toBeDefined();
      expect(response.body.user.role).toBe('internal');
      expect(response.body.user.username).toBe('internal@example.com');
    });

    it('should reject authentication with invalid password', async () => {
      const response = await request(app)
        .post('/auth/login')
        .send({ username: 'vet@example.com', password: 'wrong' })
        .expect(401);

      expect(response.body.error).toBe('Invalid credentials');
    });

    it('should reject authentication with unknown user', async () => {
      const response = await request(app)
        .post('/auth/login')
        .send({ username: 'unknown@example.com', password: 'password' })
        .expect(401);

      expect(response.body.error).toBe('Invalid credentials');
    });

    it('should reject authentication with empty credentials', async () => {
      const response = await request(app)
        .post('/auth/login')
        .send({})
        .expect(400);

      expect(response.body.error).toBe('Invalid request body');
    });

    it('should normalize username to lowercase', async () => {
      const response = await request(app)
        .post('/auth/login')
        .send({ username: 'VET@EXAMPLE.COM', password: 'vet123' })
        .expect(200);

      expect(response.body.user.username).toBe('vet@example.com');
    });
  });

  describe('GET /auth/profile', () => {
    it('should return profile when token is valid', async () => {
      const loginResponse = await request(app)
        .post('/auth/login')
        .send({ username: 'internal@example.com', password: 'internal123' })
        .expect(200);
      const token = loginResponse.body.token as string;

      const profileResponse = await request(app)
        .get('/auth/profile')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(profileResponse.body.user.username).toBe('internal@example.com');
      expect(profileResponse.body.user.role).toBe('internal');
      expect(profileResponse.body.user.id).toBeDefined();
      expect(profileResponse.body.user.name).toBeDefined();
    });

    it('should reject profile access without token', async () => {
      const response = await request(app)
        .get('/auth/profile')
        .expect(401);

      expect(response.body.error).toBe('Authentication required');
    });

    it('should reject profile access with invalid token', async () => {
      const response = await request(app)
        .get('/auth/profile')
        .set('Authorization', 'Bearer invalid-token')
        .expect(401);

      expect(response.body.error).toBe('Invalid token');
    });

    it('should reject profile access with malformed authorization header', async () => {
      const response = await request(app)
        .get('/auth/profile')
        .set('Authorization', 'NotBearer token')
        .expect(401);

      expect(response.body.error).toBe('Authentication required');
    });

    it('should reject profile access with expired token', async () => {
      const config = buildConfig();
      const expiredToken = jwt.sign(
        { sub: 'vet-1', role: 'veterinary', username: 'vet@example.com', name: 'Vet' },
        config.jwtSecret,
        { expiresIn: '-1s' }
      );

      const response = await request(app)
        .get('/auth/profile')
        .set('Authorization', `Bearer ${expiredToken}`)
        .expect(401);

      expect(response.body.error).toBe('Invalid token');
    });
  });
});
