import * as crypto from 'crypto';

/**
 * Log levels supported by the structured logger.
 */
export type LogLevel = 'info' | 'warn' | 'error' | 'debug';

/**
 * Base context for all log entries.
 */
export interface LogContext {
  conversationId?: string;
  userId?: string;
  eventType?: string;
  durationMs?: number;
  [key: string]: unknown;
}

/**
 * Structured log entry format.
 */
interface LogEntry {
  timestamp: string;
  level: LogLevel;
  message: string;
  conversationId?: string;
  userId?: string;
  eventType?: string;
  durationMs?: number;
  [key: string]: unknown;
}

/**
 * Fields that should be anonymized in logs to protect sensitive data.
 */
const SENSITIVE_FIELDS = [
  'userId',
  'username',
  'email',
  'ip',
  'ipAddress',
  'password',
  'token',
  'authorization',
  'cookie',
  'creditCard',
  'ssn',
];

/**
 * Anonymizes a value using SHA-256 hash with a prefix for auditability.
 * The hash is truncated for readability while maintaining uniqueness.
 */
export const anonymize = (value: string): string => {
  const hash = crypto.createHash('sha256').update(value).digest('hex');
  return `anon_${hash.substring(0, 16)}`;
};

/**
 * Recursively anonymizes sensitive fields in an object.
 */
const anonymizeObject = (obj: Record<string, unknown>): Record<string, unknown> => {
  const result: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(obj)) {
    const lowerKey = key.toLowerCase();
    const isSensitive = SENSITIVE_FIELDS.some((field) =>
      lowerKey.includes(field.toLowerCase())
    );

    if (isSensitive && typeof value === 'string') {
      result[key] = anonymize(value);
    } else if (value && typeof value === 'object' && !Array.isArray(value)) {
      result[key] = anonymizeObject(value as Record<string, unknown>);
    } else if (Array.isArray(value)) {
      result[key] = value.map((item) =>
        item && typeof item === 'object'
          ? anonymizeObject(item as Record<string, unknown>)
          : item
      );
    } else {
      result[key] = value;
    }
  }

  return result;
};

/**
 * Creates a structured log entry with proper formatting and anonymization.
 */
const createLogEntry = (
  level: LogLevel,
  message: string,
  context: LogContext = {}
): LogEntry => {
  const anonymizedContext = anonymizeObject(context);

  return {
    timestamp: new Date().toISOString(),
    level,
    message,
    ...anonymizedContext,
  };
};

/**
 * Outputs a log entry to the console in JSON format.
 */
const outputLog = (level: LogLevel, entry: LogEntry): void => {
  const jsonOutput = JSON.stringify(entry);

  switch (level) {
    case 'error':
      console.error(jsonOutput);
      break;
    case 'warn':
      console.warn(jsonOutput);
      break;
    case 'debug':
      console.debug(jsonOutput);
      break;
    default:
      console.log(jsonOutput);
  }
};

/**
 * Structured logger instance with methods for each log level.
 * All logs are output as JSON with automatic anonymization of sensitive fields.
 */
export const structuredLogger = {
  info: (message: string, context: LogContext = {}): void => {
    const entry = createLogEntry('info', message, context);
    outputLog('info', entry);
  },

  warn: (message: string, context: LogContext = {}): void => {
    const entry = createLogEntry('warn', message, context);
    outputLog('warn', entry);
  },

  error: (message: string, context: LogContext = {}): void => {
    const entry = createLogEntry('error', message, context);
    outputLog('error', entry);
  },

  debug: (message: string, context: LogContext = {}): void => {
    const entry = createLogEntry('debug', message, context);
    outputLog('debug', entry);
  },

  /**
   * Creates a child logger with preset context that will be included in all logs.
   */
  child: (baseContext: LogContext) => ({
    info: (message: string, context: LogContext = {}): void => {
      structuredLogger.info(message, { ...baseContext, ...context });
    },
    warn: (message: string, context: LogContext = {}): void => {
      structuredLogger.warn(message, { ...baseContext, ...context });
    },
    error: (message: string, context: LogContext = {}): void => {
      structuredLogger.error(message, { ...baseContext, ...context });
    },
    debug: (message: string, context: LogContext = {}): void => {
      structuredLogger.debug(message, { ...baseContext, ...context });
    },
  }),
};
