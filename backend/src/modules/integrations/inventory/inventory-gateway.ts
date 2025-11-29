import crypto from 'crypto';
import {
  InventoryGateway,
  InventoryMatch,
  RequestContext,
  InventorySnapshotInfo,
  InventoryLoaderConfig,
  AvailabilityAudit,
  AvailabilityAuditRepository,
  InventoryProduct,
  InventorySnapshot,
} from './types';
import { InventoryLoader } from './inventory-loader';

const generateAuditId = (): string => {
  return crypto.randomUUID();
};

export interface InventoryLoaderInterface {
  findByName(name: string): InventoryProduct | null;
  findSimilar(name: string): InventoryProduct[];
  getAllProducts(): InventoryProduct[];
  getSnapshot(): InventorySnapshot | null;
  getCacheStats(): { hits: number; misses: number };
  reload(): Promise<void>;
}

export class InventoryGatewayImpl implements InventoryGateway {
  private readonly loader: InventoryLoaderInterface;
  private readonly auditRepository: AvailabilityAuditRepository | null;

  constructor(
    loader: InventoryLoaderInterface,
    auditRepository: AvailabilityAuditRepository | null = null
  ) {
    this.loader = loader;
    this.auditRepository = auditRepository;
  }

  public async findByName(ctx: RequestContext, name: string): Promise<InventoryMatch | null> {
    console.log('Inventory findByName initiated', {
      requestId: ctx.requestId,
      searchName: name,
    });

    const product = this.loader.findByName(name);

    if (!product) {
      console.log('Inventory product not found', {
        requestId: ctx.requestId,
        searchName: name,
      });

      await this.recordAudit({
        id: generateAuditId(),
        productId: 'NOT_FOUND',
        productName: name,
        stock: 0,
        price: 0,
        status: 'not_found',
        createdAt: new Date().toISOString(),
      });

      return null;
    }

    const match = this.toInventoryMatch(product);
    const status = product.stock > 0 ? 'available' : 'unavailable';

    await this.recordAudit({
      id: generateAuditId(),
      productId: product.productId,
      productName: product.name,
      stock: product.stock,
      price: product.price,
      status,
      createdAt: new Date().toISOString(),
    });

    console.log('Inventory findByName completed', {
      requestId: ctx.requestId,
      productId: product.productId,
      stock: product.stock,
      status,
    });

    return match;
  }

  public async listSimilar(ctx: RequestContext, name: string): Promise<InventoryMatch[]> {
    console.log('Inventory listSimilar initiated', {
      requestId: ctx.requestId,
      searchName: name,
    });

    const products = this.loader.findSimilar(name);
    const matches = products.map((p) => this.toInventoryMatch(p));

    console.log('Inventory listSimilar completed', {
      requestId: ctx.requestId,
      resultsCount: matches.length,
    });

    return matches;
  }

  public async listAll(ctx: RequestContext): Promise<InventoryMatch[]> {
    console.log('Inventory listAll initiated', {
      requestId: ctx.requestId,
    });

    const products = this.loader.getAllProducts();
    const matches = products.map((p) => this.toInventoryMatch(p));

    console.log('Inventory listAll completed', {
      requestId: ctx.requestId,
      totalProducts: matches.length,
    });

    return matches;
  }

  public getSnapshotInfo(): InventorySnapshotInfo {
    const snapshot = this.loader.getSnapshot();
    const cacheStats = this.loader.getCacheStats();

    return {
      loadedAt: snapshot?.loadedAt ?? 'Not loaded',
      productCount: snapshot?.productCount ?? 0,
      cacheStats,
    };
  }

  public async reload(): Promise<void> {
    await this.loader.reload();
  }

  private toInventoryMatch(product: {
    productId: string;
    name: string;
    price: number;
    stock: number;
  }): InventoryMatch {
    const snapshot = this.loader.getSnapshot();
    return {
      productId: product.productId,
      name: product.name,
      price: product.price,
      stock: product.stock,
      lastUpdated: snapshot?.loadedAt ?? new Date().toISOString(),
    };
  }

  private async recordAudit(audit: AvailabilityAudit): Promise<void> {
    if (!this.auditRepository) {
      return;
    }

    try {
      await this.auditRepository.insert(audit);
    } catch (error) {
      console.error('Failed to record availability audit', {
        auditId: audit.id,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }
}

export const createInventoryGateway = (
  loaderConfig: Partial<InventoryLoaderConfig> = {},
  auditRepository: AvailabilityAuditRepository | null = null
): { gateway: InventoryGateway; loader: InventoryLoader } => {
  const loader = new InventoryLoader(loaderConfig);
  const gateway = new InventoryGatewayImpl(loader, auditRepository);
  return { gateway, loader };
};
