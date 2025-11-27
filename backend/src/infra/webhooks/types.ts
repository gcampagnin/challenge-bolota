import { z } from 'zod';

export type WebhookEventType = 'pubmed_request' | 'inventory_request';

export type WebhookStatus = 'pending' | 'success' | 'failed' | 'retrying';

export interface WebhookEvent {
  id: string;
  type: WebhookEventType;
  payload: Record<string, unknown>;
  retryCount: number;
  timeoutMs: number;
}

export interface WebhookResult {
  status: WebhookStatus;
  durationMs: number;
  response?: Record<string, unknown>;
  error?: string;
}

export interface WebhookLogEntry {
  id: string;
  eventType: WebhookEventType;
  status: WebhookStatus;
  durationMs: number;
  payloadHash: string;
  createdAt: string;
}

export const webhookLogEntrySchema = z.object({
  id: z.string(),
  eventType: z.enum(['pubmed_request', 'inventory_request']),
  status: z.enum(['pending', 'success', 'failed', 'retrying']),
  durationMs: z.number().int().nonnegative(),
  payloadHash: z.string(),
  createdAt: z.string(),
});

export interface WebhookDispatcher {
  emit(event: WebhookEvent): Promise<void>;
  recordAttempt(event: WebhookEvent, result: WebhookResult): Promise<void>;
}

export interface WebhookRepository {
  insert(entry: WebhookLogEntry): Promise<void>;
  findById(id: string): Promise<WebhookLogEntry | null>;
  findByType(type: WebhookEventType, limit?: number): Promise<WebhookLogEntry[]>;
  countByStatus(status: WebhookStatus, since?: Date): Promise<number>;
}

export interface WebhookMetrics {
  totalRequests: number;
  successCount: number;
  failureCount: number;
  averageDurationMs: number;
}
