import { ConversationState } from './types';

const DEFAULT_TTL_MS = 30 * 60 * 1000;

export class ConversationStateStore {
  private readonly store = new Map<string, ConversationState>();
  private readonly ttlMs: number;
  private cleanupInterval: ReturnType<typeof setInterval> | null = null;

  constructor(ttlMs: number = DEFAULT_TTL_MS) {
    this.ttlMs = ttlMs;
    this.startCleanup();
  }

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

  public get(messageId: string): ConversationState | null {
    const state = this.store.get(messageId);
    if (!state) {
      return null;
    }

    if (new Date() > state.expiresAt) {
      this.store.delete(messageId);
      console.log('Conversation state expired', { messageId });
      return null;
    }

    return state;
  }

  public delete(messageId: string): boolean {
    const deleted = this.store.delete(messageId);
    if (deleted) {
      console.log('Conversation state deleted', { messageId });
    }
    return deleted;
  }

  public size(): number {
    return this.store.size;
  }

  public clear(): void {
    this.store.clear();
  }

  public stop(): void {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }
  }

  private startCleanup(): void {
    this.cleanupInterval = setInterval(() => {
      this.cleanupExpired();
    }, 5 * 60 * 1000);
  }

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
