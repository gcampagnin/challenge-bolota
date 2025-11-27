import { LRUCache } from 'lru-cache';
import { rateLimitBlocksTotal, structuredLogger } from '../../infra/monitoring';

/**
 * Configuration for the rate limiter.
 */
export interface RateLimiterConfig {
  /** Maximum number of failed attempts before blocking */
  maxAttempts: number;
  /** Time window in milliseconds for tracking attempts */
  windowMs: number;
  /** Time in milliseconds to block after exceeding max attempts */
  blockDurationMs: number;
}

/**
 * Entry tracking failed attempts for an identifier.
 */
interface RateLimitEntry {
  attempts: number;
  firstAttemptAt: number;
  blockedUntil: number | null;
}

/**
 * Default configuration: block after 5 failures within 15 minutes.
 */
const DEFAULT_CONFIG: RateLimiterConfig = {
  maxAttempts: 5,
  windowMs: 15 * 60 * 1000, // 15 minutes
  blockDurationMs: 15 * 60 * 1000, // 15 minutes block
};

/**
 * Rate limiter for authentication endpoints to prevent brute-force attacks.
 * Tracks failed login attempts by identifier (IP or username) and blocks
 * after exceeding the maximum allowed attempts within the time window.
 */
export class AuthRateLimiter {
  private readonly cache: LRUCache<string, RateLimitEntry>;
  private readonly config: RateLimiterConfig;

  constructor(config: Partial<RateLimiterConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };

    // Cache with TTL equal to window + block duration
    const maxTtl = this.config.windowMs + this.config.blockDurationMs;
    this.cache = new LRUCache<string, RateLimitEntry>({
      max: 10000, // Maximum entries to prevent memory issues
      ttl: maxTtl,
    });
  }

  /**
   * Checks if an identifier is currently blocked.
   * @param identifier - The identifier to check (e.g., IP address or username)
   * @returns True if the identifier is blocked, false otherwise
   */
  isBlocked(identifier: string): boolean {
    const entry = this.cache.get(identifier);
    if (!entry) {
      return false;
    }

    // Check if currently blocked
    if (entry.blockedUntil && Date.now() < entry.blockedUntil) {
      return true;
    }

    // If block has expired, reset the entry
    if (entry.blockedUntil && Date.now() >= entry.blockedUntil) {
      this.cache.delete(identifier);
      return false;
    }

    return false;
  }

  /**
   * Records a failed authentication attempt for an identifier.
   * @param identifier - The identifier to record (e.g., IP address or username)
   * @returns The current number of attempts
   */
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

    // Check if the time window has expired
    if (now - entry.firstAttemptAt > this.config.windowMs) {
      // Reset the counter
      entry = {
        attempts: 1,
        firstAttemptAt: now,
        blockedUntil: null,
      };
      this.cache.set(identifier, entry);
      return 1;
    }

    // Increment attempts
    entry.attempts += 1;

    // Check if should be blocked
    if (entry.attempts >= this.config.maxAttempts) {
      entry.blockedUntil = now + this.config.blockDurationMs;

      // Increment metrics counter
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

  /**
   * Records a successful authentication, resetting the counter for the identifier.
   * @param identifier - The identifier to reset
   */
  recordSuccess(identifier: string): void {
    this.cache.delete(identifier);
  }

  /**
   * Gets the remaining time until an identifier is unblocked.
   * @param identifier - The identifier to check
   * @returns Remaining time in milliseconds, or 0 if not blocked
   */
  getRemainingBlockTime(identifier: string): number {
    const entry = this.cache.get(identifier);
    if (!entry || !entry.blockedUntil) {
      return 0;
    }

    const remaining = entry.blockedUntil - Date.now();
    return Math.max(0, remaining);
  }

  /**
   * Gets the current number of failed attempts for an identifier.
   * @param identifier - The identifier to check
   * @returns Current number of attempts, or 0 if none
   */
  getAttemptCount(identifier: string): number {
    const entry = this.cache.get(identifier);
    return entry?.attempts || 0;
  }

  /**
   * Manually clears the rate limit for an identifier.
   * @param identifier - The identifier to clear
   */
  clearLimit(identifier: string): void {
    this.cache.delete(identifier);
  }

  /**
   * Clears all rate limit entries.
   */
  clearAll(): void {
    this.cache.clear();
  }
}

// Singleton instance for application-wide rate limiting
export const authRateLimiter = new AuthRateLimiter();
