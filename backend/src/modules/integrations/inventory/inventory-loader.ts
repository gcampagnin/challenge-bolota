import fs from 'fs';
import path from 'path';
import { parse } from 'csv-parse/sync';
import { LRUCache } from 'lru-cache';
import {
  InventoryProduct,
  InventorySnapshot,
  InventoryLoaderConfig,
  defaultInventoryLoaderConfig,
  csvRowSchema,
  createInventoryError,
} from './types';

export class InventoryLoader {
  private snapshot: InventorySnapshot | null = null;
  private productIndex: Map<string, InventoryProduct> = new Map();
  private searchCache: LRUCache<string, InventoryProduct[]>;
  private reloadTimer: NodeJS.Timeout | null = null;
  private readonly config: InventoryLoaderConfig;
  private cacheHits = 0;
  private cacheMisses = 0;

  constructor(config: Partial<InventoryLoaderConfig> = {}) {
    this.config = { ...defaultInventoryLoaderConfig, ...config };
    this.searchCache = new LRUCache<string, InventoryProduct[]>({
      max: this.config.cacheMaxSize,
      ttl: this.config.cacheTtlMs,
    });
  }

  public async initialize(): Promise<void> {
    await this.loadCsv();
    this.scheduleReload();
  }

  public async reload(): Promise<void> {
    console.log('Inventory reload initiated');
    await this.loadCsv();
    this.searchCache.clear();
    this.cacheHits = 0;
    this.cacheMisses = 0;
    console.log('Inventory reload completed', {
      productCount: this.snapshot?.productCount,
      loadedAt: this.snapshot?.loadedAt,
    });
  }

  public getSnapshot(): InventorySnapshot | null {
    return this.snapshot;
  }

  public getAllProducts(): InventoryProduct[] {
    return this.snapshot?.products ?? [];
  }

  public findByName(name: string): InventoryProduct | null {
    const normalizedName = this.normalizeName(name);

    // Check exact match in index first
    for (const product of this.productIndex.values()) {
      if (this.normalizeName(product.name) === normalizedName) {
        return product;
      }
    }

    // Check partial match
    for (const product of this.productIndex.values()) {
      if (this.normalizeName(product.name).includes(normalizedName)) {
        return product;
      }
    }

    return null;
  }

  public findSimilar(name: string): InventoryProduct[] {
    const cacheKey = `similar:${name.toLowerCase()}`;
    const cached = this.searchCache.get(cacheKey);

    if (cached) {
      this.cacheHits++;
      return cached;
    }

    this.cacheMisses++;
    const normalizedQuery = this.normalizeName(name);
    const results: InventoryProduct[] = [];

    for (const product of this.productIndex.values()) {
      const normalizedProduct = this.normalizeName(product.name);
      if (normalizedProduct.includes(normalizedQuery) ||
          normalizedQuery.includes(normalizedProduct) ||
          this.fuzzyMatch(normalizedQuery, normalizedProduct)) {
        results.push(product);
      }
    }

    // Sort by relevance (exact matches first, then by stock)
    results.sort((a, b) => {
      const aExact = this.normalizeName(a.name) === normalizedQuery;
      const bExact = this.normalizeName(b.name) === normalizedQuery;
      if (aExact && !bExact) return -1;
      if (!aExact && bExact) return 1;
      return b.stock - a.stock;
    });

    this.searchCache.set(cacheKey, results);
    return results;
  }

  public getCacheStats(): { hits: number; misses: number } {
    return { hits: this.cacheHits, misses: this.cacheMisses };
  }

  public stop(): void {
    if (this.reloadTimer) {
      clearInterval(this.reloadTimer);
      this.reloadTimer = null;
    }
  }

  private async loadCsv(): Promise<void> {
    const absolutePath = path.resolve(process.cwd(), this.config.csvPath);

    console.log('Loading inventory CSV', { path: absolutePath });

    if (!fs.existsSync(absolutePath)) {
      const error = createInventoryError('LOAD_FAILED', `CSV file not found: ${absolutePath}`);
      console.error('Inventory load failed', { error: error.message });
      throw new Error(error.message);
    }

    const csvContent = fs.readFileSync(absolutePath, 'utf-8');
    const records = parse(csvContent, {
      columns: true,
      skip_empty_lines: true,
      trim: true,
    });

    const products: InventoryProduct[] = [];
    this.productIndex.clear();

    for (const record of records) {
      const parsed = csvRowSchema.safeParse(record);

      if (!parsed.success) {
        console.warn('Failed to parse CSV row', {
          record,
          errors: parsed.error.flatten(),
        });
        continue;
      }

      const product: InventoryProduct = {
        productId: parsed.data.id,
        name: parsed.data.descricao,
        price: parsed.data.preco,
        stock: parsed.data.estoque,
      };

      products.push(product);
      this.productIndex.set(product.productId, product);
    }

    this.snapshot = {
      products,
      loadedAt: new Date().toISOString(),
      productCount: products.length,
    };

    console.log('Inventory CSV loaded successfully', {
      productCount: products.length,
      loadedAt: this.snapshot.loadedAt,
    });
  }

  private scheduleReload(): void {
    if (this.reloadTimer) {
      clearInterval(this.reloadTimer);
    }

    this.reloadTimer = setInterval(() => {
      this.reload().catch((error) => {
        console.error('Scheduled inventory reload failed', {
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      });
    }, this.config.reloadIntervalMs);

    console.log('Inventory reload scheduled', {
      intervalMs: this.config.reloadIntervalMs,
    });
  }

  private normalizeName(name: string): string {
    return name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '') // Remove diacritics
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private fuzzyMatch(query: string, target: string): boolean {
    // Simple fuzzy match: check if all query words appear in target
    const queryWords = query.split(' ').filter((w) => w.length > 2);
    return queryWords.every((word) => target.includes(word));
  }
}

export const createInventoryLoader = (
  config: Partial<InventoryLoaderConfig> = {}
): InventoryLoader => {
  return new InventoryLoader(config);
};
