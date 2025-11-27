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

    console.log('Inventory findByName search', {
      searchName: name,
      normalizedName,
      productCount: this.productIndex.size,
    });

    // Check exact match in index first
    for (const product of this.productIndex.values()) {
      const normalizedProduct = this.normalizeName(product.name);
      if (normalizedProduct === normalizedName) {
        console.log('Inventory exact match found', {
          searchName: name,
          productName: product.name,
          productId: product.productId,
        });
        return product;
      }
    }

    // Check partial match - search term is contained in product name
    for (const product of this.productIndex.values()) {
      const normalizedProduct = this.normalizeName(product.name);
      if (normalizedProduct.includes(normalizedName)) {
        console.log('Inventory partial match found', {
          searchName: name,
          productName: product.name,
          productId: product.productId,
        });
        return product;
      }
    }

    // Check reverse partial match - product name is contained in search term
    for (const product of this.productIndex.values()) {
      const normalizedProduct = this.normalizeName(product.name);
      if (normalizedName.includes(normalizedProduct)) {
        console.log('Inventory reverse partial match found', {
          searchName: name,
          productName: product.name,
          productId: product.productId,
        });
        return product;
      }
    }

    // Fuzzy search - find best match by similarity
    const bestMatch = this.findBestFuzzyMatch(normalizedName);
    if (bestMatch) {
      console.log('Inventory fuzzy match found', {
        searchName: name,
        productName: bestMatch.name,
        productId: bestMatch.productId,
        similarity: this.calculateSimilarity(normalizedName, this.normalizeName(bestMatch.name)),
      });
      return bestMatch;
    }

    console.log('Inventory product not found', {
      searchName: name,
      normalizedName,
    });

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

  /**
   * Calculates similarity between two strings using a combination of:
   * - Word overlap (Jaccard similarity)
   * - Substring matching
   * - Character similarity
   */
  private calculateSimilarity(str1: string, str2: string): number {
    if (str1 === str2) return 1.0;
    if (!str1 || !str2) return 0.0;

    // Extract words from both strings
    const words1 = new Set(str1.split(/\s+/).filter((w) => w.length > 2));
    const words2 = new Set(str2.split(/\s+/).filter((w) => w.length > 2));

    // Calculate Jaccard similarity (word overlap)
    const intersection = new Set([...words1].filter((x) => words2.has(x)));
    const union = new Set([...words1, ...words2]);
    const jaccardSimilarity = union.size > 0 ? intersection.size / union.size : 0;

    // Calculate substring similarity (longest common substring)
    const longestCommonSubstring = this.longestCommonSubstring(str1, str2);
    const substringSimilarity = Math.max(str1.length, str2.length) > 0
      ? longestCommonSubstring.length / Math.max(str1.length, str2.length)
      : 0;

    // Calculate character-level similarity (Levenshtein-like)
    const charSimilarity = this.characterSimilarity(str1, str2);

    // Weighted combination: prioritize word overlap, then substring, then character
    return (jaccardSimilarity * 0.5) + (substringSimilarity * 0.3) + (charSimilarity * 0.2);
  }

  /**
   * Finds the longest common substring between two strings.
   */
  private longestCommonSubstring(str1: string, str2: string): string {
    let longest = '';
    for (let i = 0; i < str1.length; i++) {
      for (let j = i + 1; j <= str1.length; j++) {
        const substring = str1.substring(i, j);
        if (str2.includes(substring) && substring.length > longest.length) {
          longest = substring;
        }
      }
    }
    return longest;
  }

  /**
   * Calculates character-level similarity using a simplified approach.
   */
  private characterSimilarity(str1: string, str2: string): number {
    const longer = str1.length > str2.length ? str1 : str2;
    const shorter = str1.length > str2.length ? str2 : str1;

    if (longer.length === 0) return 1.0;

    // Count matching characters (in order)
    let matches = 0;
    let shorterIndex = 0;
    for (let i = 0; i < longer.length && shorterIndex < shorter.length; i++) {
      if (longer[i] === shorter[shorterIndex]) {
        matches++;
        shorterIndex++;
      }
    }

    return matches / longer.length;
  }

  /**
   * Finds the best matching product using fuzzy search.
   * Returns the product with highest similarity score above threshold (0.2).
   * Lower threshold to catch more matches.
   */
  private findBestFuzzyMatch(searchTerm: string): InventoryProduct | null {
    let bestMatch: InventoryProduct | null = null;
    let bestScore = 0;
    const threshold = 0.2; // Lower threshold to catch more matches

    // Extract main word from search term (usually the medication name)
    const searchWords = searchTerm.split(/\s+/).filter((w) => w.length > 3);
    const mainSearchWord = searchWords[0] || searchTerm;

    for (const product of this.productIndex.values()) {
      const normalizedProduct = this.normalizeName(product.name);

      // First check if main word appears in product name (quick check)
      if (normalizedProduct.includes(mainSearchWord) || mainSearchWord.includes(normalizedProduct.split(' ')[0])) {
        const similarity = this.calculateSimilarity(searchTerm, normalizedProduct);
        if (similarity > bestScore) {
          bestScore = similarity;
          bestMatch = product;
        }
      } else {
        // Still calculate similarity for fuzzy matching
        const similarity = this.calculateSimilarity(searchTerm, normalizedProduct);
        if (similarity > bestScore && similarity >= threshold) {
          bestScore = similarity;
          bestMatch = product;
        }
      }
    }

    return bestMatch;
  }
}

export const createInventoryLoader = (
  config: Partial<InventoryLoaderConfig> = {}
): InventoryLoader => {
  return new InventoryLoader(config);
};
