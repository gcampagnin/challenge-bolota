import { z } from 'zod';

export interface InventoryProduct {
  productId: string;
  name: string;
  price: number;
  stock: number;
}

export interface InventoryMatch {
  productId: string;
  name: string;
  price: number;
  stock: number;
  lastUpdated: string;
}

export interface RequestContext {
  requestId: string;
  userId?: string;
}

export const csvRowSchema = z.object({
  id: z.string().min(1, 'ID is required'),
  descricao: z.string().min(1, 'Description is required'),
  preco: z.string().transform((val) => parseFloat(val.replace(',', '.'))),
  estoque: z.string().transform((val) => parseInt(val, 10)),
});

export type CsvRow = z.infer<typeof csvRowSchema>;

export interface InventorySnapshot {
  products: InventoryProduct[];
  loadedAt: string;
  productCount: number;
}

export interface InventoryGateway {
  findByName(ctx: RequestContext, name: string): Promise<InventoryMatch | null>;
  listSimilar(ctx: RequestContext, name: string): Promise<InventoryMatch[]>;
  listAll(ctx: RequestContext): Promise<InventoryMatch[]>;
  getSnapshotInfo(): InventorySnapshotInfo;
  reload(): Promise<void>;
}

export interface InventorySnapshotInfo {
  loadedAt: string;
  productCount: number;
  cacheStats: {
    hits: number;
    misses: number;
  };
}

export interface InventoryLoaderConfig {
  csvPath: string;
  reloadIntervalMs: number;
  cacheMaxSize: number;
  cacheTtlMs: number;
}

export const defaultInventoryLoaderConfig: InventoryLoaderConfig = {
  csvPath: './dados_produtos.csv',
  reloadIntervalMs: 6 * 60 * 60 * 1000,
  cacheMaxSize: 100,
  cacheTtlMs: 15 * 60 * 1000,
};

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
