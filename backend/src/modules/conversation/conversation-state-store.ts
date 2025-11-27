import { ConversationState } from './types';

const DEFAULT_TTL_MS = 30 * 60 * 1000; // 30 minutes

/**
 * In-memory store for ephemeral conversation state.
 * Used to track context between scientific response and availability check.
 */
export class ConversationStateStore {
  private readonly store = new Map<string, ConversationState>();
  private readonly ttlMs: number;
  private cleanupInterval: ReturnType<typeof setInterval> | null = null;

  constructor(ttlMs: number = DEFAULT_TTL_MS) {
    this.ttlMs = ttlMs;
    this.startCleanup();
  }

  /**
   * Stores conversation state for later availability check.
   */
  public set(state: ConversationState): void {
    const stateWithExpiry: ConversationState = {
      ...state,
      expiresAt: new Date(Date.now() + this.ttlMs),
    };
    this.store.set(state.messageId, stateWithExpiry);

    console.log('Conversation state stored', {
      messageId: state.messageId,
      productName: state.productName,
      expiresAt: stateWithExpiry.expiresAt.toISOString(),
    });
  }

  /**
   * Retrieves conversation state by message ID.
   */
  public get(messageId: string): ConversationState | null {
    const state = this.store.get(messageId);
    if (!state) {
      return null;
    }

    // Check if expired
    if (new Date() > state.expiresAt) {
      this.store.delete(messageId);
      console.log('Conversation state expired', { messageId });
      return null;
    }

    return state;
  }

  /**
   * Removes conversation state after it has been used.
   */
  public delete(messageId: string): boolean {
    const deleted = this.store.delete(messageId);
    if (deleted) {
      console.log('Conversation state deleted', { messageId });
    }
    return deleted;
  }

  /**
   * Gets the current number of stored states.
   */
  public size(): number {
    return this.store.size;
  }

  /**
   * Clears all stored states.
   */
  public clear(): void {
    this.store.clear();
  }

  /**
   * Stops the cleanup interval.
   */
  public stop(): void {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }
  }

  /**
   * Starts periodic cleanup of expired entries.
   */
  private startCleanup(): void {
    // Run cleanup every 5 minutes
    this.cleanupInterval = setInterval(() => {
      this.cleanupExpired();
    }, 5 * 60 * 1000);
  }

  /**
   * Removes all expired entries from the store.
   */
  private cleanupExpired(): void {
    const now = new Date();
    let cleanedCount = 0;

    for (const [messageId, state] of this.store.entries()) {
      if (now > state.expiresAt) {
        this.store.delete(messageId);
        cleanedCount++;
      }
    }

    if (cleanedCount > 0) {
      console.log('Conversation state cleanup completed', {
        cleanedCount,
        remainingCount: this.store.size,
      });
    }
  }
}

export const createConversationStateStore = (ttlMs?: number): ConversationStateStore => {
  return new ConversationStateStore(ttlMs);
};
