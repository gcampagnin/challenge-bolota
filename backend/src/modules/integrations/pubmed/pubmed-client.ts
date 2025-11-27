import axios, { AxiosInstance, AxiosError } from 'axios';
import {
  MedicationQuery,
  RequestContext,
  ScientificArticle,
  ScientificEvidence,
  PubMedClient,
  PubMedClientConfig,
  PubMedError,
  createPubMedError,
  defaultPubMedConfig,
  pubMedSearchResultSchema,
  pubMedSummaryResultSchema,
  pubMedArticleSummarySchema,
} from './types';

const VETERINARY_FILTER = '(veterinary[Filter] OR veterinary[MeSH Terms])';
const MAX_ARTICLES = 5;

const delay = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const buildSearchQuery = (query: MedicationQuery): string => {
  const parts: string[] = [query.term];

  if (query.species) {
    const speciesTerms: Record<string, string> = {
      canine: 'dogs[MeSH Terms]',
      feline: 'cats[MeSH Terms]',
      equine: 'horses[MeSH Terms]',
    };
    parts.push(speciesTerms[query.species]);
  }

  parts.push(VETERINARY_FILTER);
  return parts.join(' AND ');
};

export class PubMedClientImpl implements PubMedClient {
  private readonly httpClient: AxiosInstance;
  private readonly config: PubMedClientConfig;

  constructor(config: Partial<PubMedClientConfig> = {}) {
    this.config = { ...defaultPubMedConfig, ...config };
    this.httpClient = axios.create({
      baseURL: this.config.baseUrl,
      timeout: this.config.timeoutMs,
    });
  }

  public async searchArticles(ctx: RequestContext, query: MedicationQuery): Promise<ScientificEvidence> {
    const searchQuery = buildSearchQuery(query);
    const limit = Math.min(query.limit ?? MAX_ARTICLES, MAX_ARTICLES);

    console.log('PubMed search initiated', {
      requestId: ctx.requestId,
      query: searchQuery,
      limit,
    });

    const articleIds = await this.executeSearch(ctx, searchQuery, limit);

    if (articleIds.length === 0) {
      console.log('PubMed search returned no results', {
        requestId: ctx.requestId,
        query: searchQuery,
      });
      return {
        query,
        articles: [],
        retrievedAt: new Date().toISOString(),
      };
    }

    const articles = await this.fetchSummaries(ctx, articleIds);

    console.log('PubMed search completed', {
      requestId: ctx.requestId,
      articlesFound: articles.length,
    });

    return {
      query,
      articles,
      retrievedAt: new Date().toISOString(),
    };
  }

  public async fetchSummary(ctx: RequestContext, articleId: string): Promise<ScientificArticle> {
    const articles = await this.fetchSummaries(ctx, [articleId]);
    if (articles.length === 0) {
      const error = createPubMedError('NO_RESULTS', `Article not found: ${articleId}`, false);
      throw this.createPubMedException(error);
    }
    return articles[0];
  }

  private async executeSearch(ctx: RequestContext, query: string, limit: number): Promise<string[]> {
    const params = new URLSearchParams({
      db: 'pubmed',
      term: query,
      retmax: limit.toString(),
      retmode: 'json',
      sort: 'relevance',
    });

    if (this.config.apiKey) {
      params.append('api_key', this.config.apiKey);
    }

    const response = await this.executeWithRetry(
      ctx,
      async () => this.httpClient.get(`/esearch.fcgi?${params.toString()}`),
      'esearch'
    );

    const parsed = pubMedSearchResultSchema.safeParse(response.data);
    if (!parsed.success) {
      console.error('Invalid PubMed search response', {
        requestId: ctx.requestId,
        errors: parsed.error.flatten(),
      });
      const error = createPubMedError('INVALID_RESPONSE', 'Invalid response from PubMed search', false);
      throw this.createPubMedException(error);
    }

    return parsed.data.esearchresult.idlist;
  }

