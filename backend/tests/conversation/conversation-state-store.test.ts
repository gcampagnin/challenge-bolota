import {
  ConversationStateStore,
  createConversationStateStore,
} from '../../src/modules/conversation/conversation-state-store';
import { ConversationState } from '../../src/modules/conversation/types';

describe('ConversationStateStore', () => {
  let store: ConversationStateStore;

  const createTestState = (overrides: Partial<ConversationState> = {}): ConversationState => ({
    messageId: 'test-message-123',
    userId: 'user-1',
    productName: 'Amoxicilina',
    scientificContent: 'Test scientific content',
    articles: [],
    createdAt: new Date(),
    expiresAt: new Date(Date.now() + 30 * 60 * 1000),
    ...overrides,
  });

  beforeEach(() => {
    store = createConversationStateStore(60 * 1000); // 1 minute TTL for tests
  });

  afterEach(() => {
    store.stop();
  });

  describe('set', () => {
    it('should store conversation state', () => {
      const state = createTestState();
      store.set(state);
      expect(store.size()).toBe(1);
    });

    it('should overwrite existing state with same messageId', () => {
      const state1 = createTestState({ productName: 'Product1' });
      const state2 = createTestState({ productName: 'Product2' });

      store.set(state1);
      store.set(state2);

      expect(store.size()).toBe(1);
      const retrieved = store.get('test-message-123');
      expect(retrieved?.productName).toBe('Product2');
    });
  });

  describe('get', () => {
    it('should retrieve stored state', () => {
      const state = createTestState();
      store.set(state);

      const retrieved = store.get('test-message-123');

      expect(retrieved).toBeDefined();
      expect(retrieved?.messageId).toBe(state.messageId);
      expect(retrieved?.productName).toBe(state.productName);
    });

    it('should return null for non-existent messageId', () => {
      const retrieved = store.get('non-existent');
      expect(retrieved).toBeNull();
    });

    it('should return null for expired state', async () => {
      // Create store with very short TTL
      const shortTtlStore = createConversationStateStore(10); // 10ms

      const state = createTestState();
      shortTtlStore.set(state);

      // Wait for expiration
      await new Promise((resolve) => setTimeout(resolve, 50));

      const retrieved = shortTtlStore.get('test-message-123');
      expect(retrieved).toBeNull();

      shortTtlStore.stop();
    });
  });

  describe('delete', () => {
    it('should delete existing state', () => {
      const state = createTestState();
      store.set(state);

      const deleted = store.delete('test-message-123');

      expect(deleted).toBe(true);
      expect(store.size()).toBe(0);
    });

    it('should return false when deleting non-existent state', () => {
      const deleted = store.delete('non-existent');
      expect(deleted).toBe(false);
    });
  });

  describe('clear', () => {
    it('should remove all states', () => {
      store.set(createTestState({ messageId: 'msg-1' }));
      store.set(createTestState({ messageId: 'msg-2' }));
      store.set(createTestState({ messageId: 'msg-3' }));

      expect(store.size()).toBe(3);

      store.clear();

      expect(store.size()).toBe(0);
    });
  });

  describe('size', () => {
    it('should return correct count', () => {
      expect(store.size()).toBe(0);

      store.set(createTestState({ messageId: 'msg-1' }));
      expect(store.size()).toBe(1);

      store.set(createTestState({ messageId: 'msg-2' }));
      expect(store.size()).toBe(2);

      store.delete('msg-1');
      expect(store.size()).toBe(1);
    });
  });
});
