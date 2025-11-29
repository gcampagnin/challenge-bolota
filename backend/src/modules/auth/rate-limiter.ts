import { LRUCache } from 'lru-cache';
import { rateLimitBlocksTotal, structuredLogger } from '../../infra/monitoring';

export interface RateLimiterConfig {
  maxAttempts: number;
  windowMs: number;
  blockDurationMs: number;
}

interface RateLimitEntry {
  attempts: number;
  firstAttemptAt: number;
  blockedUntil: number | null;
}

const DEFAULT_CONFIG: RateLimiterConfig = {
  maxAttempts: 5,
  windowMs: 15 * 60 * 1000,
  blockDurationMs: 15 * 60 * 1000,
};

export class AuthRateLimiter {
  private readonly cache: LRUCache<string, RateLimitEntry>;
  private readonly config: RateLimiterConfig;

  constructor(config: Partial<RateLimiterConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };

    const maxTtl = this.config.windowMs + this.config.blockDurationMs;
    this.cache = new LRUCache<string, RateLimitEntry>({
      max: 10000,
      ttl: maxTtl,
    });
  }

  isBlocked(identifier: string): boolean {
    const entry = this.cache.get(identifier);
    if (!entry) {
      return false;
    }

    if (entry.blockedUntil && Date.now() < entry.blockedUntil) {
      return true;
    }

    if (entry.blockedUntil && Date.now() >= entry.blockedUntil) {
      this.cache.delete(identifier);
      return false;
    }

    return false;
  }

  recordFailedAttempt(identifier: string): number {
    const now = Date.now();
    let entry = this.cache.get(identifier);

    if (!entry) {
      entry = {
        attempts: 1,
        firstAttemptAt: now,
        blockedUntil: null,
      };
      this.cache.set(identifier, entry);
      return 1;
    }

    if (now - entry.firstAttemptAt > this.config.windowMs) {
      entry = {
        attempts: 1,
        firstAttemptAt: now,
        blockedUntil: null,
      };
      this.cache.set(identifier, entry);
      return 1;
    }

    entry.attempts += 1;

    if (entry.attempts >= this.config.maxAttempts) {
      entry.blockedUntil = now + this.config.blockDurationMs;

      rateLimitBlocksTotal.labels('auth_login').inc();

      structuredLogger.warn('Rate limit exceeded, blocking identifier', {
        eventType: 'rate_limit_block',
        attempts: entry.attempts,
        windowMs: this.config.windowMs,
        blockDurationMs: this.config.blockDurationMs,
      });
    }

    this.cache.set(identifier, entry);
    return entry.attempts;
  }

  recordSuccess(identifier: string): void {
    this.cache.delete(identifier);
  }

  getRemainingBlockTime(identifier: string): number {
    const entry = this.cache.get(identifier);
    if (!entry || !entry.blockedUntil) {
      return 0;
    }

    const remaining = entry.blockedUntil - Date.now();
    return Math.max(0, remaining);
  }

  getAttemptCount(identifier: string): number {
    const entry = this.cache.get(identifier);
    return entry?.attempts || 0;
  }

  clearLimit(identifier: string): void {
    this.cache.delete(identifier);
  }

  clearAll(): void {
    this.cache.clear();
  }
}

export const authRateLimiter = new AuthRateLimiter();
