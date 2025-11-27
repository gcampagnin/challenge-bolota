import {
  Registry,
  Counter,
  Histogram,
  collectDefaultMetrics,
} from 'prom-client';

// Create a custom registry
export const metricsRegistry = new Registry();

// Collect default Node.js metrics
collectDefaultMetrics({ register: metricsRegistry });

// HTTP request duration histogram
export const httpRequestDurationSeconds = new Histogram({
  name: 'http_request_duration_seconds',
  help: 'Duration of HTTP requests in seconds',
  labelNames: ['method', 'route', 'status_code'] as const,
  buckets: [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
  registers: [metricsRegistry],
});

// Webhook failures counter
export const webhookFailuresTotal = new Counter({
  name: 'webhook_failures_total',
  help: 'Total number of webhook failures',
  labelNames: ['webhook_type', 'error_type'] as const,
  registers: [metricsRegistry],
});

// PubMed latency histogram
export const pubmedLatencySeconds = new Histogram({
  name: 'pubmed_latency_seconds',
  help: 'Latency of PubMed API requests in seconds',
  labelNames: ['operation', 'status'] as const,
  buckets: [0.1, 0.25, 0.5, 1, 2, 4, 8],
  registers: [metricsRegistry],
});

// Inventory cache hydration counter
export const inventoryCacheHydrationTotal = new Counter({
  name: 'inventory_cache_hydration_total',
  help: 'Total number of inventory cache hydrations',
  labelNames: ['status'] as const,
  registers: [metricsRegistry],
});

// Auth login attempts counter
export const authLoginAttemptsTotal = new Counter({
  name: 'auth_login_attempts_total',
  help: 'Total number of login attempts',
  labelNames: ['status'] as const,
  registers: [metricsRegistry],
});

// Rate limit blocks counter
export const rateLimitBlocksTotal = new Counter({
  name: 'rate_limit_blocks_total',
  help: 'Total number of rate limit blocks',
  labelNames: ['type'] as const,
  registers: [metricsRegistry],
});

// Conversation response latency
export const conversationResponseLatencySeconds = new Histogram({
  name: 'conversation_response_latency_seconds',
  help: 'Latency of conversation responses in seconds',
  labelNames: ['type'] as const,
  buckets: [0.5, 1, 2, 3, 4, 5, 7.5, 10],
  registers: [metricsRegistry],
});
