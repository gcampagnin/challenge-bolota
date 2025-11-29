import request from 'supertest';
import { Express } from 'express';
import { createApp } from '../../src/app';
import { buildConfig } from '../../src/config';
import { closeDatabaseConnection, DatabaseConnection } from '../../src/infra/persistence/sqlite/sqlite-client';
import { createProductRepository, ProductRepository } from '../../src/infra/persistence/sqlite/product-repository';
import { InventoryDbLoader } from '../../src/modules/integrations/inventory';
import { ConversationServiceImpl } from '../../src/modules/conversation';

describe('Inventory routes', () => {
  let app: Express;
  let database: DatabaseConnection;
  let inventoryLoader: InventoryDbLoader | undefined;
  let conversationService: ConversationServiceImpl | undefined;
  let productRepository: ProductRepository;
  let internalToken: string;
  let veterinaryToken: string;

  const testProducts = [
    { id: '1001', name: 'Amoxicilina 500mg (Antibiotico)', price: 25.90, stock: 150 },
    { id: '1002', name: 'Apoquel 5.4mg (Dermatologico)', price: 112.00, stock: 30 },
    { id: '1003', name: 'Simparic 80mg (Antipulgas)', price: 95.50, stock: 0 },
    { id: '1004', name: 'Dipirona Sodica Vet 20ml', price: 12.90, stock: 200 },
    { id: '1005', name: 'Bravecto Transdermal (Gatos)', price: 180.00, stock: 12 },
  ];

  beforeAll(async () => {
    const config = buildConfig();
    app = await createApp(config);
    database = app.locals.database as DatabaseConnection;
    inventoryLoader = app.locals.inventoryLoader as InventoryDbLoader | undefined;
    conversationService = app.locals.conversationService as ConversationServiceImpl | undefined;

    // Insert test products into the database
    productRepository = createProductRepository(database.instance);
    await productRepository.bulkUpsert(testProducts);

    // Reload inventory to pick up the test products
    if (inventoryLoader) {
      await inventoryLoader.reload();
    }

    const internalLogin = await request(app)
      .post('/auth/login')
      .send({ username: 'internal@example.com', password: 'internal123' });
    internalToken = internalLogin.body.token;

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
    if (database) {
      await closeDatabaseConnection(database);
    }
  });

  describe('GET /api/v1/inventory', () => {
    it('should list all products for internal user', async () => {
      const response = await request(app)
        .get('/api/v1/inventory')
        .set('Authorization', `Bearer ${internalToken}`)
        .expect(200);

      expect(response.body.items).toBeDefined();
      expect(response.body.items.length).toBeGreaterThan(0);
      expect(response.body.meta.totalCount).toBeGreaterThan(0);
    });

    it('should filter by name', async () => {
      const response = await request(app)
        .get('/api/v1/inventory?name=Amoxicilina')
        .set('Authorization', `Bearer ${internalToken}`)
        .expect(200);

      expect(response.body.items).toHaveLength(1);
      expect(response.body.items[0].name).toContain('Amoxicilina');
    });

    it('should filter by availableOnly=true', async () => {
      const response = await request(app)
        .get('/api/v1/inventory?availableOnly=true')
        .set('Authorization', `Bearer ${internalToken}`)
        .expect(200);

      const hasZeroStock = response.body.items.some(
        (item: { stock: number }) => item.stock === 0
      );
      expect(hasZeroStock).toBe(false);
    });

    it('should deny access for veterinary user', async () => {
      await request(app)
        .get('/api/v1/inventory')
        .set('Authorization', `Bearer ${veterinaryToken}`)
        .expect(403);
    });

    it('should deny access without authentication', async () => {
      await request(app).get('/api/v1/inventory').expect(401);
    });
  });

  describe('GET /api/v1/inventory/snapshot', () => {
    it('should return snapshot info for internal user', async () => {
      const response = await request(app)
        .get('/api/v1/inventory/snapshot')
        .set('Authorization', `Bearer ${internalToken}`)
        .expect(200);

      expect(response.body.loadedAt).toBeDefined();
      expect(response.body.productCount).toBeGreaterThan(0);
      expect(response.body.cacheStats).toBeDefined();
    });

    it('should deny access for veterinary user', async () => {
      await request(app)
        .get('/api/v1/inventory/snapshot')
        .set('Authorization', `Bearer ${veterinaryToken}`)
        .expect(403);
    });
  });

  describe('POST /api/v1/inventory/reload', () => {
    it('should reload inventory for internal user', async () => {
      const response = await request(app)
        .post('/api/v1/inventory/reload')
        .set('Authorization', `Bearer ${internalToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.message).toContain('reloaded');
      expect(response.body.snapshot).toBeDefined();
    });

    it('should deny access for veterinary user', async () => {
      await request(app)
        .post('/api/v1/inventory/reload')
        .set('Authorization', `Bearer ${veterinaryToken}`)
        .expect(403);
    });
  });

  describe('GET /api/v1/inventory/search/:name', () => {
    it('should find product for veterinary user', async () => {
      const response = await request(app)
        .get('/api/v1/inventory/search/Amoxicilina')
        .set('Authorization', `Bearer ${veterinaryToken}`)
        .expect(200);

      expect(response.body.found).toBe(true);
      expect(response.body.available).toBe(true);
      expect(response.body.product).toBeDefined();
      expect(response.body.message).toContain('prescrição veterinária');
    });

    it('should find product for internal user', async () => {
      const response = await request(app)
        .get('/api/v1/inventory/search/Apoquel')
        .set('Authorization', `Bearer ${internalToken}`)
        .expect(200);

      expect(response.body.found).toBe(true);
      expect(response.body.available).toBe(true);
    });

    it('should return unavailable status for zero stock', async () => {
      const response = await request(app)
        .get('/api/v1/inventory/search/Simparic')
        .set('Authorization', `Bearer ${veterinaryToken}`)
        .expect(200);

      expect(response.body.found).toBe(true);
      expect(response.body.available).toBe(false);
      expect(response.body.message).toContain('indisponível');
    });

    it('should return not found with alternatives', async () => {
      const response = await request(app)
        .get('/api/v1/inventory/search/ProductoInexistente')
        .set('Authorization', `Bearer ${veterinaryToken}`)
        .expect(200);

      expect(response.body.found).toBe(false);
      expect(response.body.message).toContain('não encontrado');
      expect(response.body.alternatives).toBeDefined();
    });

    it('should deny access without authentication', async () => {
      await request(app).get('/api/v1/inventory/search/Amoxicilina').expect(401);
    });

    it('should handle case-insensitive search', async () => {
      const response = await request(app)
        .get('/api/v1/inventory/search/AMOXICILINA')
        .set('Authorization', `Bearer ${veterinaryToken}`)
        .expect(200);

      expect(response.body.found).toBe(true);
    });

    it('should handle partial name search', async () => {
      const response = await request(app)
        .get('/api/v1/inventory/search/Dipirona')
        .set('Authorization', `Bearer ${veterinaryToken}`)
        .expect(200);

      expect(response.body.found).toBe(true);
      expect(response.body.product.name).toContain('Dipirona');
    });
  });
});
