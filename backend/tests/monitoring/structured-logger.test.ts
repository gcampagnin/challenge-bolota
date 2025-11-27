import {
  structuredLogger,
  anonymize,
} from '../../src/infra/monitoring/structured-logger';

describe('Structured Logger', () => {
  let consoleSpy: {
    log: jest.SpyInstance;
    warn: jest.SpyInstance;
    error: jest.SpyInstance;
    debug: jest.SpyInstance;
  };

  beforeEach(() => {
    consoleSpy = {
      log: jest.spyOn(console, 'log').mockImplementation(),
      warn: jest.spyOn(console, 'warn').mockImplementation(),
      error: jest.spyOn(console, 'error').mockImplementation(),
      debug: jest.spyOn(console, 'debug').mockImplementation(),
    };
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('anonymize', () => {
    it('should return consistent hash for same input', () => {
      const hash1 = anonymize('test-user-id');
      const hash2 = anonymize('test-user-id');

      expect(hash1).toBe(hash2);
    });

    it('should return different hashes for different inputs', () => {
      const hash1 = anonymize('user-1');
      const hash2 = anonymize('user-2');

      expect(hash1).not.toBe(hash2);
    });

    it('should return hash with anon_ prefix', () => {
      const hash = anonymize('test-value');

      expect(hash).toMatch(/^anon_[a-f0-9]{16}$/);
    });

    it('should produce 16 character hash suffix', () => {
      const hash = anonymize('any-value');
      const suffix = hash.replace('anon_', '');

      expect(suffix).toHaveLength(16);
    });
  });

  describe('structuredLogger', () => {
    describe('info', () => {
      it('should log JSON with timestamp, level, and message', () => {
        structuredLogger.info('Test message');

        expect(consoleSpy.log).toHaveBeenCalledTimes(1);
        const logOutput = JSON.parse(consoleSpy.log.mock.calls[0][0] as string);

        expect(logOutput.timestamp).toBeDefined();
        expect(logOutput.level).toBe('info');
        expect(logOutput.message).toBe('Test message');
      });

      it('should include context fields in log output', () => {
        structuredLogger.info('Test message', {
          conversationId: 'conv-123',
          eventType: 'test_event',
          durationMs: 100,
        });

        const logOutput = JSON.parse(consoleSpy.log.mock.calls[0][0] as string);

        expect(logOutput.conversationId).toBe('conv-123');
        expect(logOutput.eventType).toBe('test_event');
        expect(logOutput.durationMs).toBe(100);
      });
    });

    describe('warn', () => {
      it('should log with warn level', () => {
        structuredLogger.warn('Warning message');

        expect(consoleSpy.warn).toHaveBeenCalledTimes(1);
        const logOutput = JSON.parse(consoleSpy.warn.mock.calls[0][0] as string);

        expect(logOutput.level).toBe('warn');
        expect(logOutput.message).toBe('Warning message');
      });
    });

    describe('error', () => {
      it('should log with error level', () => {
        structuredLogger.error('Error message');

        expect(consoleSpy.error).toHaveBeenCalledTimes(1);
        const logOutput = JSON.parse(consoleSpy.error.mock.calls[0][0] as string);

        expect(logOutput.level).toBe('error');
        expect(logOutput.message).toBe('Error message');
      });
    });

    describe('debug', () => {
      it('should log with debug level', () => {
        structuredLogger.debug('Debug message');

        expect(consoleSpy.debug).toHaveBeenCalledTimes(1);
        const logOutput = JSON.parse(consoleSpy.debug.mock.calls[0][0] as string);

        expect(logOutput.level).toBe('debug');
        expect(logOutput.message).toBe('Debug message');
      });
    });

    describe('anonymization', () => {
      it('should anonymize userId field', () => {
        structuredLogger.info('Test', { userId: 'user-123' });

        const logOutput = JSON.parse(consoleSpy.log.mock.calls[0][0] as string);

        expect(logOutput.userId).toMatch(/^anon_[a-f0-9]{16}$/);
        expect(logOutput.userId).not.toBe('user-123');
      });

      it('should anonymize username field', () => {
        structuredLogger.info('Test', { username: 'john.doe' });

        const logOutput = JSON.parse(consoleSpy.log.mock.calls[0][0] as string);

        expect(logOutput.username).toMatch(/^anon_[a-f0-9]{16}$/);
      });

      it('should anonymize email field', () => {
        structuredLogger.info('Test', { email: 'test@example.com' });

        const logOutput = JSON.parse(consoleSpy.log.mock.calls[0][0] as string);

        expect(logOutput.email).toMatch(/^anon_[a-f0-9]{16}$/);
      });

      it('should anonymize ip and ipAddress fields', () => {
        structuredLogger.info('Test', {
          ip: '192.168.1.1',
          ipAddress: '10.0.0.1',
        });

        const logOutput = JSON.parse(consoleSpy.log.mock.calls[0][0] as string);

        expect(logOutput.ip).toMatch(/^anon_[a-f0-9]{16}$/);
        expect(logOutput.ipAddress).toMatch(/^anon_[a-f0-9]{16}$/);
      });

      it('should anonymize nested sensitive fields', () => {
        structuredLogger.info('Test', {
          user: {
            userId: 'nested-user',
            name: 'John',
          },
        });

        const logOutput = JSON.parse(consoleSpy.log.mock.calls[0][0] as string);

        expect(logOutput.user.userId).toMatch(/^anon_[a-f0-9]{16}$/);
        expect(logOutput.user.name).toBe('John'); // Non-sensitive field unchanged
      });

      it('should not anonymize non-sensitive fields', () => {
        structuredLogger.info('Test', {
          eventType: 'login_success',
          durationMs: 150,
          conversationId: 'conv-123',
        });

        const logOutput = JSON.parse(consoleSpy.log.mock.calls[0][0] as string);

        expect(logOutput.eventType).toBe('login_success');
        expect(logOutput.durationMs).toBe(150);
        expect(logOutput.conversationId).toBe('conv-123');
      });

      it('should handle arrays with objects containing sensitive data', () => {
        structuredLogger.info('Test', {
          users: [
            { userId: 'user-1', role: 'admin' },
            { userId: 'user-2', role: 'user' },
          ],
        });

        const logOutput = JSON.parse(consoleSpy.log.mock.calls[0][0] as string);

        expect(logOutput.users[0].userId).toMatch(/^anon_[a-f0-9]{16}$/);
        expect(logOutput.users[0].role).toBe('admin');
        expect(logOutput.users[1].userId).toMatch(/^anon_[a-f0-9]{16}$/);
        expect(logOutput.users[1].role).toBe('user');
      });
    });

    describe('child logger', () => {
      it('should include base context in all logs', () => {
        const childLogger = structuredLogger.child({
          conversationId: 'conv-base',
          eventType: 'base_event',
        });

        childLogger.info('Child message');

        const logOutput = JSON.parse(consoleSpy.log.mock.calls[0][0] as string);

        expect(logOutput.conversationId).toBe('conv-base');
        expect(logOutput.eventType).toBe('base_event');
        expect(logOutput.message).toBe('Child message');
      });

      it('should allow overriding base context', () => {
        const childLogger = structuredLogger.child({
          conversationId: 'conv-base',
        });

        childLogger.info('Override message', {
          conversationId: 'conv-override',
        });

        const logOutput = JSON.parse(consoleSpy.log.mock.calls[0][0] as string);

        expect(logOutput.conversationId).toBe('conv-override');
      });

      it('should support all log levels', () => {
        const childLogger = structuredLogger.child({ source: 'test' });

        childLogger.info('Info');
        childLogger.warn('Warn');
        childLogger.error('Error');
        childLogger.debug('Debug');

        expect(consoleSpy.log).toHaveBeenCalledTimes(1);
        expect(consoleSpy.warn).toHaveBeenCalledTimes(1);
        expect(consoleSpy.error).toHaveBeenCalledTimes(1);
        expect(consoleSpy.debug).toHaveBeenCalledTimes(1);
      });
    });
  });
});
