import { InventoryGatewayImpl } from '../../src/modules/integrations/inventory/inventory-gateway';
import { InventoryLoader } from '../../src/modules/integrations/inventory/inventory-loader';
import { AvailabilityAuditRepository, RequestContext } from '../../src/modules/integrations/inventory/types';

describe('InventoryGateway', () => {
  let mockLoader: jest.Mocked<InventoryLoader>;
  let mockAuditRepository: jest.Mocked<AvailabilityAuditRepository>;
  let gateway: InventoryGatewayImpl;
  const testContext: RequestContext = { requestId: 'test-request-123' };

  beforeEach(() => {
    mockLoader = {
      findByName: jest.fn(),
      findSimilar: jest.fn(),
      getAllProducts: jest.fn(),
      getSnapshot: jest.fn(),
      getCacheStats: jest.fn(),
      reload: jest.fn(),
      initialize: jest.fn(),
      stop: jest.fn(),
    } as unknown as jest.Mocked<InventoryLoader>;

    mockAuditRepository = {
      insert: jest.fn().mockResolvedValue(undefined),
      findByProductId: jest.fn(),
      findRecent: jest.fn(),
      countByStatus: jest.fn(),
    };

    mockLoader.getSnapshot.mockReturnValue({
      products: [],
      loadedAt: '2024-01-01T00:00:00.000Z',
      productCount: 0,
    });
    mockLoader.getCacheStats.mockReturnValue({ hits: 0, misses: 0 });

    gateway = new InventoryGatewayImpl(mockLoader, mockAuditRepository);
  });

  describe('findByName', () => {
    it('should return product when found with stock available', async () => {
      mockLoader.findByName.mockReturnValue({
        productId: '1001',
        name: 'Amoxicilina 500mg',
        price: 25.9,
        stock: 150,
      });

      const result = await gateway.findByName(testContext, 'Amoxicilina');

      expect(result).not.toBeNull();
      expect(result?.productId).toBe('1001');
      expect(result?.stock).toBe(150);
      expect(mockAuditRepository.insert).toHaveBeenCalledWith(
        expect.objectContaining({
          productId: '1001',
          status: 'available',
        })
      );
    });

    it('should return product when found with zero stock', async () => {
      mockLoader.findByName.mockReturnValue({
        productId: '1003',
        name: 'Simparic 80mg',
        price: 95.5,
        stock: 0,
      });

      const result = await gateway.findByName(testContext, 'Simparic');

      expect(result).not.toBeNull();
      expect(result?.stock).toBe(0);
      expect(mockAuditRepository.insert).toHaveBeenCalledWith(
        expect.objectContaining({
          productId: '1003',
          status: 'unavailable',
        })
      );
    });

    it('should return null when product not found', async () => {
      mockLoader.findByName.mockReturnValue(null);

      const result = await gateway.findByName(testContext, 'Nonexistent');

      expect(result).toBeNull();
      expect(mockAuditRepository.insert).toHaveBeenCalledWith(
        expect.objectContaining({
          productId: 'NOT_FOUND',
          status: 'not_found',
        })
      );
    });

    it('should include lastUpdated from snapshot', async () => {
      const snapshotTime = '2024-06-15T10:30:00.000Z';
      mockLoader.getSnapshot.mockReturnValue({
        products: [],
        loadedAt: snapshotTime,
        productCount: 1,
      });
      mockLoader.findByName.mockReturnValue({
        productId: '1001',
        name: 'Test',
        price: 10,
        stock: 5,
      });

      const result = await gateway.findByName(testContext, 'Test');

      expect(result?.lastUpdated).toBe(snapshotTime);
    });

    it('should not fail when audit repository throws', async () => {
      mockAuditRepository.insert.mockRejectedValue(new Error('DB error'));
      mockLoader.findByName.mockReturnValue({
        productId: '1001',
        name: 'Test',
        price: 10,
        stock: 5,
      });

      const result = await gateway.findByName(testContext, 'Test');

      expect(result).not.toBeNull();
      expect(result?.productId).toBe('1001');
    });
  });

  describe('listSimilar', () => {
    it('should return all similar products', async () => {
      mockLoader.findSimilar.mockReturnValue([
        { productId: '1001', name: 'Amoxicilina 500mg', price: 25.9, stock: 150 },
        { productId: '1002', name: 'Amoxicilina 250mg', price: 20, stock: 80 },
      ]);

      const results = await gateway.listSimilar(testContext, 'Amoxicilina');

      expect(results).toHaveLength(2);
      expect(mockLoader.findSimilar).toHaveBeenCalledWith('Amoxicilina');
    });

    it('should return empty array when no similar products', async () => {
      mockLoader.findSimilar.mockReturnValue([]);

      const results = await gateway.listSimilar(testContext, 'Unknown');

      expect(results).toHaveLength(0);
    });
  });

  describe('listAll', () => {
    it('should return all products', async () => {
      mockLoader.getAllProducts.mockReturnValue([
        { productId: '1001', name: 'Product 1', price: 10, stock: 5 },
        { productId: '1002', name: 'Product 2', price: 20, stock: 10 },
        { productId: '1003', name: 'Product 3', price: 30, stock: 0 },
      ]);

      const results = await gateway.listAll(testContext);

      expect(results).toHaveLength(3);
    });
  });

  describe('getSnapshotInfo', () => {
    it('should return snapshot metadata', () => {
      mockLoader.getSnapshot.mockReturnValue({
        products: [],
        loadedAt: '2024-01-01T00:00:00.000Z',
        productCount: 7,
      });
      mockLoader.getCacheStats.mockReturnValue({ hits: 10, misses: 5 });

      const info = gateway.getSnapshotInfo();

      expect(info.loadedAt).toBe('2024-01-01T00:00:00.000Z');
      expect(info.productCount).toBe(7);
      expect(info.cacheStats).toEqual({ hits: 10, misses: 5 });
    });

    it('should handle when snapshot not loaded', () => {
      mockLoader.getSnapshot.mockReturnValue(null);
      mockLoader.getCacheStats.mockReturnValue({ hits: 0, misses: 0 });

      const info = gateway.getSnapshotInfo();

      expect(info.loadedAt).toBe('Not loaded');
      expect(info.productCount).toBe(0);
    });
  });

  describe('reload', () => {
    it('should delegate to loader', async () => {
      await gateway.reload();

      expect(mockLoader.reload).toHaveBeenCalled();
    });
  });

  describe('without audit repository', () => {
    beforeEach(() => {
      gateway = new InventoryGatewayImpl(mockLoader, null);
    });

    it('should work without recording audits', async () => {
      mockLoader.findByName.mockReturnValue({
        productId: '1001',
        name: 'Test',
        price: 10,
        stock: 5,
      });

      const result = await gateway.findByName(testContext, 'Test');

      expect(result).not.toBeNull();
      // No audit recorded since repository is null
    });
  });
});
