import crypto from 'crypto';
import {
  WebhookDispatcher,
  WebhookEvent,
  WebhookResult,
  WebhookLogEntry,
  WebhookStatus,
} from './types';
import { SqliteWebhookRepository } from './webhook-repository';
import { structuredLogger, webhookFailuresTotal } from '../monitoring';

const generateEventId = (): string => {
  return crypto.randomUUID();
};

const hashPayload = (payload: Record<string, unknown>): string => {
  const content = JSON.stringify(payload);
  return crypto.createHash('sha256').update(content).digest('hex').slice(0, 16);
};

export class WebhookDispatcherImpl implements WebhookDispatcher {
  constructor(private readonly repository: SqliteWebhookRepository) {}

  public async emit(event: WebhookEvent): Promise<void> {
    const entry: WebhookLogEntry = {
      id: event.id || generateEventId(),
      eventType: event.type,
      status: 'pending',
      durationMs: 0,
      payloadHash: hashPayload(event.payload),
      createdAt: new Date().toISOString(),
    };

    await this.repository.insert(entry);

    structuredLogger.info('Webhook event emitted', {
      eventType: 'webhook_emit',
      eventId: entry.id,
      webhookType: entry.eventType,
      payloadHash: entry.payloadHash,
    });
  }

  public async recordAttempt(event: WebhookEvent, result: WebhookResult): Promise<void> {
    const entry: WebhookLogEntry = {
      id: event.id || generateEventId(),
      eventType: event.type,
      status: this.determineStatus(result, event.retryCount),
      durationMs: result.durationMs,
      payloadHash: hashPayload(event.payload),
      createdAt: new Date().toISOString(),
    };

    await this.repository.insert(entry);

    // Track webhook failures in metrics
    if (entry.status === 'failed') {
      webhookFailuresTotal.labels(entry.eventType, 'request_failed').inc();
    }

    structuredLogger.info('Webhook attempt recorded', {
      eventType: 'webhook_attempt',
      eventId: entry.id,
      webhookType: entry.eventType,
      status: entry.status,
      durationMs: entry.durationMs,
      retryCount: event.retryCount,
    });
  }

  private determineStatus(result: WebhookResult, retryCount: number): WebhookStatus {
    if (result.status === 'success') {
      return 'success';
    }
    if (result.status === 'failed' && retryCount > 0) {
      return 'retrying';
    }
    return result.status;
  }
}

export interface WebhookEventBuilder {
  type: WebhookEvent['type'];
  payload: Record<string, unknown>;
  timeoutMs?: number;
}

export const createWebhookEvent = (builder: WebhookEventBuilder): WebhookEvent => ({
  id: generateEventId(),
  type: builder.type,
  payload: builder.payload,
  retryCount: 0,
  timeoutMs: builder.timeoutMs ?? 4000,
});

export const createWebhookDispatcher = (repository: SqliteWebhookRepository): WebhookDispatcher => {
  return new WebhookDispatcherImpl(repository);
};

// Utility function to track operation timing
export const trackWebhookOperation = async <T>(
  dispatcher: WebhookDispatcher,
  event: WebhookEvent,
  operation: () => Promise<T>
): Promise<T> => {
  const startTime = Date.now();

  try {
    const result = await operation();
    const durationMs = Date.now() - startTime;

    await dispatcher.recordAttempt(event, {
      status: 'success',
      durationMs,
      response: { success: true },
    });

    return result;
  } catch (error) {
    const durationMs = Date.now() - startTime;

    await dispatcher.recordAttempt(event, {
      status: 'failed',
      durationMs,
      error: error instanceof Error ? error.message : 'Unknown error',
    });

    throw error;
  }
};
