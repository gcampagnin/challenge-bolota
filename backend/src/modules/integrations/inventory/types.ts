import { z } from 'zod';

// Product from CSV
export interface InventoryProduct {
  productId: string;
  name: string;
  price: number;
  stock: number;
}

// Match result returned from gateway
export interface InventoryMatch {
  productId: string;
  name: string;
  price: number;
  stock: number;
  lastUpdated: string;
}

// Request context for tracking
export interface RequestContext {
  requestId: string;
  userId?: string;
}

// CSV row schema
export const csvRowSchema = z.object({
  id: z.string().min(1, 'ID is required'),
  descricao: z.string().min(1, 'Description is required'),
  preco: z.string().transform((val) => parseFloat(val.replace(',', '.'))),
  estoque: z.string().transform((val) => parseInt(val, 10)),
});

export type CsvRow = z.infer<typeof csvRowSchema>;

// Inventory snapshot metadata
export interface InventorySnapshot {
  products: InventoryProduct[];
  loadedAt: string;
  productCount: number;
}

// Gateway interface
export interface InventoryGateway {
  findByName(ctx: RequestContext, name: string): Promise<InventoryMatch | null>;
  listSimilar(ctx: RequestContext, name: string): Promise<InventoryMatch[]>;
  listAll(ctx: RequestContext): Promise<InventoryMatch[]>;
  getSnapshotInfo(): InventorySnapshotInfo;
  reload(): Promise<void>;
}

// Snapshot info for API responses
export interface InventorySnapshotInfo {
  loadedAt: string;
  productCount: number;
  cacheStats: {
    hits: number;
    misses: number;
  };
}

// Loader configuration
export interface InventoryLoaderConfig {
  csvPath: string;
  reloadIntervalMs: number; // 6 hours by default
  cacheMaxSize: number;
  cacheTtlMs: number;
}

export const defaultInventoryLoaderConfig: InventoryLoaderConfig = {
  csvPath: './dados_produtos.csv',
  reloadIntervalMs: 6 * 60 * 60 * 1000, // 6 hours
  cacheMaxSize: 100,
  cacheTtlMs: 15 * 60 * 1000, // 15 minutes
};

// Audit types for logging
export interface AvailabilityAudit {
  id: string;
  productId: string;
  productName: string;
  stock: number | null;
  price: number | null;
  status: 'available' | 'unavailable' | 'not_found';
  createdAt: string;
}

export interface AvailabilityAuditRepository {
  insert(audit: AvailabilityAudit): Promise<void>;
  findByProductId(productId: string, limit?: number): Promise<AvailabilityAudit[]>;
  findRecent(limit?: number): Promise<AvailabilityAudit[]>;
  countByStatus(status: AvailabilityAudit['status'], since?: Date): Promise<number>;
}

// Error types
export interface InventoryError {
  code: 'LOAD_FAILED' | 'PARSE_ERROR' | 'NOT_FOUND' | 'UNAVAILABLE';
  message: string;
}

export const createInventoryError = (
  code: InventoryError['code'],
  message: string
): InventoryError => ({
  code,
  message,
});
