import fs from 'fs';
import path from 'path';
import { InventoryLoader } from '../../src/modules/integrations/inventory/inventory-loader';

describe('InventoryLoader', () => {
  const testCsvPath = path.join(__dirname, 'test-products.csv');
  let loader: InventoryLoader;

  const createTestCsv = (content: string) => {
    fs.writeFileSync(testCsvPath, content, 'utf-8');
  };

  const cleanupTestCsv = () => {
    if (fs.existsSync(testCsvPath)) {
      fs.unlinkSync(testCsvPath);
    }
  };

  afterEach(() => {
    if (loader) {
      loader.stop();
    }
    cleanupTestCsv();
  });

  describe('CSV loading', () => {
    it('should load products from CSV file', async () => {
      createTestCsv(`id,descricao,preco,estoque
1001,Amoxicilina 500mg,25.90,150
1002,Apoquel 5.4mg,112.00,30`);

      loader = new InventoryLoader({
        csvPath: testCsvPath,
        reloadIntervalMs: 999999999,
      });
      await loader.initialize();

      const products = loader.getAllProducts();
      expect(products).toHaveLength(2);
      expect(products[0]).toEqual({
        productId: '1001',
        name: 'Amoxicilina 500mg',
        price: 25.9,
        stock: 150,
      });
    });

    it('should handle CSV with commas in prices (Brazilian format)', async () => {
      createTestCsv(`id,descricao,preco,estoque
1001,Test Product,"25,90",100`);

      loader = new InventoryLoader({
        csvPath: testCsvPath,
        reloadIntervalMs: 999999999,
      });
      await loader.initialize();

      const products = loader.getAllProducts();
      expect(products[0].price).toBe(25.9);
    });

    it('should throw error when CSV file not found', async () => {
      loader = new InventoryLoader({
        csvPath: '/nonexistent/path.csv',
        reloadIntervalMs: 999999999,
      });

      await expect(loader.initialize()).rejects.toThrow('CSV file not found');
    });

    it('should skip malformed rows and log warning', async () => {
      createTestCsv(`id,descricao,preco,estoque
1001,Valid Product,25.90,150
,Missing ID,10.00,50
1003,Another Valid,30.00,25`);

      loader = new InventoryLoader({
        csvPath: testCsvPath,
        reloadIntervalMs: 999999999,
      });
      await loader.initialize();

      const products = loader.getAllProducts();
      expect(products).toHaveLength(2);
    });

    it('should track snapshot timestamp', async () => {
      createTestCsv(`id,descricao,preco,estoque
1001,Product,10.00,5`);

      loader = new InventoryLoader({
        csvPath: testCsvPath,
        reloadIntervalMs: 999999999,
      });
      await loader.initialize();

      const snapshot = loader.getSnapshot();
      expect(snapshot).not.toBeNull();
      expect(snapshot?.loadedAt).toBeDefined();
      expect(new Date(snapshot!.loadedAt).getTime()).toBeLessThanOrEqual(Date.now());
    });
  });

  describe('findByName', () => {
    beforeEach(async () => {
      createTestCsv(`id,descricao,preco,estoque
1001,Amoxicilina 500mg (Antibiotico),25.90,150
1002,Apoquel 5.4mg (Dermatologico),112.00,30
1003,Simparic 80mg,95.50,0`);

      loader = new InventoryLoader({
        csvPath: testCsvPath,
        reloadIntervalMs: 999999999,
      });
      await loader.initialize();
    });

    it('should find product by exact name', () => {
      const product = loader.findByName('Amoxicilina 500mg (Antibiotico)');
      expect(product).not.toBeNull();
      expect(product?.productId).toBe('1001');
    });

    it('should find product by partial name', () => {
      const product = loader.findByName('Amoxicilina');
      expect(product).not.toBeNull();
      expect(product?.productId).toBe('1001');
    });

    it('should be case insensitive', () => {
      const product = loader.findByName('AMOXICILINA');
      expect(product).not.toBeNull();
      expect(product?.productId).toBe('1001');
    });

    it('should ignore diacritics', () => {
      const product = loader.findByName('Antibiótico');
      expect(product).not.toBeNull();
    });

    it('should return null when product not found', () => {
      const product = loader.findByName('Nonexistent Product');
      expect(product).toBeNull();
    });
  });

  describe('findSimilar', () => {
    beforeEach(async () => {
      createTestCsv(`id,descricao,preco,estoque
1001,Amoxicilina 500mg Canino,25.90,150
1002,Amoxicilina 250mg Felino,20.00,80
1003,Apoquel 5.4mg,112.00,30
1004,Amoxicilina Injetavel,40.00,0`);

      loader = new InventoryLoader({
        csvPath: testCsvPath,
        reloadIntervalMs: 999999999,
      });
      await loader.initialize();
    });

    it('should find all similar products', () => {
      const products = loader.findSimilar('Amoxicilina');
      expect(products).toHaveLength(3);
    });

    it('should sort results by stock (products in stock first)', () => {
      const products = loader.findSimilar('Amoxicilina');
      const stockValues = products.map((p) => p.stock);

      // Check that products with stock > 0 come before products with stock = 0
      const firstZeroStockIndex = stockValues.findIndex((s) => s === 0);
      if (firstZeroStockIndex !== -1) {
        const nonZeroAfter = stockValues.slice(firstZeroStockIndex + 1).some((s) => s > 0);
        expect(nonZeroAfter).toBe(false);
      }
    });

    it('should return empty array when no similar products found', () => {
      const products = loader.findSimilar('Nonexistent');
      expect(products).toHaveLength(0);
    });
  });

  describe('LRU Cache', () => {
    beforeEach(async () => {
      createTestCsv(`id,descricao,preco,estoque
1001,Amoxicilina,25.90,150
1002,Apoquel,112.00,30`);

      loader = new InventoryLoader({
        csvPath: testCsvPath,
        reloadIntervalMs: 999999999,
        cacheMaxSize: 10,
        cacheTtlMs: 60000,
      });
      await loader.initialize();
    });

    it('should cache search results', () => {
      loader.findSimilar('Amoxicilina');
      const stats1 = loader.getCacheStats();
      expect(stats1.misses).toBe(1);
      expect(stats1.hits).toBe(0);

      loader.findSimilar('Amoxicilina');
      const stats2 = loader.getCacheStats();
      expect(stats2.hits).toBe(1);
      expect(stats2.misses).toBe(1);
    });

    it('should clear cache on reload', async () => {
      loader.findSimilar('Amoxicilina');
      const statsBefore = loader.getCacheStats();
      expect(statsBefore.misses).toBe(1);

      await loader.reload();

      loader.findSimilar('Amoxicilina');
      const statsAfter = loader.getCacheStats();
      expect(statsAfter.misses).toBe(1); // Reset to 1 after reload
      expect(statsAfter.hits).toBe(0);
    });
  });

  describe('reload', () => {
    it('should reload data from CSV', async () => {
      createTestCsv(`id,descricao,preco,estoque
1001,Original Product,10.00,5`);

      loader = new InventoryLoader({
        csvPath: testCsvPath,
        reloadIntervalMs: 999999999,
      });
      await loader.initialize();

      let products = loader.getAllProducts();
      expect(products[0].name).toBe('Original Product');

      // Modify CSV
      createTestCsv(`id,descricao,preco,estoque
1001,Updated Product,15.00,10`);

      await loader.reload();

      products = loader.getAllProducts();
      expect(products[0].name).toBe('Updated Product');
      expect(products[0].price).toBe(15);
      expect(products[0].stock).toBe(10);
    });

    it('should update snapshot timestamp on reload', async () => {
      createTestCsv(`id,descricao,preco,estoque
1001,Product,10.00,5`);

      loader = new InventoryLoader({
        csvPath: testCsvPath,
        reloadIntervalMs: 999999999,
      });
      await loader.initialize();

      const snapshot1 = loader.getSnapshot();
      const originalTime = snapshot1!.loadedAt;

      // Wait a bit to ensure timestamp changes
      await new Promise((resolve) => setTimeout(resolve, 10));

      await loader.reload();

      const snapshot2 = loader.getSnapshot();
      expect(new Date(snapshot2!.loadedAt).getTime()).toBeGreaterThan(
        new Date(originalTime).getTime()
      );
    });
  });
});