  private async fetchSummaries(ctx: RequestContext, articleIds: string[]): Promise<ScientificArticle[]> {
    if (articleIds.length === 0) {
      return [];
    }

    const params = new URLSearchParams({
      db: 'pubmed',
      id: articleIds.join(','),
      retmode: 'json',
    });

    if (this.config.apiKey) {
      params.append('api_key', this.config.apiKey);
    }

    const response = await this.executeWithRetry(
      ctx,
      async () => this.httpClient.get(`/esummary.fcgi?${params.toString()}`),
      'esummary'
    );

    const parsed = pubMedSummaryResultSchema.safeParse(response.data);
    if (!parsed.success) {
      console.error('Invalid PubMed summary response', {
        requestId: ctx.requestId,
        errors: parsed.error.flatten(),
      });
      const error = createPubMedError('INVALID_RESPONSE', 'Invalid response from PubMed summary', false);
      throw this.createPubMedException(error);
    }

    const articles: ScientificArticle[] = [];
    const resultData = parsed.data.result;

    for (const articleId of articleIds) {
      const rawArticle = resultData[articleId];
      if (!rawArticle || typeof rawArticle !== 'object') {
        continue;
      }

      const articleParsed = pubMedArticleSummarySchema.safeParse(rawArticle);
      if (!articleParsed.success) {
        console.warn('Failed to parse article', {
          requestId: ctx.requestId,
          articleId,
          errors: articleParsed.error.flatten(),
        });
        continue;
      }

      const article = articleParsed.data;
      articles.push(this.normalizeArticle(article));
    }

    return articles;
  }

  private normalizeArticle(raw: {
    uid: string;
    title: string;
    authors: Array<{ name: string; authtype?: string }>;
    pubdate: string;
    source: string;
  }): ScientificArticle {
    const authorNames = raw.authors
      .slice(0, 3)
      .map((author) => author.name);

    if (raw.authors.length > 3) {
      authorNames.push('et al.');
    }

    return {
      id: raw.uid,
      title: raw.title || 'Untitled',
      authors: authorNames.length > 0 ? authorNames : ['Unknown author'],
      summary: `Published in ${raw.source || 'Unknown journal'}`,
      publicationDate: raw.pubdate || 'Unknown date',
      link: `https://pubmed.ncbi.nlm.nih.gov/${raw.uid}/`,
    };
  }

  private async executeWithRetry<T>(
    ctx: RequestContext,
    operation: () => Promise<T>,
    operationName: string
  ): Promise<T> {
    let lastError: Error | null = null;
    let attempt = 0;

    while (attempt <= this.config.maxRetries) {
      try {
        const startTime = Date.now();
        const result = await operation();
        const duration = Date.now() - startTime;

        console.log('PubMed API call succeeded', {
          requestId: ctx.requestId,
          operation: operationName,
          attempt: attempt + 1,
          durationMs: duration,
        });

        return result;
      } catch (error) {
        lastError = error as Error;
        const pubMedError = this.classifyError(error as Error);

        console.warn('PubMed API call failed', {
          requestId: ctx.requestId,
          operation: operationName,
          attempt: attempt + 1,
          error: pubMedError.code,
          message: pubMedError.message,
          retryable: pubMedError.retryable,
        });

        if (!pubMedError.retryable || attempt >= this.config.maxRetries) {
          throw this.createPubMedException(pubMedError);
        }

        const backoffDelay = this.config.retryDelayMs * Math.pow(2, attempt);
        await delay(backoffDelay);
        attempt++;
      }
    }

    throw lastError;
  }

  private classifyError(error: Error): PubMedError {
    if (axios.isAxiosError(error)) {
      const axiosError = error as AxiosError;

      if (axiosError.code === 'ECONNABORTED' || axiosError.code === 'ETIMEDOUT') {
        return createPubMedError('TIMEOUT', 'Request to PubMed timed out', true);
      }

      if (!axiosError.response) {
        return createPubMedError('NETWORK_ERROR', 'Unable to connect to PubMed', true);
      }

      const status = axiosError.response.status;
      if (status === 429) {
        return createPubMedError('RATE_LIMITED', 'PubMed rate limit exceeded', true);
      }

      if (status >= 500) {
        return createPubMedError('NETWORK_ERROR', `PubMed server error: ${status}`, true);
      }

      return createPubMedError('INVALID_RESPONSE', `PubMed returned status ${status}`, false);
    }

    return createPubMedError('UNKNOWN', error.message || 'Unknown error occurred', false);
  }

  private createPubMedException(error: PubMedError): Error & { pubMedError: PubMedError } {
    const exception = new Error(error.message) as Error & { pubMedError: PubMedError };
    exception.pubMedError = error;
    return exception;
  }
}

export const createPubMedClient = (config: Partial<PubMedClientConfig> = {}): PubMedClient => {
  return new PubMedClientImpl(config);
};
