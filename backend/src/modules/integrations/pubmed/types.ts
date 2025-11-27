import { z } from 'zod';

// Request types
export interface MedicationQuery {
  term: string;
  species?: 'canine' | 'feline' | 'equine';
  limit?: number;
}

export interface RequestContext {
  requestId: string;
  userId?: string;
}

// Response types
export interface ScientificArticle {
  id: string;
  title: string;
  authors: string[];
  summary: string;
  publicationDate: string;
  link: string;
}

export interface ScientificEvidence {
  query: MedicationQuery;
  articles: ScientificArticle[];
  retrievedAt: string;
}

// PubMed API response schemas
export const pubMedSearchResultSchema = z.object({
  esearchresult: z.object({
    count: z.string(),
    retmax: z.string(),
    retstart: z.string(),
    idlist: z.array(z.string()),
    querytranslation: z.string().optional(),
  }),
});

export type PubMedSearchResult = z.infer<typeof pubMedSearchResultSchema>;

export const pubMedArticleSummarySchema = z.object({
  uid: z.string(),
  title: z.string().optional().default(''),
  sortfirstauthor: z.string().optional().default(''),
  authors: z.array(z.object({
    name: z.string(),
    authtype: z.string().optional(),
  })).optional().default([]),
  source: z.string().optional().default(''),
  pubdate: z.string().optional().default(''),
  epubdate: z.string().optional().default(''),
  fulljournalname: z.string().optional().default(''),
  abstract: z.string().optional(),
  abstracttext: z.string().optional(),
});

export type PubMedArticleSummary = z.infer<typeof pubMedArticleSummarySchema>;

export const pubMedSummaryResultSchema = z.object({
  result: z.record(z.unknown()),
});

export type PubMedSummaryResult = z.infer<typeof pubMedSummaryResultSchema>;

// Error types
export interface PubMedError {
  code: 'TIMEOUT' | 'NETWORK_ERROR' | 'INVALID_RESPONSE' | 'NO_RESULTS' | 'RATE_LIMITED' | 'UNKNOWN';
  message: string;
  retryable: boolean;
}

export const createPubMedError = (
  code: PubMedError['code'],
  message: string,
  retryable: boolean = false
): PubMedError => ({
  code,
  message,
  retryable,
});

// Client interface
export interface PubMedClient {
  searchArticles(ctx: RequestContext, query: MedicationQuery): Promise<ScientificEvidence>;
  fetchSummary(ctx: RequestContext, articleId: string): Promise<ScientificArticle>;
}

// Configuration
export interface PubMedClientConfig {
  baseUrl: string;
  apiKey?: string;
  timeoutMs: number;
  maxRetries: number;
  retryDelayMs: number;
}

export const defaultPubMedConfig: PubMedClientConfig = {
  baseUrl: 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils',
  timeoutMs: 4000,
  maxRetries: 2,
  retryDelayMs: 500,
};
